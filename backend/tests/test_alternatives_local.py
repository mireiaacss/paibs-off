"""A4: offline alternatives from the shipped OFF Spain index."""
import pytest

from backend.app import alternatives, off_client, off_index
from backend.app.resolver import analyze_ingredients

pytestmark = pytest.mark.skipif(off_index.app_path() is None, reason="no OFF Spain index")

CASES = [("7622210449283", {"Milk", "Gluten"}), ("3017620422003", {"Milk", "Nuts"}), ("8412224028852", {"Gluten"})]


@pytest.mark.parametrize("code,restricted", CASES)
def test_local_alternatives_work_offline_and_pass_a_fresh_recheck(code, restricted):
    p = off_client.get_product(code, use_live=False)
    r = alternatives.recommend(p, p["ingredients_text"], restricted, [], use_live=False)
    assert r["status"] == "ok" and r["source"] == "local" and r["alternatives"]
    con = off_index._connect(str(off_index.app_path()))
    for a in r["alternatives"]:
        row = con.execute("SELECT * FROM products WHERE code=?", (a["barcode"],)).fetchone()
        text = off_index.ingredients(off_index.row_to_product(row))[0]
        rep = analyze_ingredients(text, use_llm=False, use_dense=False)
        assert not (set(rep.contains) | set(rep.may_contain)) & restricted
        assert not any(set(f.possible_allergens) & restricted for f in rep.review_flags)


def test_stale_precomputed_verdict_is_ignored(monkeypatch):
    """If the resolver changed after the index was built, candidates are re-read, never trusted."""
    p = {"ingredients_text": "harina de trigo, azúcar, leche", "resolver_version": "old",
         "resolved": {"contains": [], "may": [], "flags": []}}
    ok, why = alternatives._verify(p, {"Gluten"}, [])
    assert not ok and "Gluten" in why
    p["resolver_version"] = alternatives.resolver_version()
    assert alternatives._verify(p, {"Gluten"}, [])[0]   # a current precomputation is trusted
