"""
Alternatives for a big family (step 3): who each verified candidate works for.

Input: candidates, each with `works_for` = ids of the people for whom the resolver found none of their
allergens/exclusions (and no unclear word that could hide one). Output, in order of usefulness:
  1. para_todos   candidates that work for everyone eating
  2. groups       "Para todos menos Pablo (gluten)": candidates grouped by who they leave out
  3. pair         the smallest set (≤ 2 products) that together cover everyone: «Con estos 2 productos comen todos»
Pure functions: no I/O, deterministic (ties broken by score, then barcode).
"""
from __future__ import annotations

from itertools import combinations


def _key(c: dict) -> tuple:
    return (-c.get("score", 0.0), c.get("barcode", ""))


def group_alternatives(cands: list[dict], people: list[str]) -> dict:
    everyone = set(people)
    ordered = sorted(cands, key=_key)
    para_todos = [c for c in ordered if everyone <= set(c["works_for"])]
    groups: dict[tuple, list[dict]] = {}
    for c in ordered:
        left_out = tuple(sorted(everyone - set(c["works_for"])))
        if left_out and len(left_out) < len(everyone):        # works for at least one person
            groups.setdefault(left_out, []).append(c)
    # fewest people left out first, then the best candidate's score
    grouped = [{"left_out": list(k), "alternatives": v} for k, v in
               sorted(groups.items(), key=lambda kv: (len(kv[0]), _key(kv[1][0])))]
    return {"para_todos": para_todos, "groups": grouped, "cover": [] if para_todos else cover(ordered, people)}


def cover(cands: list[dict], people: list[str], max_size: int = 2) -> list[dict]:
    """Smallest set of up to `max_size` products whose `works_for` together include everyone; [] if none.
    Exact search (fine for the ≤ ~40 verified candidates we keep); best total score among the smallest."""
    everyone = set(people)
    ordered = sorted(cands, key=_key)
    for size in range(1, max_size + 1):
        best, best_score = None, None
        for combo in combinations(ordered, size):
            if everyone <= set().union(*(set(c["works_for"]) for c in combo)):
                s = sum(c.get("score", 0.0) for c in combo)
                if best is None or s > best_score:
                    best, best_score = list(combo), s
        if best:
            return best
    return []
