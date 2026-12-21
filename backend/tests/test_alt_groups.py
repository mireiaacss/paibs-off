from backend.app.alt_groups import cover, group_alternatives

P = ["lucia", "mateo", "pablo"]
c = lambda code, who, score=0.5: {"barcode": code, "works_for": who, "score": score}


def test_para_todos_first_and_no_cover_needed():
    r = group_alternatives([c("a", P, 0.4), c("b", ["lucia"], 0.9)], P)
    assert [x["barcode"] for x in r["para_todos"]] == ["a"]
    assert r["cover"] == []


def test_groups_by_who_is_left_out_fewest_first():
    r = group_alternatives([c("a", ["lucia", "mateo"]), c("b", ["lucia"]), c("d", ["mateo", "lucia"], 0.9)], P)
    assert r["groups"][0]["left_out"] == ["pablo"]
    assert [x["barcode"] for x in r["groups"][0]["alternatives"]] == ["d", "a"]   # best score first
    assert r["groups"][1]["left_out"] == ["mateo", "pablo"]


def test_cover_finds_two_products_that_feed_everyone():
    cands = [c("a", ["lucia", "mateo"], 0.9), c("b", ["pablo"], 0.2), c("d", ["mateo", "pablo"], 0.8)]
    assert {x["barcode"] for x in cover(cands, P)} == {"a", "d"}            # best total score among pairs


def test_cover_empty_when_impossible_and_ignores_useless():
    assert cover([c("a", ["lucia"]), c("b", ["mateo"]), c("x", [])], P) == []
    assert group_alternatives([c("x", [])], P)["groups"] == []


def test_deterministic_tie_break():
    cands = [c("b", ["lucia", "mateo"]), c("a", ["lucia", "mateo"]), c("z", ["pablo"])]
    assert [x["barcode"] for x in cover(cands, P)] == ["a", "z"]
