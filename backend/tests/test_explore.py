"""Explorar: browsing the shipped index for the whole family."""
from fastapi.testclient import TestClient

from backend.app import explore
from backend.app.main import app

FAMILY = ["Milk", "Nuts", "Eggs", "Peanuts"]


def test_categories_have_products_and_spanish_names():
    cats = explore.categories()
    assert len(cats) >= 20
    assert all(c["n"] > 0 and c["name_es"] for c in cats)


def test_family_filter_never_shows_a_family_allergen():
    for tag in ("en:biscuits", "en:chocolates", "en:breakfast-cereals", "en:spreads"):
        r = explore.explore(tag, avoid=FAMILY, sort="popular", limit=100)
        assert r["status"] == "ok" and r["hidden_found"] > 0
        for item in r["items"]:
            assert not set(item["contains"] + item["may"] + item["unclear"]) & set(FAMILY), item
            assert item["readable"]


def test_unfiltered_view_keeps_everything_and_labels_it():
    r = explore.explore("en:biscuits", avoid=FAMILY, family_only=False, limit=100)
    assert r["hidden_found"] == 0 and r["total"] == r["pool"]
    assert any(set(i["contains"]) & set(FAMILY) for i in r["items"])


def test_custom_exclusion_hides_products_that_mention_it():
    r = explore.explore("en:biscuits", avoid=[], exclusions=["avena"], limit=100)
    assert r["hidden_found"] > 0


def test_sort_by_nutriscore_and_accent_insensitive_search():
    r = explore.explore("en:yogurts", avoid=[], family_only=False, sort="nutri", limit=100)
    grades = [explore.NUTRI_ORDER.get(i["nutriscore_grade"], 9) for i in r["items"]]
    assert grades == sorted(grades)
    assert explore.explore(q="galleta maria", avoid=[], family_only=False)["total"] >= 3


def test_endpoint():
    c = TestClient(app)
    assert c.get("/api/explore").status_code == 422
    r = c.get("/api/explore", params={"category": "en:pastas", "avoid": "Gluten,Eggs"}).json()
    assert r["status"] == "ok"
    assert all("Gluten" not in i["contains"] for i in r["items"])
    assert len(c.get("/api/explore/categories").json()) >= 20
