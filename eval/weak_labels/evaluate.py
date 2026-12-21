"""
Large weak-label evaluation: our resolver vs the 30-keyword baseline on the frozen 300-product holdout.

    python -m eval.weak_labels.evaluate

Weak labels are Open Food Facts' own tags: allergens_tags = "contains", traces_tags = "may contain".
They are noisy in both directions (see docs/data_report.md): OFF misses allergens its own text names,
and its traces field often holds information that is not in the ingredient text we read. They are
also partly circular: OFF derives some allergens_tags from its own parse of the same text. So
this is an agreement measure, not ground truth.

Two views:
  contains   OFF allergens_tags vs predicted "contains"            (cleanest: both read the same text)
  any        OFF allergens + traces vs predicted contains + may     (penalises traces absent from the text)
Leakage: the holdout was frozen before any v2 ontology change (make_holdout.py) and every v2 change
was motivated by non-holdout products. Writes eval/results/weak_labels.json.
"""
from __future__ import annotations

import json
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT))

from backend.app import off_index, trace_model  # noqa: E402
from backend.app.ontology import get_ontology  # noqa: E402
from backend.app.resolver import analyze_ingredients  # noqa: E402
from eval.baseline import baseline_detect  # noqa: E402
from eval.weak_labels.make_holdout import load as load_holdout  # noqa: E402

OUT = ROOT / "eval" / "results" / "weak_labels.json"


def prf(tp: int, fp: int, fn: int) -> dict:
    p = tp / (tp + fp) if tp + fp else None
    r = tp / (tp + fn) if tp + fn else None
    f1 = 2 * p * r / (p + r) if p and r else None
    return {"tp": tp, "fp": fp, "fn": fn, "precision": round(p, 4) if p is not None else None,
            "recall": round(r, 4) if r is not None else None, "f1": round(f1, 4) if f1 is not None else None}


def run() -> dict:
    onto = get_ontology()
    tm = {v["off_tag"]: k for k, v in onto.allergens.items()}
    codes = sorted(load_holdout())
    rows = []
    for code in codes:
        p = off_index.get(code)
        if p is None:
            continue
        text, lang = off_index.ingredients(p)
        r = analyze_ingredients(text, use_llm=False, use_dense=False)
        b = baseline_detect(text)
        flagged = set(r.contains) | set(r.may_contain)
        hints = [h["allergen"] for h in trace_model.hints(text, p["categories"], p["brand_tag"], set(onto.allergens), flagged)]
        rows.append({"code": code, "lang": lang, "hints": hints,
                     "off_contains": {tm[t] for t in p["allergens_tags"] if t in tm},
                     "off_may": {tm[t] for t in p["traces_tags"] if t in tm},
                     "pipe_contains": set(r.contains), "pipe_may": set(r.may_contain),
                     "base_contains": set(b["contains"]), "base_may": set()})
    out = {"n_products": len(rows), "languages": dict(Counter(r["lang"] for r in rows)), "views": {}}
    for view in ("contains", "any"):
        res = {}
        for sysname in ("pipe", "base"):
            per, tot = {}, Counter()
            for a in onto.allergens:
                c = Counter()
                for r in rows:
                    truth = a in r["off_contains"] or (view == "any" and a in r["off_may"])
                    pred = a in r[f"{sysname}_contains"] or (view == "any" and a in r[f"{sysname}_may"])
                    c["tp"] += truth and pred
                    c["fp"] += pred and not truth
                    c["fn"] += truth and not pred
                per[a] = prf(c["tp"], c["fp"], c["fn"])
                tot.update(c)
            res[sysname] = {"pooled": prf(tot["tp"], tot["fp"], tot["fn"]), "per_allergen": per}
        out["views"][view] = {"pipeline": res["pipe"], "keyword_baseline": res["base"]}
    fired = Counter(a for r in rows for a in r["hints"])
    confirmed = Counter(a for r in rows for a in r["hints"] if a in r["off_may"])
    out["trace_hints"] = {"model": (trace_model.info() or {}).get("trained_at"), "fired": dict(fired),
                          "confirmed_by_off_traces": dict(confirmed),
                          "precision_lower_bound": round(sum(confirmed.values()) / sum(fired.values()), 4) if fired else None,
                          "note": "B1 hints on the holdout (never used in training). An empty OFF traces field may just "
                                  "mean nobody entered it, so this precision is a lower bound."}
    out["note"] = __doc__.strip().splitlines()[0]
    return out


def main() -> int:
    if off_index.path() != off_index.FULL:
        sys.exit("Needs the full OFF Spain index: run scripts/build_off_subset.py first.")
    res = run()
    OUT.write_text(json.dumps(res, indent=1) + "\n")
    print(f"Weak-label holdout: {res['n_products']} products {res['languages']}")
    for view, v in res["views"].items():
        for name, s in v.items():
            p = s["pooled"]
            print(f"  {view:<9}{name:<18} precision {p['precision']:.3f}  recall {p['recall']:.3f}  F1 {p['f1']:.3f}  "
                  f"(tp {p['tp']}, fp {p['fp']}, fn {p['fn']})")
    th = res["trace_hints"]
    print(f"  trace hints fired {sum(th['fired'].values())}, confirmed by OFF traces "
          f"{sum(th['confirmed_by_off_traces'].values())} (precision >= {th['precision_lower_bound']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
