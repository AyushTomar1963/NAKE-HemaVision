import json
import re
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

import main  # noqa: E402
from hemavision import imaging, service  # noqa: E402
from hemavision.who import CUTOFFS  # noqa: E402

client = TestClient(main.app)


def png(image):
    return cv2.imencode(".png", image)[1].tobytes()


def post(*images, population="woman"):
    files = [("file", (f"{i}.png", im, "image/png")) for i, im in enumerate(images)]
    return client.post("/analyze", files=files, data={"population": population})


def eye(seed=0):
    """Sclera above a crescent of conjunctiva above skin. Returns image, tissue mask."""
    rng = np.random.default_rng(seed)
    image = np.full((300, 400, 3), (205, 215, 225), np.float64)
    image[190:] = (120, 150, 190)
    mask = np.zeros((300, 400), np.uint8)
    cv2.ellipse(mask, (200, 120), (170, 100), 0, 20, 160, 1, 45)
    image[mask > 0] = (95, 85, 185)
    image += cv2.GaussianBlur(rng.normal(0, 30, image.shape), (0, 0), 2)
    return np.clip(image, 9, 240), mask


# --- refusing photos that hold no information -------------------------------

@pytest.mark.parametrize("bgr", [(0, 0, 0), (128, 128, 128), (255, 255, 255), (255, 0, 0), (0, 0, 255), (90, 90, 190)])
def test_flat_colours_get_no_estimate(bgr):
    # v1 reported 12.08 g/dL, "Normemic", for black, grey and white frames.
    r = post(png(np.full((480, 640, 3), bgr, np.uint8)))
    assert r.status_code == 422
    assert "hemoglobin" not in r.text


def test_noise_and_drawn_eyelid_get_no_estimate():
    noise = np.random.default_rng(0).integers(0, 255, (480, 640, 3), np.uint8)
    assert post(png(noise)).status_code == 422
    drawn = (BACKEND / "test_conjunctiva.jpg").read_bytes()
    assert post(drawn).status_code == 422


# --- request handling -------------------------------------------------------

def test_bad_requests():
    ok = png(np.zeros((50, 50, 3), np.uint8))
    assert post(b"not an image").json()["detail"]["code"] == "unreadable"
    assert post(b"").json()["detail"]["code"] == "empty"
    assert post(ok, population="cat").json()["detail"]["code"] == "bad_population"
    assert post(*[ok] * 9).json()["detail"]["code"] == "too_many"


def test_health_and_model_card():
    assert client.get("/health").json() == {"ok": True}
    card = client.get("/model").json()
    assert {p["id"] for p in card["populations"]} == set(CUTOFFS)
    assert card["validation"]["patients"] > 200


# --- live camera guidance ---------------------------------------------------

def test_check_gives_a_hint_and_never_an_estimate():
    r = client.post("/check", files={"file": ("f.png", png(np.zeros((480, 640, 3), np.uint8)), "image/png")})
    assert r.status_code == 200
    assert r.json() == {"ready": False, "code": "too_dark", "hint": service.HINTS["too_dark"]}
    bright = client.post("/check", files={"file": ("f.png", png(np.full((480, 640, 3), 180, np.uint8)), "image/png")})
    assert bright.json()["code"] == "no_conjunctiva"
    # Bright drawing on a dark background: the light is fine, there is just no eyelid.
    sample = client.post("/check", files={"file": (BACKEND / "test_conjunctiva.jpg").open("rb")})
    assert sample.json()["code"] == "no_conjunctiva"
    assert client.post("/check", files={"file": ("f.png", b"junk", "image/png")}).status_code == 400


def test_check_wants_neutral_white_before_it_says_ready(screener):
    assert screener.check((14.0, True))["ready"]
    assert screener.check((14.0, False))["code"] == "no_white"


def test_every_refusal_has_a_live_hint():
    codes = set(re.findall(r'Retake\("(\w+)"', Path(service.__file__).read_text()))
    assert codes and codes <= set(service.HINTS)


