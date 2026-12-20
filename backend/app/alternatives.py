"""
Alternatives recommender (local OFF Spain index first, live Open Food Facts as fallback).

1. Candidate generation: products in the scanned product's most specific categories
   from the local OFF Spain index (works offline, no API call). Only if fewer than
   MIN_LOCAL candidates pass the re-check does it fall back to the live OFF search
   (Spain first, then worldwide). The OFF allergen/trace tags of the family are
   excluded up front.
2. Verification: every candidate's ingredient list is re-parsed by our own resolver
   (OFF tags are crowdsourced and often incomplete). Candidates with a restricted
   allergen, an ambiguous term that could hide one, a custom exclusion, or no
   ingredient list at all are dropped.
3. Ranking: semantic similarity to the scanned product (name + category + ingredients,
   dense embeddings when installed, char n-gram TF-IDF otherwise) combined with lower
   NOVA group (official or estimated) and better Nutri-Score.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

import requests

from . import off_client, off_index, settings
from .embeddings import text_similarity_matrix
from .nova import estimate_nova
from .ontology import get_ontology
from .resolver import analyze_ingredients
from .text import normalize

NUTRI = {"a": 1.0, "b": 0.75, "c": 0.5, "d": 0.25, "e": 0.0}
W_SIM, W_NOVA, W_NUTRI = 0.55, 0.25, 0.20
MIN_SIMILARITY = 0.10
RELATIVE_SIMILARITY = 0.5   # must be at least half as similar as the closest candidate
MIN_LOCAL = 2               # verified local alternatives needed before skipping the live search
LOCAL_POOL = 120            # local candidates re-checked per category

# Used only when there is no barcode (photo / typed text): keyword -> OFF category tag.
TEXT_CATEGORY_HINTS = [
    (r"yogur|yogurt|yoghurt|skyr", "en:yogurts"), (r"galleta|biscuit|cookie", "en:biscuits"),
    (r"muesli|granola|cereal|copos|corn flakes", "en:breakfast-cereals"), (r"crema de cacao|nutella|spread|untable", "en:sweet-spreads"),
    (r"croissant|cruasan|bolleria|magdalena|muffin", "en:viennoiseries"), (r"chocolate", "en:chocolates"),
    (r"pasta|espagueti|spaghetti|macarron|semolina", "en:pastas"), (r"pan |bread|tostada", "en:breads"),
    (r"patatas fritas|crisps|chips", "en:crisps"), (r"surimi", "en:surimi"), (r"hummus", "en:hummus"),
    (r"tortita|rice cake|puffed", "en:puffed-cereal-cakes"), (r"refresco|soda|cola", "en:sodas"),
]


def _category_tags(product: dict | None, text: str) -> list[str]:
    tags = [t for t in (product or {}).get("categories_tags", []) if t.startswith("en:")]
    if tags:
        return tags[::-1][:2]
    norm = normalize(f"{(product or {}).get('product_name', '')} {text}")
    return [tag for pat, tag in TEXT_CATEGORY_HINTS if re.search(pat, norm)][:1]


def _descriptor(p: dict) -> str:
    cats = " ".join(t.split(":", 1)[-1].replace("-", " ") for t in p.get("categories_tags", [])[-2:])
    ingr = ", ".join(re.split(r"[,;]", p.get("ingredients_text", ""))[:6])
    return normalize(f"{p.get('product_name', '')} {p.get('product_name', '')} {cats} {ingr}")


@lru_cache(maxsize=1)
def resolver_version() -> str:
    """Hash of everything that decides the resolver's output; guards precomputed verdicts."""
    import hashlib
    h = hashlib.sha256()
    files = sorted((settings.DATA_DIR / "ontology").glob("*.json")) + [settings.ADDITIVES_PATH] + [
        Path(__file__).with_name(n) for n in ("resolver.py", "sections.py", "text.py", "ontology.py", "language.py",
                                              "embeddings.py", "additives.py")]
    for f in files:
        h.update(f.read_bytes())
    return h.hexdigest()[:16]


def _verdict(p: dict) -> dict:
    """The resolver's reading of a candidate: precomputed in the shipped index when still valid, else live."""
    pre = p.get("resolved")
    if pre and p.get("resolver_version") == resolver_version():
        return pre
    rep = analyze_ingredients(p.get("ingredients_text", ""), use_llm=False, use_dense=False)
    return {"contains": rep.contains, "may": rep.may_contain,
            "flags": [[f.span, f.possible_allergens] for f in rep.review_flags if f.possible_allergens]}


def _verify(p: dict, restricted: set, exclusions: list[str]) -> tuple[bool, str]:
    text = p.get("ingredients_text", "")
    if len(normalize(text)) < 8:
        return False, "no ingredient list to verify"
    v = _verdict(p)
    hit = (set(v["contains"]) | set(v["may"])) & restricted
    if hit:
        return False, f"our parser found {', '.join(sorted(hit))}"
    for span, possible in v["flags"]:
        if set(possible) & restricted:
            return False, f"'{span}' could hide {', '.join(sorted(set(possible) & restricted))}"
    norm = normalize(text + " " + p.get("product_name", ""))
    for ex in exclusions:
        if re.search(rf"(?<![a-z]){re.escape(normalize(ex))}", norm):
            return False, f"contains your exclusion '{ex}'"
    return True, ""


