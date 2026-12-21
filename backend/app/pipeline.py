"""
End-to-end scan orchestrator.

  barcode ──> Open Food Facts record ──> resolver(OFF text) + OFF tags ─┐
                                                                        ├─> cross-check ─┐
  photo ──> quality gate ──> VLM/OCR ──> resolver(label text) ──────────┘                ├─> profile match
  typed text ─────────────────────────> resolver(text) ──────────────────────────────────┘     + additives
                                                                                              + NOVA
                                                                                              + alternatives
"""
from __future__ import annotations

import time

from . import additives, alternatives, priors, trace_model, explanations, freshness, grounding, off_client, ocr, photo_quality, settings
from .crosscheck import crosscheck
from .matcher import match
from .nova import estimate_nova
from .resolver import analyze_ingredients, merge_off_tags
from .schemas import AllergenReport, Evidence


def _union(primary: AllergenReport, secondary: AllergenReport) -> AllergenReport:
    """When in doubt, warn: allergens from the OFF record are added to the label's findings."""
    from .resolver import _aggregate
    ev = [e for f in primary.findings for e in f.evidence]
    for f in secondary.findings:
        for e in f.evidence:
            ev.append(Evidence(**{**e.model_dump(), "note": "From the Open Food Facts record"}))
    merged = primary.model_copy(deep=True)
    merged.findings = _aggregate(ev, None)
    merged.contains = [f.allergen for f in merged.findings if f.section == "contains"]
    merged.may_contain = [f.allergen for f in merged.findings if f.section == "may_contain"]
    return merged


def scan(*, profiles: list[dict], barcode: str | None = None, image_bytes: bytes | None = None,
         image_mime: str = "image/jpeg", text: str | None = None, sensitivity: str = "maximum",
         live_alternatives: bool = True, use_live_off: bool = True, skip_quality_gate: bool = False) -> dict:
    t0 = time.perf_counter()
    timings: dict = {}
    product = quality = ocr_out = None

    if barcode:
        t = time.perf_counter()
        product = off_client.get_product(barcode, use_live=use_live_off)
        timings["off_lookup_ms"] = round((time.perf_counter() - t) * 1000)
    snapshot_change = freshness.snapshot_check(product) if product else None

    label_text = ""
    if text and text.strip():
        label_text = text.strip()
        input_mode = "text"
    elif image_bytes:
        input_mode = "photo"
        quality = photo_quality.assess(image_bytes)
        if not quality["ok"] and not skip_quality_gate:
            return {"status": "retake", "quality": quality, "product": product, "safety_banner": settings.SAFETY_BANNER}
        t = time.perf_counter()
        ocr_out = ocr.read_label(image_bytes, image_mime)
        timings["ocr_ms"] = round((time.perf_counter() - t) * 1000)
        if not ocr_out["text"]:
            return {"status": "unreadable", "quality": quality, "ocr": ocr_out, "product": product,
                    "safety_banner": settings.SAFETY_BANNER}
        label_text = ocr_out["text"]
    else:
        input_mode = "barcode"

    off_text = (product or {}).get("ingredients_text", "") if (product or {}).get("found") else ""
    t = time.perf_counter()
    off_report = None
    if product and product.get("found"):
        off_report = merge_off_tags(analyze_ingredients(off_text), product.get("allergens_tags"), product.get("traces_tags"))
    label_report = analyze_ingredients(label_text) if label_text else None
    if label_report is not None and ocr_out is not None and input_mode == "photo":
        flag = ocr.completeness_flag(ocr_out)
        if flag:
            label_report.review_flags.insert(0, flag)
    timings["resolver_ms"] = round((time.perf_counter() - t) * 1000)

    if label_report is not None and off_report is not None:
        cross = crosscheck(label_report, label_text, off_report, off_text, product.get("ingredients_lang", ""))
        final = _union(label_report, off_report)
    elif label_report is not None:
        cross = None
        final = label_report
    elif off_report is not None:
        cross = {"status": "unavailable", "message": "Photograph the ingredient panel to cross-check this database record.",
                 "label_only": [], "off_only": [], "section_changes": [], "ingredient_similarity": None}
        final = off_report
    else:
        final = analyze_ingredients("")
        cross = None

    primary_text = label_text or off_text
    verdict = match(final, profiles, sensitivity)
    adds = additives.find_additives(" ".join(filter(None, [label_text, off_text])), (product or {}).get("additives_tags"))
    nova = ({"group": product["nova_group"], "estimated": False, "markers": [], "method": "Open Food Facts"}
            if product and product.get("nova_group") else estimate_nova(primary_text))
    restricted = {a for p in profiles for a in p.get("allergens", [])}
    exclusions = [e for p in profiles for e in p.get("custom_exclusions", [])]
    t = time.perf_counter()
    alts = alternatives.recommend(product if (product or {}).get("found") else None, primary_text, restricted,
                                  exclusions, use_live=live_alternatives and use_live_off)
    timings["alternatives_ms"] = round((time.perf_counter() - t) * 1000)
    timings["total_ms"] = round((time.perf_counter() - t0) * 1000)

    flagged = set(final.contains) | set(final.may_contain) | {a for f in final.review_flags for a in f.possible_allergens}
    # OFF categories run general -> specific; with none, fall back to a category guessed from the text
    cat_tags = (product or {}).get("categories_tags") or alternatives._category_tags(None, primary_text)
    prior = priors.for_scan(cat_tags, restricted, flagged)
    # B1: amber hints only; computed after the verdict and never fed back into it
    trace_hints = trace_model.hints(primary_text, (product or {}).get("categories_tags") or [],
                                    trace_model.brand_tag((product or {}).get("brands", "")), restricted, flagged)

    label_dump = explanations.annotate(label_report.model_dump()) if label_report else None
    highlights = grounding.ground((ocr_out or {}).get("words"), label_dump, adds) if input_mode == "photo" else []
    if ocr_out:
        ocr_out = {k: v for k, v in ocr_out.items() if k != "words"}   # highlights carry what the UI needs

    return {
        "status": "ok", "input_mode": input_mode, "product": product, "quality": quality, "ocr": ocr_out,
        "highlights": highlights, "freshness": freshness.assess(product, cross, snapshot_change),
        "ingredient_text": primary_text, "label_text": label_text, "off_text": off_text,
        "report": explanations.annotate(final.model_dump()),
        "label_report": label_dump,
        "off_report": explanations.annotate(off_report.model_dump()) if off_report else None, "crosscheck": cross,
        "verdict": verdict, "additives": adds, "nova": nova, "alternatives": alts, "category_prior": prior, "trace_hints": trace_hints,
        "timings": timings,
        "safety_banner": settings.SAFETY_BANNER,
    }
