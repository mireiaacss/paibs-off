"""
Comprobar receta o menú: check pasted text (a recipe's ingredients or a restaurant menu).

- Recipe mode: the whole text is one ingredient list, read by the same parser as labels.
- Menu mode: one dish per line. Each line is parsed AND matched against a short list of typical
  recipes (data/dishes/typical_es.json), because menus name dishes rather than ingredients
  («tortilla» never says «huevo»). Typical-recipe matches can only add warnings.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache

from . import settings
from .ontology import term_regex
from .resolver import analyze_ingredients
from .text import normalize

PATH = settings.DATA_DIR / "dishes" / "typical_es.json"
MAX_ITEMS = 60
SPLIT = re.compile(r"\n|•|·|;|\s\|\s")
PRICE = re.compile(r"[\s.…-]*\d+(?:[.,]\d{1,2})?\s*(?:€|eur|euros)?\s*$", re.I)


@lru_cache(maxsize=1)
def _dishes() -> list[tuple[str, re.Pattern, list[str]]]:
    data = json.loads(PATH.read_text(encoding="utf-8"))["dishes"]
    out = [(n, re.compile(term_regex(n)), d["allergens"]) for d in data for n in d["names"]]
    return sorted(out, key=lambda x: -len(x[0]))   # longest name first («tarta de queso» before «tarta»)


def dishes_in(text: str) -> list[dict]:
    norm, found = normalize(text), []
    for name, rx, allergens in _dishes():
        if rx.search(norm):
            found.append({"dish": name, "allergens": allergens})
            norm = rx.sub(lambda m: " " * len(m.group(0)), norm)
    return found


def _item(text: str, with_dishes: bool) -> dict:
    r = analyze_ingredients(text, use_llm=False, use_dense=False)
    dishes = dishes_in(text) if with_dishes else []
    typical = sorted({a for d in dishes for a in d["allergens"]} - set(r.contains) - set(r.may_contain))
    return {"text": text, "contains": r.contains, "may_contain": r.may_contain,
            "unclear": [{"span": f.span, "possible": f.possible_allergens} for f in r.review_flags if f.possible_allergens],
            "dishes": dishes, "typical": typical}


def check(text: str, mode: str = "menu") -> dict:
    text = (text or "").strip()
    if not text:
        return {"status": "empty", "mode": mode, "items": []}
    if mode == "recipe":
        return {"status": "ok", "mode": mode, "items": [_item(text, with_dishes=True)]}
    lines = [PRICE.sub("", l).strip(" -–—*\t") for l in SPLIT.split(text)]
    lines = [l for l in lines if len(normalize(l)) >= 3][:MAX_ITEMS]
    return {"status": "ok", "mode": mode, "items": [_item(l, with_dishes=True) for l in lines],
            "truncated": len(lines) == MAX_ITEMS}
