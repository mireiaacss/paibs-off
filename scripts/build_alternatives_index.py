"""
A4: build the trimmed, committed alternatives index the app ships with (Render has no full index).

    python scripts/build_alternatives_index.py      # needs data/off_es/off_es.sqlite

Keeps OFF Spain products that can be suggested: Spanish/English ingredient text, at least one
category, and a known Nutri-Score or NOVA group. Per category tag, the PER_CATEGORY most-scanned
products are kept (union over all tags) for categories with at least MIN_CATEGORY eligible products.
Holdout products are left out. Image URLs are dropped to keep the file small (the live fallback has them).

Each row stores the resolver's verdict on its text (contains, may contain, review flags and the
allergens they could hide), computed here once, together with a hash of the resolver version.
At runtime the stored verdict is used only if the hash still matches; otherwise the product is
re-checked live, so a stale precomputation can never let an allergen through.

Output: data/off_es/alternatives.sqlite (git-ignored) and alternatives.sqlite.xz (committed, ~2 MB).
"""
from __future__ import annotations

import json
import sqlite3
import sys
import time
from collections import defaultdict
from multiprocessing import Pool
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

OUT = ROOT / "data" / "off_es" / "alternatives.sqlite"
PER_CATEGORY = 12
MIN_CATEGORY = 5    # categories with fewer eligible products are not indexed (too few to choose from)
MAX_TEXT = 1500   # longer texts are skipped rather than truncated: the re-check must see the whole list


def resolve(item):
    code, text = item
    from backend.app.resolver import analyze_ingredients
    r = analyze_ingredients(text, use_llm=False, use_dense=False)
    return code, json.dumps({"contains": r.contains, "may": r.may_contain,
                             "flags": [[f.span, f.possible_allergens] for f in r.review_flags if f.possible_allergens]},
                            ensure_ascii=False)


def main() -> int:
    from backend.app import off_index
    from backend.app.alternatives import resolver_version
    from eval.weak_labels.make_holdout import load as load_holdout
    t0 = time.time()
    holdout = load_holdout()
    src = sqlite3.connect(off_index.FULL)
    src.row_factory = sqlite3.Row
    eligible = {}
    for r in src.execute("SELECT * FROM products WHERE categories != '[]'"):
        p = off_index.row_to_product(r)
        text = off_index.ingredients(p)[0]
        if p["code"] in holdout or not text or len(text) > MAX_TEXT:
            continue
        if p["nutriscore_grade"] not in ("a", "b", "c", "d", "e") and not p["nova_group"]:
            continue
        eligible[p["code"]] = (p, text)
    by_cat = defaultdict(list)
    for code, (p, _) in eligible.items():
        for c in p["categories"]:
            by_cat[c].append((-(p["unique_scans_n"] or 0), code))
    keep = set()
    by_cat = {c: lst for c, lst in by_cat.items() if len(lst) >= MIN_CATEGORY}
    for c, lst in by_cat.items():
        keep.update(code for _, code in sorted(lst)[:PER_CATEGORY])
    print(f"{len(eligible):,} eligible, keeping {len(keep):,} ({PER_CATEGORY} per category)")
    with Pool() as pool:
        verdicts = dict(pool.map(resolve, [(c, eligible[c][1]) for c in sorted(keep)], chunksize=100))

    if OUT.exists():
        OUT.unlink()
    db = sqlite3.connect(OUT)
    db.executescript("""
      CREATE TABLE products (code TEXT PRIMARY KEY, name TEXT, brand TEXT, brand_tag TEXT, categories TEXT,
        main_category TEXT, text_es TEXT, text_en TEXT, text_main TEXT, main_lang TEXT, allergens_tags TEXT,
        traces_tags TEXT, additives_tags TEXT, nova_group INTEGER, nutriscore_grade TEXT, last_modified_t INTEGER,
        created_t INTEGER, rev INTEGER, image_url TEXT, unique_scans_n INTEGER, quantity TEXT, resolved TEXT);
      CREATE TABLE product_categories (code TEXT, tag TEXT, depth INTEGER);
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
    """)
    cols = ["code", "name", "brand", "brand_tag", "categories", "main_category", "text_es", "text_en", "text_main",
            "main_lang", "allergens_tags", "traces_tags", "additives_tags", "nova_group", "nutriscore_grade",
            "last_modified_t", "created_t", "rev", "image_url", "unique_scans_n", "quantity"]
    for code in sorted(keep):
        r = src.execute(f"SELECT {','.join(cols)} FROM products WHERE code=?", (code,)).fetchone()
        p = off_index.row_to_product(r)
        text, lang = off_index.ingredients(p)
        row = dict(r)
        # store only the ingredient text the app reads, to keep the file small
        row["text_es"], row["text_en"], row["text_main"] = (text if lang == "es" else ""), (text if lang == "en" else ""), ""
        row["additives_tags"] = "[]"
        row["image_url"] = ""
        row["categories"] = json.dumps([c for c in json.loads(row["categories"]) if c in by_cat])
        db.execute(f"INSERT INTO products VALUES ({','.join('?' * 22)})", [row[c] for c in cols] + [verdicts[code]])
        db.executemany("INSERT INTO product_categories VALUES (?,?,?)",
                       [(code, c, i) for i, c in enumerate(json.loads(row["categories"]))])
    db.execute("CREATE INDEX ix_cat ON product_categories(tag)")
    meta = {k: json.loads(v) for k, v in src.execute("SELECT key, value FROM meta")}
    meta.update({"trimmed": {"per_category": PER_CATEGORY, "products": len(keep), "built_at": time.strftime("%Y-%m-%d")},
                 "resolver_version": resolver_version()})
    db.executemany("INSERT INTO meta VALUES (?,?)", [(k, json.dumps(v)) for k, v in meta.items()])
    db.commit()
    db.execute("VACUUM")
    db.close()
    import lzma
    xz = OUT.with_name(OUT.name + ".xz")
    xz.write_bytes(lzma.compress(OUT.read_bytes(), preset=9))
    print(f"-> {OUT} ({OUT.stat().st_size / 1e6:.1f} MB), {xz.name} ({xz.stat().st_size / 1e6:.1f} MB) "
          f"in {time.time() - t0:.0f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
