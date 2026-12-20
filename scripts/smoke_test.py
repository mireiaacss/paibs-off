"""
One-command smoke test of the demo path. Exits non-zero if any check fails.

    python scripts/smoke_test.py            # offline (bundled snapshot / local index only)
    python scripts/smoke_test.py --live     # also allow live Open Food Facts calls

Checks:
  1. barcode -> OFF record (live, SQLite cache or bundled snapshot) -> resolver -> family profile -> verdict
  2. alternatives for that product (local OFF Spain index first, live OFF search only as fallback)
  3. a rendered label photo -> quality gate -> Tesseract OCR -> resolver -> verdict
  4. safety rules: the persistent banner is present and the word "safe" never appears in a verdict
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

BARCODE = "7622210449283"          # Prince chocolate biscuits (real OFF record, bundled in the snapshot)
PROFILE = {"id": "smoke", "name": "Smoke child", "color": "#000", "role": "child",
           "allergens": ["Milk", "Gluten"], "custom_exclusions": []}
PHOTO_TEXT = "Harina de trigo, azúcar, leche desnatada en polvo, huevo, lecitina de soja. Puede contener trazas de avellana."

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> bool:
    results.append((name, ok, detail))
    print(f"  [{'PASS' if ok else 'FAIL'}] {name}{f'  ({detail})' if detail else ''}")
    return ok


def no_safe(obj) -> bool:
    return not re.search(r"\bsafe\b", json.dumps(obj.get("verdict", {})), re.I)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true", help="allow live Open Food Facts calls")
    args = ap.parse_args()
    os.environ.setdefault("PAIBS_DB_PATH", str(Path(tempfile.mkdtemp()) / "smoke.sqlite3"))
    if not args.live:
        os.environ["PAIBS_OFFLINE"] = "1"

    from backend.app import ocr, pipeline, settings
    from eval.render import render_label
    settings.OFFLINE = not args.live

    print(f"Smoke test ({'live' if args.live else 'offline'})\n1. Barcode path: {BARCODE}")
    t = time.perf_counter()
    r = pipeline.scan(profiles=[PROFILE], barcode=BARCODE, use_live_off=args.live, live_alternatives=args.live)
    ms = (time.perf_counter() - t) * 1000
    p = r.get("product") or {}
    check("product found", bool(p.get("found")), f"source={p.get('source')}, {p.get('product_name')}")
    check("resolver detects Milk and Gluten", {"Milk", "Gluten"} <= set(r["report"]["contains"]),
          f"contains={r['report']['contains']}")
    check("verdict is CONTAINS for the profile", r["verdict"]["overall"] == "CONTAINS", r["verdict"]["headline"])
    check("safety banner present", r.get("safety_banner") == settings.SAFETY_BANNER)
    check("no 'safe' wording in the verdict", no_safe(r))
    check("barcode path under 3 s", ms < 3000, f"{ms:.0f} ms")

    print("2. Alternatives")
    alts = r.get("alternatives") or {}
    status = alts.get("status")
    ok_status = status in {"ok", "none_found"}
    check("alternatives step ran", ok_status, f"status={status}, source={alts.get('source', 'live')}, "
          f"{len(alts.get('alternatives', []))} shown")
    if not args.live:
        check("offline alternatives come from the local index", alts.get("source") == "local" and
              bool(alts.get("alternatives")), f"source={alts.get('source')}")
    for a in alts.get("alternatives", []):
        txt = (a.get("ingredients_text") or "").lower()
        if re.search(r"\bleche\b|\bmilk\b|\btrigo\b|\bwheat\b", txt):
            check(f"alternative {a['barcode']} passes the profile", False, "restricted word in its ingredients")

    print("3. Label photo path")
    if "tesseract" not in ocr.available_engines():
        check("tesseract installed", False, "install tesseract + Spanish data")
    else:
        img = render_label(PHOTO_TEXT, "es", seed=7)
        r2 = pipeline.scan(profiles=[PROFILE], image_bytes=img, use_live_off=False, live_alternatives=False)
        check("photo passes the quality gate", r2["status"] == "ok", r2["status"])
        if r2["status"] == "ok":
            rep = r2["report"]
            check("OCR reads the ingredient list", len(r2["label_text"]) > 40, f"{len(r2['label_text'])} chars")
            check("Milk, Gluten, Eggs detected", {"Milk", "Gluten", "Eggs"} <= set(rep["contains"]),
                  f"contains={rep['contains']}")
            check("Nuts in may-contain", "Nuts" in rep["may_contain"], f"may_contain={rep['may_contain']}")
            check("verdict is CONTAINS", r2["verdict"]["overall"] == "CONTAINS")
            check("no 'safe' wording in the verdict", no_safe(r2))

    failed = [n for n, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed" + (f"; FAILED: {failed}" if failed else ""))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
