"""Response shapes, so that /docs describes the API and the frontend can rely on it."""

from typing import Literal

from pydantic import BaseModel


class CheckResult(BaseModel):
    ready: bool
    code: str
    hint: str


class ScreenResult(BaseModel):
    hemoglobin_g_dL: float
    interval_g_dL: tuple[float, float]
    interval_coverage: float
    assessment: Literal["likely", "uncertain", "unlikely"]
    population: str
    population_label: str
    cutoff_g_dL: float
    frames_used: int
    frames_received: int
    frame_index: int
    outline: list[tuple[float, float]]
    quality: dict[str, float]
    warnings: list[str]
