# Label Check: allergen & additive scanner

**ESADE PAIBS · Group 10**

An AI-assisted food-label scanner for parents of children with food allergies. Scan a barcode,
photograph the ingredient panel, or type the list. It checks the 14 EU allergens (including hidden
derivatives and "may contain" statements), cross-checks the physical label against Open Food Facts,
explains every additive and suggests alternatives that fit the family's profile.

> **Always verify the physical packaging label.** Automated scans can miss recipe changes or misread text.
> This is a student prototype, not a medical device.

## Quickstart

Requirements: Python 3.11+, Node 20+, and Tesseract with Spanish data for label photos
(`brew install tesseract tesseract-lang`, or `apt install tesseract-ocr tesseract-ocr-spa`).

```bash
git clone https://github.com/mireiaacss/paibs-off.git && cd paibs-off

# Backend (FastAPI on :8000)
python -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.app.main:app --reload --port 8000

# Frontend (Vite on :5173, proxies /api to :8000). In a second terminal:
cd frontend && npm install && npm run dev
```

Open http://localhost:5173 and tap **Turn on camera**; the browser then asks for permission. Browsers only allow the camera on `localhost` or `https://` pages, and on macOS the browser itself must be allowed in System Settings › Privacy & Security › Camera. To test on a phone on the same Wi-Fi,
run `HTTPS=1 npm run dev -- --host` and accept the self-signed certificate.

**Single-port mode:** `python -m backend.app.main build` (runs `npm ci` and `npm run build`), then
`uvicorn backend.app.main:app --port 8000` serves the app and the API together at http://localhost:8000.
The API is under `/api`; any other path serves `frontend/dist`, and unknown routes fall back to `index.html`.

### Deploy to Render (one Web Service)

The repo includes a `Dockerfile` and a `render.yaml` Blueprint. The image builds the frontend with
Node, installs Tesseract (English + Spanish), and runs uvicorn on Render's `$PORT`.

1. Push to GitHub, then in Render choose **New › Blueprint** and select the repo (or **New › Web Service** with runtime **Docker**).
2. Optional: set `OPENROUTER_API_KEY` in the service's environment to enable vision OCR and the LLM reasoner.
3. Health check: `/api/health`.

The free plan has no persistent disk, so the SQLite profiles reset to the seed family on every
redeploy or restart. Attach a Render disk and point `PAIBS_DB_PATH` at it to keep them.
The phone camera works on Render because the service is served over `https://`.

### Optional AI back-ends

Everything runs locally without API keys. Copy `.env.example` and set one of these to switch on the extra stages:

| Variable | Enables |
|---|---|
| `OPENROUTER_API_KEY` or `HF_TOKEN` | Vision-language OCR (Qwen2.5-VL) and the LLM allergen reasoner, through any OpenAI-compatible endpoint |
| `pip install -r backend/requirements-ml.txt` | Dense multilingual sentence-transformer embeddings for the resolver and the alternatives ranker |
| `PAIBS_OFFLINE=1` | Never call Open Food Facts (uses the SQLite cache and bundled snapshot) |

## Tests and benchmark

```bash
python -m pytest                  # 43 backend tests: barcode, blur gate, parser, benchmark, API
cd frontend && npm test           # barcode checksum unit tests
cd frontend && npm run build      # type-check + production build
python -m eval.runner             # 40-case benchmark, text path (< 1 s)
python -m eval.runner --ocr       # + rendered-photo → quality gate → Tesseract path (≈ 1 min)
```

Results are written to `eval/results/latest.json` and `eval/results/failure_log.jsonl`. They are also
shown in the app's **Benchmark** tab, which can re-run them.

### Results (40 cases, 20 ES / 20 EN, 69 expected allergens)

| Path | Recall | False-alarm rate | Right section | Exact cases |
|---|---|---|---|---|
| **Pipeline, typed text** | **100%** | **0%** | 100% | 100% |
| 30-keyword baseline, typed text | 71.0% | 19.7% (12 wrong alerts) | 46.4% | 37.5% |
| Pipeline, clean photo → OCR | 100% | 0% | 100% | 100% |
| Pipeline, poor photo → OCR, quality gate bypassed | 87.0% | 0% | 82.6% | 87.5% |

Targets: recall ≥ 95%, false-alarm rate ≤ 20% (false alarms ÷ alerts raised).

The baseline loses most on hidden derivatives (group B: 27% recall), rare allergens in complex dishes
(group F: 50%) and false friends (group E: 10 false alarms on coconut, buckwheat, cocoa butter and similar).

**Read these numbers with care:**
- The cases, the ontology and the thresholds were written by the same team, so this is an in-sample
  score. Treat it as a regression suite. Real-world recall still has to be measured on unseen phone
  photos of real packets.
- The photo path uses synthetic renders of the label text, not real photographs.
- The poor-photo tier is the most informative result. OCR on bad photos tends to **drop whole lines
  silently** (case A2 came back as just "azúcar, levadura"). The quality gate rejected all 40 poor
  photos and so covered all 5 cases with misses. The secondary "incomplete read" warning (no
  *Ingredients* heading found, or low OCR confidence) caught only 2 of them on its own.
