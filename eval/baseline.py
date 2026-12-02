"""The 30-word keyword baseline: each allergen's everyday name in EN + ES, plain substring matching.
No derivatives, no false-friend handling, no 'may contain' parsing (everything counts as 'contains')."""
from __future__ import annotations

from backend.app.text import normalize

KEYWORDS = {
    "Gluten": ["gluten", "wheat", "trigo"], "Crustaceans": ["crustacean", "crustaceo"], "Eggs": ["egg", "huevo"],
    "Fish": ["fish", "pescado"], "Peanuts": ["peanut", "cacahuete"], "Soy": ["soy", "soja"],
    "Milk": ["milk", "leche"], "Nuts": ["nut", "frutos de cascara"], "Celery": ["celery", "apio"],
    "Mustard": ["mustard", "mostaza"], "Sesame": ["sesame", "sesamo"],
    "Sulphites": ["sulphite", "sulfite", "sulfito"], "Lupin": ["lupin", "altramuz"], "Molluscs": ["mollusc", "molusco"],
}
assert sum(len(v) for v in KEYWORDS.values()) == 30


def baseline_detect(text: str) -> dict:
    norm = normalize(text)
    found = sorted(k for k, ws in KEYWORDS.items() if any(w in norm for w in ws))
    return {"contains": found, "may_contain": []}
