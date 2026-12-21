"""
A2: audit Open Food Facts Spain data quality with our resolver.

    python scripts/audit_off_quality.py            # all products with ES/EN ingredient text (~5 min, all cores)

For every product with Spanish or English ingredient text, the resolver (deterministic config: no
LLM, no dense embeddings) reads the text and its allergens are compared with OFF's allergens_tags
(contains) and traces_tags (may contain). Disagreements:

  text_only      the ingredient text names an allergen that OFF's tags miss entirely
  tags_only      OFF's tags list an allergen our resolver does not find in the text
  section        both have it, but one says "contains" and the other "may contain"

Outputs
  data/off_es/audit.parquet                       per-product results (git-ignored, rebuildable)
  eval/data_audit/audit_summary.json              rates by allergen, category and language (committed)
  eval/data_audit/disagreements_sample.csv        30 random disagreements for hand-checking (committed;
                                                  sampled from non-holdout products only)
"""
from __future__ import annotations

import csv
import json
import random
import sys
import time
from collections import Counter, defaultdict
from multiprocessing import Pool
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.app import off_index  # noqa: E402

OUT_DIR = ROOT / "eval" / "data_audit"
SEED = 20261220
TOP_CATEGORIES = 20


def _tagmap() -> dict:
    from backend.app.ontology import get_ontology
    return {v["off_tag"]: k for k, v in get_ontology().allergens.items()}


def analyse(p: dict) -> dict:
    from backend.app.resolver import analyze_ingredients
    tm = _tagmap()
    text, lang = off_index.ingredients(p)
    r = analyze_ingredients(text, use_llm=False, use_dense=False)
    ev = {}
    for f in r.findings:
        e = f.evidence[0]
        ev[f.allergen] = f"{e.span} -> {e.matched_term} ({e.stage})"
    return {"code": p["code"], "lang": lang, "n_chars": len(text),
            "ours_contains": sorted(r.contains), "ours_may": sorted(r.may_contain),
            "off_contains": sorted({tm[t] for t in p["allergens_tags"] if t in tm}),
            "off_may": sorted({tm[t] for t in p["traces_tags"] if t in tm}),
            "evidence": ev, "categories": p["categories"][:6],
            "has_may_section": bool(r.sections["may_contain"]), "language_supported": r.language["supported"]}


def _iter_products():
    con = off_index.connection()
    for row in con.execute("SELECT * FROM products"):
        p = off_index.row_to_product(row)
        if off_index.ingredients(p)[0]:
            yield p


def compare(r: dict) -> list[dict]:
    out = []
    oc, om, fc, fm = map(set, (r["ours_contains"], r["ours_may"], r["off_contains"], r["off_may"]))
    for a in sorted(oc | om | fc | fm):
        ours = "contains" if a in oc else "may_contain" if a in om else None
        off = "contains" if a in fc else "may_contain" if a in fm else None
        if ours == off:
            continue
        kind = "text_only" if off is None else "tags_only" if ours is None else "section"
        out.append({"allergen": a, "kind": kind, "ours": ours, "off": off})
    return out


def rate(k: int, n: int) -> dict:
    return {"n": n, "k": k, "pct": round(100 * k / n, 2) if n else None}


