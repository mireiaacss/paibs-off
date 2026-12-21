"""
OCR benchmark per photo tier (B3): the same 40 benchmark texts, rendered as photos.

    python -m eval.ocr_bench                 # current OCR
    python -m eval.ocr_bench --tag baseline  # name the result file eval/results/ocr_<tag>.json

Tiers (all synthetic renders, deterministic seeds):
  mild         slight tilt and blur, normal JPEG              (seed 1000+i, as in eval.runner --ocr)
  hard         far, tilted, soft, heavily compressed          (seed 5000+i, as in eval.runner --ocr)
  perspective  shot at an angle: trapezoid + up to 7 deg      (seed 9000+i, new in v2)
The quality gate is bypassed so OCR itself is measured. Metrics: allergen recall and false alarms
of the resolver on the OCR text, character similarity of the OCR text to the true text, mean
Tesseract word confidence and time per photo.
"""
from __future__ import annotations

import argparse
import difflib
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.app import ocr  # noqa: E402
from backend.app.text import normalize  # noqa: E402
from eval.render import render_label  # noqa: E402
from eval.runner import _ai, aggregate, load_cases, score  # noqa: E402

TIERS = {"mild": ("mild", 1000), "hard": ("hard", 5000), "perspective": ("perspective", 9000)}


def run(tiers=tuple(TIERS)) -> dict:
    cases = load_cases()["cases"]
    out = {}
    for tier in tiers:
        degrade, seed0 = TIERS[tier]
        rows, t0 = [], time.perf_counter()
        for i, c in enumerate(cases):
            img = render_label(c["text"], c["lang"], seed=seed0 + i, degrade=degrade)
            o = ocr.read_label(img)
            det = _ai(o["text"]) if o["text"] else {"contains": [], "may_contain": []}
            sim = difflib.SequenceMatcher(None, normalize(o["text"]), normalize(c["text"])).ratio()
            rows.append({"id": c["id"], "score": score(c, det), "char_similarity": round(sim, 4),
                         "confidence": o.get("confidence"), "variant": o.get("variant"), "text": o["text"]})
        n = len(rows)
        out[tier] = {**aggregate(rows, "score"),
                     "mean_char_similarity": round(sum(r["char_similarity"] for r in rows) / n, 4),
                     "cases_with_miss": sum(1 for r in rows if r["score"]["missed"]),
                     "mean_confidence": round(sum((r["confidence"] or 0) for r in rows) / n, 4),
                     "seconds_per_photo": round((time.perf_counter() - t0) / n, 2),
                     "variants_chosen": {v: sum(1 for r in rows if r["variant"] == v) for v in {r["variant"] for r in rows}},
                     "rows": rows}
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="current")
    ap.add_argument("--tiers", default=",".join(TIERS))
    args = ap.parse_args()
    res = run(tuple(args.tiers.split(",")))
    path = ROOT / "eval" / "results" / f"ocr_{args.tag}.json"
    path.write_text(json.dumps(res, indent=1, ensure_ascii=False) + "\n")
    print(f"{'tier':<12}{'recall':>8}{'falseAl':>9}{'charSim':>9}{'missCases':>10}{'conf':>7}{'s/photo':>9}")
    for t, r in res.items():
        print(f"{t:<12}{r['recall']:>8.1%}{r['false_alarm_rate']:>9.1%}{r['mean_char_similarity']:>9.3f}"
              f"{r['cases_with_miss']:>10}{r['mean_confidence']:>7.2f}{r['seconds_per_photo']:>9.2f}  {r['variants_chosen']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
