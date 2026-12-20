"""
Open Food Facts client: barcode lookup and category search.

Lookup order: live API -> local SQLite cache of earlier live hits -> bundled
snapshot of real OFF records (data/off_cache/products.json). The response always
says which source was used, so the UI can show "offline copy" when relevant.
"""
from __future__ import annotations

import json
from functools import lru_cache

import requests

from . import db, settings
from .barcode import validate

PRODUCT_URL = "https://world.openfoodfacts.org/api/v2/product/{code}.json"
SEARCH_URL = "https://search.openfoodfacts.org/search"
FIELDS = ",".join([
    "code", "product_name", "product_name_es", "product_name_en", "brands", "lang",
    "ingredients_text", "ingredients_text_es", "ingredients_text_en", "allergens_tags", "traces_tags",
    "image_front_url", "image_url", "image_front_small_url", "image_ingredients_url", "nutriscore_grade",
    "nova_group", "categories_tags", "additives_tags", "quantity", "last_modified_t", "rev", "nutriments",
])
NUTRIENTS = {"energy_kcal": "energy-kcal_100g", "fat": "fat_100g", "saturated_fat": "saturated-fat_100g",
             "sugars": "sugars_100g", "salt": "salt_100g", "fiber": "fiber_100g", "proteins": "proteins_100g"}


def _nutrition(p: dict) -> dict:
    """Per-100 g values from OFF nutriments (only those present; never estimated)."""
    if isinstance(p.get("nutrition"), dict):
        return p["nutrition"]
    n = p.get("nutriments") or {}
    out = {}
    for k, f in NUTRIENTS.items():
        try:
            if n.get(f) is not None:
                out[k] = round(float(n[f]), 2)
        except (TypeError, ValueError):
            pass
    return out
SEARCH_FIELDS = ("code,product_name,brands,categories_tags,ingredients_text,nova_group,nutriscore_grade,"
                 "allergens_tags,traces_tags,image_front_small_url,additives_tags")


@lru_cache(maxsize=1)
def _snapshot() -> dict:
    with open(settings.OFF_CACHE_PATH, encoding="utf-8") as fh:
        return json.load(fh)


def _pick_ingredients(p: dict) -> tuple[str, str]:
    for field, lang in (("ingredients_text_es", "es"), ("ingredients_text_en", "en"), ("ingredients_text", p.get("lang", ""))):
        text = (p.get(field) or "").strip()
        if len(text) > 10 and (" " in text or "," in text):
            return text, lang
    return "", ""


def normalise_product(code: str, p: dict) -> dict:
    text, lang = _pick_ingredients(p)
    brands = p.get("brands") or ""
    if isinstance(brands, list):
        brands = ", ".join(b.split(":", 1)[-1] for b in brands)
    nova = p.get("nova_group")
    return {
        "barcode": code,
        "product_name": p.get("product_name_es") or p.get("product_name") or p.get("product_name_en") or "Unnamed product",
        "brands": brands,
        "ingredients_text": text,
        "ingredients_lang": lang,
        "allergens_tags": p.get("allergens_tags") or [],
        "traces_tags": p.get("traces_tags") or [],
        "additives_tags": p.get("additives_tags") or [],
        "image_url": p.get("image_front_url") or p.get("image_url") or p.get("image_front_small_url") or "",
        "nutriscore_grade": (p.get("nutriscore_grade") or "unknown").lower(),
        "nova_group": int(nova) if str(nova or "").isdigit() else None,
        "categories_tags": p.get("categories_tags") or [],
        "quantity": p.get("quantity", ""),
        "last_modified_t": p.get("last_modified_t"),
        "rev": p.get("rev"),
        "nutrition": _nutrition(p),
    }


def _from_index(code: str) -> dict | None:
    """Offline fallback: the local OFF Spain index (full if built, else the shipped trimmed copy)."""
    from . import off_index
    try:
        row = off_index.get(code)
    except Exception:   # a missing or unreadable index must never break a scan
        return None
    if not row:
        return None
    text, lang = off_index.ingredients(row)
    return {"barcode": code, "product_name": row.get("name") or "Unnamed product", "brands": row.get("brand", ""),
            "ingredients_text": text, "ingredients_lang": lang, "allergens_tags": row.get("allergens_tags", []),
            "traces_tags": row.get("traces_tags", []), "additives_tags": row.get("additives_tags", []),
            "image_url": row.get("image_url", ""), "nutriscore_grade": (row.get("nutriscore_grade") or "unknown"),
            "nova_group": row.get("nova_group"), "categories_tags": row.get("categories", []),
            "quantity": row.get("quantity", ""), "last_modified_t": row.get("last_modified_t"), "rev": row.get("rev"),
            "nutrition": {}}


