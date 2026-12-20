"""
Local Open Food Facts Spain index (built by scripts/build_off_subset.py).

Two files can back it:
  data/off_es/off_es.sqlite        full Spain index (local builds; git-ignored)
  data/off_es/alternatives.sqlite  trimmed copy shipped with the app (committed, a few MB)
The full index is used when present. Both have the same `products` / `product_categories` tables.
"""
from __future__ import annotations

import json
import os
import sqlite3
from functools import lru_cache
from pathlib import Path

from . import settings

FULL = settings.DATA_DIR / "off_es" / "off_es.sqlite"
TRIMMED = settings.DATA_DIR / "off_es" / "alternatives.sqlite"
JSON_COLS = ("categories", "allergens_tags", "traces_tags", "additives_tags")


def path() -> Path | None:
    forced = os.environ.get("PAIBS_OFF_INDEX")
    if forced:
        return Path(forced) if Path(forced).exists() else None
    for p in (FULL, TRIMMED):
        if p.exists():
            return p
    return None


@lru_cache(maxsize=4)
def _connect(p: str) -> sqlite3.Connection:
    con = sqlite3.connect(f"file:{p}?mode=ro", uri=True, check_same_thread=False)
    con.row_factory = sqlite3.Row
    return con


def connection() -> sqlite3.Connection | None:
    p = path()
    return _connect(str(p)) if p else None


def row_to_product(r: sqlite3.Row) -> dict:
    d = dict(r)
    for k in JSON_COLS:
        if k in d and isinstance(d[k], str):
            d[k] = json.loads(d[k])
    return d


def ingredients(p: dict) -> tuple[str, str]:
    """(text, lang): Spanish text first, then English, then the main text if it is ES/EN."""
    if p.get("text_es"):
        return p["text_es"], "es"
    if p.get("text_en"):
        return p["text_en"], "en"
    if p.get("text_main") and p.get("main_lang") in ("es", "en"):
        return p["text_main"], p["main_lang"]
    return "", ""


def by_category(tag: str, limit: int = 400) -> list[dict]:
    con = connection()
    if con is None:
        return []
    rows = con.execute("""SELECT p.* FROM product_categories c JOIN products p ON p.code = c.code
                          WHERE c.tag = ? ORDER BY p.unique_scans_n DESC, p.code LIMIT ?""", (tag, limit)).fetchall()
    return [row_to_product(r) for r in rows]


def get(code: str) -> dict | None:
    con = connection()
    if con is None:
        return None
    r = con.execute("SELECT * FROM products WHERE code = ?", (code,)).fetchone()
    return row_to_product(r) if r else None


def meta() -> dict:
    con = connection()
    if con is None:
        return {}
    try:
        return {k: json.loads(v) for k, v in con.execute("SELECT key, value FROM meta")}
    except sqlite3.Error:
        return {}
