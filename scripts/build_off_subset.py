"""
Build the Open Food Facts Spain subset and its compact local index.

    python scripts/build_off_subset.py              # download (if needed) + build
    python scripts/build_off_subset.py --build-only # rebuild the index from data/raw/

Source: the official Open Food Facts dump on Hugging Face (openfoodfacts/product-database,
food.parquet, ODbL, no login). The file is ~7.9 GB, so it is never downloaded whole: DuckDB
is read with HTTP range requests: the script reads the parquet footer, fetches only the column
chunks it needs (~1 GB of the 7.8 GB), decodes them locally with pyarrow and keeps the rows
whose countries_tags contain en:spain. (DuckDB's httpfs reader stalled on this file; see LOG.md.) The dataset's git revision (sha) is pinned and recorded,
so a rebuild reads exactly the same bytes.

Outputs
  data/raw/off_food_es.parquet          raw Spain rows (git-ignored, ~0.3-0.6 GB)
  data/off_es/off_es.sqlite             compact index used by the app (git-ignored)
  data/off_es/stats.json                extraction date, revision, row counts per filter (committed)
  data/off_es/sample.csv                200-row random sample of the index (committed)

Index table `products`: code, name, brand, brand_tag, categories (JSON list), main category,
text_es, text_en, text_main, main_lang, allergens_tags, traces_tags (JSON lists), additives_tags,
nova_group, nutriscore_grade, last_modified_t, rev, image_url, unique_scans_n.
Table `product_categories(code, tag)` supports same-category lookups (alternatives, priors).
"""
from __future__ import annotations

import argparse
import io
import json
import random
import re
import sqlite3
import struct
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "off_food_es.parquet"
OUT_DIR = ROOT / "data" / "off_es"
DB = OUT_DIR / "off_es.sqlite"
STATS = OUT_DIR / "stats.json"
SAMPLE = OUT_DIR / "sample.csv"
DATASET = "openfoodfacts/product-database"
SEED = 20261219

COLUMNS = ["code", "lang", "obsolete", "brands", "brands_tags", "categories_tags", "countries_tags",
           "allergens_tags", "traces_tags", "additives_tags", "nova_group", "nutriscore_grade",
           "last_modified_t", "created_t", "rev", "unique_scans_n", "quantity",
           "product_name", "ingredients_text", "images"]
MERGE_GAP = 16 * 1024      # fetch two column chunks in one request when they are this close
WORKERS = 16


def dataset_revision(sha: str | None = None) -> dict:
    """The dataset's git revision: the latest, or a pinned one (OFF publishes a new dump daily)."""
    url = f"https://huggingface.co/api/datasets/{DATASET}" + (f"/revision/{sha}" if sha else "")
    r = requests.get(url, timeout=30)
    r.raise_for_status()
    d = r.json()
    return {"sha": d["sha"], "last_modified": d.get("lastModified"), "gated": d.get("gated")}


class RangeReader:
    """HTTP range reads of one remote file.

    huggingface.co/resolve is rate-limited (3,000 requests per 5 minutes), so the redirect is
    resolved once and the range requests go straight to the signed CDN URL. When that URL
    expires (403) or a request fails, it is resolved again. Retries back off exponentially.
    """

    def __init__(self, url: str):
        self.url, self.session = url, requests.Session()
        self.session.headers["User-Agent"] = "LabelCheck-build/2.0 (student project)"
        self.lock = threading.Lock()
        self.cdn = None
        self._resolve()
        r = self.session.get(self.cdn, headers={"Range": "bytes=0-0"}, timeout=60)
        self.size = int(r.headers["Content-Range"].rsplit("/", 1)[1])

    def _resolve(self) -> None:
        with self.lock:
            for attempt in range(10):
                r = self.session.get(self.url, headers={"Range": "bytes=0-0"}, allow_redirects=False, timeout=60)
                if r.status_code in (301, 302, 307) and r.headers.get("Location"):
                    self.cdn = r.headers["Location"]
                    return
                if r.status_code == 206:
                    self.cdn = self.url
                    return
                time.sleep(int(r.headers.get("Retry-After", 0)) or min(2 ** attempt, 60))
            raise RuntimeError(f"cannot resolve {self.url}: HTTP {r.status_code}")

    def get(self, start: int, end: int) -> bytes:   # inclusive end
        status = None
        for attempt in range(10):
            try:
                r = self.session.get(self.cdn, headers={"Range": f"bytes={start}-{end}"}, timeout=120)
                status = r.status_code
                if status == 206 and len(r.content) == end - start + 1:
                    return r.content
                if status in (401, 403):
                    self._resolve()
                    continue
            except requests.RequestException as exc:
                status = exc.__class__.__name__
            time.sleep(min(2 ** attempt, 60))
        raise RuntimeError(f"range {start}-{end} failed after retries (last status {status})")


