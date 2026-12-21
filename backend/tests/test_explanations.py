"""B4: deterministic ingredient explanations."""
import json

from backend.app import explanations, pipeline, settings
from backend.app.ontology import get_ontology
from backend.app.text import normalize


def test_every_curated_term_exists_in_the_ontology():
    onto = json.loads(settings.ONTOLOGY_PATH.read_text())["allergens"]
    known = {normalize(t): k for k, a in onto.items() for t in a["plain"] + a["derivatives"]}
    glosses = json.loads((settings.DATA_DIR / "explanations" / "glosses.json").read_text())["concepts"]
    for g in glosses:
        for t in g["terms"]:
            assert known.get(normalize(t)) == g["allergen"], t


def test_every_ontology_term_has_an_explanation():
    for key, terms in get_ontology().terms.items():
        for t in terms:
            if t.kind != "regex":
                assert explanations.term(t.term), t.term


def test_scan_evidence_is_explained_in_both_languages():
    r = pipeline.scan(profiles=[], text="Azúcar, caseinato sódico, conservante (E-220), trlgo", live_alternatives=False)
    evs = [e for f in r["report"]["findings"] for e in f["evidence"]]
    assert evs and all(e["explain"]["en"] and e["explain"]["es"] for e in evs)
    by = {e["matched_term"]: e["explain"] for e in evs}
    assert "casein" in by["caseinato sódico"]["en"]
    fuzzy = [e for e in evs if e["stage"] == "fuzzy"]
    assert fuzzy and all(e["explain"]["uncertain"] and "Uncertain" in e["explain"]["en"] for e in fuzzy)
