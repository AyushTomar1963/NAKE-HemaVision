"""Loader for Eyes-defy-anemia (Dimauro et al., CC BY 4.0, doi:10.21227/t5s2-4j73).

Expected layout under --data (context crops + hand-drawn masks + lab Hb):
  {india,italy}_image_metadata.csv      filename,hgb,gender,age,...
  {india,italy}_processed_images/N_Site.png
  {india,italy}_segmented_masks/N_Site.png
"""

import csv
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from hemavision.imaging import largest_component  # noqa: E402

CUTOFF = {"M": 13.0, "F": 12.0}  # WHO 2024, non-pregnant adults


def records(root):
    out = []
    for site in ("india", "italy"):
        with open(Path(root) / f"{site}_image_metadata.csv") as fh:
            for row in csv.DictReader(fh):
                hb = float(row["hgb"])
                if hb <= 0:  # Italy 93: Hb was never recorded
                    continue
                out.append(
                    dict(id=row["filename"][:-4], site=site, hb=hb, sex=row["gender"],
                         age=int(float(row["age"])), anaemic=hb < CUTOFF[row["gender"]])
                )
    return sorted(out, key=lambda r: r["id"])


def load(root, rec):
    """-> image, tissue mask, context mask (where real photo pixels exist)."""
    root, site = Path(root), rec["site"]
    image = cv2.imread(str(root / f"{site}_processed_images/{rec['id']}.png"))
    seg = cv2.imread(str(root / f"{site}_segmented_masks/{rec['id']}.png"))
    # Some crops use an opaque white background instead of black.
    white_bg = (seg.min(2) >= 250).mean() > 0.3
    mask = (seg.min(2) < 235) if white_bg else (seg.max(2) > 20)
    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN, kernel)
    mask = largest_component(cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel))
    image_white_bg = (image.min(2) >= 250).mean() > 0.3
    context = (image.min(2) < 250) if image_white_bg else (image.max(2) > 12)
    context = cv2.morphologyEx(context.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    context = largest_component(context | mask)
    return image, mask, context


def has_context(mask, context):
    return (context & (1 - mask)).sum() > 20000


def photo_like(image, mask, context, margin=0.0, rng=None):
    """Crop to the real photo area and fill the blanks so no cut-out edge remains."""
    ys, xs = np.nonzero(context)
    h, w = ys.max() - ys.min(), xs.max() - xs.min()
    m = [margin] * 4 if rng is None else rng.uniform(-0.04, margin, 4)
    H, W = image.shape[:2]
    pad = int(max(H, W) * 0.6)
    image, mask, context = (
        cv2.copyMakeBorder(a, pad, pad, pad, pad, cv2.BORDER_CONSTANT) for a in (image, mask, context)
    )
    y0, y1 = ys.min() + pad - int(m[0] * h), ys.max() + pad + int(m[1] * h)
    x0, x1 = xs.min() + pad - int(m[2] * w), xs.max() + pad + int(m[3] * w)
    y0, x0, y1, x1 = max(0, y0), max(0, x0), min(image.shape[0], y1), min(image.shape[1], x1)
    return image[y0:y1, x0:x1], mask[y0:y1, x0:x1], context[y0:y1, x0:x1]


def eval_input(item):
    """Deterministic held-out view: the photo area plus a 5% margin, blanks left black."""
    image, mask, _ = photo_like(*item, margin=0.05)
    return image, mask