# --- colour handling --------------------------------------------------------

def test_neutral_sclera_is_found_only_under_neutral_light():
    image, mask = eye()
    assert imaging.neutral_sclera(image.astype(np.uint8), mask)
    assert imaging.neutral_sclera((image * 0.8).astype(np.uint8), mask)
    assert not imaging.neutral_sclera((image * (0.6, 0.85, 1.0)).astype(np.uint8), mask)


def test_skin_below_the_lid_is_not_used_as_white():
    image, mask = eye()
    image[:190][mask[:190] == 0] = (30, 30, 30)  # no sclera in view
    image[190:][mask[190:] == 0] = (215, 220, 225)  # pale skin below
    assert not imaging.neutral_sclera(image.astype(np.uint8), mask)


# --- decision logic ---------------------------------------------------------

@pytest.fixture
def screener():
    s = object.__new__(service.Screener)
    s.report = {"interval_coverage": 0.9,
                "model": {"interval_half_width": 3.0, "likely_margin": -0.5, "unlikely_margin": 1.5}}

    def frame(spec):
        if isinstance(spec, str):
            raise service.Retake(spec, spec)
        hb, light_checked = spec if isinstance(spec, tuple) else (spec, True)
        return service.Frame(hb, light_checked, {}, [[0, 0], [1, 0], [1, 1]])

    s.analyse_frame = frame
    s.estimate = lambda features, population: features  # frames are given as plain Hb values
    return s


def test_bands_follow_the_population_cutoff(screener):
    assert screener.screen([11.0], "woman")["assessment"] == "likely"
    assert screener.screen([13.0], "woman")["assessment"] == "uncertain"
    assert screener.screen([14.0], "woman")["assessment"] == "unlikely"
    assert screener.screen([14.0], "man")["assessment"] == "uncertain"


def test_never_reassures_untested_groups(screener):
    out = screener.screen([16.0], "child_6_23m")
    assert out["assessment"] == "uncertain" and out["warnings"]


def test_unchecked_light_can_alarm_but_not_reassure(screener):
    assert screener.screen([(16.0, False)], "woman")["assessment"] == "uncertain"
    assert screener.screen([(10.0, False)], "woman")["assessment"] == "likely"


def test_median_of_frames_and_unusable_frames_are_skipped(screener):
    out = screener.screen(["blurred", 14.0, 14.4, 14.2], "woman")
    assert out["hemoglobin_g_dL"] == 14.2
    assert (out["frames_used"], out["frames_received"], out["frame_index"]) == (3, 4, 3)


def test_disagreeing_frames_do_not_reassure(screener):
    out = screener.screen([13.6, 15.9], "woman")
    assert out["assessment"] == "uncertain"


def test_most_common_problem_is_reported(screener):
    with pytest.raises(service.Retake) as e:
        screener.screen(["blurred", "too_dark", "blurred"], "woman")
    assert e.value.code == "blurred"


def test_sex_is_a_model_input_and_children_get_the_average():
    s = main.screener()
    x = s.known_colours.mean
    man, woman, child = (s.estimate(x, p) for p in ("man", "woman", "child_5_11y"))
    assert man > woman
    assert child == pytest.approx((man + woman) / 2)
    assert s.estimate(x, "pregnant_t2") == woman


def test_paler_tissue_gives_a_lower_estimate():
    s = main.screener()
    pale, red = s.known_colours.mean.copy(), s.known_colours.mean.copy()
    pale[4:7] -= 7  # a* percentiles
    red[4:7] += 7
    assert s.estimate(pale, "woman") < s.estimate(red, "woman")


def test_report_is_consistent():
    model = json.loads((service.ARTIFACTS / "report.json").read_text())["model"]
    assert model["likely_margin"] <= model["unlikely_margin"]
    assert model["interval_half_width"] > 0
