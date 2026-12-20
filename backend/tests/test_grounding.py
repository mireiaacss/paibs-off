"""A6 visual grounding + B3 OCR geometry."""
import numpy as np

from backend.app import grounding, ocr, pipeline
from eval.render import render_label


def test_highlights_land_on_the_photo():
    img = render_label("Harina de trigo, azúcar, caseinato sódico, conservante (E-220). Puede contener avellana.", "es",
                       seed=3, degrade="perspective")
    r = pipeline.scan(profiles=[], image_bytes=img, live_alternatives=False, use_live_off=False)
    assert r["status"] == "ok"
    hs = r["highlights"]
    by = {(h["kind"], h.get("allergen")): h for h in hs}
    assert ("allergen", "Gluten") in by and ("allergen", "Milk") in by and ("allergen", "Nuts") in by
    assert by[("allergen", "Nuts")]["tone"] == "may_contain"
    assert by[("allergen", "Milk")]["explain"]["en"]
    for h in hs:
        for poly in h["polys"]:
            assert len(poly) == 4 and all(0 <= x <= 1 and 0 <= y <= 1 for x, y in poly)
    assert "words" not in (r["ocr"] or {})


def test_fuzzy_match_is_marked_uncertain():
    words = [{"text": t, "poly": [[0, 0], [1, 0], [1, 1], [0, 1]], "conf": 0.9} for t in ["Azúcar,", "caselnato", "sódico"]]
    report = {"findings": [{"evidence": [{"stage": "fuzzy", "span": "caselnato sódico", "matched_term": "caseinato",
                                          "section": "contains", "allergen": "Milk", "uncertain": True}]}],
              "review_flags": []}
    h = grounding.ground(words, report)
    assert h and h[0]["uncertain"] and h[0]["words"] == [1, 2]


def test_rectify_finds_the_label_panel():
    import cv2
    img = cv2.imdecode(np.frombuffer(render_label("Agua, sal", "es", seed=9000, degrade="perspective"), np.uint8), 1)
    _, H, found = ocr.rectify(img)
    assert found and H.shape == (3, 3)
