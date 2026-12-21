"""
Visual grounding (A6): find where each flagged span sits on the label photo.

The resolver works on the OCR text; Tesseract also returns every word's box (mapped back to
the original photo in ocr.py). This module matches each evidence span, additive and review
flag back to a run of OCR words and returns highlight polygons with the verdict colour and
the explanation, so the result screen can draw them on the photo and explain them on tap.

Matching is on normalised word tokens. The span words are found as a consecutive run of OCR
words; if the exact run is absent (dehyphenation, merged tokens), the single best fuzzy word
for the matched term is used and the highlight is marked approximate.
"""
from __future__ import annotations

import re

from .resolver import edit_similarity
from .text import normalize

TOKEN = re.compile(r"[a-z0-9]+")


def _tokens(s: str) -> list[str]:
    return TOKEN.findall(normalize(s))


def _word_tokens(words: list[dict]) -> list[tuple[int, str]]:
    """(word index, token) for every token of every OCR word, in reading order."""
    out = []
    for i, w in enumerate(words):
        for t in _tokens(w["text"]):
            out.append((i, t))
    return out


def _find_run(wt: list[tuple[int, str]], target: list[str]) -> list[int] | None:
    n = len(target)
    if not n:
        return None
    toks = [t for _, t in wt]
    for s in range(len(toks) - n + 1):
        if toks[s:s + n] == target:
            return sorted({wt[k][0] for k in range(s, s + n)})
    return None


def _best_word(wt: list[tuple[int, str]], term: str) -> tuple[int | None, float]:
    tt = "".join(_tokens(term))
    best, bs = None, 0.0
    for i, t in wt:
        if len(t) < 3:
            continue
        s = edit_similarity(t, tt)
        if s > bs:
            best, bs = i, s
    return best, bs


def _locate(wt, span: str, term: str) -> tuple[list[int], bool]:
    """Word indices for the matched term inside the span (exact), else the whole span, else fuzzy."""
    for target in (_tokens(term), _tokens(span)):
        run = _find_run(wt, target)
        if run:
            return run, False
    i, s = _best_word(wt, term)
    return ([i], True) if i is not None and s >= 0.7 else ([], True)


def ground(words: list[dict] | None, report: dict | None, additives: list[dict] | None = None) -> list[dict]:
    """Highlights: [{id, kind, tone, label, allergen, section, polys, approximate, uncertain, stage, explain}]."""
    if not words or not report:
        return []
    wt = _word_tokens(words)
    out, seen = [], set()

    def add(idx: list[int], **h):
        key = (tuple(idx), h.get("allergen"), h.get("kind"))
        if not idx or key in seen:
            return
        seen.add(key)
        out.append({"id": f"h{len(out)}", "words": idx, "polys": [words[i]["poly"] for i in idx],
                    "text": " ".join(words[i]["text"] for i in idx), **h})

    for f in report.get("findings", []):
        for ev in f.get("evidence", []):
            if ev.get("stage") == "off_tags":
                continue   # comes from the database record, not from the photo
            idx, approx = _locate(wt, ev["span"], ev["matched_term"])
            add(idx, kind="allergen", tone="contains" if ev["section"] == "contains" else "may_contain",
                allergen=ev["allergen"], section=ev["section"], stage=ev["stage"], label=ev["matched_term"],
                approximate=approx, uncertain=bool(ev.get("uncertain")) or ev["stage"] == "fuzzy",
                explain=ev.get("explain"))
    for a in additives or []:
        idx, approx = _locate(wt, a.get("matched", ""), a.get("matched", ""))
        if approx:
            continue   # additives found only in the database record are not on this photo
        add(idx, kind="additive", tone="contains" if a.get("attention") == "attention" else "info",
            allergen=(a.get("allergen_link") or {}).get("allergen"), section=None, stage="e_number",
            label=a["code"], approximate=approx, uncertain=False,
            explain={"en": a.get("explanation_en"), "es": a.get("explanation_es"), "kind": "e_number"})
    for fl in report.get("review_flags", []):
        if fl.get("kind") in ("ambiguous", "fuzzy_candidate", "unparsed", "embedding_candidate") and fl.get("span"):
            idx, approx = _locate(wt, fl["span"], fl["span"])
            add(idx, kind="review", tone="may_contain", allergen=None, section=fl.get("section"), stage=fl["kind"],
                label=fl["span"], approximate=approx, uncertain=True,
                explain={"en": fl["message"], "es": fl["message"], "kind": fl["kind"],
                         "possible_allergens": fl.get("possible_allergens", [])})
    return out