class SparseFile(io.RawIOBase):
    """A seekable file made of the byte ranges we fetched; pyarrow only reads inside them."""

    def __init__(self, size: int, chunks: dict[int, bytes]):
        self.size, self.p = size, 0
        self.chunks = sorted(chunks.items())

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.p

    def seek(self, off, whence=0):
        self.p = off if whence == 0 else self.p + off if whence == 1 else self.size + off
        return self.p

    def readinto(self, b):
        for start, data in self.chunks:
            if start <= self.p < start + len(data):
                piece = data[self.p - start:self.p - start + len(b)]
                b[:len(piece)] = piece
                self.p += len(piece)
                return len(piece)
        raise IOError(f"read outside fetched ranges at {self.p}")


def _ranges(rg, wanted: set) -> list[tuple[int, int]]:
    spans = []
    for j in range(rg.num_columns):
        c = rg.column(j)
        if c.path_in_schema.split(".")[0] in wanted:
            d = c.dictionary_page_offset
            start = d if d and 0 < d < c.data_page_offset else c.data_page_offset
            spans.append((start, start + c.total_compressed_size - 1))
    spans.sort()
    merged = [list(spans[0])]
    for a, b in spans[1:]:
        if a - merged[-1][1] <= MERGE_GAP:
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])
    return [tuple(m) for m in merged]


def download(rev: dict) -> dict:
    import pyarrow as pa
    import pyarrow.parquet as pq
    from concurrent.futures import ThreadPoolExecutor

    url = f"https://huggingface.co/datasets/{DATASET}/resolve/{rev['sha']}/food.parquet"
    rr = RangeReader(url)
    tail = rr.get(rr.size - 8, rr.size - 1)
    flen = struct.unpack("<I", tail[:4])[0]
    footer = {rr.size - 8 - flen: rr.get(rr.size - 8 - flen, rr.size - 1)}
    md = pq.ParquetFile(SparseFile(rr.size, footer)).metadata
    rev["size"] = rr.size
    print(f"Reading {md.num_rows:,} rows in {md.num_row_groups} row groups from {url}\n"
          f"  fetching only the column chunks of: {', '.join(COLUMNS)}")
    parts = RAW.parent / f"parts_{rev['sha'][:12]}"
    parts.mkdir(parents=True, exist_ok=True)
    wanted = set(COLUMNS)
    t, fetched, kept = time.time(), 0, 0
    BATCH = 100   # one checkpoint file per 100 row groups, so an interrupted download resumes
    todo = [b for b in range(0, md.num_row_groups, BATCH) if not (parts / f"rg{b:05d}.parquet").exists()]
    print(f"  {len(todo)} of {-(-md.num_row_groups // BATCH)} batches still to fetch")

    def fetch(i):
        rg = md.row_group(i)
        chunks = {a: rr.get(a, b) for a, b in _ranges(rg, wanted)}
        return i, chunks

    def windowed(ex, groups):   # at most 4*WORKERS row groups in flight, so memory stays bounded
        from collections import deque
        q, it = deque(), iter(groups)
        for i in it:
            q.append(ex.submit(fetch, i))
            if len(q) >= 4 * WORKERS:
                yield q.popleft().result()
        while q:
            yield q.popleft().result()

    with ThreadPoolExecutor(WORKERS) as ex:
        for b in todo:
            tables = []
            for i, chunks in windowed(ex, range(b, min(b + BATCH, md.num_row_groups))):
                fetched += sum(len(c) for c in chunks.values())
                pf = pq.ParquetFile(SparseFile(rr.size, chunks), metadata=md)   # footer parsed once
                tbl = pf.read_row_group(i, columns=COLUMNS)
                tbl = tbl.filter(pa.array(["en:spain" in (c or []) for c in tbl.column("countries_tags").to_pylist()]))
                if tbl.num_rows:
                    fronts = [[{"k": x["key"], "r": x["rev"]} for x in (imgs or []) if (x["key"] or "").startswith("front")]
                              for imgs in tbl.column("images").to_pylist()]
                    tbl = tbl.drop_columns(["images"]).append_column(
                        "fronts", pa.array(fronts, pa.list_(pa.struct([("k", pa.string()), ("r", pa.int32())]))))
                    tables.append(tbl)
                    kept += tbl.num_rows
            part = pa.concat_tables(tables) if tables else pa.table({"code": pa.array([], pa.string())})
            tmp = parts / f"rg{b:05d}.tmp"
            pq.write_table(part, tmp, compression="zstd")
            tmp.replace(parts / f"rg{b:05d}.parquet")   # atomic: a half-written batch is never kept
            print(f"  row groups {b}-{min(b + BATCH, md.num_row_groups) - 1}: {fetched / 1e6:.0f} MB fetched, "
                  f"{kept:,} Spain rows this run, {time.time() - t:.0f} s", flush=True)

    files = sorted(parts.glob("rg*.parquet"))
    tables = [pq.read_table(f) for f in files]
    tables = [x for x in tables if x.num_rows]
    pq.write_table(pa.concat_tables(tables, promote_options="permissive"), RAW, compression="zstd")
    kept = sum(x.num_rows for x in tables)
    print(f"  {kept:,} Spain rows, {fetched / 1e9:.2f} GB fetched in {time.time() - t:.0f} s -> {RAW}")
    return {"rows_full_dump": md.num_rows, "rows_countries_spain": kept, "bytes_fetched": fetched,
            "download_seconds": round(time.time() - t)}


