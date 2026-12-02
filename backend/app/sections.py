"""
Separates the "Ingredients" list from precautionary "May contain / Puede contener
trazas" statements, working on the original text so that spans keep accents.
"""
from __future__ import annotations

import re
import unicodedata

from .ontology import get_ontology


def fold(text: str) -> str:
    """Length-preserving fold: lower-case, accents stripped, one char per char."""
    out = []
    for ch in text:
        base = unicodedata.normalize("NFKD", ch)
        base = "".join(c for c in base if not unicodedata.combining(c)) or ch
        base = base[0] if base else ch
        out.append(" " if base.isspace() else base.lower())
    return "".join(out)


HEADER_RE = re.compile(r"(?<![a-z])(?:ingredientes|ingredients|ingredient list|ingredients list|ingredientes:|zutaten|ingredienti)\s*[:\-]?")
END_RE = re.compile(r"(?<![a-z])(?:informacion nutricional|valores nutricionales|valor energetico|nutrition(?:al)? (?:information|facts|declaration)|"
                    r"typical values|conservar en|consumir preferentemente|store in|best before|keep refrigerated|"
                    r"modo de empleo|instructions for use|peso neto|net weight|lote:|lot:)")
SENTENCE_BREAK = re.compile(r"(?<!\d)[.;!\n]|[.;!\n](?!\d)")


def extract_ingredient_block(raw: str) -> str:
    """Trim OCR output to the ingredient statement (after 'Ingredients:' and before nutrition info)."""
    if not raw:
        return ""
    f = fold(raw)
    start = 0
    m = HEADER_RE.search(f)
    if m:
        start = m.end()
    e = END_RE.search(f, start)
    end = e.start() if e else len(raw)
    return raw[start:end].strip(" :\n")


def split_sections(text: str) -> dict:
    """Return {"ingredients": str, "may_contain": [str], "triggers": [str]} from original-case text."""
    onto = get_ontology()
    trig = re.compile(r"(?<![a-z])(?:" + "|".join(onto.may_contain_patterns) + r")(?![a-z])")
    f = fold(text or "")
    main, clauses, triggers = [], [], []
    pos = 0
    while True:
        m = trig.search(f, pos)
        if not m:
            main.append(text[pos:])
            break
        main.append(text[pos:m.start()])
        e = SENTENCE_BREAK.search(f, m.end())
        end = e.start() if e else len(text)
        clause = text[m.end():end].strip(" :,")
        if clause:
            clauses.append(clause)
            triggers.append(text[m.start():m.end()].strip())
        pos = end
    return {"ingredients": " ".join(p.strip() for p in main if p.strip()).strip(),
            "may_contain": clauses, "triggers": triggers}
