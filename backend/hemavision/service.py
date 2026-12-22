"""Photo(s) in, screening result out."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from . import imaging
from .model import Segmenter, TreeEnsemble
from .who import CUTOFFS, SEXES, VALIDATED

ARTIFACTS = Path(__file__).resolve().parent / "artifacts"

MIN_SHARPNESS = 1.5
MAX_GLARE = 0.25
MAX_DARK = 0.35
DARK_SCENE = 60
TOO_DARK = "The photo is too dark. Face a window or a bright, white light."
MAX_TISSUE_FRACTION = 0.8
FRAME_DISAGREEMENT_G_DL = 1.0

# Short versions of the retake messages, shown over the live camera view.
HINTS = {
    "no_conjunctiva": "Pull the lower lid down and fit the pink part in the guide",
    "not_an_eyelid": "Move back a little so the white of the eye shows",
    "too_dark": "Too dark. Face a window or a white light",
    "overexposed": "Too bright. Turn away from the direct light",
    "blurred": "Blurry. Hold still, or move back a little",
    "unusual_colour": "The light looks coloured. Try plain daylight",
    "no_white": "Show some of the white of the eye. If it is in view, try whiter light",
    "ready": "Good. Hold still",
}


class Retake(Exception):
    """The photo cannot support an estimate. `code` is stable; `message` is for the user."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message


@dataclass
class Frame:
    features: np.ndarray
    light_checked: bool
    quality: dict
    outline: list


@dataclass
class Envelope:
    """The region of feature space covered by the training photos."""

    mean: np.ndarray
    precision: np.ndarray
    limit: float

    def contains(self, x: np.ndarray) -> bool:
        delta = x - self.mean
        return float(delta @ self.precision @ delta) <= self.limit


