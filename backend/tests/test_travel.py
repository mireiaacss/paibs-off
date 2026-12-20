"""Modo viaje: French, Italian, German and Portuguese labels (real Open Food Facts texts)."""
import pytest

from eval.runner import _ai, run_travel


def test_every_travel_language_keeps_full_recall():
    tr = run_travel()
    assert tr and tr["n_cases"] >= 30
    for lang, v in tr["by_language"].items():
        assert v["ai"]["n_cases"] >= 8, lang
        assert v["ai"]["recall"] == 1.0, (lang, tr["misses"])


@pytest.mark.parametrize("text", [
    "Leche en polvo, azúcar",          # Spanish «polvo» is powder, not octopus
    "Eis, Zucker, Eisen",              # German «Eis» (ice) and «Eisen» (iron) are not egg
    "Buchweizenmehl, Salz",            # buckwheat is not wheat
    "Kakaobutter, Zucker",             # cocoa butter is not milk
    "Kokosnussmilch, Wasser",          # coconut milk
    "Noce moscata, sale",              # nutmeg
    "Café en grano, agua",             # Spanish «grano» is not Italian wheat
])
def test_travel_terms_do_not_create_false_friends(text):
    r = _ai(text)
    assert set(r["contains"]) <= {"Milk"} and not r["may_contain"], (text, r["contains"])
    if "Leche" not in text:
        assert not r["contains"], (text, r["contains"])


@pytest.mark.parametrize("text,allergen", [
    ("Weizenmehl, Wasser", "Gluten"), ("Vollmilchpulver", "Milk"), ("Haselnusskerne", "Nuts"),
    ("Erdnüsse geröstet", "Peanuts"), ("Sojalecithin", "Soy"), ("Senfsaat", "Mustard"),
    ("farina di grano tenero", "Gluten"), ("latte scremato", "Milk"), ("nocciole", "Nuts"),
    ("leite em pó", "Milk"), ("amêndoas", "Nuts"), ("farinha de centeio", "Gluten"),
])
def test_travel_terms_are_found(text, allergen):
    assert allergen in _ai(text)["contains"]


def test_travel_may_contain_phrases():
    assert "Soy" in _ai("Mais, sale. Può contenere tracce di soia.")["may_contain"]
    assert "Nuts" in _ai("Zucker. Kann Spuren von Schalenfrüchten enthalten.")["may_contain"]
    assert "Gluten" in _ai("Leite, açúcar. Pode conter glúten.")["may_contain"]
