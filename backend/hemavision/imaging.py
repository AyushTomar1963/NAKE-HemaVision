"""Pixels -> features. Shared by training and serving so the two cannot drift apart.

All images are BGR uint8 (OpenCV order).
"""

from __future__ import annotations

import cv2
import numpy as np

MAX_SIDE = 1024
SEG_W, SEG_H = 192, 144
PERCENTILES = (10, 50, 90)
FEATURE_NAMES = [
    f"{channel}_{stat}"
    for channel in ("L", "a", "b")
    for stat in ("p10", "p50", "p90", "sd")
]
MIN_TISSUE_PIXELS = 1500
MIN_SCLERA_PIXELS = 400


def limit_size(image: np.ndarray, max_side: int = MAX_SIDE) -> np.ndarray:
    scale = max_side / max(image.shape[:2])
    if scale >= 1:
        return image
    return cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)


def letterbox(image: np.ndarray, interpolation: int = cv2.INTER_AREA):
    """Fit into the segmenter's input. Returns (canvas, (x, y, w, h) of the content)."""
    h, w = image.shape[:2]
    scale = min(SEG_W / w, SEG_H / h)
    nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    x, y = (SEG_W - nw) // 2, (SEG_H - nh) // 2
    canvas = np.zeros((SEG_H, SEG_W) + image.shape[2:], image.dtype)
    canvas[y : y + nh, x : x + nw] = cv2.resize(image, (nw, nh), interpolation=interpolation)
    return canvas, (x, y, nw, nh)


def largest_component(mask: np.ndarray) -> np.ndarray:
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    if count < 2:
        return np.zeros(mask.shape, np.uint8)
    return (labels == 1 + stats[1:, cv2.CC_STAT_AREA].argmax()).astype(np.uint8)


def srgb_to_linear(rgb01: np.ndarray) -> np.ndarray:
    return np.where(rgb01 <= 0.04045, rgb01 / 12.92, ((rgb01 + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(linear: np.ndarray) -> np.ndarray:
    linear = np.clip(linear, 0, 1)
    return np.where(linear <= 0.0031308, 12.92 * linear, 1.055 * linear ** (1 / 2.4) - 0.055)


def tissue_pixels(image: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Linear-RGB conjunctiva pixels, excluding edges, glare and deep shadow."""
    inner = cv2.erode(mask.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    usable = inner & (image.max(axis=2) < 245) & (image.min(axis=2) > 8)
    return srgb_to_linear(image[usable][:, ::-1] / 255.0)


def neutral_sclera(image: np.ndarray, mask: np.ndarray) -> bool:
    """Is there a patch of eye white above the conjunctiva that really looks white?

    False means the sclera is out of frame or the light is tinted. Either way the
    colour of the conjunctiva cannot be trusted enough to reassure anyone.
    """
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return False
    height = ys.max() - ys.min() + 1
    x0, x1 = xs.min(), xs.max() + 1
    y0, y1 = max(0, ys.min() - 2 * height), ys.max() + 1
    region = image[y0:y1, x0:x1]
    tissue = cv2.dilate(mask[y0:y1, x0:x1].astype(np.uint8), np.ones((9, 9), np.uint8))
    # Only look above the lid: below it lies skin.
    above = (np.cumsum(tissue, axis=0) == 0) & tissue.any(axis=0)[None, :]
    peak, low = region.max(axis=2).astype(int), region.min(axis=2).astype(int)
    candidates = above & (peak < 250) & (peak > 90)
    if candidates.sum() < MIN_SCLERA_PIXELS:
        return False
    bright = peak >= np.percentile(peak[candidates], 60)
    white = candidates & bright & ((peak - low) < 0.2 * peak)
    # Require a real area: pale conjunctiva and glare otherwise pass for sclera.
    return bool(white.sum() >= max(MIN_SCLERA_PIXELS, 0.08 * mask.sum()))


def colour_features(linear_rgb: np.ndarray) -> np.ndarray:
    """Spread of CIELAB L*, a*, b* over the tissue."""
    srgb = linear_to_srgb(linear_rgb).astype(np.float32)
    lab = cv2.cvtColor(srgb[None], cv2.COLOR_RGB2LAB)[0]
    out = []
    for channel in lab.T:
        out += [*np.percentile(channel, PERCENTILES), channel.std()]
    return np.array(out, dtype=np.float64)


def quality(image: np.ndarray, mask: np.ndarray) -> dict[str, float]:
    ys, xs = np.nonzero(mask)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    crop, m = image[y0:y1, x0:x1], mask[y0:y1, x0:x1] > 0
    grey = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    # Sharpness at a fixed tissue width, so it does not depend on camera resolution.
    scale = 400 / max(1, x1 - x0)
    small = cv2.resize(grey, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    small_mask = cv2.resize(m.astype(np.uint8), small.shape[::-1], interpolation=cv2.INTER_NEAREST)
    inner = cv2.erode(small_mask, np.ones((9, 9), np.uint8)) > 0
    lap = cv2.Laplacian(small.astype(np.float32), cv2.CV_32F)
    return {
        "tissue_pixels": int(m.sum()),
        "tissue_fraction": float(mask.astype(bool).mean()),
        "sharpness": float(lap[inner].std()) if inner.sum() > 50 else 0.0,
        "glare_fraction": float((crop.max(axis=2)[m] >= 250).mean()),
        "dark_fraction": float((grey[m] < 40).mean()),
    }
