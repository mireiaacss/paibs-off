"""
Real-photo benchmark: the whole photo path on real phone photos of real packets.

    python -m eval.runner --real-photos          # or: python -m eval.real_photos.run [--live]

Reads eval/real_photos/ground_truth.csv (one row per photo in eval/real_photos/photos/, see HOWTO.md).
Each photo goes through exactly what the app does: quality gate -> OCR -> resolver, and, when a
barcode is given, the Open Food Facts record and the label-vs-database cross-check, merged with
"when in doubt, warn". Scored with the same metrics as the 40-case benchmark.

Allergen columns use the EU-14 keys separated by ';' (Gluten;Milk). Leave a column empty for none.
Writes eval/results/real_photos.json.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT))

from backend.app import pipeline, settings  # noqa: E402
from backend.app.ontology import get_ontology  # noqa: E402
from eval.runner import aggregate, score  # noqa: E402

GT = HERE / "ground_truth.csv"
PHOTOS = HERE / "photos"
OUT = ROOT / "eval" / "results" / "real_photos.json"


def _keys(cell: str) -> list[str]:
    return [k.strip() for k in (cell or "").replace(",", ";").split(";") if k.strip()]


def load(path: Path = GT) -> tuple[list[dict], list[str]]:
    valid = set(get_ontology().allergens)
    rows, problems = [], []
    with open(path, encoding="utf-8") as fh:
        for i, r in enumerate(csv.DictReader(fh), 2):
            if not (r.get("photo") or "").strip():
                continue
            c, m = _keys(r.get("allergens_contained", "")), _keys(r.get("allergens_may_contain", ""))
            bad = [k for k in c + m if k not in valid]
            if bad:
                problems.append(f"line {i}: unknown allergen key(s) {bad}; use {sorted(valid)}")
            elif not (PHOTOS / r["photo"].strip()).is_file():
                problems.append(f"line {i}: photo {r['photo']} not found in {PHOTOS}")
            elif not (r.get("labelled_by") or "").strip():
                problems.append(f"line {i}: labelled_by is empty")
            else:
                rows.append({**r, "photo": r["photo"].strip(), "expected_contains": c, "expected_may_contain": m})
    return rows, problems


def run(live: bool = False) -> dict:
    rows, problems = load()
    out, t0 = [], time.perf_counter()
    for r in rows:
        img = (PHOTOS / r["photo"]).read_bytes()
        bc = (r.get("barcode") or "").strip() or None
        res = pipeline.scan(profiles=[], image_bytes=img, barcode=bc, use_live_off=live, live_alternatives=False)
        gated = pipeline.scan(profiles=[], image_bytes=img, use_live_off=False, live_alternatives=False,
                              skip_quality_gate=True) if res["status"] == "retake" else None
        rep = (res.get("report") or {}) if res["status"] == "ok" else {}
        det = {"contains": rep.get("contains", []), "may_contain": rep.get("may_contain", [])}
        lab = res.get("label_report") or (gated or {}).get("report") or {}
        lab_det = {"contains": lab.get("contains", []), "may_contain": lab.get("may_contain", [])}
        case = {"expected_contains": r["expected_contains"], "expected_may_contain": r["expected_may_contain"]}
        out.append({"photo": r["photo"], "language": r.get("language"), "barcode": bc, "status": res["status"],
                    "quality": (res.get("quality") or {}).get("metrics"),
                    "ocr_engine": (res.get("ocr") or {}).get("engine"),
                    "ocr_confidence": (res.get("ocr") or {}).get("confidence"),
                    "ocr_text": (res.get("ocr") or (gated or {}).get("ocr") or {}).get("text", ""),
                    "crosscheck": (res.get("crosscheck") or {}).get("status"),
                    "final": det, "final_score": score(case, det),
                    "label_only_score": score(case, lab_det), **case})
    summary = {"final_path": aggregate(out, "final_score"), "label_only_ocr": aggregate(out, "label_only_score"),
               "gate_rejected": sum(1 for o in out if o["status"] == "retake"),
               "unreadable": sum(1 for o in out if o["status"] == "unreadable")}
    return {"generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "n_photos": len(out),
            "invalid_rows": problems, "live_off": live, "summary": summary, "photos": out,
            "runtime_s": round(time.perf_counter() - t0, 1),
            "note": "final_path = what the app shows (gate, OCR, resolver, plus the OFF record when a barcode is given). "
                    "A gate rejection counts as zero detections, because the app shows no verdict and asks for a retake. "
                    "label_only_ocr = OCR text alone with the gate bypassed."}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true", help="allow live Open Food Facts lookups for barcodes")
    args = ap.parse_args(argv)
    settings.OFFLINE = not args.live
    res = run(live=args.live)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(res, indent=1, ensure_ascii=False) + "\n")
    for p in res["invalid_rows"]:
        print("  invalid:", p)
    if not res["n_photos"]:
        print("Real-photo benchmark: no photos labelled yet (see eval/real_photos/HOWTO.md).")
        return 1 if res["invalid_rows"] else 0
    s = res["summary"]
    print(f"Real-photo benchmark: {res['n_photos']} photos, {s['gate_rejected']} asked for a retake, {s['unreadable']} unreadable")
    for k in ("final_path", "label_only_ocr"):
        a = s[k]
        print(f"  {k:<16} recall {a['recall']:.1%}  false alarms {a['false_alarm_rate']:.1%}  exact {a['case_accuracy']:.1%}")
    return 1 if res["invalid_rows"] else 0


if __name__ == "__main__":
    sys.exit(main())
