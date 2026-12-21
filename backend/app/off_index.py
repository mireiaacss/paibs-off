"""
Local Open Food Facts Spain index (built by scripts/build_off_subset.py).

Two files can back it:
  data/off_es/off_es.sqlite        full Spain index (local builds; git-ignored)
  data/off_es/alternatives.sqlite  trimmed copy used by the app; committed xz-compressed as
                                   alternatives.sqlite.xz (2.3 MB) and unpacked here on first use
The full index is used for analysis when present; the app's alternatives prefer the trimmed one. Both have the same `products` / `product_categories` tables.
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
TRIMMED_XZ = TRIMMED.with_name(TRIMMED.name + ".xz")
JSON_COLS = ("categories", "allergens_tags", "traces_tags", "additives_tags")


def _unpack_trimmed() -> None:
    """Unpack the committed .xz once (atomic rename, so concurrent workers never see half a file)."""
    if TRIMMED.exists() or not TRIMMED_XZ.exists():
        return
    import lzma
    import shutil
    tmp = TRIMMED.with_name(f"{TRIMMED.name}.{os.getpid()}.tmp")
    try:
        with lzma.open(TRIMMED_XZ) as src, open(tmp, "wb") as dst:
            shutil.copyfileobj(src, dst, 1 << 20)
        os.replace(tmp, TRIMMED)
    except OSError:
        tmp.unlink(missing_ok=True)


def path() -> Path | None:
    """The index for analysis: the full one if built, else the shipped trimmed one."""
    forced = os.environ.get("PAIBS_OFF_INDEX")
    if forced:
        return Path(forced) if Path(forced).exists() else None
    if not FULL.exists():
        _unpack_trimmed()
    for p in (FULL, TRIMMED):
        if p.exists():
            return p
    return None


def app_path() -> Path | None:
    """The index the app's alternatives use: the trimmed one (precomputed verdicts), else the full one."""
    forced = os.environ.get("PAIBS_OFF_INDEX")
    if forced:
        return Path(forced) if Path(forced).exists() else None
    _unpack_trimmed()
    for p in (TRIMMED, FULL):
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
    p = app_path()
    con = _connect(str(p)) if p else None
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


@lru_cache(maxsize=4)
def _meta(p: str) -> dict:
    try:
        return {k: json.loads(v) for k, v in _connect(p).execute("SELECT key, value FROM meta")}
    except sqlite3.Error:
        return {}


def meta(app: bool = False) -> dict:
    p = app_path() if app else path()
    return _meta(str(p)) if p else {}
