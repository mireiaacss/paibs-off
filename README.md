# Ojo: allergens on the label, for the whole family

**ESADE PAIBS · Group 10**

Ojo is a Spanish-first web app (es-ES by default, also in English) for parents of children with food
allergies. It reads a barcode, a photo of the ingredient panel or typed text and tells you which of
**your family's** allergens appear in the product. It covers the 14 EU allergens, including hidden
derivatives, "puede contener" statements and words it can't read with confidence. When in doubt, it
warns. Everything is free and runs locally, with no paid APIs and no keys.

> **Revisa siempre la etiqueta del envase.** A banner on every screen says so, and it can't be closed.
> Recipes change and readings can fail. Ojo can only add warnings, never clear a product: it never
> says "safe", "seguro" or "apto". This is a student prototype, not a medical device.

![Inicio](docs/figures/screens/01-inicio-phone.png)

## What it does

| # | Feature | Screenshot |
|---|---|---|
| | **Escanear.** Barcode (Open Food Facts), label photo (OpenCV quality gate → Tesseract OCR) or typed text. The result reveals one verdict per family member: *Contiene* (tomate), *Puede contener* / *Revisar* (azafrán), or *No vemos sus alérgenos* (oliva, always with the reminder). Flagged words are highlighted on the photo, each finding has a plain ES/EN explanation, and the screen shows how fresh the record is, category priors, trace-risk hints and alternatives. | [03-resultado-contiene](docs/figures/screens/03-resultado-contiene-phone.png), [03-resultado-puede](docs/figures/screens/03-resultado-puede-phone.png), [03-resultado-revisar](docs/figures/screens/03-resultado-revisar-phone.png), [03-resultado-sin](docs/figures/screens/03-resultado-sin-phone.png) |
| 1 | Spanish-first app «Ojo», Mercado design, light and dark | [04-inicio-oscuro](docs/figures/screens/04-inicio-oscuro-phone.png) |
| 2 | **Historial**: filters by person, verdict and date; search; swipe to delete with undo; rescan | [05-historial](docs/figures/screens/05-historial-phone.png) |
| 3 | **Mi despensa**: saved products grouped by verdict per person; "comprobar todo otra vez" | [06-despensa](docs/figures/screens/06-despensa-phone.png) |
| 4 | **Cesta**: continuous scanning in the shop, a verdict per child, sound and vibration on *Contiene*, share the list | [07-cesta](docs/figures/screens/07-cesta-phone.png) |
| 5 | **Comparar**: two products side by side (allergens per person, additives, Nutri-Score, NOVA, sugar, salt) | [08-comparar-vista](docs/figures/screens/08-comparar-vista-phone.png) |
| 6 | **Alertas AESAN**: Spain's official allergen alerts, matched on the device against what you scanned | [10-alertas](docs/figures/screens/10-alertas-phone.png) |
| 7 | **Explorar**: browse 11,691 Open Food Facts Spain products offline by category or name, hiding what has your family's allergens | [11-explorar-galletas](docs/figures/screens/11-explorar-galletas-phone.png) |
| 8 | **Changed-record alerts**: when the Open Food Facts record of a product you scanned changes ("puede que la receta haya cambiado") | [10-resultado-alerta](docs/figures/screens/10-resultado-alerta-phone.png) |
| | **Familia**: people, allergens with severity, other things to avoid, contacts, caregiver notes | [09-familia](docs/figures/screens/09-familia-phone.png) |
| 9 | **Tarjeta para restaurantes** in ES, EN, FR, IT, DE, PT and CA, with QR, share and print | [12-tarjeta](docs/figures/screens/12-tarjeta-phone.png), [12-tarjeta-qr](docs/figures/screens/12-tarjeta-qr-phone.png) |
| 10 | **Modo viaje**: the resolver reads FR/IT/DE/PT labels; the card lists the words to look for on labels in that language | [12-tarjeta-full](docs/figures/screens/12-tarjeta-full-phone.png) |
| 11 | **Comprobar receta o carta**: paste a menu or a recipe; each dish is checked, plus a hand-written list of typical Spanish dishes ("suele llevar huevo: pregunta") | [13-receta-carta-vista](docs/figures/screens/13-receta-carta-vista-phone.png) |
| 12 | **Perfil para cuidadores**: a read-only link or QR for grandparents and school staff, with a big "Llamar al 112" button. It contains only what the parent wrote; the data travels inside the link, never through a server | [14-cuidador-compartir](docs/figures/screens/14-cuidador-compartir-phone.png), [14-cuidador-vista](docs/figures/screens/14-cuidador-vista-phone.png) |
| 13 | **Leer en voz alta**: results and the restaurant card read aloud with the phone's own voices, in the card's language | [16-ajustes](docs/figures/screens/16-ajustes-phone.png) |
| 14 | **Modo lupa**: larger type and stronger contrast across the whole app | [16-lupa](docs/figures/screens/16-lupa-phone.png) |
| 15 | **Bienvenida**: four skippable steps (who you are, first person, lupa and voice), or load an example family | [15-bienvenida](docs/figures/screens/15-bienvenida-phone.png), [15-bienvenida-persona](docs/figures/screens/15-bienvenida-persona-phone.png), [15-bienvenida-listo](docs/figures/screens/15-bienvenida-listo-phone.png) |
| 16 | **PWA**: installable and works offline (family, history, pantry, card, alerts and Explorar); scanning needs a connection, and the app says so | [17-sin-conexion](docs/figures/screens/17-sin-conexion-phone.png) |
| | **Cómo lo medimos**: the benchmark inside the app, per language, against a keyword baseline | [16-benchmark](docs/figures/screens/16-benchmark-phone.png) |

