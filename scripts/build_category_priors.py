"""
A3: category risk priors from OFF Spain, e.g.
    "In OFF Spain, 41% of galletas de chocolate say they may contain nuts (n=312)."

    python scripts/build_category_priors.py      # needs data/off_es/audit.parquet (scripts/audit_off_quality.py)

For each category tag and EU allergen, among products in that category with Spanish or English
ingredient text:
  may_pct       share that SAY they may contain it: OFF traces_tags, or a may-contain sentence in
                the text that our resolver attributes to that allergen (and not listed as an ingredient)
  contains_pct  share with it as an ingredient (OFF allergens_tags or our resolver)
Only categories with n >= MIN_N are kept, and the app shows a prior only when n >= 30.
Category names (EN/ES/CA) come from the OFF categories taxonomy (static.openfoodfacts.org, ODbL).

Output: data/off_es/category_priors.json (committed, also cached by the PWA for offline use).
"""
from __future__ import annotations

import json
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

AUDIT = ROOT / "data" / "off_es" / "audit.parquet"
TAXONOMY_URL = "https://static.openfoodfacts.org/data/taxonomies/categories.json"
TAXONOMY = ROOT / "data" / "raw" / "categories_taxonomy.json"
OUT = ROOT / "data" / "off_es" / "category_priors.json"
MIN_N = 30
MIN_PCT = 1.0


def taxonomy() -> tuple[dict, str]:
    if not TAXONOMY.exists():
        TAXONOMY.parent.mkdir(parents=True, exist_ok=True)
        from backend.app import settings   # OFF rejects the default python-requests agent (403)
        r = requests.get(TAXONOMY_URL, timeout=120, headers={"User-Agent": settings.OFF_USER_AGENT})
        r.raise_for_status()
        TAXONOMY.write_bytes(r.content)
    fetched = datetime.fromtimestamp(TAXONOMY.stat().st_mtime, timezone.utc).date().isoformat()
    return json.loads(TAXONOMY.read_text()), fetched


def main() -> int:
    import pyarrow.parquet as pq
    from backend.app import off_index
    from backend.app.ontology import get_ontology
    allergens = list(get_ontology().allergens)
    rows = pq.read_table(AUDIT, columns=["code", "ours_contains", "ours_may", "off_contains", "off_may",
                                         "categories"]).to_pylist()
    # audit rows keep only the first 6 categories; use the full list from the index
    con = off_index.connection()
    cats = {c: json.loads(t) for c, t in con.execute("SELECT code, categories FROM products")}
    n, may, contains = Counter(), defaultdict(Counter), defaultdict(Counter)
    for r in rows:
        inc = set(r["ours_contains"]) | set(r["off_contains"])
        says_may = (set(r["ours_may"]) | set(r["off_may"])) - inc
        for c in set(cats.get(r["code"], [])):
            n[c] += 1
            for a in says_may:
                may[c][a] += 1
            for a in inc:
                contains[c][a] += 1
    tax, fetched = taxonomy()
    out = {}
    for c, k in n.items():
        if k < MIN_N:
            continue
        names = (tax.get(c) or {}).get("name", {})
        entry = {"n": k, "name_en": names.get("en") or c.split(":", 1)[-1].replace("-", " "),
                 "name_es": names.get("es"), "name_ca": names.get("ca"),
                 "may_pct": {a: round(100 * may[c][a] / k, 1) for a in allergens if 100 * may[c][a] / k >= MIN_PCT},
                 "contains_pct": {a: round(100 * contains[c][a] / k, 1) for a in allergens
                                  if 100 * contains[c][a] / k >= MIN_PCT}}
        out[c] = entry
    meta = off_index.meta()
    doc = {"_doc": __doc__.strip().splitlines()[0], "min_n": MIN_N, "min_pct": MIN_PCT,
           "dataset_revision": (meta.get("dataset_revision") or {}).get("sha"),
           "extracted_at": meta.get("extracted_at"), "taxonomy_fetched": fetched,
           "products_used": len(rows), "n_categories": len(out), "categories": dict(sorted(out.items()))}
    OUT.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(out)} categories with n >= {MIN_N} -> {OUT} ({OUT.stat().st_size / 1e3:.0f} kB)")
    ex = out.get("en:chocolate-biscuits")
    if ex:
        print("Example:", ex["name_es"], ex["n"], ex["may_pct"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
