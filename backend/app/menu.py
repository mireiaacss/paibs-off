"""
Comprobar receta o carta: check pasted text (a recipe's ingredients or a restaurant menu).

- Recipe mode: the whole text is one ingredient list, read by the same parser as labels.
- Menu mode: one dish per line. Each line is parsed AND matched against a curated dictionary of
  ~190 Spanish, Catalan and international dishes (data/dishes/dishes.json), because menus name
  dishes rather than ingredients («tortilla de patatas» never says «huevo»). Each dish has
  "always" allergens («normalmente lleva») and "often" allergens («a menudo lleva»). Dish matches
  can only ADD amber "ask" warnings; they never clear anything.
- A line that matches no dish and contains no ingredient we know is "unknown": the app says
  «No reconocemos este plato: revisa sus ingredientes» instead of staying silent.
- Menu section headings («ENTRANTES», «Postres») are skipped.
- Never raises on user text: a line that fails to parse becomes an unknown item.
"""
from __future__ import annotations

import json
import logging
import re
from functools import lru_cache

from . import settings
from .ontology import get_ontology, term_regex
from .resolver import analyze_ingredients
from .text import normalize, words

log = logging.getLogger(__name__)
PATH = settings.DATA_DIR / "dishes" / "dishes.json"
MAX_ITEMS = 60
MAX_CHARS = 20_000
SPLIT = re.compile(r"\n|•|·|;|\s\|\s")
PRICE = re.compile(r"[\s.…_-]*\d+(?:[.,]\d{1,2})?\s*(?:€|eur|euros)?\s*$", re.I)
LEADER = re.compile(r"[.…_]{3,}")


@lru_cache(maxsize=1)
def _data() -> dict:
    return json.loads(PATH.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def _dishes() -> list[tuple[str, re.Pattern, dict]]:
    out = []
    for d in _data()["dishes"]:
        for n in d["names"]:
            out.append((n, re.compile(term_regex(normalize(n))), d))
    return sorted(out, key=lambda x: -len(x[0]))   # longest name first («tarta de queso» before «tarta»)


@lru_cache(maxsize=1)
def _headings() -> frozenset[str]:
    return frozenset(normalize(h) for h in _data()["headings"])


def dishes_in(text: str) -> list[dict]:
    """Dishes named in the text, longest names first; each matched span is masked so it isn't matched twice."""
    norm, found = normalize(text), []
    for name, rx, d in _dishes():
        if rx.search(norm):
            found.append({"dish": name, "always": d["always"], "often": d["often"], "receta": d["receta"],
                          "allergens": sorted(set(d["always"]) | set(d["often"]))})
            norm = rx.sub(lambda m: " " * len(m.group(0)), norm)
    return found


def _knows_food(text: str) -> bool:
    foods = get_ontology().food_words
    return any(w in foods for w in words(normalize(text)) if len(w) >= 3)


def _item(text: str) -> dict:
    try:
        r = analyze_ingredients(text, use_llm=False, use_dense=False)
        contains, may, flags = r.contains, r.may_contain, r.review_flags
    except Exception:                                  # never fail the whole check on one odd line
        log.exception("menu line could not be parsed: %r", text[:80])
        contains, may, flags = [], [], []
    dishes = dishes_in(text)
    found = set(contains) | set(may)
    always = sorted({a for d in dishes for a in d["always"]} - found)
    often = sorted({a for d in dishes for a in d["often"]} - found - set(always))
    unclear = [{"span": f.span, "possible": f.possible_allergens} for f in flags if f.possible_allergens]
    unknown = not dishes and not found and not unclear and not _knows_food(text)
    return {"text": text, "contains": contains, "may_contain": may, "unclear": unclear, "dishes": dishes,
            "typical_always": always, "typical_often": often, "typical": sorted(set(always) | set(often)),
            "unknown": unknown}


def _is_heading(line: str) -> bool:
    n = normalize(line).strip(" :")
    return n in _headings()


def check(text: str, mode: str = "menu") -> dict:
    text = (text or "").strip()[:MAX_CHARS]
    if not text:
        return {"status": "empty", "mode": mode, "items": []}
    if mode == "recipe":
        return {"status": "ok", "mode": mode, "items": [_item(text)]}
    lines = [PRICE.sub("", LEADER.sub(" ", l)).strip(" -–—*\t:") for l in SPLIT.split(text)]
    lines = [l for l in lines if len(normalize(l)) >= 3 and not _is_heading(l)]
    return {"status": "ok", "mode": mode, "items": [_item(l) for l in lines[:MAX_ITEMS]],
            "truncated": len(lines) > MAX_ITEMS}
