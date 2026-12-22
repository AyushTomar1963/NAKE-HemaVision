"""Fit the Hb model on automatic (held-out) masks, validate, and export.

  python train_hb.py --data DIR --masks SEG_OUT --artifacts ../backend/hemavision/artifacts

Every number in report.json comes from patients that neither the segmenter nor the
Hb model saw in training: masks come from the fold/site segmenters.
"""

import argparse
import json
from pathlib import Path

import numpy as np
from sklearn.covariance import LedoitWolf
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score

from data import CUTOFF, eval_input, load, records
from hemavision import imaging
from hemavision.model import TreeEnsemble

LIGHT_SD = 0.10  # log-gain spread per channel; stands in for other phones and lamps
COPIES = 6
COVERAGE = 0.90


def held_out_masks(folder, splits):
    out = {}
    for s in splits:
        with np.load(Path(folder) / f"{s}_masks.npz") as z:
            for k in z.files:
                if not k.endswith("_shape"):
                    h, w = z[k + "_shape"]
                    out[k] = np.unpackbits(z[k])[: h * w].reshape(h, w)
    return out


def gain(rng, sd):
    return np.exp(rng.normal(0, sd, 3) + rng.normal(0, sd))


def features(rows, rng=None):
    """One feature row per patient; with rng, under a random simulated lighting change."""
    return np.array([
        np.append(imaging.colour_features(np.clip(r["tissue"] * (1 if rng is None else gain(rng, LIGHT_SD)), 0, 1)), r["sex"] == "M")
        for r in rows])


def fit(X, y):
    """X: (patients, copies, features)."""
    copies = X.shape[1]
    model = ExtraTreesRegressor(200, min_samples_leaf=5 * copies, random_state=0, n_jobs=4)
    return model.fit(X.reshape(-1, X.shape[2]), np.repeat(y, copies))


def envelope(X, name):
    cov = LedoitWolf().fit(X)
    return {f"{name}_mean": cov.location_, f"{name}_precision": cov.precision_,
            f"{name}_limit": 1.5 * np.quantile(cov.mahalanobis(X), 0.995)}


def measure(rows, img_masks, rng):
    """Attach tissue pixels; drop rows where no tissue was found."""
    kept = []
    for r in rows:
        image, mask = r["view"], img_masks[r["id"]]
        tissue = imaging.tissue_pixels(image, mask) if mask.any() else []
        if len(tissue) < imaging.MIN_TISSUE_PIXELS / 2:
            continue
        tissue = tissue[rng.permutation(len(tissue))[:6000]]
        kept.append({**r, "tissue": tissue, "sclera": imaging.neutral_sclera(image, mask)})
    return kept


def summary(rows, p):
    y = np.array([r["hb"] for r in rows]); an = np.array([r["anaemic"] for r in rows])
    m = p - np.array([CUTOFF[r["sex"]] for r in rows])
    out = {"n": len(rows), "n_anaemic": int(an.sum()), "mae": np.abs(p - y).mean(), "bias": (p - y).mean(),
           "r": np.corrcoef(p, y)[0, 1], "mae_always_guess_median": np.abs(y - np.median(y)).mean()}
    if 5 <= an.sum() <= len(an) - 5:
        out["auc"] = roc_auc_score(an, -m)
    return {k: round(float(v), 3) if isinstance(v, (float, np.floating)) else v for k, v in out.items()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True); ap.add_argument("--masks", required=True); ap.add_argument("--artifacts", required=True)
    a = ap.parse_args()
    rng = np.random.default_rng(0)
    recs = records(a.data)
    fold = {r["id"]: i % 5 for i, r in enumerate(np.random.default_rng(1).permutation(recs))}  # as in the segmenter
    for r in recs:
        r["view"] = eval_input(load(a.data, r))[0]
        r["fold"] = fold[r["id"]]
    cv = measure(recs, held_out_masks(a.masks, [f"fold{k}" for k in range(5)]), rng)
    xs = measure(recs, held_out_masks(a.masks, ["india", "italy"]), rng)
    for r in recs:
        del r["view"]
    print("usable:", len(cv), "of", len(recs), "| with sclera:", sum(r["sclera"] for r in cv))

    y, fold_of, site = (np.array([r[k] for r in cv]) for k in ("hb", "fold", "site"))
    xy, xsite = (np.array([r[k] for r in xs]) for k in ("hb", "site"))
    an = np.array([r["anaemic"] for r in cv]); men = np.array([r["sex"] == "M" for r in cv])
    stack = lambda rows: np.stack([features(rows)] + [features(rows, rng) for _ in range(COPIES - 1)], 1)  # noqa: E731
    X, xX = stack(cv), stack(xs)
    shifted = features(cv, rng)

    p, p_light, xp = np.zeros(len(y)), np.zeros(len(y)), np.zeros(len(xy))
    for k in range(5):
        te = fold_of == k
        m = fit(X[~te], y[~te])
        p[te], p_light[te] = m.predict(X[te, 0]), m.predict(shifted[te])
    for s in ("india", "italy"):
        te = xsite == s
        xp[te] = fit(xX[~te], xy[~te]).predict(xX[te, 0])

    margin = p - np.array([CUTOFF[r["sex"]] for r in cv])
    xan = np.array([r["anaemic"] for r in xs])
    xmargin = xp - np.array([CUTOFF[r["sex"]] for r in xs])
    # "Unlikely" must miss at most 5% of anaemic patients both in CV and at an unseen hospital.
    unlikely = float(max(np.quantile(margin[an], 0.95), np.quantile(xmargin[xan], 0.95)))
    likely = min(float(np.quantile(margin[~an], 0.10)), unlikely)  # at most 10% of the others sit below this

    def band(m):
        return [int((m <= likely).sum()), int(((m > likely) & (m < unlikely)).sum()), int((m >= unlikely).sum())]

    subset = lambda sel: summary([r for r, keep in zip(cv, sel) if keep], p[sel])  # noqa: E731
    xsubset = lambda sel: summary([r for r, keep in zip(xs, sel) if keep], xp[sel])  # noqa: E731
    report = {
        "dataset": "Eyes-defy-anemia (CC BY 4.0, doi:10.21227/t5s2-4j73)",
        "patients": len(recs), "patients_measured": len(cv), "interval_coverage": COVERAGE,
        "model": {
            # Width from the harder test: patients from a hospital the model never saw.
            "interval_half_width": round(float(np.quantile(np.abs(xp - xy), COVERAGE)), 2),
            "likely_margin": round(likely, 3), "unlikely_margin": round(unlikely, 3),
        },
        "patient_cv": summary(cv, p),
        "patient_cv_simulated_lighting_mae": round(float(np.abs(p_light - y).mean()), 3),
        "by_site": {s: subset(site == s) for s in ("india", "italy")},
        "by_sex": {"women": subset(~men), "men": subset(men)},
        "unseen_hospital": {s: xsubset(xsite == s) for s in ("india", "italy")},
        "bands_likely_uncertain_unlikely": {
            "anaemic": band(margin[an]), "not_anaemic": band(margin[~an]), "hb_below_8": band(margin[y < 8]),
            **{f"unseen_{s}_{name}": band(xmargin[(xsite == s) & (xan == flag)])
               for s in ("india", "italy") for name, flag in (("anaemic", True), ("not_anaemic", False))}},
    }
    export = TreeEnsemble.from_sklearn(fit(X, y)).arrays()
    export |= envelope(X[..., :-1].reshape(-1, X.shape[2] - 1), "colour")
    out = Path(a.artifacts); out.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(out / "hb_model.npz", **export)
    (out / "report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
