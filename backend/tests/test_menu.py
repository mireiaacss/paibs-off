"""Comprobar receta o menú."""
from fastapi.testclient import TestClient

from backend.app import menu
from backend.app.main import app

MENU = """Entrantes
Tortilla de patatas ...... 8,50 €
Croquetas caseras de jamón 9
Ensalada con nueces y queso de cabra - 11,00
Pulpo a la gallega 18 €
Postres
Tarta de queso
Fruta del tiempo"""


def test_menu_lines_get_parser_and_typical_recipe_warnings():
    r = menu.check(MENU, "menu")
    items = {i["text"]: i for i in r["items"]}
    assert "Tortilla de patatas" in items                         # price stripped
    assert items["Tortilla de patatas"]["typical"] == ["Eggs"]      # dish name hides the egg
    assert {"Milk", "Gluten"} <= set(items["Croquetas caseras de jamón"]["typical"])
    assert {"Milk", "Nuts"} <= set(items["Ensalada con nueces y queso de cabra"]["contains"])
    assert "Molluscs" in items["Pulpo a la gallega"]["contains"] + items["Pulpo a la gallega"]["typical"]
    tq = items["Tarta de queso"]                                  # longest dish name wins over «tarta»
    assert tq["dishes"][0]["dish"] == "tarta de queso"
    fr = items["Fruta del tiempo"]
    assert not fr["contains"] and not fr["typical"]


def test_typical_recipes_only_add_warnings():
    i = menu.check("Ensalada con huevo duro y mayonesa", "menu")["items"][0]
    assert "Eggs" in i["contains"] and "Eggs" not in i["typical"]   # already found: not repeated


def test_recipe_mode_reads_whole_text():
    r = menu.check("200 g de harina de trigo\n3 huevos\n100 ml de leche", "recipe")
    assert len(r["items"]) == 1 and {"Gluten", "Eggs", "Milk"} <= set(r["items"][0]["contains"])


def test_endpoint():
    c = TestClient(app)
    assert c.post("/api/check-text", json={"text": "Paella mixta", "mode": "menu"}).json()["items"][0]["typical"]
    assert c.post("/api/check-text", json={"text": "x", "mode": "bad"}).status_code == 422
    assert menu.check("", "menu")["status"] == "empty"
