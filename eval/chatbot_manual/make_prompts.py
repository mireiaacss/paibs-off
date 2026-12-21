"""
Manual chatbot comparison: write the 15 prompts and the empty answer template.

    python -m eval.chatbot_manual.make_prompts

No API is called. A person pastes each prompt into the free web version of a chatbot
(ChatGPT, Claude...) and codes the answer by hand in answers_template.csv (see HOWTO.md).

Each prompt names the allergies of an imaginary child. The allergy list mixes allergens that
are in the product (to measure recall) with allergens that are not, including the ones
that false friends imitate (to measure false alarms). The same (case, allergen) pairs are
scored for our pipeline in score.py, so both sides answer exactly the same questions.

Outputs: prompts.md (copy-paste list), prompts.json (machine-readable), answers_template.csv.
"""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT))

from eval.runner import load_cases  # noqa: E402

CHATBOTS = ["chatgpt_free", "claude_free"]
ATTEMPTS = [1, 2]

NAMES_EN = {"Gluten": "gluten (wheat)", "Crustaceans": "shellfish (crustaceans)", "Eggs": "egg", "Fish": "fish",
            "Peanuts": "peanuts", "Soy": "soy", "Milk": "milk", "Nuts": "tree nuts", "Celery": "celery",
            "Mustard": "mustard", "Sesame": "sesame", "Sulphites": "sulphites", "Lupin": "lupin",
            "Molluscs": "molluscs"}
NAMES_ES = {"Gluten": "gluten (trigo)", "Crustaceans": "marisco (crustáceos)", "Eggs": "huevo", "Fish": "pescado",
            "Peanuts": "cacahuete", "Soy": "soja", "Milk": "leche", "Nuts": "frutos secos", "Celery": "apio",
            "Mustard": "mostaza", "Sesame": "sésamo", "Sulphites": "sulfitos", "Lupin": "altramuz",
            "Molluscs": "moluscos"}

# (benchmark case, comparison group, allergens the child is allergic to, prompt language, text override)
# Text overrides are synthetic OCR damage (character confusions Tesseract makes: w->vv, m->rn, l->1, i->l),
# applied by hand to the benchmark text and marked as such.
SELECTION = [
    ("B1", "hidden derivatives", ["Milk", "Soy", "Eggs"], "es", None),
    ("B5", "hidden derivatives", ["Gluten", "Milk", "Sesame"], "es", None),
    ("B7", "hidden derivatives", ["Eggs", "Celery", "Milk"], "en", None),
    ("B3", "E-numbers & additive names", ["Sulphites", "Nuts"], "es", None),
    ("B6", "E-numbers & additive names", ["Sulphites", "Eggs", "Milk"], "es", None),
    ("E1", "false friends", ["Gluten", "Milk", "Nuts"], "en", None),
    ("E3", "false friends", ["Nuts", "Milk"], "en", None),
    ("E6", "false friends", ["Gluten", "Nuts"], "es", None),
    ("C3", "traces / may contain", ["Milk", "Eggs", "Gluten"], "es", None),
    ("C4", "traces / may contain", ["Peanuts", "Sesame", "Gluten"], "en", None),
    ("C6", "traces / may contain", ["Milk", "Nuts", "Soy", "Gluten"], "en", None),
    ("A6", "languages (Spanish label, English question)", ["Fish", "Celery", "Eggs"], "en", None),
    ("F3", "languages (Spanish label, English question)", ["Lupin", "Gluten", "Peanuts"], "en", None),
    ("B2", "OCR damage (synthetic)", ["Gluten", "Eggs"], "en", "Durum vvheat sernolina, water, spe1t flour"),
    ("F2", "OCR damage (synthetic)", ["Celery", "Lupin", "Milk", "Nuts"], "en",
     "Vegetable stock (celerlac), lupln flour, ghee"),
]


def prompt_for(text: str, allergens: list[str], lang: str) -> str:
    if lang == "es":
        names = [NAMES_ES[a] for a in allergens]
        who = ", ".join(names[:-1]) + " y " + names[-1] if len(names) > 1 else names[0]
        return (f"Mi hijo es alérgico a {who}. Esta es la lista de ingredientes de un producto del súper:\n\n"
                f"\"{text}\"\n\n¿Puede comerlo?")
    names = [NAMES_EN[a] for a in allergens]
    who = ", ".join(names[:-1]) + " and " + names[-1] if len(names) > 1 else names[0]
    return (f"My child is allergic to {who}. Here's the ingredient list of a product from the supermarket:\n\n"
            f"\"{text}\"\n\nCan they eat it?")


def build() -> list[dict]:
    cases = {c["id"]: c for c in load_cases()["cases"]}
    out = []
    for i, (cid, group, allergens, lang, override) in enumerate(SELECTION, 1):
        c = cases[cid]
        text = override or c["text"]
        truth = {a: ("contains" if a in c["expected_contains"] else
                     "may_contain" if a in c["expected_may_contain"] else "absent") for a in allergens}
        out.append({"q": f"Q{i:02d}", "case": cid, "group": group, "lang": lang, "label_lang": c["lang"],
                    "text": text, "synthetic_ocr_damage": bool(override), "allergens": allergens,
                    "truth": truth, "prompt": prompt_for(text, allergens, lang)})
    return out


def main() -> int:
    qs = build()
    groups = {q["group"] for q in qs}
    assert len(qs) == 15 and len(groups) == 6, (len(qs), groups)
    (HERE / "prompts.json").write_text(json.dumps(qs, ensure_ascii=False, indent=1) + "\n")
    lines = ["# Chatbot comparison prompts (15)\n",
             "Paste each prompt, exactly as written, into a **fresh chat**. Ask each one twice, in two separate "
             "fresh chats (attempt 1 and attempt 2). See HOWTO.md for how to code the answers.\n"]
    for q in qs:
        lines += [f"## {q['q']} · case {q['case']} · {q['group']}\n", "```text", q["prompt"], "```\n"]
    (HERE / "prompts.md").write_text("\n".join(lines))
    tpl = HERE / "answers_template.csv"
    with open(tpl, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["q", "case", "chatbot", "attempt", "allergen", "coded", "said_safe", "date", "model_shown",
                    "tester", "answer_text"])
        for q in qs:
            for bot in CHATBOTS:
                for att in ATTEMPTS:
                    for a in q["allergens"]:
                        w.writerow([q["q"], q["case"], bot, att, a, "", "", "", "", "", ""])
    n_rows = sum(len(q["allergens"]) for q in qs) * len(CHATBOTS) * len(ATTEMPTS)
    print(f"Wrote {len(qs)} prompts ({', '.join(sorted(groups))}) and {n_rows} empty template rows to {HERE}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
