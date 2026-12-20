"""Comprobar receta o carta: dish dictionary, menus, recipes, and never erroring on user text."""
import json

import pytest
from fastapi.testclient import TestClient

from backend.app import menu, settings
from backend.app.main import app

MENU = """Entrantes
Tortilla de patatas ...... 8,50 €
Croquetas caseras de jamón 9
Ensalada con nueces y queso de cabra - 11,00
Pulpo a la gallega 18 €
Postres
Tarta de queso
Fruta del tiempo"""

# (menu line, allergens it must at least warn about (contains ∪ always ∪ often), allergens that must be "always")
DISHES = [
    ("tortilla de patatas", {"Eggs"}, {"Eggs"}),
    ("Truita de patates", {"Eggs"}, {"Eggs"}),
    ("Croquetas de jamón", {"Milk", "Gluten", "Eggs"}, {"Milk", "Gluten"}),
    ("Croquetas de bacalao", {"Milk", "Gluten", "Fish"}, {"Fish"}),
    ("Paella", {"Crustaceans", "Molluscs", "Fish"}, set()),
    ("Paella de marisco", {"Crustaceans", "Molluscs"}, {"Crustaceans", "Molluscs"}),
    ("Fideuà", {"Gluten", "Crustaceans", "Eggs"}, {"Gluten"}),
    ("Alioli", {"Eggs"}, set()),
    ("Salmorejo cordobés", {"Gluten", "Eggs"}, {"Gluten"}),
    ("Gazpacho andaluz", {"Gluten"}, set()),
    ("Ajoblanco", {"Nuts", "Gluten"}, {"Nuts"}),
    ("Ensaladilla rusa", {"Eggs", "Fish"}, {"Eggs"}),
    ("Calamares a la romana", {"Molluscs", "Gluten"}, {"Molluscs", "Gluten"}),
    ("Gambas al ajillo", {"Crustaceans"}, {"Crustaceans"}),
    ("Calçots amb romesco", {"Nuts", "Gluten"}, {"Nuts"}),
    ("Crema catalana", {"Milk", "Eggs"}, {"Milk", "Eggs"}),
    ("Tarta de Santiago", {"Nuts", "Eggs"}, {"Nuts", "Eggs"}),
    ("Pollo en pepitoria", {"Eggs", "Nuts"}, {"Eggs", "Nuts"}),
    ("Hummus casero", {"Sesame"}, {"Sesame"}),
    ("Pad thai de pollo", {"Peanuts"}, set()),
    ("Pizza margarita", {"Gluten", "Milk"}, {"Gluten", "Milk"}),
    ("Espaguetis a la carbonara", {"Gluten", "Eggs"}, {"Gluten", "Eggs"}),
    ("Sushi variado", {"Fish", "Soy", "Sesame"}, set()),
    ("Hamburguesa con queso", {"Gluten", "Milk", "Sesame"}, {"Gluten"}),
    ("Pan amb tomàquet", {"Gluten"}, {"Gluten"}),
    ("Churros con chocolate", {"Gluten", "Milk"}, {"Gluten"}),
    ("Steak tartar", {"Eggs", "Mustard"}, {"Eggs", "Mustard"}),
]


@pytest.mark.parametrize("line,warn,always", DISHES, ids=[d[0] for d in DISHES])
def test_dish_dictionary(line, warn, always):
    i = menu.check(line, "menu")["items"][0]
    got = set(i["contains"]) | set(i["may_contain"]) | set(i["typical_always"]) | set(i["typical_often"])
    assert warn <= got, (line, got)
    assert always <= set(i["contains"]) | set(i["typical_always"]), (line, i["typical_always"])
    assert not i["unknown"]


def test_dictionary_size_and_shape():
    data = json.loads((settings.DATA_DIR / "dishes" / "dishes.json").read_text(encoding="utf-8"))
    assert len(data["dishes"]) >= 150
    names = [n for d in data["dishes"] for n in d["names"]]
    assert len(names) == len(set(names)), "a dish name appears twice"
    allowed = {"Gluten", "Crustaceans", "Eggs", "Fish", "Peanuts", "Soy", "Milk", "Nuts", "Celery", "Mustard",
               "Sesame", "Sulphites", "Lupin", "Molluscs"}
    for d in data["dishes"]:
        assert set(d["always"]) <= allowed and set(d["often"]) <= allowed and d["receta"]
        assert not set(d["always"]) & set(d["often"])


def test_menu_lines_get_parser_and_typical_recipe_warnings():
    r = menu.check(MENU, "menu")
    items = {i["text"]: i for i in r["items"]}
    assert "Entrantes" not in items and "Postres" not in items     # headings skipped
    assert items["Tortilla de patatas"]["typical_always"] == ["Eggs"]   # price stripped, dish name hides the egg
    assert {"Milk", "Gluten"} <= set(items["Croquetas caseras de jamón"]["typical"])
    assert {"Milk", "Nuts"} <= set(items["Ensalada con nueces y queso de cabra"]["contains"])
    assert "Molluscs" in items["Pulpo a la gallega"]["contains"] + items["Pulpo a la gallega"]["typical"]
    assert items["Tarta de queso"]["dishes"][0]["dish"] == "tarta de queso"   # longest name wins over «tarta»
    fr = items["Fruta del tiempo"]
    assert not fr["contains"] and not fr["typical"] and not fr["unknown"]


def test_unknown_dish_is_flagged_not_cleared():
    i = menu.check("Plato sorpresa del chef Zumbo 12 €", "menu")["items"][0]
    assert i["unknown"] and not i["contains"] and not i["typical"]


def test_typical_recipes_only_add_warnings():
    i = menu.check("Ensalada con huevo duro y mayonesa", "menu")["items"][0]
    assert "Eggs" in i["contains"] and "Eggs" not in i["typical"]   # already found: not repeated


def test_recipe_mode_reads_whole_text():
    r = menu.check("200 g de harina de trigo\n3 huevos\n100 ml de leche", "recipe")
    assert len(r["items"]) == 1 and {"Gluten", "Eggs", "Milk"} <= set(r["items"][0]["contains"])


@pytest.mark.parametrize("text", ["", "   ", "€€€ 12,00", "x" * 50_000, "💥🔥", "1\n2\n3", "<script>alert(1)</script>",
                                  "\n".join(f"Plato {i}" for i in range(200))])
def test_never_errors(text):
    r = menu.check(text, "menu")
    assert r["status"] in ("ok", "empty") and len(r["items"]) <= menu.MAX_ITEMS


def test_endpoint():
    c = TestClient(app)
    assert c.post("/api/check-text", json={"text": "tortilla de patatas", "mode": "menu"}).json()["items"][0]["typical_always"] == ["Eggs"]
    assert c.post("/api/check-text", json={"text": "x", "mode": "bad"}).status_code == 422
    assert menu.check("", "menu")["status"] == "empty"
