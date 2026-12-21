"""A3: category priors are context only."""
from backend.app import pipeline, priors


def test_priors_file_only_has_n_at_least_30():
    cats = priors.load()["categories"]
    assert len(cats) > 100 and all(e["n"] >= 30 for e in cats.values())


def test_prior_lists_only_unflagged_family_allergens():
    p = priors.for_scan(["en:snacks", "en:sweet-snacks", "en:biscuits", "en:chocolate-biscuits"], {"Nuts", "Milk"}, {"Milk"})
    assert p["category"] == "en:chocolate-biscuits" and p["n"] >= 30
    assert [i["allergen"] for i in p["items"]] == ["Nuts"]
    assert "safe" not in (p["items"][0]["en"] + p["note"]).lower()


def test_prior_never_changes_the_verdict():
    prof = [{"name": "Ana", "allergens": ["Nuts"]}]
    text = "Harina de trigo, azúcar, cacao, aceite de girasol. Galletas de chocolate."
    r = pipeline.scan(profiles=prof, text=text, use_live_off=False, live_alternatives=False)
    assert r["verdict"]["overall"] != "contains"
    assert r["category_prior"] is None or all(i["tone"] == "info" for i in r["category_prior"]["items"])