All 63 screenshots (phone and desktop) are in [`docs/figures/screens/`](docs/figures/screens/). Regenerate
them with `node scripts/screenshots.mjs`. It starts its own offline backend and loads the example family
(`?demo=1`).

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

Open http://localhost:5173. The welcome screen offers **Ver con una familia de ejemplo**, or open
http://localhost:5173/?demo=1 directly. The camera only works on `localhost` or `https://`. To test on a
phone on the same Wi-Fi, run `HTTPS=1 npm run dev -- --host` and accept the self-signed certificate.

**Single-port mode (and the PWA):** `python -m backend.app.main build` runs `npm ci` and `npm run build`.
Then `uvicorn backend.app.main:app --port 8000` serves the app, the service worker and the API together
at http://localhost:8000. The service worker is only registered in production builds.

**Deploy to Render:** the repo includes a `Dockerfile` and a `render.yaml` Blueprint (New › Blueprint,
health check `/api/health`). The image builds the frontend and installs Tesseract (eng + spa). Family
data lives on the phone (localStorage), so nothing is lost when the free instance restarts.

`PAIBS_OFFLINE=1` never calls Open Food Facts or AESAN. It uses the SQLite cache, the shipped OFF Spain
index and the saved AESAN snapshot instead.

## Tests and benchmark

```bash
python -m pytest                  # 119 backend tests
cd frontend && npm test           # 20 frontend tests (incl. the i18n and "never say apto/seguro" checks)
cd frontend && npm run build      # type-check + production build + sw.js
python -m eval.runner --ocr       # 40-case benchmark + rendered-photo OCR path + Modo viaje (≈ 1 min)
python scripts/smoke_test.py      # 14 end-to-end checks, offline
node scripts/pwa_check.mjs        # 11 offline checks with the network cut
```

CI (`.github/workflows/`) runs pytest, the frontend tests and build, the benchmark and the smoke test.

### Results

**40 hand-written cases** (20 ES / 20 EN, 69 expected allergens), from `eval/results/latest.json`:

| Path | Recall | False-alarm rate | Right section | Exact cases |
|---|---|---|---|---|
| **Ojo, typed text** | **100%** | **0%** | 100% | 100% |
| 30-keyword baseline, typed text | 71.0% | 19.7% | 46.4% | 37.5% |
| Ojo, clean rendered photo → OCR | 100% | 0% | 100% | 100% |
| Ojo, poor rendered photo → OCR, quality gate bypassed | 100% | 0% | 95.7% | 97.5% |

**Modo viaje: 34 real Open Food Facts labels** (hand-labelled, kept out of the 40-case headline):

| Language | Labels | Ojo recall | Baseline recall | Ojo false alarms |
|---|---|---|---|---|
| French | 8 | 100% | 16.7% | 0% |
| Italian | 8 | 100% | 11.1% | 0% |
| German | 9 | 100% | 22.7% | 0% |
| Portuguese | 9 | 100% | 64.3% | 0% |

Before the new terms were added: IT 11%, DE 27%, PT 86%.

**300-product weak-label holdout** (frozen OFF Spain products, scored against OFF's own allergen tags,
`eval/results/weak_labels.json`). For "contains", Ojo scores precision 90.7% / recall 87.6%; the keyword
baseline scores 70.2% / 75.6%. OFF tags are themselves incomplete, so this is a noisy reference, not
ground truth.

**PWA (feature 16):** Lighthouse 12.8.2 (mobile, local production build) scores Performance 96,
Accessibility 100, Best Practices 100 and SEO 100 (FCP 2.0 s, LCP 2.4 s, CLS 0). The first run scored
71 / 96 / 100 / 100; gzip and one contrast fix closed the gap. Full report:
[`docs/lighthouse/ojo-mobile.report.html`](docs/lighthouse/ojo-mobile.report.html). The offline check passes
11/11 ([`docs/pwa_offline_check.json`](docs/pwa_offline_check.json)).

**Read these numbers with care:**
- The 40 cases, the ontology and the thresholds were written by the same team, so 100% is an in-sample
  score. Treat it as a regression suite. The travel cases are real labels, but the expected allergens
  were labelled by us (first pass by the AI assistant) after the terms were written.
- The team tested the camera on a physical smartphone. The OCR benchmark uses synthetic label images.
  The real-photo benchmark (`eval/real_photos/`) currently includes **0 photos**.
