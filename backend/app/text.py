"""Text normalisation and ingredient-list segmentation."""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass


def normalize(text: str) -> str:
    """Lower-case, strip accents, unify ligatures, underscores and whitespace."""
    if not text:
        return ""
    text = text.replace("œ", "oe").replace("Œ", "oe").replace("ß", "ss")
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.lower().replace("_", " ").replace("’", "'")
    text = re.sub(r"\s+", " ", text)
    return text.strip()


@dataclass
class Item:
    """One ingredient (or sub-ingredient) with its original and normalised text."""
    original: str
    norm: str
    section: str          # "contains" | "may_contain"


_ITEM_SPLIT = re.compile(r"[,;()\[\]{}•·|]|\s+(?:y|and|&|et|e|i)\s+(?!\d)|:\s")
_PERCENT = re.compile(r"\d+(?:[.,]\d+)?\s*%|\b\d+(?:[.,]\d+)?\s*(?:g|mg|kg|ml)\b")


def split_items(original: str, section: str) -> list[Item]:
    """Split a section into ingredient items. Works on the original text so spans keep accents."""
    out = []
    # Strip quantities first, so the decimal comma in "8,7%" is not taken as an ingredient separator
    for piece in _ITEM_SPLIT.split(_PERCENT.sub(" ", original or "")):
        piece = (piece or "").strip(" .:-*\t\n'\"")
        if not piece:
            continue
        norm = normalize(piece)
        if re.search(r"[a-z]", norm):
            out.append(Item(original=piece.strip(), norm=norm, section=section))
    return out


WORD_RE = re.compile(r"[a-z][a-z0-9\-]*")


def words(norm: str) -> list[str]:
    return WORD_RE.findall(norm)