def _text(structs, lang) -> str:
    for s in structs or []:
        if s["lang"] == lang and s["text"]:
            return s["text"].strip()
    return ""


def _image_url(code: str, fronts) -> str:
    if not fronts:
        return ""
    best = next((f for f in fronts if f["k"] == "front_es"), None) or fronts[0]
    folder = code if len(code) <= 8 else "/".join([code[:3], code[3:6], code[6:9], code[9:]])
    return f"https://images.openfoodfacts.org/images/products/{folder}/{best['k']}.{best['r']}.400.jpg"


def build(meta: dict) -> dict:
    import pyarrow.parquet as pq
    recs = pq.read_table(RAW).to_pylist()
    counts = {"countries_tags contains en:spain": len(recs)}

    recs = [r for r in recs if not r["obsolete"]]
    counts["not obsolete"] = len(recs)
    recs = [r for r in recs if r["code"] and re.fullmatch(r"\d{8,14}", r["code"])]
    counts["valid numeric barcode (8-14 digits)"] = len(recs)
    seen, uniq = set(), []
    for r in sorted(recs, key=lambda r: -(r["last_modified_t"] or 0)):
        if r["code"] not in seen:
            seen.add(r["code"])
            uniq.append(r)
    recs = uniq
    counts["unique barcode (latest record kept)"] = len(recs)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if DB.exists():
        DB.unlink()
    db = sqlite3.connect(DB)
    db.executescript("""
      CREATE TABLE products (code TEXT PRIMARY KEY, name TEXT, brand TEXT, brand_tag TEXT, categories TEXT,
        main_category TEXT, text_es TEXT, text_en TEXT, text_main TEXT, main_lang TEXT, allergens_tags TEXT,
        traces_tags TEXT, additives_tags TEXT, nova_group INTEGER, nutriscore_grade TEXT, last_modified_t INTEGER,
        created_t INTEGER, rev INTEGER, image_url TEXT, unique_scans_n INTEGER, quantity TEXT);
      CREATE TABLE product_categories (code TEXT, tag TEXT, depth INTEGER);
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
    """)
    out = []
    for r in recs:
        cats = [c for c in (r["categories_tags"] or []) if c.startswith("en:")]
        name = _text(r["product_name"], "es") or _text(r["product_name"], "main") or _text(r["product_name"], "en")
        brand_tags = r["brands_tags"] or []
        row = (r["code"], name, (r["brands"] or "").strip(), brand_tags[0] if brand_tags else "",
               json.dumps(cats), cats[-1] if cats else "",
               _text(r["ingredients_text"], "es"), _text(r["ingredients_text"], "en"),
               _text(r["ingredients_text"], "main"), r["lang"] or "",
               json.dumps(r["allergens_tags"] or []), json.dumps(r["traces_tags"] or []),
               json.dumps(r["additives_tags"] or []), r["nova_group"],
               (r["nutriscore_grade"] or "").lower(), r["last_modified_t"], r["created_t"], r["rev"],
               _image_url(r["code"], r["fronts"]), r["unique_scans_n"] or 0, r["quantity"] or "")
        out.append(row)
    db.executemany(f"INSERT INTO products VALUES ({','.join('?' * 21)})", out)
    db.executemany("INSERT INTO product_categories VALUES (?,?,?)",
                   [(row[0], c, i) for row in out for i, c in enumerate(json.loads(row[4]))])
    db.executescript("CREATE INDEX ix_cat ON product_categories(tag); CREATE INDEX ix_brand ON products(brand_tag);")

    # Descriptive statistics (no rows are dropped below this line)
    def share(pred) -> dict:
        k = sum(1 for r in out if pred(r))
        return {"n": k, "pct": round(100 * k / len(out), 1)}
    has_text = lambda r: bool(r[6] or r[7] or r[8])
    stats = {
        "has_any_ingredient_text": share(has_text),
        "has_spanish_ingredient_text": share(lambda r: bool(r[6])),
        "has_english_ingredient_text": share(lambda r: bool(r[7])),
        "has_es_or_en_ingredient_text": share(lambda r: bool(r[6] or r[7] or (r[8] and r[9] in ("es", "en")))),
        "no_ingredient_text": share(lambda r: not has_text(r)),
        "no_allergen_tags": share(lambda r: r[10] == "[]"),
        "no_allergen_or_trace_tags": share(lambda r: r[10] == "[]" and r[11] == "[]"),
        "has_trace_tags": share(lambda r: r[11] != "[]"),
        "no_nova": share(lambda r: r[13] is None),
        "no_nutriscore": share(lambda r: r[14] in ("", "unknown", "not-applicable")),
        "no_category": share(lambda r: r[4] == "[]"),
        "no_brand": share(lambda r: not r[3]),
    }
    langs: dict = {}
    for r in out:
        langs[r[9] or "?"] = langs.get(r[9] or "?", 0) + 1
    top_langs = dict(sorted(langs.items(), key=lambda x: -x[1])[:12])
    years: dict = {}
    for r in out:
        if r[15]:
            y = datetime.fromtimestamp(r[15], timezone.utc).year
            years[y] = years.get(y, 0) + 1

    result = {
        "source": f"https://huggingface.co/datasets/{DATASET} (food.parquet, ODbL)",
        "dataset_revision": meta.get("revision"),
        "extracted_at": meta.get("extracted_at"),
        "index_built_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "row_counts": {"full dump": meta.get("rows_full_dump"), **counts},
        "index_rows": len(out),
        "coverage": stats,
        "main_language_split": top_langs,
        "last_modified_year": dict(sorted(years.items())),
        "seed": SEED,
    }
    db.executemany("INSERT INTO meta VALUES (?,?)", [(k, json.dumps(v)) for k, v in result.items()])
    db.commit()
    db.execute("VACUUM")
    db.close()
    result["index_size_mb"] = round(DB.stat().st_size / 1e6, 1)

    rnd = random.Random(SEED)
    sample = rnd.sample(out, min(200, len(out)))
    import csv
    with open(SAMPLE, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["code", "name", "brand", "main_category", "main_lang", "text_es", "text_en",
                    "allergens_tags", "traces_tags", "nova_group", "nutriscore_grade", "last_modified_t"])
        for r in sorted(sample):
            w.writerow([r[0], r[1], r[2], r[5], r[9], r[6][:400], r[7][:400], r[10], r[11], r[13], r[14], r[15]])
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--build-only", action="store_true", help="skip the download, rebuild from data/raw/")
    ap.add_argument("--revision", help="pin the dataset git sha (default: latest; a partial download resumes)")
    args = ap.parse_args()
    prev = json.loads(STATS.read_text()) if STATS.exists() else {}
    if args.build_only or RAW.exists():
        if not RAW.exists():
            sys.exit(f"{RAW} missing: run without --build-only first")
        meta = {"revision": prev.get("dataset_revision"), "extracted_at": prev.get("extracted_at"),
                "rows_full_dump": (prev.get("row_counts") or {}).get("full dump")}
        print(f"Using existing {RAW} (revision {(meta['revision'] or {}).get('sha', '?')})")
    else:
        rev = dataset_revision(args.revision)
        print(f"Dataset revision {rev['sha']} (last modified {rev['last_modified']}, gated={rev['gated']})")
        info = download(rev)
        meta = {"revision": rev, "extracted_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), **info}
    res = build(meta)
    STATS.write_text(json.dumps(res, indent=1, ensure_ascii=False) + "\n")
    print(json.dumps({k: res[k] for k in ("row_counts", "index_rows", "index_size_mb")}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
