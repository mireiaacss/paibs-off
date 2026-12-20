# Project Decision & Management Log — Group 10

**Project:** Allergen & Additive Verification Tool (ESADE PAIBS)  
**Repository:** https://github.com/mireiaacss/paibs-off  
**Demo Day:** 2 December 2026  

---

## 1. Key Decisions & Architecture Changes

| Date | Area | Previous Plan | Current Decision | Why |
| :--- | :--- | :--- | :--- | :--- |
| 9 Nov | Allergen Parser | Hugging Face LLM from day one | 275-term ES/EN/FR/CA rule-based parser as baseline | Needed a fast, deterministic Level 2 walking skeleton with zero training data; now serves as the baseline to beat at Level 3. |
| 9 Nov | Label OCR | Hugging Face vision model | EasyOCR with Tesseract (`spa+eng`) fallback + editable text box | Faster to integrate into the skeleton and lets the user fix obvious OCR typos before analysis. |
| 9 Nov | Family Profiles | SQLite database | Local JSON file + custom profile builder | Avoids database overhead while supporting multi-child household profiles. |
| 9 Nov | Alternatives | Hardcoded mock list | Live Open Food Facts API search (filtered by Nutri-Score A–C) + curated fallback | Easy to make partially real once the OFF client was working. |
| 9 Nov | Demo Reliability | Live API calls only | Added local offline cache of 7 real OFF records | Guarantees the live demo will not crash if Wi-Fi or the OFF API fails. |

| 2 Dec | Frontend | Streamlit app | React + Vite + Tailwind mobile web app over a FastAPI REST API | Real camera barcode scanning (zxing) and label capture, a persistent verification banner, and a UI legible in-store; Streamlit could not do live camera decoding. |
| 2 Dec | Allergen Parser | Rule-based dictionary only | Multi-stage resolver: ontology → E-number links → OCR-tolerant fuzzy matching → optional embeddings/LLM → "when in doubt, warn" | Recover OCR-damaged words and keep every stage measurable; LLM and dense embeddings are optional so the benchmark stays reproducible without API keys. |
| 2 Dec | Photo quality | Cut | OpenCV gate (Laplacian blur, contrast, exposure, glare, resolution) before OCR | Poor-photo benchmark tier showed OCR drops whole lines silently (87% recall, gate bypassed); the gate rejected all 40 poor photos. |
| 2 Dec | Barcode vs photo | Cut | Dual verification: label photo cross-checked against the OFF record, disagreement banner | Catches stale database records (4/4 benchmark mismatch cases handled). |
| 2 Dec | Family Profiles | Local JSON | SQLite + localStorage offline sync, custom exclusions | Parents manage real family members; works offline. |
| 2 Dec | Benchmark | 10 typed cases | 40 cases (6 groups, 20 ES / 20 EN), 30-word baseline, photo path, per-step failure log | Required evaluation scope; still in-sample, so real-photo evaluation remains open. |


### v2 decisions (polish/v2 branch)

