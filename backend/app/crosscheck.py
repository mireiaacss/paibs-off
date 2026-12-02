"""
Dual verification: compare the physical label (photo/OCR) against the Open Food
Facts record for the same barcode. Any allergen disagreement is surfaced as a
prominent warning. The physical label is treated as the source of truth.
"""
from __future__ import annotations

from .ontology import get_ontology
from .schemas import AllergenReport
from .text import normalize, words


def _content_words(text: str) -> set:
    onto = get_ontology()
    return {w for w in words(normalize(text)) if len(w) >= 4 and w not in onto.stopwords}


def ingredient_similarity(a: str, b: str) -> float:
    wa, wb = _content_words(a), _content_words(b)
    if not wa or not wb:
        return 0.0
    return round(len(wa & wb) / len(wa | wb), 3)


def crosscheck(label: AllergenReport, label_text: str, off: AllergenReport | None, off_text: str,
               off_lang: str = "") -> dict:
    if off is None or not off_text.strip():
        return {"status": "unavailable", "label_only": [], "off_only": [], "section_changes": [],
                "ingredient_similarity": None,
                "message": "Open Food Facts has no ingredient list for this barcode, so the label could not be cross-checked."}
    if not label_text.strip():
        return {"status": "unavailable", "label_only": [], "off_only": [], "section_changes": [],
                "ingredient_similarity": None, "message": "No label photo to compare with the database record."}
    l_all = set(label.contains) | set(label.may_contain)
    o_all = set(off.contains) | set(off.may_contain)
    label_only = sorted(l_all - o_all)
    off_only = sorted(o_all - l_all)
    section_changes = sorted(a for a in l_all & o_all if (a in label.contains) != (a in off.contains))
    sim = ingredient_similarity(label_text, off_text)
    lang_note = ""
    if off_lang and label.language.get("code") not in ("und", off_lang):
        lang_note = f" The database text is in a different language ({off_lang}), so wording differences are expected."
    if label_only or off_only or section_changes:
        parts = []
        if label_only:
            parts.append(f"the label lists {', '.join(label_only)} but the database record does not")
        if off_only:
            parts.append(f"the database record lists {', '.join(off_only)} but the label photo does not")
        if section_changes:
            parts.append(f"{', '.join(section_changes)} moved between 'contains' and 'may contain'")
        return {"status": "disagree", "label_only": label_only, "off_only": off_only, "section_changes": section_changes,
                "ingredient_similarity": sim,
                "message": "The label and Open Food Facts disagree: " + "; ".join(parts) +
                           ". The recipe may have changed. Trust the physical label." + lang_note}
    if sim < 0.45 and not lang_note:
        return {"status": "text_differs", "label_only": [], "off_only": [], "section_changes": [],
                "ingredient_similarity": sim,
                "message": f"Allergens match, but only {sim:.0%} of the ingredient wording overlaps with the database record. "
                           "Check that you photographed the right product."}
    return {"status": "agree", "label_only": [], "off_only": [], "section_changes": [], "ingredient_similarity": sim,
            "message": "The label photo and the Open Food Facts record list the same allergens." + lang_note}
