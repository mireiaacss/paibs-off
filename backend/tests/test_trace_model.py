"""B1: the trace-risk hint is optional, amber-only and never touches the verdict."""
import pytest

from backend.app import pipeline, trace_model

needs_model = pytest.mark.skipif(trace_model.load() is None, reason="model file not built")


def test_brand_tag():
    assert trace_model.brand_tag("LU, Prince") == "xx:lu"
    assert trace_model.brand_tag("Jardin Bio étic") == "xx:jardin-bio-etic"
    assert trace_model.brand_tag("") == ""


@needs_model
def test_scores_are_probabilities_and_may_contain_text_is_ignored():
    t = "Harina de trigo, azúcar, chocolate (pasta de cacao, azúcar), avellanas tostadas, leche en polvo."
    s1 = trace_model.scores(t, ["en:biscuits"], "")
    s2 = trace_model.scores(t + " Puede contener trazas de cacahuete y sésamo.", ["en:biscuits"], "")
    assert set(s1) == set(trace_model.info()["allergens"]) and all(0 <= v <= 1 for v in s1.values())
    assert s1 == s2   # the warning itself is not a feature (no label leakage)


@needs_model
def test_hints_skip_flagged_and_unrestricted_allergens():
    t = "Copos de avena, azúcar, chocolate negro (pasta de cacao, azúcar, emulgente: lecitina), aceite de girasol."
    cats = ["en:breakfasts", "en:cereals-and-their-products", "en:breakfast-cereals", "en:mueslis"]
    every = set(trace_model.info()["allergens"])
    assert all(h["tone"] == "amber" for h in trace_model.hints(t, cats, "", every, set()))
    assert trace_model.hints(t, cats, "", every, every) == []
    assert trace_model.hints(t, cats, "", set(), set()) == []


def test_missing_model_means_no_hints(monkeypatch):
    monkeypatch.setattr(trace_model, "load", lambda: None)
    assert trace_model.hints("harina, azúcar, cacao en polvo", [], "", {"Nuts"}, set()) == []


def test_hints_never_change_the_verdict(monkeypatch):
    prof = [{"name": "Ana", "allergens": ["Nuts", "Milk", "Soy", "Sesame", "Peanuts"]}]
    text = "Copos de avena, azúcar, cacao en polvo, aceite de girasol, sal."
    a = pipeline.scan(profiles=prof, text=text, use_live_off=False, live_alternatives=False)
    monkeypatch.setattr(trace_model, "hints", lambda *x, **k: [])
    b = pipeline.scan(profiles=prof, text=text, use_live_off=False, live_alternatives=False)
    assert a["verdict"] == b["verdict"] and a["report"] == b["report"]
