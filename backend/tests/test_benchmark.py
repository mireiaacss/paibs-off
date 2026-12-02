"""40-case benchmark runner, metrics and failure attribution."""
import json

from eval import runner
from eval.baseline import KEYWORDS, baseline_detect


def test_dataset_shape():
    data = runner.load_cases()
    cases = data["cases"]
    assert len(cases) == 40
    assert sum(c["lang"] == "es" for c in cases) == 20 and sum(c["lang"] == "en" for c in cases) == 20
    assert {c["group"] for c in cases} == set("ABCDEF")
    assert len({c["id"] for c in cases}) == 40


def test_baseline_is_30_words_and_falls_for_false_friends():
    assert sum(len(v) for v in KEYWORDS.values()) == 30
    assert {"Nuts", "Milk", "Gluten"} <= set(baseline_detect("coconut milk, buckwheat")["contains"])


def test_score_math():
    case = {"expected_contains": ["Milk"], "expected_may_contain": ["Nuts"]}
    s = runner.score(case, {"contains": ["Milk", "Soy"], "may_contain": []})
    assert (s["tp"], s["expected"], s["fp"], s["raised"]) == (1, 2, 1, 2)
    assert s["missed"] == ["Nuts"] and s["false_alarms"] == ["Soy"] and not s["exact"]
    agg = runner.aggregate([{"x": s}], "x")
    assert agg["recall"] == 0.5 and agg["false_alarm_rate"] == 0.5


def test_full_run_meets_targets_and_beats_baseline():
    res = runner.run(with_ocr=False)
    ai, base = res["summary"]["ai_text"], res["summary"]["baseline_text"]
    assert ai["recall"] >= res["targets"]["pooled_recall"]
    assert ai["false_alarm_rate"] <= res["targets"]["false_alarm_rate"]
    assert ai["recall"] > base["recall"] + 0.2
    assert res["by_group"]["B"]["ai"]["recall"] > res["by_group"]["B"]["baseline"]["recall"]
    assert res["by_group"]["E"]["baseline"]["false_alarms"] > 0 == res["by_group"]["E"]["ai"]["false_alarms"]
    assert res["off_crosscheck"]["correct"] == res["off_crosscheck"]["n"] == 4


def test_failure_log_attributes_parser_and_off_mismatch(tmp_path):
    data = runner.load_cases()
    data["cases"] = [
        {"id": "X1", "group": "B", "lang": "en", "text": "Water, garum, salt",       # fish sauce, not in ontology
         "expected_contains": ["Fish"], "expected_may_contain": []},
        {"id": "X2", "group": "B", "lang": "es", "text": "Azúcar, lecitina de soja",
         "expected_contains": ["Soy"], "expected_may_contain": [], "off_fixture": "stale"},
    ]
    data["off_fixtures"] = {"stale": {"ingredients_text": "Azúcar, lecitina de girasol", "allergens_tags": [],
                                      "traces_tags": [], "lang": "es", "kind": "synthetic-stale-record"}}
    p = tmp_path / "cases.json"
    p.write_text(json.dumps(data))
    res = runner.run(path=p)
    steps = {(f["case"], f["step"]) for f in res["failures"]}
    assert ("X1", "Ingredient Parser") in steps
    assert ("X2", "OFF Mismatch") in steps
    assert next(f for f in res["failures"] if f["case"] == "X2")["detail"].startswith("Caught by cross-check")
    assert res["failure_counts"]["Ingredient Parser"] == 1


def test_ocr_path_end_to_end_on_two_cases(tmp_path):
    data = runner.load_cases()
    data["cases"] = data["cases"][:2]
    p = tmp_path / "cases.json"
    p.write_text(json.dumps(data))
    res = runner.run(with_ocr=True, path=p)
    if res["config"]["ocr_path"]:          # Tesseract installed
        assert res["summary"]["ai_ocr"]["recall"] == 1.0
        assert res["hard_photo_tier"]["gate_rejected"] == 2