| Date | Decision | Reason | Effect |
| :--- | :--- | :--- | :--- |
| 19 Dec | No paid or key-based AI; every model local, small, optional. `llm.py` kept but marked "optional, not used or evaluated". | Answer "why not a chatbot?" with things a chatbot can't do, at zero cost and with reproducible numbers. | All v2 AI components run on a laptop CPU; the benchmark config stays deterministic. |
| 19 Dec | Smoke test + offline GitHub Actions CI before any feature work. | Safety net: recall must never drop and tests must never break. | `scripts/smoke_test.py` 13/13; CI runs pytest, frontend test+build, benchmark, smoke test. |
| 19 Dec | Chatbot comparison done by hand in the free web apps; 15 prompts, answers CSV left empty. | No API allowed, and invented answers would be faked evidence. | `eval/chatbot_manual/`: prompts, template, scorer, HOWTO. Numbers pending the team. |
| 19 Dec | Chatbot "OCR damage" prompts use hand-made OCR-style corruption (vv/w, rn/m, 1/l). | Real Tesseract output on our renders drops lines rather than garbling letters, so no natural examples existed. | 2 of 15 prompts marked "synthetic" in prompts.json and the report. |
| 19 Dec | OFF Spain subset from the HF `openfoodfacts/product-database` parquet (7.9 GB), reading only the needed column chunks with HTTP range requests. | Checked with real requests: DuckDB's httpfs reader stalled (0 bytes after 10 min); HF also rate-limits `resolve` to 3,000 requests/5 min. Fallback: own range reader hitting the signed CDN URL directly, resumable checkpoints. | ~1 GB fetched instead of 7.9 GB; build resumes after interruptions. |
| 20 Dec | Pin the dataset revision (`--revision`); index built from revision `b161ae47` (19 Dec dump). | OFF publishes a new dump daily, so "latest" changes between runs. | Reproducible subset; sha recorded in `data/off_es/stats.json`. |
| 19 Dec | B4: ingredient explanations from a curated gloss file + ontology/additive templates, no LLM. | Deterministic, ES/EN, auditable; a test checks every curated term exists in the ontology. | 430 terms (195 curated) + 705 additives explained; attached to every evidence item. |
| 19 Dec | B3 OCR: select the Tesseract variant by confidence-weighted characters read instead of mean confidence; add label-panel perspective correction and deskew. | Mean confidence rewarded variants that silently drop hard lines (the hard tier's failure mode). Ablation in `eval/results/ocr_ablation.json`. | Poor-photo tier (gate bypassed) recall 87.0% → 100%, char similarity 0.891 → 0.990; perspective tier 98.6% → 100%; 0.9 → 1.35 s per photo. Synthetic renders only. |
| 19 Dec | A6: OCR word boxes mapped back to the original photo through the rectify/deskew/scale transforms; evidence spans matched to word runs. | Show the parent exactly which words were flagged and why. | `highlights` in every photo scan: polygon, verdict tone, explanation, "uncertain" for OCR fuzzy matches. |
| 20 Dec | A5: OFF exposes full revision history (`?rev=N`, verified); use it on demand with a binary search, plus our own SQLite snapshots of every live lookup. | Verified live: Nutella's allergen tags were added at rev 23 (27 Nov 2016), found in 12 requests. But OFF allows ~10 revision reads per burst, then `429 Retry-After: 60` (checked), so a search can take minutes. | Inline badge uses only free signals (snapshot diff, record age > 3 y, label disagreement, offline copy). History is a button with a 20 s budget; it returns "partial" when rate-limited and resumes from cached revisions. |
| 20 Dec | A2 hand-check of 30 random OFF-vs-text disagreements (non-holdout): first-pass verdicts by Claude in `verdict_claude`; `verdict_team` left for a human. | The report needs to know whether disagreements are OFF's gaps or our errors. | Text-only (15): 11 real OFF gaps, 4 our errors. Tags-only (15): 14 trace data present only in OFF's traces field, 1 OFF over-tagging, 0 our errors. |
| 20 Dec | Fix the 4 resolver errors found: corn/rice semolina as gluten false friends; "boniato", "batata", "arnica", "montana" added to the known-food vocabulary so fuzzy matching skips them. | Precision errors seen in real OFF data; all from non-holdout products (no leakage). | Text-only disagreements 5,656 → 5,464 products; benchmark unchanged (100%). |
| 20 Dec | Fix a recall bug found by the audit: "*Ingredientes procedentes de agricultura ecológica" was taken as the ingredients heading, dropping the whole list. Footnote headings are now skipped; if the remainder after a heading is tiny, the whole text is read. | Pre-existing since v1; invisible on the 40 hand-written cases. A first version of the guard lost gluten on 1 pasta (nutrition cut before the real list): fixed and covered by a test. | 604 OFF Spain products re-read: 683 allergen detections gained, 0 lost. Benchmark unchanged (100%). |
| 20 Dec | A4: alternatives come from a trimmed OFF Spain index shipped with the app (11,691 products: top 12 most-scanned per category with ≥5 candidates, ES/EN text, Nutri-Score or NOVA; holdout excluded). Live OFF search only when fewer than 2 local candidates pass. | Alternatives used to need the live API and returned nothing offline or when OFF was slow. | Offline: Prince, Nutella and corn cakes each get 2–4 verified alternatives in 38–125 ms (live path was 1.4–3.8 s). |
| 20 Dec | The trimmed index stores each product's resolver verdict plus a hash of the resolver code and ontology; a mismatched hash means the product is re-read live. Committed xz-compressed (16.5 MB → 2.3 MB), unpacked on first use. | Re-checking ~100 candidates per scan costs 1–4 s; a stale precomputation must never let an allergen through. Plan said "a few MB" for Render. | Tested: a stale verdict is ignored; every shown alternative passes a fresh resolver re-check. |
| 20 Dec | A3: category priors from the OFF Spain audit (828 categories with n ≥ 30, 234 kB, names from the OFF taxonomy). Shown as an info hint only for the family's allergens the result did not flag, when the category rate is ≥ 10%; never changes the verdict. Served at /api/priors for offline caching. | Most products have no may-contain data (OFF traces filled for 4.8%); the category rate tells a parent how common an undeclared trace warning is. | Prince + nuts profile: "44% of chocolate biscuits say they may contain tree nuts (n=476)". The taxonomy download needs the app's User-Agent (python-requests gets 403). |
| 20 Dec | B1: trace-risk model = TF-IDF (1–2-grams of the ingredients section, may-contain sentences removed) + category and brand one-hots → logistic regression per allergen; split by lower-cased brand (70/10/20), holdout excluded; baseline = category base rate. | Hidden-trace risk is the gap the resolver can't close from text alone; a grouped split stops a brand's labelling habits leaking into the test score. | Test PR-AUC beats the baseline for all 7 allergens (e.g. nuts 0.605 vs 0.496, milk 0.590 vs 0.466). |
| 20 Dec | Hints ship only for allergens whose validation-chosen threshold (target precision 0.70) catches ≥5% of validation positives: nuts, milk, eggs, sesame. Peanuts, gluten, soy off. | Choosing on test would overstate quality. | On held-out brands, precision at threshold is 0.53–0.65, below the 0.70 target (base rates 6–14%). On the 300-product holdout, 25 of 52 hints are confirmed by OFF traces (lower bound: empty traces ≠ no traces). Shown as amber hints; never in the verdict (tested). |
| 20 Dec | The model ships as plain numpy arrays (0.9 MB .npz), not a scikit-learn pickle; training checks runtime/sklearn parity (max |Δp| 3.6e-7). scikit-learn 1.9.1 is an offline-only dependency (scripts/requirements-offline.txt). | Keeps the Render image small, avoids pickle version lock-in and code execution on load. | The parity check caught a brand-case bug ("xx:LU" vs "xx:lu"), which also let one brand sit on both sides of the split; fixed by lower-casing before grouping. |
| 20 Dec | Redesign direction A «Mercado» and brand «Ojo» chosen over direction B (mocks in docs/design/directions.html). Bricolage Grotesque 800 + IBM Plex Sans; aubergine #24122B, tomate #D03A1B, azafrán #F4B223, oliva #3F6E42; member colours re-picked so white text passes AA. | The user asked for a bold, warm, Spanish-market look; A was the bolder of two options. | Verdict screen is full-bleed colour (tomate = Contiene, azafrán = Puede contener / Revisar, oliva = Sin alérgenos detectados) with the safety banner kept on top in the verdict's own text colour (white on amber failed AA in the first screenshot). |
| 20 Dec | The app is Spanish-first: typed dictionaries (es.ts is the master, en.ts must have every key), es-ES Intl formatting, and a vitest that parses every .tsx with oxc-parser and fails on any hard-coded JSX text or aria-label/placeholder/title/alt. Catalan deferred. | The brief asks for es-ES everywhere and a test that blocks English strings. | The same test bans «apto/apta», «es seguro», «seguro para» in es and «safe» in en. |
| 20 Dec | Family, history, pantry and basket now live on the device (localStorage, key ojo.state.v2); each scan sends the active profiles inline (profiles_json). | Local-first works offline, keeps children's data off the server and lets the demo load 20 real scans without touching the DB. | Server-side profiles still exist for the API, but the new UI does not use them. |
| 20 Dec | AESAN alerts are read from the public HTML list (buscador-alertas, type «alergias, intolerancias…») and each alert page; no RSS exists (old /AECOSAN/web/rss.htm answers 403, old .xml URLs redirect to HTML). robots.txt allows all. Live results cached 6 h; offline or on failure the committed snapshot (data/aesan/alerts_snapshot.json, 18 alerts, 20 Dec 2026) is served and labelled «copia guardada» with its date. | The brief requires a real request and a labelled snapshot if no feed works. | First parse attached products to the wrong alert (cards repeat the link); fixed by reading each card's title attribute, caught by eye before commit. Tests run on trimmed real pages. |
| 20 Dec | AESAN matching runs on the device: barcode → exact; brand + product-name words → likely; no brand but ≥2 name words (≥60%) → «posible»; brand alone never matches; withdrawn alerts ignored. | Big brands have many products; brand-only matches would bury real alerts, while a named product is worth a warning. The server never sees the history. | Demo: «Delicias de Galleta María» (La Lechera) is a real AESAN case (undeclared almond/egg) and a real OFF product; its real scan was pinned into the demo and matches for Lucía and Mateo. |
| 20 Dec | Changed-record alerts come from Open Food Facts edit history (or a re-scan whose findings differ) and say «ha cambiado la ficha … puede que la receta haya cambiado», never «la receta cambió». | An OFF edit is evidence the record changed, not proof the recipe did. Comparing the old dump text with live text gave only language differences (bg/fr vs en), so it was not used. | Demo: Nutella's OFF history shows egg added to the allergen tags on 2026-11-29 (real, 11 requests); shown for Mateo. |
| 20 Dec | Explorar browses the shipped 11,691-product index only (offline), with 25 curated categories. «Para tu familia» uses the same resolver check as alternatives plus OFF allergen/trace tags; products without ingredients are hidden and counted, never shown as clear. Search is accent-insensitive in Python. | Works without connection and reuses the verified check instead of a second rule set. | Biscuits for Lucía+Mateo: 16 of 347 shown, 331 hidden. Tapping a product runs a real scan against its current record. |
| 19 Dec | EasyOCR comparison deferred. | Needs torch, can't ship on Render's free plan; Tesseract already at 100% on all three synthetic tiers, so a comparison needs real photos. | Revisit when `eval/real_photos/` has 30+ photos. |
| 20 Dec | Modo viaje: added FR/IT/DE/PT allergen terms, German compound rules (prefix-anchored so «Buchweizen», «Kakaobutter», «Kokosnussmilch» don't match), new false friends and trace phrases; 34 real OFF labels (fixed seed) hand-labelled from the text in eval/cases_travel.json, reported per language and kept out of the 40-case headline. | The brief asks for recall per language; real texts beat invented ones. Labels were written by the assistant and need team review. | Recall before → after: FR 100→100%, IT 11→100%, DE 27→100%, PT 86→100%; travel false alarms 6.1%→0%. 40-case benchmark unchanged (100% / 0%). Shipped index verdicts rebuilt for the new resolver hash. |
| 20 Dec | Comprobar receta o carta: menus are read line by line plus a hand-written list of typical Spanish dishes (data/dishes/typical_es.json, outside the ontology hash). Typical-recipe matches only add «suele llevar … pregunta»; a dish with nothing found says «no aparecen sus alérgenos en el texto, pregunta igualmente». | Menus name dishes, not ingredients: «tortilla» never says «huevo». | Never clears a dish. |
| 20 Dec | Tarjeta (7 languages, QR, share, print) and caregiver link: the card text and the caregiver profile are generated on the device; the caregiver profile travels inside the link (base64 in the URL fragment), never to a server, and contains only what the parent entered plus a 112 button. QR via the already-present `qrcode` package (moved to dependencies). | Free, offline, private. | Card translations are by the team, not native-reviewed: listed as such in the README. |
| 20 Dec | Read-aloud uses the device's own speechSynthesis voices (no network, no keys); the restaurant card can be read aloud in the card's language. Ajustes, «Cómo lo medimos» and onboarding built (were stubs). The first-run screen is skipped for caregiver links and the benchmark page, so a grandparent opening a shared profile never lands in a setup flow. | Free and local; a shared link must open straight to what it's for. | The i18n safety test rejected «nunca te dirá que es apto» in the welcome copy; reworded instead of weakening the test. |
| 20 Dec | PWA with a hand-written service worker (no Workbox): the build emits `sw.js` with every built file precached (1.35 MB, Latin font subsets only) and a version hash of their names. Navigation and read-only API answers are network-first with a cached fallback; scans, menu checks and anything that sends data are never cached. An «Sin conexión» line under the safety banner says what still works offline. | Offline in a supermarket basement is the realistic case; a stale cached verdict for a scan would be worse than no answer. | `scripts/pwa_check.mjs`: 11/11 offline checks (manifest, worker, 9 screens with the network cut). |
| 20 Dec | GZip on the FastAPI app and a contrast fix (AESAN snapshot label). | First Lighthouse mobile run: Performance 71 (FCP 3.5 s, LCP 5.6 s: 365 kB JS and 283 kB demo JSON sent uncompressed), Accessibility 96 (one 4.2:1 label). | Lighthouse 12.8.2 mobile, local build: Performance 96, Accessibility 100, Best Practices 100, SEO 100 (FCP 2.0 s, LCP 2.4 s, CLS 0). Report in `docs/lighthouse/`. |
| 21 Dec | Root cause of 4 phone bugs (menu error, example family, Explorar, AESAN): the backend on :8000 had been running since 20 Dec 16:08 without --reload, from before those API routes existed (404/405). The e2e suite now always starts its own fresh backend (never reuses a server). | A stale dev server hid the bugs from screenshots, which used their own server. | e2e: bug 2 passed as soon as it ran against a fresh backend; the other bugs had additional causes, fixed below. |
| 21 Dec | Comprobar carta: curated dictionary of 190 dishes / 566 names (Spanish, Catalan, international), each with «normalmente lleva» (always) and «a menudo lleva» (often) allergens; menu headings skipped; a line with no dish and no known food word becomes «No reconocemos este plato: revisa sus ingredientes». Written by the team and the AI assistant from usual recipes, not from a dataset. | A dish name alone («tortilla de patatas») must give a useful, cautious answer. Only adds amber «pregunta» warnings. | 27 dishes tested in pytest + 8 never-error cases; e2e tortilla / multi-line menu / recipe pass. |
| 21 Dec | 27 common menu words added to the resolver's stopwords («casa», «casero», «salteada», «artesano», «pincho»…). | Fuzzy matching read «Ensalada de la casa» as tree nuts (casa≈casca) and «verdura salteada» as gluten (≈malteada); false «Contiene» on menus. | 40-case recall 100% / 0% false alarms; travel 100% in FR/IT/DE/PT; shipped index rebuilt (resolver 77e6870b). |
| 21 Dec | Test that the shipped OFF index's resolver hash matches the code. | A stale index makes every Explorar query re-read ~350 products live: measured 28-56 s vs 0.1 s. | CI fails instead of shipping a slow Explorar. |
| 21 Dec | Per-person verdicts are computed on the device (TS port of matcher.py from the stored report) whenever the server's verdict wasn't made for that person with the same allergens. People are unique by name (accents/case ignored): a second «Lucía» is refused on save; duplicates already stored are merged on load, keeping the union of allergens and the more serious severity. | Comparar showed «No se comprobó para esta persona» for anyone added after a scan; the user had «Mireia» twice. Merging can only add warnings. | e2e: 2 products × 3 people, each cell equals the server's verdict; duplicate refused; stored duplicates merged. 8 unit tests. |
| 21 Dec | AESAN has no RSS or JSON feed (checked 21 Dec: /rss, /feed, /alertas/rss → 404; old rss.htm → 403); we keep parsing the public HTML list. The committed snapshot is refreshed by a daily GitHub Action (rewritten when the list changes or the copy is a week old) and is also built into the app, so the page is never empty. The page always shows the latest alerts, dated («Consultado el…» / «Copia guardada el…»), highlights matches in red and the family's allergens in amber. | The page said «no hay copia guardada» on the phone (stale server) and only showed alerts that matched. Latest alerts are useful on their own. | e2e: ≥5 dated alerts with and without scans; match highlighted. Live fetch from this Mac: 18 alerts in 7 s. Deployed-server check pending (step 7). |
| 21 Dec | QR codes and shares are URLs: `https://<app>/c/t#d=…` (card, with its language) and `/c/p#d=…` (caregiver), JSON → deflate (fflate) → base64url in the fragment, which browsers never send to the server. The host is VITE_PUBLIC_URL or the page's own origin; a local-network host is flagged on screen. | A QR with plain text made phones search the text on Google. The fragment keeps the profile serverless and private. | e2e decodes the QR image with jsQR, checks it is a valid /c/ URL, opens it in a fresh browser with no family data and finds the right person and allergens. |
| 21 Dec | The English the user saw was the app's English setting (strings come from en.ts); Spanish is already the default even on an English phone. Added: an e2e scan of 16 screens + 20 results for English UI words (with a control test proving it fires in English mode), a check that Spanish dictionary values contain no English words, and a check for hard-coded toast/error text in .ts files. | Make «everything in Spanish» enforceable. | All pass; CI now runs the 16 e2e tests on every push. |

---

## 2. Press Release & FAQs (Work 2)

* **Headline:** Parents with allergy-sensitive children can now scan supermarket food labels in seconds to catch hidden allergens, understand risky additives, and discover safer alternatives.
* **Problem:** Checking tiny, crowded ingredient lists in the supermarket aisle is stressful and risky, especially when allergens hide behind technical names like *casein* or *suero de leche* or appear in another language.
* **Solution:** Our Streamlit web app lets parents enter a barcode, upload a label photo, or paste ingredient text in Spanish or English. It flags the 14 EU allergens—separating direct ingredients from "may contain" traces—translates E-numbers, and suggests allergen-free alternatives.
* **User Quote:** *"I finally don't have to google weird ingredient names in the middle of the supermarket just to make sure a snack is safe for my kid."*

**FAQs:**
* **Where does the data come from?** We query the Open Food Facts API (backed by a local offline cache of 7 real records) and evaluate our pipeline on a fixed set of real supermarket label photos.
* **How accurate is the model?** On our initial 10 typed test cases, our 275-term dictionary parser caught 22/22 expected allergens (100%) with 0 false alarms, compared to 59% (3 false alarms) for a simple keyword search. We are now evaluating an LLM against this baseline on 30–50 unseen real label photos to measure true end-to-end recall.
* **What is still faked or out of scope?** Automated photo quality checks, barcode-vs-photo cross-checking, and supermarket prices are cut/faked for this demo. Profiles are stored in JSON rather than a full database, and the interface runs as a Streamlit web app instead of a native mobile app.

---

## 3. Final Scope & Cut List (Work 3)

**In Scope for 2 December:**
* **Real Label Photo Benchmark (30–50 unseen photos):** *Done when* the labeled ground-truth CSV is complete and evaluated end-to-end through OCR + parser.
* **Level 3 AI Allergen Parser (LLM vs. dictionary baseline):** *Done when* both run on the exact same unseen evaluation set and pooled recall per allergen is logged (target: ≥ 95%).
* **Alternative Safety Verification:** *Done when* every suggested Open Food Facts alternative is double-checked by our own parser before being shown.
* **Public Deployment (Level 4):** *Done when* the app is live on Streamlit Community Cloud and tested by someone outside the team.

**Cut List (Won't / Faked for 2 December):**
* Automated photo quality check (blur/lighting rejection).
* Barcode vs. photo discrepancy check.
* Supermarket availability and prices (Open Prices).
* Native mobile app build.

---

## 4. Pre-mortem: Top 3 Risks & Decision Rules (Work 5)

| Risk | Likelihood | Impact | Fallback | Decision Rule (Continue / Revise / Stop) |
| :--- | :--- | :--- | :--- | :--- |
| **OCR errors on real phone photos cause missed allergens** | High | High | Use barcode lookup + editable OCR text box + "when in doubt, warn" threshold | **By 27 Nov:** If photo-to-allergen recall is below 90%, *revise* demo scope to prioritize barcode/editable-text flow and declare OCR limits in the log. |
| **LLM parser does not beat the 275-term dictionary baseline (or is too slow)** | Medium | High | Keep the rule-based parser for the live demo and document the LLM benchmark comparison | **By 28 Nov:** If the LLM does not improve recall on unseen photos over the baseline, *stop* LLM integration and log the result. |
| **Open Food Facts API is slow or unreachable on Demo Day** | Medium | Medium | Switch to the local offline cache of real OFF products | Keep the offline cache toggle tested and ready before code freeze. |

---

## 5. Milestones & Team Rules (Work 6)

**Milestones to 2 December:**
* **25 Nov:** 30–50 real supermarket label photos collected + ground-truth CSV ready — *Owner: Martina*
* **27 Nov:** Level 3 benchmark complete (OCR + LLM vs. dictionary baseline logged) — *Owner: Mireia*
* **29 Nov:** App deployed to Streamlit Community Cloud + external Smoke Test completed — *Owner: Maria*
* **30 Nov:** **Code Freeze** (no new features; bug fixes only) — *Owner: All*
* **1 Dec:** **Full Rehearsal** + final 1-slide guide ready — *Ana: All*
* **2 Dec:** Demo Day

**Team Rules:**
* **Branches:** One per task, merged in 1–2 days.
* **Review:** Every merge reviewed by another member.
* **Integration:** Merge into `main` twice a week.
* **Testing:** Smoke test of the demo path before every merge.

---

## 6. Smoke Test Log (Work 7)

* **Internal Smoke Test (22 Nov — Martina's laptop):** Running `streamlit run app.py` crashed on startup with `TypeError: ButtonGroupMixin.segmented_control() got an unexpected keyword argument 'required'` at `app.py:223`.
  * **Fix & Owner:** Removed `required=True` and added a default fallback (`or "Barcode Lookup"`). Fixed by Martina on branch `fix-streamlit-segmented-control`. All three input modes verified working.
* **External Smoke Test (Pending — 29 Nov):** Share only the repository link and live URL with another team (no verbal instructions) and log every point where they get stuck.
