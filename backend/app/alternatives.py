"""
Alternatives recommender (live Open Food Facts + ML ranking; no hardcoded items).

1. Candidate generation: OFF search for the scanned product's most specific
   categories, Spain first then worldwide, excluding the family's allergen and
   trace tags.
2. Verification: every candidate's ingredient list is re-parsed by our own resolver
   (OFF tags are crowdsourced and often incomplete). Candidates with a restricted
   allergen, an ambiguous term that could hide one, a custom exclusion, or no
   ingredient list at all are dropped.
3. Ranking: semantic similarity to the scanned product (name + category + ingredients,
   dense embeddings when installed, char n-gram TF-IDF otherwise) combined with lower
   NOVA group (official or estimated) and better Nutri-Score.
"""
from __future__ import annotations

import re

import requests

from . import off_client, settings
from .embeddings import text_similarity_matrix
from .nova import estimate_nova
from .ontology import get_ontology
from .resolver import analyze_ingredients
from .text import normalize

NUTRI = {"a": 1.0, "b": 0.75, "c": 0.5, "d": 0.25, "e": 0.0}
W_SIM, W_NOVA, W_NUTRI = 0.55, 0.25, 0.20
MIN_SIMILARITY = 0.10
RELATIVE_SIMILARITY = 0.5   # must be at least half as similar as the closest candidate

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


def _verify(p: dict, restricted: set, exclusions: list[str]) -> tuple[bool, str]:
    text = p.get("ingredients_text", "")
    if len(normalize(text)) < 8:
        return False, "no ingredient list to verify"
    rep = analyze_ingredients(text, use_llm=False, use_dense=False)
    hit = (set(rep.contains) | set(rep.may_contain)) & restricted
    if hit:
        return False, f"our parser found {', '.join(sorted(hit))}"
    for f in rep.review_flags:
        if set(f.possible_allergens) & restricted:
            return False, f"'{f.span}' could hide {', '.join(sorted(set(f.possible_allergens) & restricted))}"
    norm = normalize(text + " " + p.get("product_name", ""))
    for ex in exclusions:
        if re.search(rf"(?<![a-z]){re.escape(normalize(ex))}", norm):
            return False, f"contains your exclusion '{ex}'"
    return True, ""


def recommend(product: dict | None, ingredient_text: str, restricted: set, exclusions: list[str] | None = None,
              limit: int = 4, use_live: bool = True) -> dict:
    exclusions = exclusions or []
    onto = get_ontology()
    tags = _category_tags(product, ingredient_text)
    base = {"categories": tags, "alternatives": [], "rejected": 0, "candidates": 0,
            "note": "Suggestions come from Open Food Facts and were re-checked against your family's profile. "
                    "Read the label of any alternative before buying."}
    if not tags:
        return {**base, "status": "no_category", "message": "We could not tell which product category to search."}
    if not use_live or settings.OFFLINE:
        return {**base, "status": "offline", "message": "Alternatives need a connection to Open Food Facts."}

    avoid_tags = {onto.allergens[a]["off_tag"] for a in restricted if a in onto.allergens}
    exclude = {(product or {}).get("barcode")}
    pool: list[dict] = []
    try:
        for tag in tags:
            for country in ("en:spain", None):
                for p in off_client.search_category(tag, avoid_tags, country):
                    if p["barcode"] not in exclude:
                        exclude.add(p["barcode"])
                        pool.append(p)
                if len(pool) >= 30:
                    break
            if len(pool) >= 30:
                break
    except (requests.RequestException, ValueError) as exc:
        return {**base, "status": "error", "message": f"Open Food Facts search failed ({exc.__class__.__name__})."}

    verified, rejected = [], 0
    for p in pool:
        ok, _ = _verify(p, restricted, exclusions)
        if ok:
            verified.append(p)
        else:
            rejected += 1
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
    return {**base, "status": "ok", "alternatives": scored[:limit], "candidates": len(pool), "rejected": rejected,
            "message": f"Checked {len(pool)} products in {tags[0].split(':')[-1].replace('-', ' ')}; "
                       f"{rejected} failed the allergen re-check."}