class Screener:
    def __init__(self, artifacts: Path = ARTIFACTS):
        self.segment = Segmenter(artifacts / "segmenter.onnx")
        self.report = json.loads((artifacts / "report.json").read_text())
        with np.load(artifacts / "hb_model.npz") as z:
            self.trees = TreeEnsemble(**{k: z[k] for k in TreeEnsemble.FIELDS})
            self.known_colours = Envelope(z["colour_mean"], z["colour_precision"], float(z["colour_limit"]))

    def find_tissue(self, image: np.ndarray):
        """Segment, then zoom in and repeat if the lid is small in the frame."""
        mask = self.segment(image)
        for _ in range(2):
            if not mask.any():
                break
            ys, xs = np.nonzero(mask)
            w, h = np.ptp(xs) + 1, np.ptp(ys) + 1
            if w > 0.45 * image.shape[1]:
                break
            pad_x, pad_y = int(0.35 * w), int(max(0.8 * h, 0.25 * w))
            y0, y1 = max(0, ys.min() - pad_y), min(image.shape[0], ys.max() + pad_y)
            x0, x1 = max(0, xs.min() - pad_x), min(image.shape[1], xs.max() + pad_x)
            closer = np.zeros_like(mask)
            closer[y0:y1, x0:x1] = self.segment(image[y0:y1, x0:x1])
            if closer.sum() < 0.3 * mask.sum():
                break  # the closer look does not confirm it; keep the first mask
            mask = closer
        return mask

    def analyse_frame(self, image: np.ndarray) -> Frame:
        image = imaging.limit_size(image)
        mask = self.find_tissue(image)
        if mask.sum() < imaging.MIN_TISSUE_PIXELS:
            if np.percentile(image.max(axis=2), 99) < DARK_SCENE:  # the light is the problem, not the aim
                raise Retake("too_dark", TOO_DARK)
            raise Retake("no_conjunctiva", "The inner lower eyelid was not found. Pull the lid down gently, "
                         "look up, and fill the guide with the pink inner surface.")
        q = imaging.quality(image, mask)
        if q["tissue_fraction"] > MAX_TISSUE_FRACTION:
            raise Retake("not_an_eyelid", "This does not look like an eyelid photo. Include some of the white of the eye.")
        if q["dark_fraction"] > MAX_DARK:
            raise Retake("too_dark", TOO_DARK)
        if q["glare_fraction"] > MAX_GLARE:
            raise Retake("overexposed", "The eyelid is overexposed. Turn the flash off or move out of direct sun.")
        if q["sharpness"] < MIN_SHARPNESS:
            raise Retake("blurred", "The photo is blurred. Hold still and let the camera focus.")

        tissue = imaging.tissue_pixels(image, mask)
        if len(tissue) < imaging.MIN_TISSUE_PIXELS / 2:
            raise Retake("no_conjunctiva", "Too little of the inner eyelid is visible. Pull the lid down further.")
        x = imaging.colour_features(tissue)
        if not self.known_colours.contains(x):
            raise Retake("unusual_colour", "The colours are unlike any eyelid photo this model has seen. "
                         "Use plain white light, without filters or coloured walls nearby.")
        return Frame(x, imaging.neutral_sclera(image, mask), q, outline(mask))

    def check(self, image: np.ndarray) -> dict:
        """Is this camera view good enough to scan? Never estimates anything."""
        try:
            code = "ready" if self.analyse_frame(image).light_checked else "no_white"
        except Retake as exc:
            code = exc.code
        return {"ready": code == "ready", "code": code, "hint": HINTS[code]}

    def estimate(self, features: np.ndarray, population: str) -> float:
        sexes = SEXES.get(population, (0.0, 1.0))
        return float(np.mean([self.trees.predict_one(np.append(features, sex)) for sex in sexes]))

    def screen(self, images: list[np.ndarray], population: str) -> dict:
        label, cutoff = CUTOFFS[population]
        frames, failures = [], []
        for i, image in enumerate(images):
            try:
                frames.append((i, self.analyse_frame(image)))
            except Retake as exc:
                failures.append(exc)
        if not frames:
            raise max(failures, key=lambda e: sum(f.code == e.code for f in failures))
        values = np.array([self.estimate(f.features, population) for _, f in frames])
        hb = float(np.median(values))
        best_index, best = frames[int(np.abs(values - hb).argmin())]

        stats = self.report["model"]
        half = stats["interval_half_width"]
        margin = hb - cutoff
        if margin <= stats["likely_margin"]:
            assessment = "likely"
        elif margin >= stats["unlikely_margin"]:
            assessment = "unlikely"
        else:
            assessment = "uncertain"

        # Anything that undermines the estimate may still raise an alarm, but must not reassure.
        warnings = []
        if not best.light_checked:
            warnings.append("The white of the eye was missing or looked tinted, so the lighting may have changed the "
                            "colours. Retake it in daylight with some of the white in view.")
        if population not in VALIDATED:
            warnings.append("The model was trained only on non-pregnant adults. Treat this result as untested for this group.")
        if len(values) > 1 and np.ptp(values) > FRAME_DISAGREEMENT_G_DL:
            warnings.append("The frames disagreed with each other. Repeat the scan with steadier light.")
        if warnings and assessment == "unlikely":
            assessment = "uncertain"

        return {
            "hemoglobin_g_dL": round(hb, 1),
            "interval_g_dL": [round(max(hb - half, 3.0), 1), round(min(hb + half, 20.0), 1)],
            "interval_coverage": self.report["interval_coverage"],
            "assessment": assessment,
            "population": population,
            "population_label": label,
            "cutoff_g_dL": cutoff,
            "frames_used": len(frames),
            "frames_received": len(images),
            "frame_index": best_index,
            "outline": best.outline,
            "quality": {k: round(v, 3) for k, v in best.quality.items()},
            "warnings": warnings,
        }


def outline(mask: np.ndarray, points: int = 60) -> list[list[float]]:
    """Tissue contour in 0-1 image coordinates, so the UI can show what was measured."""
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    c = max(contours, key=cv2.contourArea)[:, 0, :]
    c = c[np.linspace(0, len(c) - 1, min(points, len(c))).astype(int)]
    h, w = mask.shape
    return [[round(float(x) / w, 4), round(float(y) / h, 4)] for x, y in c]