- The chatbot comparison (`eval/chatbot_manual/`) has 15 prompts and an empty answers sheet for the team
  to fill in by hand in the free web apps. No chatbot numbers are reported.

## How it works

```text
barcode ─► Open Food Facts (live → SQLite cache → shipped snapshot) ─► resolver(OFF text) + OFF tags ─┐
                                                                                                      ├─► cross-check ─┐
photo ───► quality gate (OpenCV) ─► Tesseract OCR (perspective, deskew, 3 variants) ─► resolver ──────┘                │
text / menu / recipe ─────────────────────────────────────────────────────────────► resolver ─────────────────────────┤
                                                        per-person match on the device (profiles never stored) ◄──────┘
```

The **resolver** (`backend/app/resolver.py`):
1. Splits *Ingredientes* from *puede contener / may contain / peut contenir / può contenere / kann Spuren
   … enthalten / pode conter* (26 trigger patterns).
2. Matches an ontology of 594 terms and 23 compound rules (ES/EN, plus FR/IT/DE/PT/CA), masking 116
   false friends such as leche de coco, Kakaobutter and trigo sarraceno.
3. Links E-numbers to allergens.
4. Uses OCR-tolerant fuzzy matching against the ontology and a 1,000-word food vocabulary. These matches
   are always marked uncertain.
5. Turns ambiguous terms, unknown words and incomplete reads into review flags ("when in doubt, warn").

Labels in languages other than ES/EN still show a "not fully supported" warning.

The **optional models** can only add warnings. Trace-risk hints come from a logistic regression trained
offline on OFF Spain and shipped as numpy arrays. Category priors also come from OFF Spain. Neither
changes the verdict. The optional LLM stage is off and has not been evaluated.

**Privacy:** family, history, pantry and basket live in the phone's localStorage. A scan sends the
active profiles with the request, and the server doesn't keep them. Photos are read in memory and
never written to disk. The caregiver profile travels inside the link's `#fragment`, which browsers
don't send to servers.

## Real vs. faked

| Real and tested | Stubbed, sample or unverified |
|---|---|
| Live Open Food Facts barcode lookup with a SQLite cache and offline snapshot. The team also tested camera scanning on a physical smartphone and with a video feed in Chromium. | Scanning reliability across different phones and lighting conditions has not been measured. |
| OpenCV quality gate and Tesseract OCR, tested on rendered labels | Allergen recall on photos of real packaging remains unmeasured. |
| Resolver, 40-case benchmark, 300-product weak-label holdout, 34 real travel labels | Travel and weak-label expected allergens were labelled by us / OFF; not independently checked |
| OFF Spain index of 11,691 real products (pinned dump `b161ae47`), Explorar and alternatives | Trimmed index: top products per category only, not all of OFF Spain |
| AESAN alerts scraped from the public list; a saved snapshot of 18 real alerts (20 Dec) is used offline and labelled as a copy | The demo's alert match (Delicias de Galleta María) is a real alert on a real product pinned into the example family |
| Changed-record alerts from real OFF edit history | "Puede que la receta haya cambiado": an OFF edit is not proof the recipe changed |
| Restaurant card in 7 languages, generated on the device | **Card translations were written by us (the team and the AI assistant), not by native speakers or professional translators** |
| Typical-dish list for menus (36 dish groups) | **Hand-written from common Spanish recipes**, not from a dataset. It only adds "pregunta" warnings |
| Read-aloud with the phone's built-in voices | Voice quality varies by device. No separate on-device voice test is documented. |
| PWA: manifest, service worker, offline check 11/11, Lighthouse measured | Lighthouse measured on a local build, not on the Render deployment |
| Example family (Lucía, Mateo, "Elena"), built from real pipeline output on real products | **Names and phone numbers (600 000 000) are placeholders**; nobody real |
| | Chatbot comparison: prompts only, **answers empty** for the team |
| | Optional VLM OCR and LLM reasoner: code kept, **off, not evaluated** |

## Project structure

```text
backend/app/       FastAPI: pipeline, resolver, OCR, OFF client, AESAN, explore, menu, alternatives, priors, trace model
backend/tests/     pytest (119)
frontend/src/      React 19 + Tailwind 4; views/ (Inicio, Escanear, Resultado, Historial, Despensa, Cesta,
                   Comparar, Familia, Alertas, Explorar, Tarjeta, Receta, Cuidador, Ajustes, Onboarding, Benchmark)
frontend/pwa/      service-worker template (the build fills in the precache list)
eval/              cases.json (40), cases_travel.json (34), weak_labels/, real_photos/, chatbot_manual/, runner.py
data/              ontology, explanations, additives, OFF Spain index, AESAN snapshot, typical dishes, demo
scripts/           screenshots, smoke test, PWA check, icon render, index/priors/model builders
docs/              figures/screens, lighthouse, design mocks, report_evidence.md
LOG.md             every significant decision: date, decision, reason, effect
```

Data: [Open Food Facts](https://world.openfoodfacts.org) (ODbL) · [AESAN](https://www.aesan.gob.es) alerts ·
allergen list from Regulation (EU) No 1169/2011, Annex II.
