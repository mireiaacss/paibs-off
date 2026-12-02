"""Loads the curated multilingual allergen ontology and compiles it for matching."""
from __future__ import annotations

import json
import re
from dataclasses import dataclass
from functools import lru_cache

from . import settings
from .text import normalize, words

EU14 = ["Gluten", "Crustaceans", "Eggs", "Fish", "Peanuts", "Soy", "Milk", "Nuts",
        "Celery", "Mustard", "Sesame", "Sulphites", "Lupin", "Molluscs"]


def term_regex(term: str) -> str:
    """Word-bounded regex tolerant to simple plurals and hyphen/space variation."""
    parts = [re.escape(p) for p in normalize(term).replace("-", " ").split(" ") if p]
    body = r"[\s\-]*".join(parts) if len(parts) > 1 else parts[0]
    return rf"(?<![a-z]){body}(?:s|es)?(?![a-z])"


@dataclass(frozen=True)
class Term:
    allergen: str
    term: str
    kind: str          # plain | derivative | regex
    regex: re.Pattern


@dataclass(frozen=True)
class FalseFriend:
    phrase: str
    allergens: tuple
    regex: re.Pattern


class Ontology:
    def __init__(self, data: dict, known: dict):
        self.raw = data
        self.allergens: dict = data["allergens"]
        self.whole_item_only = set(data.get("whole_item_only_terms", []))
        self.terms: dict[str, list[Term]] = {}
        for key, info in self.allergens.items():
            entries = []
            for t in info["plain"]:
                if t not in self.whole_item_only:
                    entries.append(Term(key, t, "plain", re.compile(term_regex(t))))
            for t in info["derivatives"]:
                entries.append(Term(key, t, "derivative", re.compile(term_regex(t))))
            for p in info.get("regex", []):
                entries.append(Term(key, p, "regex", re.compile(p)))
            entries.sort(key=lambda e: -len(e.term))  # longest first
            self.terms[key] = entries
        self.false_friends = sorted(
            (FalseFriend(p, tuple(a), re.compile(term_regex(p))) for p, a in data["false_friends"].items()),
            key=lambda f: -len(f.phrase))
        self.may_contain_patterns = [p.replace(" ", r"\s+") for p in data["may_contain_triggers"]]
        self.ambiguous = [(re.compile(a["pattern"]), a["message"], a["possible_allergens"])
                          for a in data["ambiguous_terms"]]
        # Vocabulary of every word the system "understands"
        self.stopwords = set(known["stopwords"]) | EXTRA_STOPWORDS
        self.food_words = set(known["foods"])
        self.allergen_words: dict[str, set] = {}
        for key, info in self.allergens.items():
            for t in info["plain"] + info["derivatives"]:
                for w in words(normalize(t)):
                    if len(w) >= 3:
                        self.allergen_words.setdefault(w, set()).add(key)
        self.false_friend_words = {w for f in self.false_friends for w in words(normalize(f.phrase))}
        self.vocabulary = self.stopwords | self.food_words | set(self.allergen_words) | self.false_friend_words

    def label(self, key: str, lang: str = "en") -> str:
        return self.allergens[key]["label_es" if lang == "es" else "label_en"]

    def all_terms(self) -> list[Term]:
        return [t for ts in self.terms.values() for t in ts if t.kind != "regex"]


EXTRA_STOPWORDS = {"allergens", "allergen", "alergenos", "alergeno", "bold", "negrita", "see", "ver", "info",
                   "information", "informacion", "advice", "consejo", "letters", "letras", "mayusculas",
                   "capital", "highlighted", "destacados", "indicated", "indicados", "etc", "un", "una",
                   "this", "este", "esta", "is", "es", "are", "son", "be", "contener", "trazas", "traces",
                   "factory", "fabrica", "facility", "planta", "handles", "utiliza", "processes", "procesa",
                   "produced", "producido", "also", "same", "misma", "line", "linea", "suitable", "apto",
                   "apta", "people", "personas", "allergy", "alergia", "groats", "cocoa-butter"}


@lru_cache(maxsize=1)
def get_ontology() -> Ontology:
    with open(settings.ONTOLOGY_PATH, encoding="utf-8") as fh:
        data = json.load(fh)
    with open(settings.KNOWN_INGREDIENTS_PATH, encoding="utf-8") as fh:
        known = json.load(fh)
    return Ontology(data, known)
