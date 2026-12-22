"""HemaVision API: anaemia screening from photos of the inner lower eyelid."""

import os
from functools import lru_cache

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from hemavision.service import Retake, Screener
from hemavision.who import CUTOFFS, VALIDATED

MAX_FILES = 8
MAX_BYTES = 15 * 1024 * 1024
MAX_PIXELS = 50_000_000

app = FastAPI(title="HemaVision", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.environ.get("ALLOWED_ORIGINS", "http://localhost:3000").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


@lru_cache(maxsize=1)
def screener() -> Screener:
    return Screener()


def decode(contents: bytes) -> np.ndarray:
    if not contents:
        raise HTTPException(400, {"code": "empty", "message": "The upload was empty."})
    if len(contents) > MAX_BYTES:
        raise HTTPException(413, {"code": "too_large", "message": "Photos must be under 15 MB."})
    # IMREAD_COLOR applies the EXIF rotation that phones write.
    try:
        image = cv2.imdecode(np.frombuffer(contents, np.uint8), cv2.IMREAD_COLOR)
    except cv2.error:
        image = None
    if image is None or image.shape[0] * image.shape[1] > MAX_PIXELS:
        raise HTTPException(400, {"code": "unreadable", "message": "Could not read that image. Use a JPEG, PNG or WebP photo."})
    return image


@app.get("/")
def root():
    return {"service": "HemaVision", "analyze": "POST /analyze", "health": "GET /health", "model": "GET /model"}


@app.get("/health")
def health():
    screener()
    return {"ok": True}


@app.get("/model")
def model_card():
    """Validation results behind every estimate, and the supported populations."""
    populations = [
        {"id": k, "label": label, "cutoff_g_dL": cutoff, "validated": k in VALIDATED}
        for k, (label, cutoff) in CUTOFFS.items()
    ]
    return {"populations": populations, "validation": screener().report}


@app.post("/analyze")
async def analyze(file: list[UploadFile] = File(...), population: str = Form(...)):
    """Screen one photo, or several frames of the same eye (more frames, less noise)."""
    if population not in CUTOFFS:
        raise HTTPException(400, {"code": "bad_population", "message": f"population must be one of {sorted(CUTOFFS)}"})
    if len(file) > MAX_FILES:
        raise HTTPException(400, {"code": "too_many", "message": f"Send at most {MAX_FILES} photos."})
    images = [decode(await f.read(MAX_BYTES + 1)) for f in file]
    try:
        return await run_in_threadpool(screener().screen, images, population)
    except Retake as exc:
        raise HTTPException(422, {"code": exc.code, "message": exc.message}) from exc
