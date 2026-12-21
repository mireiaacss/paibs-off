"""
Deterministic "why was this flagged?" explanations (no LLM), from data/explanations/ingredients.json.

Every piece of evidence in a scan result gets a short ES/EN explanation plus the kind of
link that produced it: the ontology entry, the E-number link, an OCR fuzzy match (always marked
uncertain) or the Open Food Facts tag.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache

from . import settings
from .text import normalize

PATH = settings.DATA_DIR / "explanations" / "ingredients.json"


@lru_cache(maxsize=1)
def _data() -> dict:
    if not PATH.exists():
        return {"terms": {}, "additives": {}}
    return json.loads(PATH.read_text(encoding="utf-8"))


def term(t: str) -> dict | None:
    return _data()["terms"].get(normalize(t))


def additive(code: str) -> dict | None:
    m = re.search(r"e[\s\-]?(\d{3,4}[a-z]*)", normalize(code))
    return _data()["additives"].get("e" + m.group(1)) if m else None


def explain_evidence(ev: dict) -> dict:
    stage, mt = ev.get("stage"), ev.get("matched_term", "")
    if stage == "e_number":
        rec = additive(mt) or term(mt)
        kind = "e_number"
    elif stage == "off_tags":
        return {"kind": "off_tag", "uncertain": False,
                "en": "Listed in the product's Open Food Facts allergen tags (crowd-sourced).",
                "es": "Aparece en las etiquetas de alérgenos de Open Food Facts (colaborativas)."}
    else:
        rec = term(mt)
        kind = "ontology" if stage in ("lexicon", "derivative") else stage
    en = f"“{mt}”: {rec['en']}." if rec else f"“{mt}” is linked to {ev.get('allergen')} in our ontology."
    es = f"«{mt}»: {rec['es']}." if rec else f"«{mt}» está vinculado a {ev.get('allergen')} en nuestra ontología."
    if stage == "fuzzy":
        en = f"Uncertain OCR match: {(ev.get('note') or '').rstrip('.')}. {en}"
        es = f"Coincidencia OCR incierta: se leyó como «{mt}». {es}"
    return {"kind": kind, "uncertain": bool(ev.get("uncertain")), "en": en.replace("..", "."), "es": es.replace("..", "."),
            "source": (rec or {}).get("source", "ontology")}


def annotate(report: dict | None) -> dict | None:
    """Add an `explain` block to every evidence item of a serialised AllergenReport (in place)."""
    if report:
        for f in report.get("findings", []):
            for ev in f.get("evidence", []):
                ev["explain"] = explain_evidence(ev)
    return report