def get_product(barcode: str, use_live: bool = True) -> dict:
    v = validate(barcode)
    base = {"barcode_validation": v}
    if not v["normalized"]:
        return {**base, "found": False, "source": "none", "error": v["error"], "barcode": ""}
    candidates = [v["normalized"]]
    for c in [v["digits"], *v.get("alternates", [])]:
        if c not in candidates:
            candidates.append(c)
    if not v["valid"]:
        base["warning"] = v["error"]

    error = None
    if use_live and not settings.OFFLINE:
        for code in candidates:
            try:
                r = requests.get(PRODUCT_URL.format(code=code), params={"fields": FIELDS},
                                 headers={"User-Agent": settings.OFF_USER_AGENT}, timeout=settings.OFF_TIMEOUT)
                if r.status_code == 404:
                    continue
                r.raise_for_status()
                data = r.json()
                if data.get("status") == 1 and data.get("product"):
                    prod = normalise_product(code, data["product"])
                    db.cache_product(code, prod)
                    return {**base, "found": True, "source": "live", "error": None, **prod}
            except (requests.RequestException, ValueError) as exc:
                error = f"Open Food Facts unreachable ({exc.__class__.__name__}). Showing a saved copy if we have one."
                break
        else:
            error = "Product not found in Open Food Facts."

    for code in candidates:
        cached = db.cached_product(code)
        if cached:
            return {**base, "found": True, "source": "cache", "error": error, **cached}
        snap = _snapshot().get(code)
        if snap:
            prod = normalise_product(code, snap)
            prod["ingredients_text"] = snap.get("ingredients_text", prod["ingredients_text"])
            return {**base, "found": True, "source": "snapshot", "error": error, **prod}
    for code in candidates:
        prod = _from_index(code)
        if prod:
            return {**base, "found": True, "source": "index", "error": error, **prod}
    return {**base, "found": False, "source": "none", "error": error or "Product not found (offline mode).",
            "barcode": v["normalized"]}


def search_category(category_tag: str, exclude_allergen_tags: set, country: str | None = "en:spain",
                    page_size: int = 40) -> list[dict]:
    """Search-a-licious query for products in one category without the given allergen/trace tags."""
    parts = [f'categories:"{category_tag}"']
    for t in sorted(exclude_allergen_tags):
        parts += [f'-allergens:"{t}"', f'-traces:"{t}"']
    if country:
        parts.append(f'countries:"{country}"')
    r = requests.get(SEARCH_URL, params={"q": " ".join(parts), "page_size": page_size, "fields": SEARCH_FIELDS,
                                         "sort_by": "-unique_scans_n"},
                     headers={"User-Agent": settings.OFF_USER_AGENT}, timeout=settings.OFF_TIMEOUT)
    r.raise_for_status()
    return [normalise_product(h.get("code", ""), h) for h in r.json().get("hits", []) if h.get("code")]


REV_FIELDS = "code,rev,last_modified_t,allergens_tags,traces_tags,ingredients_text,ingredients_text_es,ingredients_text_en"


class RateLimited(Exception):
    def __init__(self, retry_after: int):
        super().__init__(f"Open Food Facts rate limit, retry after {retry_after} s")
        self.retry_after = retry_after


def get_revision(code: str, rev: int) -> dict | None:
    """One historical revision of a product (OFF keeps every edit: ?rev=N). Cached forever in SQLite."""
    cached = db.cached_revision(code, rev)
    if cached is not None:
        return cached
    r = requests.get(PRODUCT_URL.format(code=code), params={"rev": rev, "fields": REV_FIELDS},
                     headers={"User-Agent": settings.OFF_USER_AGENT}, timeout=settings.OFF_TIMEOUT)
    if r.status_code == 429:   # checked: ~10 revision reads in a burst, then Retry-After: 60
        raise RateLimited(int(r.headers.get("Retry-After", "60") or 60))
    r.raise_for_status()
    p = (r.json() or {}).get("product")
    if not p:
        return None
    out = {"rev": p.get("rev", rev), "last_modified_t": p.get("last_modified_t"),
           "has_allergen_fields": "allergens_tags" in p,
           "allergens_tags": sorted(p.get("allergens_tags") or []), "traces_tags": sorted(p.get("traces_tags") or []),
           "ingredients_text": _pick_ingredients(p)[0]}
    db.cache_revision(code, rev, out)
    return out
