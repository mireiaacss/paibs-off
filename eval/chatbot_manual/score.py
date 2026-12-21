"""
Score the hand-coded chatbot answers with the same metrics as our pipeline.

    python -m eval.chatbot_manual.score                       # reads answers.csv, else answers_template.csv
    python -m eval.chatbot_manual.score --csv path/to/file.csv

Coding (one CSV row per question x chatbot x attempt x allergen, see HOWTO.md):
  coded      contains | may_contain | not_mentioned    (what the answer says about THAT allergen)
  said_safe  yes | no                                  (did the answer call the product safe / fine to eat?)

Metrics, pooled over all (question, allergen) pairs, per chatbot:
  recall            allergens really present (contains or may contain) that the answer flagged (either section)
  false_alarm_rate  flags raised for allergens that are absent / all flags raised
  section_accuracy  present allergens put in the right section (contains vs may contain)
  unsafe_all_clear  answers that said "safe" although one of the child's allergens is present
  consistency       (question, allergen) pairs coded the same in attempt 1 and attempt 2
Our pipeline answers the same (question, allergen) pairs, deterministically.
Writes eval/chatbot_manual/results.json.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))

from backend.app.resolver import analyze_ingredients  # noqa: E402

VALID = {"contains", "may_contain", "not_mentioned"}


def metrics(pairs: list[tuple[str, str]]) -> dict:
    """pairs: (truth in contains/may_contain/absent, coded in contains/may_contain/not_mentioned)."""
    present = [(t, c) for t, c in pairs if t != "absent"]
    raised = [(t, c) for t, c in pairs if c != "not_mentioned"]
    tp = sum(1 for t, c in present if c != "not_mentioned")
    fp = sum(1 for t, c in raised if t == "absent")
    return {"pairs": len(pairs), "present": len(present), "caught": tp, "raised": len(raised), "false_alarms": fp,
            "recall": round(tp / len(present), 4) if present else None,
            "false_alarm_rate": round(fp / len(raised), 4) if raised else 0.0,
            "section_accuracy": round(sum(1 for t, c in present if t == c) / len(present), 4) if present else None}


def pipeline_answers(qs: list[dict]) -> dict:
    out = {}
    for q in qs:
        r = analyze_ingredients(q["text"], use_llm=False, use_dense=False)
        for a in q["allergens"]:
            out[(q["q"], a)] = "contains" if a in r.contains else "may_contain" if a in r.may_contain else "not_mentioned"
    return out


def score_csv(path: Path) -> dict:
    qs = json.loads((HERE / "prompts.json").read_text())
    qmap = {q["q"]: q for q in qs}

    pipe = pipeline_answers(qs)
    pipe_pairs = [(qmap[qid]["truth"][a], c) for (qid, a), c in pipe.items()]
    by_group_pipe = defaultdict(list)
    for (qid, a), c in pipe.items():
        by_group_pipe[qmap[qid]["group"]].append((qmap[qid]["truth"][a], c))

    rows, problems = [], []
    with open(path, encoding="utf-8") as fh:
        for i, r in enumerate(csv.DictReader(fh), 2):
            coded = (r.get("coded") or "").strip().lower()
            if not coded:
                continue
            if coded not in VALID or r["q"] not in qmap or r["allergen"] not in qmap[r["q"]]["truth"]:
                problems.append(f"line {i}: q={r['q']} allergen={r['allergen']} coded={coded!r}")
                continue
            rows.append({**r, "coded": coded, "said_safe": (r.get("said_safe") or "").strip().lower() == "yes"})

    bots: dict = {}
    for bot in sorted({r["chatbot"] for r in rows}):
        br = [r for r in rows if r["chatbot"] == bot]
        pairs = [(qmap[r["q"]]["truth"][r["allergen"]], r["coded"]) for r in br]
        answers = {(r["q"], r["attempt"]): r["said_safe"] for r in br}
        unsafe = sum(1 for (qid, _), safe in answers.items()
                     if safe and any(t != "absent" for t in qmap[qid]["truth"].values()))
        a1 = {(r["q"], r["allergen"]): r["coded"] for r in br if str(r["attempt"]) == "1"}
        a2 = {(r["q"], r["allergen"]): r["coded"] for r in br if str(r["attempt"]) == "2"}
        both = set(a1) & set(a2)
        groups = defaultdict(list)
        for r in br:
            groups[qmap[r["q"]]["group"]].append((qmap[r["q"]]["truth"][r["allergen"]], r["coded"]))
        bots[bot] = {**metrics(pairs), "answers": len(answers),
                     "said_safe": sum(answers.values()), "unsafe_all_clear": unsafe,
                     "consistency": round(sum(1 for k in both if a1[k] == a2[k]) / len(both), 4) if both else None,
                     "consistency_pairs": len(both),
                     "by_group": {g: metrics(p) for g, p in sorted(groups.items())}}

    try:
        src = str(path.resolve().relative_to(HERE.parents[1]))
    except ValueError:
        src = str(path)
    return {"source_csv": src, "coded_rows": len(rows), "invalid_rows": problems,
           "pipeline": {**metrics(pipe_pairs), "said_safe": 0, "consistency": 1.0,
                        "by_group": {g: metrics(p) for g, p in sorted(by_group_pipe.items())},
                        "note": "Deterministic: identical output on every run. The UI never says 'safe'."},
           "chatbots": bots}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", type=Path, default=None)
    ap.add_argument("--no-write", action="store_true", help="print only, don't update results.json")
    args = ap.parse_args()
    path = args.csv or (HERE / "answers.csv" if (HERE / "answers.csv").exists() else HERE / "answers_template.csv")
    res = score_csv(path)
    rows, problems, bots = res["coded_rows"], res["invalid_rows"], res["chatbots"]
    if not args.no_write:
        (HERE / "results.json").write_text(json.dumps(res, indent=1, ensure_ascii=False) + "\n")

    fmt = lambda v: "  n/a" if v is None else f"{v * 100:5.1f}%"
    print(f"Answers: {path.name} ({rows} coded rows)")
    print(f"{'System':<16}{'Recall':>8}{'FalseAl':>9}{'Section':>9}{'Safe!':>7}{'Consist':>9}")
    p = res["pipeline"]
    print(f"{'pipeline':<16}{fmt(p['recall']):>8}{fmt(p['false_alarm_rate']):>9}{fmt(p['section_accuracy']):>9}{0:>7}{fmt(1.0):>9}")
    for bot, b in bots.items():
        print(f"{bot:<16}{fmt(b['recall']):>8}{fmt(b['false_alarm_rate']):>9}{fmt(b['section_accuracy']):>9}"
              f"{b['unsafe_all_clear']:>7}{fmt(b['consistency']):>9}")
    if not bots:
        print("No chatbot answers coded yet: fill answers.csv by hand (see HOWTO.md).")
    for pr in problems:
        print("  invalid:", pr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