- The 4 Open Food Facts mismatch cases use 3 synthetic "stale record" fixtures plus 1 real snapshot.
  The cross-check handles all 4 correctly.

## How it works

```text
barcode ─► Open Food Facts (live → SQLite cache → snapshot) ─► resolver(OFF text) + OFF tags ─┐
                                                                                              ├─► cross-check ─┐
photo ───► quality gate (OpenCV) ─► VLM or Tesseract OCR ─► resolver(label text) ─────────────┘                │
text ────────────────────────────────────────────────────► resolver(text) ─────────────────────────────────────┤
                                                                         profile match ◄───────────────────────┘
                                                                         + additives + NOVA + alternatives
```

**Resolver stages** (`backend/app/resolver.py`):

1. **Sections and language.** Trims the text to the ingredient statement, separates *Ingredients* from
   *may contain / puede contener trazas / made in a factory that…* clauses, and detects the language.
   Only EN and ES are supported; any other language gets a visible warning and an UNCERTAIN verdict.
2. **Ontology.** 430+ EN/ES terms (with partial FR/CA) for the 14 EU allergens and their derivatives
   (`data/ontology/allergens.json`), with per-allergen masking of 70 false friends.
3. **E-numbers.** Linked to allergens through the additive taxonomy (E220–E228 → sulphites,
   E1105 → egg, E966 → milk).
4. **OCR-tolerant matching.** Every unrecognised word is compared against the ontology and a
   1,000-word known-ingredient vocabulary. Candidates are retrieved with char n-gram TF-IDF and
   re-ranked with OCR-aware edit similarity (rn→m, l→i, 0→o…). This recovers "caselnato",
   "trlgo" and "sesarno"; such matches are always marked uncertain.
5. **Dense embeddings** (optional) and an **LLM reasoner** (optional, Pydantic schema). Any span the
   LLM returns that does not appear verbatim in the label text is discarded.
6. **"When in doubt, warn."** Ambiguous terms (aromas, lecitina, almidón, aceite vegetal), unknown
   E-numbers, unparsed words, incomplete OCR reads and missing ingredient lists become review flags.
   Under *Maximum caution* they raise the verdict to UNCERTAIN.

**Verdicts** are CONTAINS (vermilion), MAY CONTAIN / UNCERTAIN (amber) and NO DETECTED TRIGGERS
(sage, always shown with a disclaimer). The UI never uses the word "safe", and a test enforces this
on API output.

## Real vs. not yet verified

| Real and tested | Implemented, not verified end to end here |
|---|---|
| Barcode checksum validation (EAN-13/8, UPC-A/E) and live OFF lookup with SQLite cache | Live camera barcode reading on a physical phone (zxing decoding is tested on a live video feed of a real EAN-13 in Chromium, not yet on a phone) |
| OpenCV blur, contrast, exposure, glare and resolution gate | VLM OCR and LLM reasoner against a real API (no key was available; covered by mocked tests) |
| Tesseract OCR with pre-processing; label vs OFF cross-check | Dense sentence-transformer embeddings (optional install) |
| Resolver stages 1–4 and 6; profile matching with custom exclusions | |
| SQLite family profiles (CRUD + offline localStorage sync) | |
| 705-entry E-number taxonomy (OFF taxonomy + curated EU allergen and labelling notes) | |
| Live OFF alternatives: allergen re-check of every candidate, similarity + NOVA + Nutri-Score ranking | |
| 40-case benchmark with per-step failure log | |

Alternatives depend on Open Food Facts coverage. For niche categories with several restrictions,
few or no candidates may pass the re-check, and the app says so rather than padding the list.

## Project structure

```text
backend/app/           FastAPI app and pipeline
  main.py              REST API (also serves frontend/dist in production)
  pipeline.py          orchestrator: barcode / photo / text → full result
  resolver.py          multi-stage allergen resolver
  sections.py, language.py, text.py, ontology.py, embeddings.py, llm.py, schemas.py
  photo_quality.py     OpenCV quality gate
  ocr.py               VLM → Tesseract → EasyOCR, plus the incomplete-read guard
  barcode.py, off_client.py, crosscheck.py
  additives.py, nova.py, alternatives.py, matcher.py, db.py
backend/tests/         pytest suite
frontend/src/          React + Vite + Tailwind (views: Scan, Family, Benchmark)
eval/                  cases.json (40), baseline.py (30 words), render.py, runner.py, results/
data/ontology/         allergen ontology + known-ingredient vocabulary
data/additives/        e_numbers.json (built) + curated_notes.json
data/off_cache/        snapshot of real OFF records for offline demos
scripts/build_additives.py   rebuilds the additive taxonomy from Open Food Facts
```

Data: [Open Food Facts](https://world.openfoodfacts.org) (ODbL). Allergen list: Regulation (EU) No 1169/2011, Annex II.