def _from_index(p: dict) -> dict:
    """Local index row -> the product shape used by the live client."""
    text, lang = off_index.ingredients(p)
    return {"barcode": p["code"], "product_name": p.get("name") or "Unnamed product", "brands": p.get("brand", ""),
            "ingredients_text": text, "ingredients_lang": lang, "allergens_tags": p.get("allergens_tags", []),
            "traces_tags": p.get("traces_tags", []), "categories_tags": p.get("categories", []),
            "nova_group": p.get("nova_group"), "nutriscore_grade": p.get("nutriscore_grade") or "unknown",
            "image_url": p.get("image_url", ""),
            "resolved": json.loads(p["resolved"]) if p.get("resolved") else None,
            "resolver_version": off_index.meta(app=True).get("resolver_version") if p.get("resolved") else None}


def _local_pool(tags: list[str], avoid_tags: set, exclude: set) -> list[dict]:
    pool = []
    for tag in tags:
        for row in off_index.by_category(tag, LOCAL_POOL):
            if row["code"] in exclude or set(row.get("allergens_tags", [])) & avoid_tags \
                    or set(row.get("traces_tags", [])) & avoid_tags:
                continue
            exclude.add(row["code"])
            pool.append(_from_index(row))
    return pool


def _live_pool(tags: list[str], avoid_tags: set, exclude: set) -> list[dict]:
    pool: list[dict] = []
    for tag in tags:
        for country in ("en:spain", None):
            for p in off_client.search_category(tag, avoid_tags, country):
                if p["barcode"] not in exclude:
                    exclude.add(p["barcode"])
                    pool.append(p)
            if len(pool) >= 30:
                return pool
    return pool


def recommend(product: dict | None, ingredient_text: str, restricted: set, exclusions: list[str] | None = None,
              limit: int = 4, use_live: bool = True) -> dict:
    exclusions = exclusions or []
    onto = get_ontology()
    tags = _category_tags(product, ingredient_text)
    base = {"categories": tags, "alternatives": [], "rejected": 0, "candidates": 0, "source": None,
            "note": "Suggestions come from Open Food Facts and were re-checked against your family's profile. "
                    "Read the label of any alternative before buying."}
    if not tags:
        return {**base, "status": "no_category", "message": "We could not tell which product category to search."}

    avoid_tags = {onto.allergens[a]["off_tag"] for a in restricted if a in onto.allergens}
    exclude = {(product or {}).get("barcode")}
    verified, rejected, pool, sources = [], 0, [], []

    def check(cands):
        nonlocal rejected
        for p in cands:
            ok, _ = _verify(p, restricted, exclusions)
            if ok:
                verified.append(p)
            else:
                rejected += 1

    local = _local_pool(tags, avoid_tags, exclude)
    if local:
        pool += local
        sources.append("local")
        check(local)
    if len(verified) < MIN_LOCAL and use_live and not settings.OFFLINE:
        try:
            live = _live_pool(tags, avoid_tags, exclude)
            pool += live
            sources.append("live")
            check(live)
        except (requests.RequestException, ValueError) as exc:
            if not verified:
                return {**base, "status": "error", "candidates": len(pool), "rejected": rejected,
                        "source": "+".join(sources) or None,
                        "message": f"Open Food Facts search failed ({exc.__class__.__name__})."}
    base["source"] = "+".join(sources) or None
    if not pool and (not use_live or settings.OFFLINE):
        return {**base, "status": "offline", "message": "No saved products in this category, and alternatives "
                                                       "beyond them need a connection to Open Food Facts."}
    if not verified:
        return {**base, "status": "none_found", "candidates": len(pool), "rejected": rejected,
                "message": "No product in this category passed our allergen re-check."}

    source = product if product and product.get("product_name") else {"product_name": "", "ingredients_text": ingredient_text,
                                                                         "categories_tags": tags}
    sims = text_similarity_matrix(_descriptor(source), [_descriptor(p) for p in verified])
    top = max(sims) or 1.0
    scored = []
    for p, sim in zip(verified, sims):
        if sim < MIN_SIMILARITY or sim < RELATIVE_SIMILARITY * top:
            continue
        nova = p.get("nova_group")
        nova_info = {"group": nova, "estimated": False} if nova else estimate_nova(p.get("ingredients_text", ""))
        g = nova_info.get("group") or 4
        nutri = p.get("nutriscore_grade", "unknown")
        score = W_SIM * (sim / top) + W_NOVA * (4 - g) / 3 + W_NUTRI * NUTRI.get(nutri, 0.3)
        reasons = [f"{sim:.0%} similar to the scanned product",
                   f"NOVA {g}{' (estimated)' if nova_info.get('estimated') else ''}"]
        if nutri in NUTRI:
            reasons.append(f"Nutri-Score {nutri.upper()}")
        scored.append({"barcode": p["barcode"], "name": p["product_name"], "brand": p.get("brands", ""),
                       "image_url": p.get("image_url", ""), "nutriscore_grade": nutri, "nova": nova_info,
                       "similarity": round(sim, 3), "score": round(score, 3), "reasons": reasons,
                       "ingredients_text": p.get("ingredients_text", "")[:240]})
    scored.sort(key=lambda a: -a["score"])
    where = {"local": "the offline OFF Spain index", "live": "Open Food Facts (live)",
             "local+live": "the offline OFF Spain index and Open Food Facts (live)"}.get(base["source"], "Open Food Facts")
    return {**base, "status": "ok", "alternatives": scored[:limit], "candidates": len(pool), "rejected": rejected,
            "message": f"Checked {len(pool)} products in {tags[0].split(':')[-1].replace('-', ' ')} from {where}; "
                       f"{rejected} failed the allergen re-check."}
