"""Multi-stage allergen resolver."""
from backend.app import llm, resolver
from backend.app.language import detect_language
from backend.app.resolver import analyze_ingredients
from backend.app.schemas import LLMDetection, LLMOutput


def run(text):
    return analyze_ingredients(text, use_llm=False, use_dense=False)


def test_hidden_derivatives_es_en():
    r = run("Azúcar, suero lácteo en polvo, caseinato sódico, lecitina de soja")
    assert set(r.contains) == {"Milk", "Soy"}
    spans = {e.span: e.allergen for f in r.findings for e in f.evidence}
    assert spans["caseinato sódico"] == "Milk"           # exact span is kept with accents
    assert set(run("Tofu, tahini, durum wheat semolina, celeriac").contains) == {"Soy", "Sesame", "Gluten", "Celery"}


def test_e_numbers_link_to_allergens():
    assert run("Dried apricots, preservative (E220)").contains == ["Sulphites"]
    assert run("Queso, conservante: E-1105").contains == ["Eggs", "Milk"]
    assert "Milk" in run("Sweetener (E966)").contains


def test_false_friends_not_flagged():
    r = run("Buckwheat flour, coconut milk, cocoa butter, lactic acid, nutmeg, calcium lactate")
    assert r.contains == [] and r.may_contain == []
    assert {"coconut milk", "cocoa butter", "buckwheat"} <= set(r.false_friends_ignored)


def test_plant_drink_still_flags_the_plant():
    r = run("Bebida de almendra: agua, leche de almendra 7%, sal")
    assert "Nuts" in r.contains and "Milk" not in r.contains


def test_may_contain_sections_and_contains_wins():
    r = run("Chocolate negro, almendras, leche. Puede contener trazas de cacahuete, leche y sésamo.")
    assert set(r.contains) == {"Nuts", "Milk"}
    assert set(r.may_contain) == {"Peanuts", "Sesame"}
    assert r.sections["triggers"] == ["Puede contener trazas de"]
    r2 = run("Maize, salt. Produced in a factory that also handles peanuts and sesame.")
    assert r2.contains == [] and set(r2.may_contain) == {"Peanuts", "Sesame"}


def test_decimal_comma_percentages_do_not_split_items():
    r = run("avellanas 13%, leche desnatada en polvo 8,7%, cacao desgrasado 7,4%")
    assert not [f for f in r.review_flags if f.kind == "unparsed"]


def test_ocr_damaged_words_recovered_by_fuzzy_stage():
    r = run("Harina de trlgo, caselnato sodico, sesarno")
    assert {"Gluten", "Milk", "Sesame"} <= set(r.contains)
    fuzzy = [e for f in r.findings for e in f.evidence if e.stage == "fuzzy"]
    assert fuzzy and all(e.uncertain for e in fuzzy)


def test_when_in_doubt_warn():
    r = run("Azúcar, aceite vegetal, aromas, E777, xyzzyquat")
    kinds = {f.kind for f in r.review_flags}
    assert {"ambiguous", "unknown_additive", "unparsed"} <= kinds
    assert any("Peanuts" in f.possible_allergens for f in r.review_flags)
    assert run("").review_flags[0].kind == "no_text"


def test_ambiguity_suppressed_once_allergen_confirmed():
    r = run("Soja, lecitina")
    assert "Soy" in r.contains
    assert not [f for f in r.review_flags if f.kind == "ambiguous" and f.possible_allergens == ["Soy"]]


def test_language_detection_and_warning():
    assert detect_language("Harina de trigo, azúcar, sal y aceite de girasol")["code"] == "es"
    assert detect_language("Wheat flour, sugar, salt and sunflower oil")["code"] == "en"
    r = run("Farine de blé, sucre, beurre, oeufs. Peut contenir des traces de fruits à coque.")
    assert r.language["code"] == "fr" and not r.language["supported"]
    assert r.review_flags[0].kind == "language"


def test_ingredient_header_and_nutrition_are_trimmed():
    r = run("CHOCO BAR 50 g. Ingredients: sugar, milk powder. Nutrition information per 100 g: energy 2000 kJ")
    assert r.contains == ["Milk"] and "energy" not in r.sections["ingredients"].lower()


def test_llm_stage_adds_only_verbatim_spans(monkeypatch):
    out = LLMOutput(detections=[
        LLMDetection(allergen="Fish", section="contains", span="garum", confidence=0.8, rationale="fermented fish sauce"),
        LLMDetection(allergen="Eggs", section="contains", span="invented span", confidence=0.99)])
    monkeypatch.setattr(llm, "is_configured", lambda: True)
    monkeypatch.setattr(llm, "_chat", lambda *a, **k: out.model_dump())
    r = analyze_ingredients("Water, garum, salt", use_llm=True, use_dense=False)
    assert r.contains == ["Fish"]                         # hallucinated "invented span" dropped
    ev = r.findings[0].evidence[0]
    assert ev.stage == "llm" and ev.uncertain
    assert next(s for s in r.stages if s.name == "llm").status == "ran"


def test_llm_skipped_without_key():
    r = analyze_ingredients("Water, salt")
    assert next(s for s in r.stages if s.name == "llm").status == "skipped"


def test_edit_similarity_is_ocr_aware():
    assert resolver.edit_similarity("rnilk", "milk") == 1.0
    assert resolver.edit_similarity("caselnato", "caseinato") == 1.0
    assert resolver.edit_similarity("salt", "milk") < 0.5


def test_v2_audit_fixes_from_non_holdout_products():
    """Errors found by the A2 hand-check of OFF Spain disagreements (eval/data_audit/disagreements_sample.csv)."""
    from backend.app.resolver import analyze_ingredients as a
    assert "Gluten" not in a("Sémola de maíz 73%, aceite de maíz, sal", use_llm=False, use_dense=False).contains
    assert "Gluten" in a("Sémola de trigo duro, agua", use_llm=False, use_dense=False).contains
    assert "Fish" not in a("relleno de batata confitada (boniato, azúcar)", use_llm=False, use_dense=False).contains
    assert "Milk" not in a("arnica montana flower extract, calendula", use_llm=False, use_dense=False).contains


def test_organic_footnote_is_not_the_ingredients_heading():
    """v2 audit bug: '*Ingredientes procedentes de agricultura ecológica' was taken as the heading, so the
    whole list before it was dropped (604 OFF Spain products, 676 allergen detections)."""
    from backend.app.resolver import analyze_ingredients as a
    from backend.app.sections import extract_ingredient_block as block
    t = "Cereales* (arroz integral*, bulgur de trigo*, copos de avena*), sésamo*, sal. *Ingredientes procedentes de agricultura ecológica."
    assert {"Gluten", "Sesame"} <= set(a(t, use_llm=False, use_dense=False).contains)
    assert block("Wheat flour*, sugar, milk powder. *ingredients from organic farming").startswith("Wheat")
    assert block("INGREDIENTES: harina de trigo, sal").startswith("harina")
    long_pack = "Pasta hecha en Italia, cocinar al dente, servir. " * 5 + "INFORMACION NUTRICIONAL por 100 g, energía. " * 3 \
        + "INGREDIENTES: sémola de trigo duro, agua, huevo fresco pasteurizado, sal."
    assert "Gluten" in a(long_pack, use_llm=False, use_dense=False).contains   # the real heading is still used
