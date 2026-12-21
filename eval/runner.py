"""
40-case benchmark & failure-log runner.

    python -m eval.runner            # text path (ingredient text -> resolver) + baseline
    python -m eval.runner --ocr      # also the end-to-end photo path: render -> quality gate -> OCR -> resolver
    python -m eval.runner --real-photos   # real phone photos in eval/real_photos/ (see its HOWTO.md)

Metrics (pooled over all cases):
  recall            = expected allergens detected (either section) / expected allergens       target >= 95%
  false_alarm_rate  = allergen alerts not in the ground truth / all allergen alerts raised     target <= 20%
  section_accuracy  = expected allergens placed in the right section (contains vs may contain)
  case_accuracy     = cases with an exact match of both sections

Failure log (eval/results/failure_log.jsonl): one line per miss / false alarm / mismatch with
the pipeline step that failed: "Photo Quality", "OCR", "Ingredient Parser" or "OFF Mismatch".
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.app import ocr, off_client, photo_quality, settings  # noqa: E402
from backend.app.ocr import completeness_flag  # noqa: E402
from backend.app.crosscheck import crosscheck  # noqa: E402
from backend.app.resolver import analyze_ingredients, merge_off_tags  # noqa: E402
from eval.baseline import baseline_detect  # noqa: E402
from eval.render import render_label  # noqa: E402

CASES_PATH = Path(__file__).resolve().parent / "cases.json"
TRAVEL_PATH = Path(__file__).resolve().parent / "cases_travel.json"
TRAVEL_LANGS = ("fr", "it", "de", "pt")
GROUPS = {"A": "Plain allergen names", "B": "Hidden derivatives & E-numbers", "C": "May contain / traces",
          "D": "Allergen-free controls", "E": "False friends", "F": "Rare EU allergens"}


def load_cases(path: Path = CASES_PATH) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _ai(text: str) -> dict:
    r = analyze_ingredients(text, use_llm=False, use_dense=False)
    return {"contains": r.contains, "may_contain": r.may_contain,
            "flags": [{"kind": f.kind, "span": f.span, "possible": f.possible_allergens} for f in r.review_flags],
            "evidence": [{"allergen": e.allergen, "span": e.span, "term": e.matched_term, "stage": e.stage,
                          "confidence": e.confidence} for f in r.findings for e in f.evidence]}


def score(case: dict, det: dict) -> dict:
    ec, em = set(case["expected_contains"]), set(case["expected_may_contain"])
    gc, gm = set(det["contains"]), set(det["may_contain"])
    exp, got = ec | em, gc | gm
    return {"tp": len(exp & got), "expected": len(exp), "fp": len(got - exp), "raised": len(got),
            "missed": sorted(exp - got), "false_alarms": sorted(got - exp),
            "section_ok": len(ec & gc) + len(em & gm),
            "exact": gc == ec and gm == em}


def aggregate(rows: list[dict], key: str) -> dict:
    rs = [r[key] for r in rows if r.get(key)]
    exp = sum(s["expected"] for s in rs)
    tp = sum(s["tp"] for s in rs)
    raised = sum(s["raised"] for s in rs)
    fp = sum(s["fp"] for s in rs)
    return {"n_cases": len(rs), "expected": exp, "caught": tp, "false_alarms": fp, "alerts_raised": raised,
            "recall": round(tp / exp, 4) if exp else 1.0,
            "false_alarm_rate": round(fp / raised, 4) if raised else 0.0,
            "cases_with_false_alarm": sum(1 for s in rs if s["fp"]),
            "section_accuracy": round(sum(s["section_ok"] for s in rs) / exp, 4) if exp else 1.0,
            "case_accuracy": round(sum(1 for s in rs if s["exact"]) / len(rs), 4) if rs else 0.0}


def _off_record(case: dict, fixtures: dict) -> dict | None:
    ref = case.get("off_fixture")
    if not ref:
        return None
    if ref in fixtures:
        return fixtures[ref]
    snap = off_client._snapshot().get(ref)
    return {**snap, "kind": "real-snapshot", "lang": "es"} if snap else None


def run(with_ocr: bool = False, path: Path = CASES_PATH) -> dict:
    data = load_cases(path)
    fixtures = data.get("off_fixtures", {})
    ocr_ok = with_ocr and "tesseract" in ocr.available_engines()
    rows, failures = [], []
    t0 = time.perf_counter()
    for i, case in enumerate(data["cases"]):
        ai = _ai(case["text"])
        base = baseline_detect(case["text"])
        row = {"id": case["id"], "group": case["group"], "lang": case["lang"], "text": case["text"],
               "expected_contains": case["expected_contains"], "expected_may_contain": case["expected_may_contain"],
               "ai": ai, "baseline": base, "ai_score": score(case, ai), "baseline_score": score(case, base)}
        if ocr_ok:
            img = render_label(case["text"], case["lang"], seed=1000 + i)
            q = photo_quality.assess(img)
            o = ocr.read_label(img) if q["ok"] else {"text": "", "engine": None}
            ai_o = _ai(o["text"]) if o["text"] else {"contains": [], "may_contain": [], "flags": [], "evidence": []}
            row.update({"ocr_text": o["text"], "ocr_quality": q["metrics"], "quality_ok": q["ok"],
                        "ai_ocr": ai_o, "ai_ocr_score": score(case, ai_o),
                        "baseline_ocr_score": score(case, baseline_detect(o["text"]))})
            # Stress tier: far, tilted, soft, heavily compressed photo. Gate decision recorded, then OCR
            # is run anyway to measure what the gate protects against.
            hard = render_label(case["text"], case["lang"], seed=5000 + i, degrade="hard")
            qh = photo_quality.assess(hard)
            oh = ocr.read_label(hard)
            ai_h = _ai(oh["text"]) if oh["text"] else {"contains": [], "may_contain": [], "flags": [], "evidence": []}
            guard = completeness_flag(oh) if oh["text"] else True
            row.update({"hard_gate_rejected": not qh["ok"], "hard_sharpness": qh["metrics"]["sharpness"],
                        "ocr_text_hard": oh["text"], "ai_ocr_hard": ai_h, "ai_ocr_hard_score": score(case, ai_h),
                        "hard_incomplete_flagged": bool(guard)})
        # Failure attribution
        for a in row["ai_score"]["missed"]:
            failures.append({"case": case["id"], "group": case["group"], "lang": case["lang"], "type": "missed",
                             "allergen": a, "step": "Ingredient Parser", "path": "text",
                             "detail": "Allergen not detected from clean ingredient text."})
        for a in row["ai_score"]["false_alarms"]:
            failures.append({"case": case["id"], "group": case["group"], "lang": case["lang"], "type": "false_alarm",
                             "allergen": a, "step": "Ingredient Parser", "path": "text",
                             "detail": next((f"{e['span']} -> {e['term']} ({e['stage']})" for e in ai["evidence"]
                                             if e["allergen"] == a), "")})
        if ocr_ok:
            if not row["quality_ok"]:
                failures.append({"case": case["id"], "group": case["group"], "lang": case["lang"], "type": "rejected",
                                 "allergen": None, "step": "Photo Quality", "path": "photo",
                                 "detail": json.dumps(row["ocr_quality"])})
            for a in row["ai_ocr_score"]["missed"]:
                if a not in row["ai_score"]["missed"]:
                    failures.append({"case": case["id"], "group": case["group"], "lang": case["lang"], "type": "missed",
                                     "allergen": a, "step": "OCR" if row["quality_ok"] else "Photo Quality", "path": "photo",
                                     "detail": f"OCR text: {row['ocr_text'][:160]}"})
            for a in row["ai_ocr_score"]["false_alarms"]:
                if a not in row["ai_score"]["false_alarms"]:
                    failures.append({"case": case["id"], "group": case["group"], "lang": case["lang"],
                                     "type": "false_alarm", "allergen": a, "step": "OCR", "path": "photo",
                                     "detail": f"OCR text: {row['ocr_text'][:160]}"})
        if ocr_ok:
            for a in row["ai_ocr_hard_score"]["missed"]:
                if a in row["ai_score"]["missed"]:
                    continue
                failures.append({"case": case["id"], "group": case["group"], "lang": case["lang"], "type": "missed",
                                 "allergen": a, "step": "OCR", "path": "photo-hard (gate bypassed)",
                                 "detail": ("Caught by gate" if row["hard_gate_rejected"] else "NOT caught by gate")
                                 + (" and flagged as incomplete read" if row["hard_incomplete_flagged"] else ", NOT flagged as incomplete")
                                 + f". OCR text: {row['ocr_text_hard'][:120]}"})
        off = _off_record(case, fixtures)
        if off:
            off_rep = merge_off_tags(analyze_ingredients(off["ingredients_text"], use_llm=False, use_dense=False),
                                     off.get("allergens_tags"), off.get("traces_tags"))
            lab_rep = analyze_ingredients(case["text"], use_llm=False, use_dense=False)
            cc = crosscheck(lab_rep, case["text"], off_rep, off["ingredients_text"], off.get("lang", ""))
            truth = set(case["expected_contains"]) | set(case["expected_may_contain"])
            off_all = set(off_rep.contains) | set(off_rep.may_contain)
            record_disagrees = off_all != truth
            row["off_check"] = {"fixture_kind": off.get("kind"), "status": cc["status"],
                                "record_disagrees_with_truth": record_disagrees,
                                "detected": (cc["status"] == "disagree") == record_disagrees,
                                "off_allergens": sorted(off_all), "message": cc["message"]}
            if record_disagrees:
                failures.append({"case": case["id"], "group": case["group"], "lang": case["lang"], "type": "data_mismatch",
                                 "allergen": ", ".join(sorted(truth ^ off_all)), "step": "OFF Mismatch", "path": "barcode",
                                 "detail": ("Caught by cross-check: " if row["off_check"]["detected"] else "NOT caught: ")
                                 + cc["message"]})
        rows.append(row)

    summary = {"ai_text": aggregate(rows, "ai_score"), "baseline_text": aggregate(rows, "baseline_score")}
    if ocr_ok:
        summary["ai_ocr"] = aggregate(rows, "ai_ocr_score")
        summary["baseline_ocr"] = aggregate(rows, "baseline_ocr_score")
        summary["ai_ocr_hard_ungated"] = aggregate(rows, "ai_ocr_hard_score")
    by_group = {g: {"name": n, "ai": aggregate([r for r in rows if r["group"] == g], "ai_score"),
                    "baseline": aggregate([r for r in rows if r["group"] == g], "baseline_score")}
                for g, n in GROUPS.items()}
    by_lang = {l: {"ai": aggregate([r for r in rows if r["lang"] == l], "ai_score"),
                   "baseline": aggregate([r for r in rows if r["lang"] == l], "baseline_score")} for l in ("en", "es")}
    off_checks = [r["off_check"] for r in rows if "off_check" in r]
    targets = data["targets"]
    ai = summary["ai_text"]
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "config": {"llm_stage": False, "dense_embeddings": False, "ocr_path": ocr_ok,
                   "ocr_engine": "tesseract (spa+eng)" if ocr_ok else None,
                   "note": "Deterministic configuration (no LLM, no dense embeddings) so results are reproducible."},
        "targets": targets,
        "meets_targets": {"recall": ai["recall"] >= targets["pooled_recall"],
                          "false_alarm_rate": ai["false_alarm_rate"] <= targets["false_alarm_rate"]},
        "summary": summary, "by_group": by_group, "by_language": by_lang,
        "off_crosscheck": {"n": len(off_checks), "correct": sum(1 for c in off_checks if c["detected"])},
        "hard_photo_tier": None if not ocr_ok else {
            "n": len(rows), "gate_rejected": sum(1 for r in rows if r["hard_gate_rejected"]),
            "cases_with_miss": sum(1 for r in rows if r["ai_ocr_hard_score"]["missed"]),
            "misses_caught_by_gate_or_guard": sum(1 for r in rows if r["ai_ocr_hard_score"]["missed"]
                                                  and (r["hard_gate_rejected"] or r["hard_incomplete_flagged"])),
            "misses_flagged_incomplete": sum(1 for r in rows if r["ai_ocr_hard_score"]["missed"] and r["hard_incomplete_flagged"]),
            "median_sharpness": sorted(r["hard_sharpness"] for r in rows)[len(rows) // 2]},
        "failure_counts": {s: sum(1 for f in failures if f["step"] == s)
                           for s in ("Photo Quality", "OCR", "Ingredient Parser", "OFF Mismatch")},
        "failures": failures, "cases": rows, "runtime_s": round(time.perf_counter() - t0, 2),
        "caveat": "Cases, ontology and thresholds were written by the same team, so this is an in-sample score. "
                  "Treat it as a regression suite; real-world recall must be measured on unseen label photos.",
    }


def run_travel(path: Path = TRAVEL_PATH) -> dict | None:
    """Modo viaje: real FR/IT/DE/PT labels, reported per language and kept out of the 40-case headline."""
    if not path.exists():
        return None
    rows = []
    for case in load_cases(path)["cases"]:
        ai, base = _ai(case["text"]), baseline_detect(case["text"])
        rows.append({"id": case["id"], "lang": case["lang"], "source": case.get("source"),
                     "ai_score": score(case, ai), "baseline_score": score(case, base)})
    return {"n_cases": len(rows),
            "all": {"ai": aggregate(rows, "ai_score"), "baseline": aggregate(rows, "baseline_score")},
            "by_language": {l: {"ai": aggregate([r for r in rows if r["lang"] == l], "ai_score"),
                                "baseline": aggregate([r for r in rows if r["lang"] == l], "baseline_score")}
                            for l in TRAVEL_LANGS},
            "misses": [{"case": r["id"], "missed": r["ai_score"]["missed"]} for r in rows if r["ai_score"]["missed"]],
            "note": "Real Open Food Facts ingredient lists, hand-labelled from the text; see eval/cases_travel.json."}


def run_and_save(with_ocr: bool = False) -> dict:
    res = run(with_ocr=with_ocr)
    res["travel"] = run_travel()
    if not with_ocr and settings.EVAL_RESULTS_PATH.exists():
        prev = json.loads(settings.EVAL_RESULTS_PATH.read_text())   # keep the last OCR run's numbers
        if prev.get("config", {}).get("ocr_path"):
            res["hard_photo_tier"] = prev.get("hard_photo_tier")
            for k in ("ai_ocr", "baseline_ocr", "ai_ocr_hard_ungated"):
                if k in prev["summary"]:
                    res["summary"][k] = prev["summary"][k]
            res["config"]["ocr_results_from"] = prev["generated_at"]
    settings.EVAL_RESULTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    settings.EVAL_RESULTS_PATH.write_text(json.dumps(res, ensure_ascii=False, indent=1))
    with open(settings.FAILURE_LOG_PATH, "w", encoding="utf-8") as fh:
        for f in res["failures"]:
            fh.write(json.dumps({**f, "run_at": res["generated_at"]}, ensure_ascii=False) + "\n")
    return res


def _pct(x: float) -> str:
    return f"{x * 100:5.1f}%"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ocr", action="store_true", help="also run the rendered-photo OCR path")
    ap.add_argument("--real-photos", action="store_true", help="run the real-photo benchmark (eval/real_photos/)")
    ap.add_argument("--live", action="store_true", help="with --real-photos: allow live Open Food Facts lookups")
    args = ap.parse_args()
    if args.real_photos:
        from eval.real_photos.run import main as real_main
        return real_main(["--live"] if args.live else [])
    res = run_and_save(with_ocr=args.ocr)
    print(f"40-case benchmark  ({res['runtime_s']} s)\n")
    print(f"{'Path':<22}{'Recall':>9}{'FalseAlarm':>12}{'Section':>9}{'Exact':>8}")
    for k, s in res["summary"].items():
        print(f"{k:<22}{_pct(s['recall']):>9}{_pct(s['false_alarm_rate']):>12}{_pct(s['section_accuracy']):>9}{_pct(s['case_accuracy']):>8}")
    print("\nBy group (AI text vs baseline recall / false alarms):")
    for g, v in res["by_group"].items():
        print(f"  {g} {v['name']:<32} AI {_pct(v['ai']['recall'])} / {v['ai']['false_alarms']:>2}   "
              f"baseline {_pct(v['baseline']['recall'])} / {v['baseline']['false_alarms']:>2}")
    if res.get("hard_photo_tier"):
        print("Hard photo tier:", res["hard_photo_tier"])
    if res.get("travel"):
        tr = res["travel"]
        print(f"\nModo viaje ({tr['n_cases']} real labels, AI vs baseline recall / false-alarm rate):")
        for l, v in tr["by_language"].items():
            print(f"  {l}  AI {_pct(v['ai']['recall'])} / {_pct(v['ai']['false_alarm_rate'])}   "
                  f"baseline {_pct(v['baseline']['recall'])} / {_pct(v['baseline']['false_alarm_rate'])}   (n={v['ai']['n_cases']})")
    print(f"\nOFF cross-check correct: {res['off_crosscheck']['correct']}/{res['off_crosscheck']['n']}")
    print("Failure log by step:", res["failure_counts"])
    for f in res["failures"]:
        print(f"  [{f['step']}] {f['case']} {f['type']} {f['allergen']}: {f['detail'][:110]}")
    print("\nTargets met:", res["meets_targets"])
    return 0 if all(res["meets_targets"].values()) else 1


if __name__ == "__main__":
    sys.exit(main())
