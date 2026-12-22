# HemaVision

HemaVision looks for signs of anaemia in a photo of the inner lower eyelid (the palpebral conjunctiva). It finds the tissue, measures its colour, and answers **likely**, **can't tell** or **no sign**, with a rough haemoglobin (Hb) range.

**This is a research prototype, not a medical device. It can miss severe anaemia. Only a blood test can diagnose or rule out anaemia.**

## How well it works

Measured on the public Eyes-defy-anemia dataset: 207 patients with a lab Hb, from one hospital in India and one in Italy. No patient was scored by a model that had trained on them. The numbers are in [`report.json`](backend/hemavision/artifacts/report.json) and are served at `GET /model`.

| Test | Mean error (g/dL) | Error if you always guess the median | AUC for anaemia |
| --- | --- | --- | --- |
| New patients, hospitals seen in training | 1.21 | 1.98 | 0.89 |
| Trained on Italy, tested on India | 1.89 | 1.70 | 0.61 |
| Trained on India, tested on Italy | 2.39 | 1.55 | 0.80 |

**The last two rows are the best guide to a new phone in a new place.** There, the Hb number is worse than a constant guess, so the app shows a wide range (±3.84 g/dL) and a three-way answer instead of a precise figure.

| Answer given | Likely | Can't tell | No sign |
| --- | --- | --- | --- |
| Anaemic, hospitals seen in training (88) | 56 | 29 | 3 |
| Not anaemic, hospitals seen in training (119) | 12 | 47 | 60 |
| Anaemic, unseen hospital (89) | 26 | 58 | 5 |
| Not anaemic, unseen hospital (120) | 44 | 70 | 6 |

The answer thresholds were chosen on these same predictions, so expect somewhat worse results on new data.

Known gaps:

- Only 3 patients had Hb below 8 g/dL, so detection of severe anaemia is essentially untested. One patient with a lab Hb of 7.0 is estimated at about 12 ("can't tell"), even though the model trained on that photo.
- There were no children or pregnant patients in training. The app applies their WHO cutoffs but never tells them "no sign".
- The dataset photos are close-ups. Ordinary handheld phone photos of a whole eye or face have not been tested.
- Upside-down photos are not always refused.

### What the previous version did

The first version used `Hb = 0.085·a* + 0.04·EI + 1.2` and ran a ConvNeXt network whose output was discarded. Tested on 176 patients from the same dataset, its mean error was 4.13 g/dL and it called every anaemic patient normal. It also returned 12.08 g/dL, "Normemic", for a plain black image. The paper cited for the formula does not contain it.

## How it works

```
camera view → /check → live hints ("too dark", "show the white of the eye")
camera (5 frames, taken automatically when the view is good) or upload → /analyze
  1. Find the conjunctiva    small U-Net (ONNX), zooming in if the lid is small
  2. Refuse bad photos       no lid, blur, dark, glare, colours unlike the training photos
  3. Measure colour          CIELAB percentiles and spread over the tissue
  4. Estimate Hb             extra-trees on colour and sex, trained with simulated lighting changes
  5. Answer                  median over frames, compared with the WHO 2024 cutoff for the person
```

On held-out patients the outline overlaps the hand-drawn one with a Dice score of 0.90–0.92.

The app never answers "no sign" if the white of the eye is missing or tinted, if the frames disagree, or if the person belongs to an untested group.

### The website

| Page | What it is for |
| --- | --- |
| `/` | What the scan does and how to take a good photo |
| `/scan` | Three steps: who is being scanned, the photo, the result and what to do next |
| `/accuracy` | How often it is right and wrong, read live from the backend's validation report |

The browser only talks to Next.js (`/api/check`, `/api/analyze`), which passes requests on to the Python service.

## Run it

Backend (Python 3.10+):

```bash
cd backend
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --port 8000
```

Frontend (Node 22+):

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:3000>. Browsers only allow the camera on `localhost` or over HTTPS, so opening the page from a phone needs HTTPS.

| Variable | Used by | Default |
| --- | --- | --- |
| `BACKEND_URL` | frontend | `http://127.0.0.1:8000` |
| `ALLOWED_ORIGINS` | backend | `http://localhost:3000` |

### API

`POST /analyze` takes multipart form data: `file` (1–8 images of the same eye) and `population`, which is one of `woman`, `man`, `pregnant_t1`, `pregnant_t2`, `pregnant_t3`, `child_6_23m`, `child_24_59m`, `child_5_11y` or `child_12_14y`.

`POST /check` takes one image as `file` and returns `{"ready", "code", "hint"}` for live camera guidance. It never returns an estimate.

`GET /model` returns the validation report and cutoffs. Interactive API docs are at `/docs`.

Errors look like `{"detail": {"code", "message"}}`. Status 422 means the photo should be retaken.

### Tests

```bash
cd backend
pip install -r requirements-dev.txt
pytest
```

## Retrain

`DATA` is the folder that holds the dataset, laid out as described at the top of [`training/data.py`](training/data.py). The patient images are not in this repository.

```bash
cd training
pip install -r requirements.txt
for split in all india italy fold0 fold1 fold2 fold3 fold4; do
  python train_segmenter.py --data DATA --out OUT --split $split
done
python train_hb.py --data DATA --masks OUT --artifacts ../backend/hemavision/artifacts
```

`train_hb.py` rewrites the model and `report.json`. Copy the segmenter trained on `all` to `backend/hemavision/artifacts/segmenter.onnx`.

## What the research says

- The strongest large study found is a [2026 preprint from SEWA Rural and Google Health](https://doi.org/10.64898/2026.10.22.26366247) with 5,176 patients: mean error 1.12 g/dL, and 70% sensitivity and 70% specificity for any anaemia. It used age, sex, pregnancy and a white-paper colour reference.
- Phone methods weaken outside their development setting. In one [validation of a non-invasive app](https://pmc.ncbi.nlm.nih.gov/articles/PMC11280006/), sensitivity ranged from 24% to 76% between groups.
- A [phone study of the conjunctiva](https://pmc.ncbi.nlm.nih.gov/articles/PMC8279386/) reached 72.6% accuracy in validation, but only 9.3% sensitivity below 7 g/dL. Flash made it worse.
- Different cameras need [different cutoffs](https://pmc.ncbi.nlm.nih.gov/articles/PMC4829242/).

**More varied data would help most.** The SEWA dataset (`sewa-rural-care/anemia-survey-dataset` on Hugging Face) is far larger. It needs an approved application and is licensed for non-commercial use only (CC BY-NC 4.0). After that, the next steps are a white reference card in the frame and a trial with paired blood tests on the phones you plan to use.

## Credits

- Training data: *Eyes-defy-anemia*, IEEE DataPort, [doi:10.21227/t5s2-4j73](https://doi.org/10.21227/t5s2-4j73), CC BY 4.0. The models here are derived from it.
- Anaemia cutoffs: [WHO guideline, 2024](https://www.ncbi.nlm.nih.gov/books/NBK602183/).
