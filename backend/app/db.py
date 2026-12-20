"""SQLite persistence: family profiles (CRUD + sync) and a cache of Open Food Facts lookups."""
from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

from . import settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'child',
    allergens TEXT NOT NULL DEFAULT '[]',
    custom_exclusions TEXT NOT NULL DEFAULT '[]',
    notes TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#14281D',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS off_cache (
    barcode TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    fetched_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
-- Every distinct version of a product we have looked up (A5: spot changed records)
CREATE TABLE IF NOT EXISTS product_snapshots (
    barcode TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    rev INTEGER,
    last_modified_t INTEGER,
    allergens_tags TEXT NOT NULL,
    traces_tags TEXT NOT NULL,
    ingredients_text TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_snap ON product_snapshots(barcode, fetched_at);
-- Cache of Open Food Facts historical revisions (they never change once written)
CREATE TABLE IF NOT EXISTS off_revisions (barcode TEXT, rev INTEGER, payload TEXT, PRIMARY KEY (barcode, rev));
"""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@contextmanager
def connect():
    path = settings.db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path)
    con.row_factory = sqlite3.Row
    try:
        con.executescript(SCHEMA)
        yield con
        con.commit()
    finally:
        con.close()


def _row(r: sqlite3.Row) -> dict:
    d = dict(r)
    d["allergens"] = json.loads(d["allergens"])
    d["custom_exclusions"] = json.loads(d["custom_exclusions"])
    return d


def seed_if_empty() -> None:
    with connect() as con:
        seeded = con.execute("SELECT value FROM meta WHERE key='seeded'").fetchone()
        if seeded:
            return
        con.execute("INSERT INTO meta VALUES ('seeded', '1')")
    if not list_profiles():
        with open(settings.SEED_PROFILES_PATH, encoding="utf-8") as fh:
            for p in json.load(fh)["profiles"]:
                create_profile(p)


def list_profiles() -> list[dict]:
    with connect() as con:
        return [_row(r) for r in con.execute("SELECT * FROM profiles ORDER BY created_at, name")]


def get_profile(pid: str) -> dict | None:
    with connect() as con:
        r = con.execute("SELECT * FROM profiles WHERE id=?", (pid,)).fetchone()
        return _row(r) if r else None


def create_profile(data: dict, pid: str | None = None) -> dict:
    now = _now()
    pid = pid or uuid.uuid4().hex[:12]
    with connect() as con:
        con.execute("INSERT INTO profiles VALUES (?,?,?,?,?,?,?,?,?)",
                    (pid, data["name"], data.get("role", "child"), json.dumps(sorted(set(data.get("allergens", []))))
                     , json.dumps(_clean_list(data.get("custom_exclusions", []))), data.get("notes", ""),
                     data.get("color", "#14281D"), data.get("created_at") or now, data.get("updated_at") or now))
    return get_profile(pid)


def update_profile(pid: str, data: dict) -> dict | None:
    if not get_profile(pid):
        return None
    with connect() as con:
        con.execute("UPDATE profiles SET name=?, role=?, allergens=?, custom_exclusions=?, notes=?, color=?, updated_at=? "
                    "WHERE id=?", (data["name"], data.get("role", "child"), json.dumps(sorted(set(data.get("allergens", [])))),
                                   json.dumps(_clean_list(data.get("custom_exclusions", []))), data.get("notes", ""),
                                   data.get("color", "#14281D"), data.get("updated_at") or _now(), pid))
    return get_profile(pid)


def delete_profile(pid: str) -> bool:
    with connect() as con:
        return con.execute("DELETE FROM profiles WHERE id=?", (pid,)).rowcount > 0


def sync_profiles(client_profiles: list[dict], deleted_ids: list[str]) -> list[dict]:
    """Last-write-wins merge of profiles edited offline in the browser (localStorage)."""
    for pid in deleted_ids:
        delete_profile(pid)
    for p in client_profiles:
        existing = get_profile(p["id"]) if p.get("id") else None
        if existing is None:
            create_profile(p, pid=p.get("id"))
        elif (p.get("updated_at") or "") > existing["updated_at"]:
            update_profile(p["id"], p)
    return list_profiles()


def _clean_list(items: list[str]) -> list[str]:
    out = []
    for s in items:
        s = (s or "").strip()
        if s and s.lower() not in [o.lower() for o in out]:
            out.append(s[:60])
    return out


def cache_product(barcode: str, payload: dict) -> None:
    with connect() as con:
        con.execute("INSERT OR REPLACE INTO off_cache VALUES (?,?,?)", (barcode, json.dumps(payload), _now()))


def cached_product(barcode: str) -> dict | None:
    with connect() as con:
        r = con.execute("SELECT payload FROM off_cache WHERE barcode=?", (barcode,)).fetchone()
        return json.loads(r["payload"]) if r else None


def latest_snapshot(barcode: str) -> dict | None:
    with connect() as con:
        r = con.execute("SELECT * FROM product_snapshots WHERE barcode=? ORDER BY fetched_at DESC, rowid DESC LIMIT 1",
                        (barcode,)).fetchone()
    if not r:
        return None
    d = dict(r)
    d["allergens_tags"], d["traces_tags"] = json.loads(d["allergens_tags"]), json.loads(d["traces_tags"])
    return d


def add_snapshot(barcode: str, prod: dict, fetched_at: str | None = None) -> None:
    with connect() as con:
        con.execute("INSERT INTO product_snapshots VALUES (?,?,?,?,?,?,?)",
                    (barcode, fetched_at or _now(), prod.get("rev"), prod.get("last_modified_t"),
                     json.dumps(sorted(prod.get("allergens_tags") or [])), json.dumps(sorted(prod.get("traces_tags") or [])),
                     prod.get("ingredients_text") or ""))


def cached_revision(barcode: str, rev: int) -> dict | None:
    with connect() as con:
        r = con.execute("SELECT payload FROM off_revisions WHERE barcode=? AND rev=?", (barcode, rev)).fetchone()
    return json.loads(r["payload"]) if r else None


def cache_revision(barcode: str, rev: int, payload: dict) -> None:
    with connect() as con:
        con.execute("INSERT OR REPLACE INTO off_revisions VALUES (?,?,?)", (barcode, rev, json.dumps(payload)))
