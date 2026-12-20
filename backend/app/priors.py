"""
A3: category risk priors ("In OFF Spain, 44% of chocolate biscuits say they may contain nuts, n=476").

Built by scripts/build_category_priors.py into data/off_es/category_priors.json; only categories with
n >= 30 are in the file. A prior is context, never evidence: it is shown as an information hint
for the family's allergens that the result did NOT already flag, and it never changes the verdict.
"""
from __future__ import annotations

import json
from functools import lru_cache

from . import settings
from .ontology import get_ontology

PATH = settings.DATA_DIR / "off_es" / "category_priors.json"
MIN_N = 30          # also enforced by the builder; checked again here
SHOW_MIN_PCT = 10.0  # below this a prior is noise for a hint


@lru_cache(maxsize=1)
def load() -> dict:
    try:
        return json.loads(PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"categories": {}}


def _name(entry: dict, lang: str) -> str:
    return entry.get(f"name_{lang}") or entry.get("name_en") or ""


def for_scan(category_tags: list[str], restricted: set, flagged: set) -> dict | None:
    """Pick the most specific category with a prior and describe the family's unflagged allergens."""
    cats = load().get("categories", {})
    for tag in reversed(category_tags or []):
        e = cats.get(tag)
        if not e or e.get("n", 0) < MIN_N:
            continue
        items = []
        onto = get_ontology().allergens
        for a, pct in sorted(e.get("may_pct", {}).items(), key=lambda kv: -kv[1]):
            if a not in restricted or a in flagged or pct < SHOW_MIN_PCT:
                continue
            en_name = onto[a]["label_en"].split(" (")[0].lower() if a in onto else a.lower()
            es_name = onto[a]["label_es"].lower() if a in onto else a.lower()
            items.append({
                "allergen": a, "may_pct": pct, "tone": "info",
                "en": f"In Open Food Facts Spain, {pct:.0f}% of products in “{_name(e, 'en')}” say they may contain "
                      f"{en_name} (n={e['n']}). This result did not find it: look for a “may contain” line on the pack.",
                "es": f"En Open Food Facts España, el {pct:.0f}% de los productos de “{_name(e, 'es')}” indican que "
                      f"pueden contener {es_name} (n={e['n']}). Este resultado no lo encontró: busca una frase "
                      f"«puede contener» en el envase.",
            })
        return {"category": tag, "name_en": _name(e, "en"), "name_es": _name(e, "es"), "n": e["n"],
                "items": items, "source": "Open Food Facts Spain (ODbL), "
                                          f"dump {str(load().get('dataset_revision', ''))[:8]}",
                "note": "Category statistics, not information about this product. They never change the verdict."}
    return None