def main() -> int:
    if off_index.path() != off_index.FULL:
        sys.exit("Needs the full index: run scripts/build_off_subset.py first.")
    from eval.weak_labels.make_holdout import load as load_holdout
    holdout = load_holdout()
    t0 = time.time()
    with Pool() as pool:
        rows = pool.map(analyse, _iter_products(), chunksize=200)
    print(f"Resolved {len(rows):,} products in {time.time() - t0:.0f} s")

    import pyarrow as pa
    import pyarrow.parquet as pq
    pq.write_table(pa.Table.from_pylist([{**r, "evidence": json.dumps(r["evidence"], ensure_ascii=False)} for r in rows]),
                   ROOT / "data" / "off_es" / "audit.parquet", compression="zstd")

    from backend.app.ontology import get_ontology
    allergens = list(get_ontology().allergens)
    n = len(rows)
    dis = {r["code"]: compare(r) for r in rows}
    any_dis = sum(1 for v in dis.values() if v)
    by_allergen = {}
    for a in allergens:
        mention_text = sum(1 for r in rows if a in r["ours_contains"] or a in r["ours_may"])
        mention_tags = sum(1 for r in rows if a in r["off_contains"] or a in r["off_may"])
        c = Counter(d["kind"] for v in dis.values() for d in v if d["allergen"] == a)
        by_allergen[a] = {"text_mentions": mention_text, "tag_mentions": mention_tags,
                          "text_only": c["text_only"], "tags_only": c["tags_only"], "section": c["section"],
                          "text_only_pct_of_text_mentions": round(100 * c["text_only"] / mention_text, 1) if mention_text else None,
                          "tags_only_pct_of_tag_mentions": round(100 * c["tags_only"] / mention_tags, 1) if mention_tags else None}
    cat_n, cat_text, cat_tags = Counter(), Counter(), Counter()
    for r in rows:
        kinds = {d["kind"] for d in dis[r["code"]]}
        for c in set(r["categories"]):
            cat_n[c] += 1
            cat_text[c] += "text_only" in kinds
            cat_tags[c] += "tags_only" in kinds
    by_category = {c: {"n": cat_n[c], "products_with_text_only_pct": round(100 * cat_text[c] / cat_n[c], 1),
                       "products_with_tags_only_pct": round(100 * cat_tags[c] / cat_n[c], 1)}
                   for c, _ in cat_n.most_common(TOP_CATEGORIES)}
    by_lang = {}
    for lang in ("es", "en"):
        rs = [r for r in rows if r["lang"] == lang]
        by_lang[lang] = {"n": len(rs), "with_disagreement_pct": round(100 * sum(1 for r in rs if dis[r["code"]]) / len(rs), 1) if rs else None}
    summary = {"index": off_index.meta().get("dataset_revision"), "products_analysed": n,
               "products_with_any_disagreement": rate(any_dis, n),
               "products_with_text_only": rate(sum(1 for v in dis.values() if any(d["kind"] == "text_only" for d in v)), n),
               "products_with_tags_only": rate(sum(1 for v in dis.values() if any(d["kind"] == "tags_only" for d in v)), n),
               "products_with_section_disagreement": rate(sum(1 for v in dis.values() if any(d["kind"] == "section" for d in v)), n),
               "products_with_may_contain_sentence": rate(sum(1 for r in rows if r["has_may_section"]), n),
               "by_allergen": by_allergen, "by_category_top": by_category, "by_language": by_lang,
               "seconds": round(time.time() - t0)}
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "audit_summary.json").write_text(json.dumps(summary, indent=1, ensure_ascii=False) + "\n")

    # 30 random disagreements for hand-checking: 15 text_only + 15 tags_only, non-holdout products only.
    # The sample is frozen once written (it carries hand-coded verdicts); delete it to draw a new one.
    if (OUT_DIR / "disagreements_sample.csv").exists():
        print(json.dumps({k: summary[k] for k in list(summary)[:7]}, indent=1))
        return 0
    rnd = random.Random(SEED)
    byid = {r["code"]: r for r in rows}
    pool_ = defaultdict(list)
    for code, v in sorted(dis.items()):
        if code in holdout:
            continue
        for d in v:
            if d["kind"] in ("text_only", "tags_only"):
                pool_[d["kind"]].append((code, d))
    sample = rnd.sample(pool_["text_only"], 15) + rnd.sample(pool_["tags_only"], 15)
    con = off_index.connection()
    with open(OUT_DIR / "disagreements_sample.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "code", "product", "lang", "allergen", "kind", "ours", "off", "our_evidence",
                    "ingredients_text", "off_allergens_tags", "off_traces_tags", "verdict_claude", "verdict_team", "notes"])
        for i, (code, d) in enumerate(sample, 1):
            p = off_index.row_to_product(con.execute("SELECT * FROM products WHERE code=?", (code,)).fetchone())
            w.writerow([i, code, p["name"], byid[code]["lang"], d["allergen"], d["kind"], d["ours"] or "", d["off"] or "",
                        byid[code]["evidence"].get(d["allergen"], ""), off_index.ingredients(p)[0][:700],
                        " ".join(p["allergens_tags"]), " ".join(p["traces_tags"]), "", "", ""])
    print(json.dumps({k: summary[k] for k in list(summary)[:7]}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
