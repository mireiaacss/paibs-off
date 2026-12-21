# Report evidence: where each claim comes from

Every number below can be regenerated from the repo. Paths are relative to the repo root.
Figures are in `docs/figures/screens/` (`-phone.png` at 390×844 @3x, `-desktop.png` at 1280×900).
Generated on 20 Dec 2026, branch `polish/v2`.

## 1. Problem and solution (what the product does)

| Claim | Evidence |
|---|---|
| One verdict per family member, not one per product | `03-resultado-contiene-phone.png`, `07-cesta-phone.png` |
| Four verdict states, never "safe" / "seguro" / "apto" | `03-resultado-{contiene,puede,revisar,sin}-phone.png`; test `frontend/src/i18n/i18n.test.ts` bans the words in every Spanish string; smoke test check "no 'safe' wording" |
| The reminder to check the physical label is always visible | every screenshot; `SafetyBar` in `frontend/src/App.tsx` has no close button |
| Useful outside the supermarket: restaurants, travel, caregivers | `12-tarjeta-phone.png` (7 languages), `13-receta-carta-vista-phone.png`, `14-cuidador-vista-phone.png` |
| Official alerts reach the family | `10-alertas-phone.png`: a real AESAN alert (Delicias de Galleta María, undeclared almonds) matched to a product in the example family |

## 2. The AI component vs a simple baseline

| Claim | Number | Source |
|---|---|---|
| Ojo catches every allergen in the 40-case suite | 69/69 (100%), 0 false alarms | `eval/results/latest.json` → `summary.ai_text` |
| A 30-keyword list misses many | 71.0% recall, 19.7% false-alarm rate, 37.5% exact cases | `summary.baseline_text` |
| Where the baseline fails: hidden derivatives, false friends | by group | `latest.json` → `by_group`; `16-benchmark-phone.png` |
| On 300 real OFF Spain products (holdout), against OFF's tags | precision 90.7% / recall 87.6% vs baseline 70.2% / 75.6% | `eval/results/weak_labels.json` → `views.contains` |
| Reads labels abroad (Modo viaje) | FR/IT/DE/PT 100% on 34 real labels vs baseline 16.7 / 11.1 / 22.7 / 64.3% | `latest.json` → `travel`; `LOG.md` 20 Dec (before: IT 11%, DE 27%, PT 86%) |
| Photo path | 100% recall on clean and poor rendered photos (poor: quality gate bypassed, 95.7% right section) | `summary.ai_ocr`, `summary.ai_ocr_hard_ungated` |
| Models only add warnings | Trace hints and category priors never change the verdict | `LOG.md` B1/A3 entries; `backend/tests/` (trace and prior tests) |
| Trace-risk hints are imperfect | holdout precision lower bound 48% (25 of 52 hints confirmed by OFF traces) | `weak_labels.json` → `trace_hints` |

## 3. Why not just ask a chatbot?

| Claim | Evidence |
|---|---|
| Ojo does things a chatbot can't do at zero cost: barcode, official alerts, offline, per-person verdicts, record history | `07-cesta`, `10-alertas`, `17-sin-conexion`, `10-resultado-alerta` |
| Head-to-head accuracy | **Not measured yet.** `eval/chatbot_manual/` has 15 prompts and an empty answers sheet; the team fills it in by hand (`HOWTO.md`) and runs `score.py` |

## 4. Safety and trust design

| Claim | Evidence |
|---|---|
| "When in doubt, warn": unclear words become *Revisar* | `03-resultado-revisar-phone.png`; resolver stage 6 |
| Menus: typical recipes only add "pregunta"; a dish with nothing found is shown neutral, not cleared | `13-receta-carta-vista-phone.png`; `LOG.md` 20 Dec |
| Changed OFF records are reported as "puede que la receta haya cambiado", never "cambió" | `10-resultado-alerta-phone.png`; `LOG.md` 20 Dec |
| Offline mode does not serve stale scan verdicts | `frontend/pwa/sw.template.js`: scans and checks are never cached |
| Caregiver view shows only what the parent wrote, plus 112 | `14-cuidador-vista-arriba-phone.png`; `cuidador.aviso` text |

## 5. Privacy

| Claim | Evidence |
|---|---|
| Family data stays on the phone | `frontend/src/lib/store.ts` (localStorage `ojo.state.v2`); `LOG.md` 20 Dec |
| Photos are not stored | `backend/app/main.py` reads uploads in memory; no file writes in the scan path |
| Caregiver link carries the data itself, in the URL fragment | `frontend/src/lib/card.ts` `encodeCaregiver`; `card.test.ts` |

## 6. Accessibility and usability

| Claim | Evidence |
|---|---|
| Lighthouse (mobile, local build): Performance 96, Accessibility 100, Best Practices 100, SEO 100 | `docs/lighthouse/ojo-mobile.report.html` / `.json` |
| Large-type mode | `16-lupa-phone.png` vs `01-inicio-phone.png` |
| Read-aloud in the card's language with the phone's voices | `frontend/src/lib/feedback.ts` `speak(text, lang)` |
| Short, skippable first run | `15-bienvenida-*.png` |
| Works offline | `docs/pwa_offline_check.json` (11/11), `17-sin-conexion-phone.png` |

## 7. Data

| Claim | Evidence |
|---|---|
| OFF Spain audit: 44,935 products; 30.9% disagree between text and tags somewhere | `eval/data_audit/audit_summary.json` |
| Errors found by the audit were fixed (organic-footnote heading, semolina false friend, 4 fuzzy false alarms) | commit `51cfde7`; `LOG.md` 20 Dec |
| Pinned, reproducible data | OFF dump revision `b161ae47` in `data/off_es/stats.json`; AESAN snapshot of 18 alerts, 20 Dec, `data/aesan/alerts_snapshot.json` |

## 8. Limitations (say these in the report)

- The 40-case 100% is in-sample: the team wrote the cases and the ontology.
- **No real phone photos yet** (`eval/real_photos/ground_truth.csv` is empty), so recall on real packets is unknown.
- The expected allergens for the travel labels were hand-labelled by us after the terms were added.
- The restaurant-card translations and the typical-dish list were written by the team and the AI assistant, not by native speakers or from a dataset.
- Lighthouse was run on a local build, not on Render; the free Render instance cold-starts slowly.
- Labels in languages other than ES/EN still show a "not fully supported" warning, deliberately.

## 9. Process

`LOG.md` records each significant decision (date, decision, reason, effect), including the ones that
changed a number: the travel-recall jump, the Lighthouse 71 → 96 fix, and the rejected "apto" copy in onboarding.
