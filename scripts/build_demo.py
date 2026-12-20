"""
Demo data for ?demo=1 and the screenshots: real pipeline output on real products, frozen.

    python scripts/build_demo.py          # needs network once (live OFF for photos and nutrition)

The family (Lucía, Mateo) is invented. Everything else is real: the products are the most-scanned
OFF Spain products in a fixed list of categories, and every verdict, finding, prior, hint and
alternative is what the pipeline returned for them on the build date. Scan times are stored as
offsets ("minutes ago") so the demo always looks recent. Output: data/demo/demo.json (committed).
"""
from __future__ import annotations

import json
import sqlite3
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

OUT = ROOT / "data" / "demo" / "demo.json"
CATEGORIES = [
    "en:chocolate-biscuits", "en:breakfast-cereals", "en:cocoa-and-hazelnuts-spreads", "en:yogurts", "en:crisps",
    "en:sliced-breads", "en:spaghetti", "en:cheeses", "en:chocolate-bars", "en:hams", "en:hummus", "en:ice-creams",
    "en:pizzas", "en:peanut-butters", "en:orange-juices", "en:cookies", "en:muffins", "en:breaded-chicken",
    "en:rice-cakes", "en:plant-based-milks", "en:dark-chocolates", "en:croissants", "en:olive-oils", "en:sodas",
    "en:milk-chocolates", "en:cereal-bars", "en:mayonnaises", "en:ketchup", "en:sliced-cheeses", "en:tortillas",
]
PROFILES = [
    {"id": "demo-lucia", "name": "Lucía", "role": "child", "allergens": ["Milk", "Nuts"], "custom_exclusions": [],
     "notes": "", "color": "#C2410C", "age": 7,
     "severity": {"Milk": "allergy", "Nuts": "anaphylaxis"},
     "contacts": [{"name": "Mamá (Elena)", "phone": "600 000 000"}],
     "caregiver_notes": "Lleva un autoinyector de adrenalina en la mochila (bolsillo delantero)."},
    {"id": "demo-mateo", "name": "Mateo", "role": "child", "allergens": ["Eggs", "Peanuts"], "custom_exclusions": [],
     "notes": "", "color": "#1D6A96", "age": 4,
     "severity": {"Eggs": "allergy", "Peanuts": "anaphylaxis"},
     "contacts": [{"name": "Papá (Jorge)", "phone": "600 000 001"}],
     "caregiver_notes": ""},
]
# Real products pinned into the demo because a feature needs a real case (checked on the build date):
#  - Delicias de Galleta María (La Lechera): AESAN alert ES2026 for undeclared almonds (Lucía: tree nuts).
PINNED = [{"code": "8435257023144", "minutes_ago": 6 * 1440 + 200, "pantry": True}]
#  - Nutella: Open Food Facts edit history shows egg added to the allergen tags (Mateo: eggs).
HISTORY_CHECK = ["80177173"]
DROP = ("label_report", "off_report", "ocr", "quality", "label_text")


def trim(r: dict) -> dict:
    r = {k: v for k, v in r.items() if k not in DROP}
    if r.get("report"):
        r["report"] = {k: v for k, v in r["report"].items() if k != "stages"}
    return r


def main() -> int:
    from backend.app import pipeline
    from backend.app.off_index import app_path
    db = sqlite3.connect(app_path())
    codes = []
    for cat in CATEGORIES:
        row = db.execute("SELECT p.code FROM products p JOIN product_categories c ON c.code = p.code "
                         "WHERE c.tag = ? ORDER BY p.unique_scans_n DESC LIMIT 1", (cat,)).fetchone()
        if row and row[0] not in codes:
            codes.append(row[0])
    scans = []
    for i, code in enumerate(codes):
        r = pipeline.scan(profiles=PROFILES, barcode=code, use_live_off=True, live_alternatives=False)
        if r.get("status") != "ok" or not (r.get("product") or {}).get("found"):
            print("skip", code, r.get("status"))
            continue
        scans.append({"id": f"demo-{code}", "minutes_ago": 35 + i * 1270 % 20160 // 1, "result": trim(r)})
        p = r["product"]
        print(f"{code} {p['product_name'][:34]:<34} {r['verdict']['overall']:<22} src={p['source']}")
        time.sleep(0.7)   # be polite to OFF
    scans.sort(key=lambda s: s["minutes_ago"])
    history, extra = scans[:20], scans[20:]
    basket_ids = [s["id"] for s in scans[20:]] + [history[1]["id"], history[4]["id"]]
    pantry = [s["id"] for s in history if s["result"]["verdict"]["overall"] == "NO_DETECTED_TRIGGERS"][:6] + \
             [s["id"] for s in history if s["result"]["verdict"]["overall"] != "NO_DETECTED_TRIGGERS"][:3]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    data = {"_doc": __doc__.strip().splitlines()[0], "built_at": time.strftime("%Y-%m-%d"),
            "profiles": PROFILES, "history": history, "extra_products": extra, "basket": basket_ids, "pantry": pantry}
    pin(data)
    print(f"{len(history)} history, {len(extra)} basket-only -> {OUT} ({OUT.stat().st_size / 1e3:.0f} kB)")
    return 0


def pin(data: dict) -> None:
    """Add PINNED scans and OFF edit-history results (HISTORY_CHECK) to the demo, then write it."""
    from backend.app import freshness, off_client, pipeline
    have = {s["id"] for s in data["history"]}
    for p in PINNED:
        sid = f"demo-{p['code']}"
        if sid in have:
            continue
        r = pipeline.scan(profiles=PROFILES, barcode=p["code"], use_live_off=True, live_alternatives=False)
        assert r.get("status") == "ok" and r["product"]["found"], p
        data["history"].append({"id": sid, "minutes_ago": p["minutes_ago"], "result": trim(r)})
        if p.get("pantry"):
            data["pantry"].append(sid)
        print("pinned", p["code"], r["product"]["product_name"], r["verdict"]["overall"])
    for s in data["history"] + data["extra_products"]:
        code = s["result"]["product"]["barcode"]
        if code in HISTORY_CHECK and not s.get("off_history"):
            h = freshness.history(code, off_client.get_product(code), budget_s=180)
            if h.get("status") == "changed":
                s["off_history"] = h
            print("history", code, h.get("status"), h.get("message_es"))
    data["history"].sort(key=lambda s: s["minutes_ago"])
    OUT.write_text(json.dumps(data, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    if "--pin" in sys.argv:   # add pinned cases to the existing demo without rebuilding it
        pin(json.loads(OUT.read_text()))
        raise SystemExit(0)
    sys.exit(main())
