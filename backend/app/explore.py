"""Explorar: browse the shipped OFF Spain index (trimmed, 11,691 products) by category or name, for the whole family.

Runs on the local index only, so it works offline. "Para tu familia" keeps a product only when our
resolver (the same check that vets alternatives) finds none of the family's allergens or exclusions in
its ingredient list AND Open Food Facts lists none of them as allergens or traces. Products without a
readable ingredient list are hidden from the filtered view and counted, never shown as clear.
"""
from __future__ import annotations

import sqlite3
from functools import lru_cache

from . import off_index
from .alternatives import _from_index, _verdict, _verify
from .text import normalize

# Curated browse categories (OFF tags with ≥40 products in the shipped index), Spanish/English names.
CATEGORIES: list[tuple[str, str, str]] = [
    ("en:breakfast-cereals", "Cereales de desayuno", "Breakfast cereals"),
    ("en:biscuits", "Galletas", "Biscuits"),
    ("en:chocolates", "Chocolates", "Chocolates"),
    ("en:cakes", "Bizcochos y pasteles", "Cakes"),
    ("en:yogurts", "Yogures", "Yogurts"),
    ("en:dairy-desserts", "Postres lácteos", "Dairy desserts"),
    ("en:ice-creams", "Helados", "Ice creams"),
    ("en:cheeses", "Quesos", "Cheeses"),
    ("en:milks", "Leches", "Milks"),
    ("en:breads", "Panes", "Breads"),
    ("en:pastas", "Pasta", "Pasta"),
    ("en:rices", "Arroces", "Rice"),
    ("en:legumes", "Legumbres", "Legumes"),
    ("en:salty-snacks", "Aperitivos salados", "Salty snacks"),
    ("en:nuts", "Frutos secos", "Nuts"),
    ("en:spreads", "Para untar", "Spreads"),
    ("en:sauces", "Salsas", "Sauces"),
    ("en:prepared-meats", "Embutidos y fiambres", "Cold cuts"),
    ("en:fishes-and-their-products", "Pescado", "Fish"),
    ("en:canned-fishes", "Conservas de pescado", "Canned fish"),
    ("en:meals", "Platos preparados", "Ready meals"),
    ("en:pizzas", "Pizzas", "Pizzas"),
    ("en:soups", "Sopas y cremas", "Soups"),
    ("en:baby-foods", "Alimentación infantil", "Baby food"),
    ("en:sodas", "Refrescos", "Soft drinks"),
]
TAGS = {c[0] for c in CATEGORIES}
OFF_TAGS = {"Milk": "en:milk", "Eggs": "en:eggs", "Gluten": "en:gluten", "Nuts": "en:nuts", "Peanuts": "en:peanuts",
            "Soy": "en:soybeans", "Sesame": "en:sesame-seeds", "Mustard": "en:mustard", "Celery": "en:celery",
            "Sulphites": "en:sulphur-dioxide-and-sulphites", "Lupin": "en:lupin", "Crustaceans": "en:crustaceans",
            "Molluscs": "en:molluscs", "Fish": "en:fish"}
NUTRI_ORDER = {"a": 0, "b": 1, "c": 2, "d": 3, "e": 4}
POOL = 600


def categories() -> list[dict]:
    p = off_index.app_path()
    counts: dict[str, int] = {}
    if p:
        con = sqlite3.connect(f"file:{p}?mode=ro", uri=True)
        counts = dict(con.execute(f"SELECT tag, COUNT(*) FROM product_categories WHERE tag IN ({','.join('?' * len(TAGS))}) "
                                  "GROUP BY tag", tuple(TAGS)).fetchall())
    return [{"tag": t, "name_es": es, "name_en": en, "n": counts.get(t, 0)} for t, es, en in CATEGORIES]


@lru_cache(maxsize=2)
def _names(path: str) -> list[tuple[str, str, int]]:
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    return [(code, normalize(f"{name or ''} {brand or ''}"), scans or 0)
            for code, name, brand, scans in con.execute("SELECT code, name, brand, unique_scans_n FROM products")]


def _search(q: str, limit: int) -> list[dict]:
    """Accent-insensitive search on product name and brand (every word must appear)."""
    p = off_index.app_path()
    words = [w for w in normalize(q).split() if len(w) >= 2][:5]
    if not p or not words:
        return []
    hits = sorted((n for n in _names(str(p)) if all(w in n[1] for w in words)), key=lambda n: -n[2])[:limit]
    con = sqlite3.connect(f"file:{p}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    rows = {r["code"]: r for r in con.execute(f"SELECT * FROM products WHERE code IN ({','.join('?' * len(hits))})",
                                               [h[0] for h in hits])} if hits else {}
    return [off_index.row_to_product(rows[h[0]]) for h in hits if h[0] in rows]


def explore(category: str | None = None, q: str = "", avoid: list[str] | None = None, exclusions: list[str] | None = None,
            family_only: bool = True, sort: str = "nutri", limit: int = 40, offset: int = 0) -> dict:
    avoid = [a for a in (avoid or []) if a in OFF_TAGS]
    exclusions = [e for e in (exclusions or []) if e.strip()]
    if q.strip():
        rows = _search(q, POOL)
        if category in TAGS:
            rows = [r for r in rows if category in r.get("categories", [])]
    elif category in TAGS:
        rows = off_index.by_category(category, POOL)
    else:
        return {"status": "bad_request", "items": [], "total": 0}
    restricted, avoid_tags = set(avoid), {OFF_TAGS[a] for a in avoid}
    items, hidden_found, hidden_unreadable = [], 0, 0
    for row in rows:
        p = _from_index(row)
        readable = len(normalize(p.get("ingredients_text", ""))) >= 8
        v = _verdict(p) if readable else {"contains": [], "may": [], "flags": []}
        tagged = (set(row.get("allergens_tags", [])) | set(row.get("traces_tags", []))) & avoid_tags
        if family_only and (restricted or exclusions):
            if not readable:
                hidden_unreadable += 1
                continue
            ok, _ = _verify(p, restricted, exclusions)
            if not ok or tagged:
                hidden_found += 1
                continue
        items.append({"barcode": p["barcode"], "name": p["product_name"], "brand": (p.get("brands") or "").split(",")[0],
                      "image_url": p.get("image_url", ""), "nutriscore_grade": (row.get("nutriscore_grade") or "").lower(),
                      "nova_group": row.get("nova_group"), "quantity": row.get("quantity") or "",
                      "contains": sorted(set(v["contains"]) | {k for k, tg in OFF_TAGS.items() if tg in row.get("allergens_tags", [])}),
                      "may": sorted(set(v["may"]) | {k for k, tg in OFF_TAGS.items() if tg in row.get("traces_tags", [])}),
                      "unclear": sorted({a for _, poss in v["flags"] for a in poss}), "readable": readable,
                      "scans": row.get("unique_scans_n") or 0})
    if sort == "nutri":
        items.sort(key=lambda x: (NUTRI_ORDER.get(x["nutriscore_grade"], 9), x["nova_group"] or 9, -x["scans"]))
    elif sort == "nova":
        items.sort(key=lambda x: (x["nova_group"] or 9, NUTRI_ORDER.get(x["nutriscore_grade"], 9), -x["scans"]))
    else:
        items.sort(key=lambda x: -x["scans"])
    return {"status": "ok", "total": len(items), "hidden_found": hidden_found, "hidden_unreadable": hidden_unreadable,
            "pool": len(rows), "items": items[offset:offset + limit], "offset": offset, "limit": limit,
            "index": {"products": len(_names(str(off_index.app_path()))), "source": "Open Food Facts España (ODbL)"}}


