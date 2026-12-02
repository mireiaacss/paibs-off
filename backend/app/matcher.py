"""
Family profile matching. Verdict levels, worst first:

  CONTAINS              a member's allergen or custom exclusion is an ingredient
  MAY_CONTAIN           it appears only in a precautionary statement
  UNCERTAIN             an ambiguous/unreadable ingredient could hide it, the ingredient list
                        is missing, or the label language is unsupported ("when in doubt, warn")
  NO_DETECTED_TRIGGERS  nothing detected for this member (never presented as a guarantee)
"""
from __future__ import annotations

import re

from .ontology import get_ontology
from .schemas import AllergenReport
from .text import normalize, words

CONTAINS, MAY, UNCERTAIN, CLEAR = "CONTAINS", "MAY_CONTAIN", "UNCERTAIN", "NO_DETECTED_TRIGGERS"
LEVEL = {CONTAINS: 3, MAY: 2, UNCERTAIN: 1, CLEAR: 0}
HEADLINES = {
    CONTAINS: "Contains a trigger for {names}.",
    MAY: "May contain traces of a trigger for {names}.",
    UNCERTAIN: "Could not rule out a trigger for {names}. Check the pack before use.",
    CLEAR: "No triggers detected for {names}.",
}


def _custom_hits(exclusions: list[str], sections: dict) -> list[dict]:
    from .resolver import edit_similarity
    hits = []
    for ex in exclusions:
        n = normalize(ex)
        if not n:
            continue
        for section, text in (("contains", sections.get("ingredients", "")),
                              ("may_contain", " ".join(sections.get("may_contain", [])))):
            norm = normalize(text)
            if re.search(rf"(?<![a-z]){re.escape(n)}(?:s|es)?(?![a-z])", norm):
                hits.append({"term": ex, "section": section, "fuzzy": False})
                break
            if len(n) >= 5 and " " not in n and any(edit_similarity(n, w) >= 0.85 for w in words(norm)):
                hits.append({"term": ex, "section": section, "fuzzy": True})
                break
    return hits


def match(report: AllergenReport, profiles: list[dict], sensitivity: str = "maximum") -> dict:
    onto = get_ontology()
    if not profiles:
        profiles = [{"id": "all", "name": "Any of the 14 EU allergens", "allergens": list(onto.allergens),
                     "custom_exclusions": [], "color": "#14281D"}]
    no_text = any(f.kind == "no_text" for f in report.review_flags)
    unsupported_lang = any(f.kind == "language" for f in report.review_flags)
    members, triggers = [], []
    for p in profiles:
        allergies = set(p.get("allergens", []))
        c_hits = [f for f in report.findings if f.allergen in allergies and f.section == "contains"]
        m_hits = [f for f in report.findings if f.allergen in allergies and f.section == "may_contain"]
        uncertain = [{"span": f.span, "allergens": sorted(set(f.possible_allergens) & allergies), "message": f.message,
                      "kind": f.kind} for f in report.review_flags if set(f.possible_allergens) & allergies]
        custom = _custom_hits(p.get("custom_exclusions", []), report.sections)
        if c_hits or any(c["section"] == "contains" for c in custom):
            verdict = CONTAINS
        elif m_hits or custom:
            verdict = MAY
        elif no_text or unsupported_lang or (uncertain and sensitivity == "maximum"):
            verdict = UNCERTAIN
        else:
            verdict = CLEAR
        for f in c_hits + m_hits:
            ev = f.evidence[0]
            triggers.append({"profile_id": p.get("id"), "profile_name": p["name"], "kind": "allergen",
                             "allergen": f.allergen, "label": f.label, "section": f.section, "span": ev.span,
                             "matched_term": ev.matched_term, "stage": ev.stage, "confidence": f.confidence,
                             "uncertain": f.uncertain})
        for c in custom:
            triggers.append({"profile_id": p.get("id"), "profile_name": p["name"], "kind": "custom",
                             "allergen": None, "label": c["term"], "section": c["section"], "span": c["term"],
                             "matched_term": c["term"], "stage": "fuzzy" if c["fuzzy"] else "lexicon",
                             "confidence": 0.85 if c["fuzzy"] else 0.99, "uncertain": c["fuzzy"]})
        members.append({"profile_id": p.get("id"), "name": p["name"], "color": p.get("color", "#14281D"),
                        "allergens": sorted(allergies), "verdict": verdict,
                        "contains": [f.allergen for f in c_hits], "may_contain": [f.allergen for f in m_hits],
                        "custom_hits": custom, "uncertain": uncertain})
    overall = max((m["verdict"] for m in members), key=lambda v: LEVEL[v])
    names = [m["name"] for m in members if m["verdict"] == overall]
    triggers.sort(key=lambda t: (t["section"] != "contains", -t["confidence"]))
    return {"overall": overall, "headline": HEADLINES[overall].format(names=", ".join(names)),
            "members": members, "personal_triggers": triggers, "sensitivity": sensitivity}
