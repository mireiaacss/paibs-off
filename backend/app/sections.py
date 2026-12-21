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


# "*Ingredientes procedentes de agricultura ecológica" is a footnote, not the list's heading.
# Found by the v2 OFF Spain audit: treating it as the heading dropped the whole list (A2, LOG.md).
FOOTNOTE_AFTER = re.compile(r"\s*(?:procedentes?|de (?:origen|agricultura|cultivo)|ecologic|biologic|organic|"
                            r"from organic|of organic|marcados|marked|indicated|senalados|certificad|bio\b)")


def _header(f: str) -> re.Match | None:
    for m in HEADER_RE.finditer(f):
        if "*" in f[max(0, m.start() - 2):m.start()] or FOOTNOTE_AFTER.match(f, m.end()):
            continue
        return m
    return None


def extract_ingredient_block(raw: str) -> str:
    """Trim OCR output to the ingredient statement (after 'Ingredients:' and before nutrition info)."""
    if not raw:
        return ""
    f = fold(raw)
    start = 0
    m = _header(f)
    if m:
        start = m.end()
        # Guard: a tiny remainder after a list-like prefix means the "heading" was not the heading.
        # Reading too much text only adds review flags; reading too little hides allergens.
        # In that case keep the whole text: cutting at a nutrition heading could drop the real list.
        if len(f) - start < min(80, 0.25 * len(f)) and f[:m.start()].count(",") >= 3:
            return raw.strip(" :\n")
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
