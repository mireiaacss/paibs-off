"""AESAN allergen alerts (Spain's food safety agency).

AESAN publishes no RSS feed (checked 20 Dec 2026: /AECOSAN/web/rss.htm answers 403 and the old
.xml URLs redirect to the HTML listing). We read the public HTML list of alerts "para personas con
alergias, intolerancias…" and each alert's detail page, which lists products as
"Nombre del producto: … / Marca: … / Número de lote: …".

Live results are cached in memory for CACHE_SECONDS. If the site can't be reached (or PAIBS_OFFLINE
is set), we serve the committed snapshot in data/aesan/alerts_snapshot.json, labelled as a snapshot
with its date. Matching against the user's scans happens on the device (the server never sees the
history).
"""
from __future__ import annotations

import html
import json
import re
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

import requests

from . import settings

BASE = "https://www.aesan.gob.es"
LIST_URL = f"{BASE}/alertas/buscador-alertas?type=8c7503b4-b714-4c08-9d8e-0039a2d03624"
SNAPSHOT = Path(__file__).resolve().parents[2] / "data" / "aesan" / "alerts_snapshot.json"
CACHE_SECONDS = 6 * 3600
MAX_DETAILS = 20
TIMEOUT = 15

MONTHS = {m: i + 1 for i, m in enumerate(["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
                                          "septiembre", "octubre", "noviembre", "diciembre"])}
# Spanish words in alert titles -> EU allergen keys used by the ontology. Deliberately broad.
ALLERGEN_WORDS: list[tuple[str, str]] = [
    (r"leche|lactosa|lácte|lacte|caseína|caseina|suero", "Milk"),
    (r"huevo", "Eggs"),
    (r"gluten|trigo|cebada|centeno|avena|espelta", "Gluten"),
    (r"ca?c?huete|maní|mani\b", "Peanuts"),
    (r"frutos de cáscara|frutos secos|almendra|avellana|nuez|nueces|anacardo|pistacho|pecana|macadamia", "Nuts"),
    (r"soja", "Soy"),
    (r"sésamo|sesamo", "Sesame"),
    (r"mostaza", "Mustard"),
    (r"apio", "Celery"),
    (r"sulfito|anhídrido sulfuroso|dióxido de azufre", "Sulphites"),
    (r"altramu", "Lupin"),
    (r"crustáceo|crustaceo|gamba|langostino|cangrejo", "Crustaceans"),
    (r"molusco|mejill|calamar|pulpo|almeja", "Molluscs"),
    (r"pescado", "Fish"),
]

_cache: dict | None = None
_cache_at = 0.0


def _text(fragment: str) -> str:
    """HTML -> plain text, one block element per line."""
    s = re.sub(r"<(script|style)[^>]*>.*?</\1>", "", fragment, flags=re.S | re.I)
    s = re.sub(r"<br\s*/?>|</(p|li|h\d|div|tr|section|article)>", "\n", s, flags=re.I)
    s = html.unescape(re.sub(r"<[^>]+>", "", s))
    s = re.sub(r"[ \t ]+", " ", s)
    return "\n".join(line.strip() for line in s.splitlines() if line.strip())


def allergens_in(text: str) -> list[str]:
    low = text.lower()
    return sorted({key for pat, key in ALLERGEN_WORDS if re.search(pat, low)})


def _date(s: str) -> str | None:
    m = re.search(r"(\d{1,2})\s+([A-Za-zé]+)\s+(\d{4})", s) or re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})", s)
    if not m:
        return None
    d, mo, y = m.groups()
    month = MONTHS.get(mo.lower()) if not mo.isdigit() else int(mo)
    return f"{int(y):04d}-{month:02d}-{int(d):02d}" if month else None


def parse_list(page: str) -> list[dict]:
    """Alert cards on the listing: <a href="/alertas/2026_89" title="full title"> … date … </a>."""
    cards = list(re.finditer(r'<a\b[^>]*href="(/alertas/(\d{4}_[\w-]+))"[^>]*>', page))
    out, seen = [], set()
    for i, m in enumerate(cards):
        path, ident = m.group(1), m.group(2)
        if ident in seen:
            continue
        seen.add(ident)
        tm = re.search(r'title="([^"]*)"', m.group(0))
        body = _text(page[m.end():cards[i + 1].start() if i + 1 < len(cards) else m.end() + 3000])
        title = html.unescape(tm.group(1)).strip() if tm else ""
        if not title:   # fall back to the card text after the date
            dm = re.search(r"\d{1,2}\s+(?:%s)\s+\d{4}" % "|".join(MONTHS), body, flags=re.I)
            title = body[dm.end():].split("\n")[0].strip() if dm else ""
        if not title:
            continue
        out.append({"id": ident, "url": BASE + path, "date": _date(body), "title": title})
    return out


def parse_detail(page: str) -> dict:
    """Products (name, brand, lot, barcodes) and body text from one alert page."""
    main = re.search(r"<main.*?</main>", page, flags=re.S)
    text = _text(main.group(0) if main else page)
    products: list[dict] = []
    cur: dict | None = None
    for line in text.splitlines():
        m = re.match(r"(Nombre del producto|Denominación(?: del producto)?|Producto|Marca|Número de lote|Lotes?|"
                     r"Código de barras|Código EAN|EAN)\s*:\s*(.*)", line, flags=re.I)
        if not m:
            continue
        key, val = m.group(1).lower(), m.group(2).strip().rstrip(".")
        if key.startswith(("nombre", "denominación", "producto")):
            if key == "producto" and not val:
                continue
            cur = {"name": val, "brand": "", "lot": "", "barcodes": []}
            products.append(cur)
        elif cur is None:
            cur = {"name": "", "brand": "", "lot": "", "barcodes": []}
            products.append(cur)
        if key == "marca":
            cur["brand"] = val
        elif key.startswith(("número de lote", "lote")):
            cur["lot"] = val
        elif "ean" in key or "barras" in key:
            cur["barcodes"] += re.findall(r"\b\d{8,14}\b", val)
    # barcodes written anywhere in the body
    for code in re.findall(r"\b(\d{13}|\d{8})\b", text):
        if products and not any(code in p["barcodes"] for p in products) and re.search(rf"(EAN|barras)[^\n]{{0,40}}{code}", text):
            products[0]["barcodes"].append(code)
    # brand often only appears in the body: "… helados de la marca LA QUINDIANITA con …"
    bm = re.search(r"\bde (?:la|las) marcas? «?\"?([A-ZÁÉÍÓÚÑ0-9][\w&'’.\- ]{1,40}?)»?\"?(?= con | en | que | y |,|\.|\n)", text)
    body_brand = bm.group(1).strip() if bm else ""
    for p in products:
        if not p["brand"] and body_brand:
            p["brand"] = body_brand
    return {"products": [p for p in products if p["name"] or p["brand"]], "brand": body_brand, "text": text[:4000]}


def _alert(item: dict, detail: dict | None) -> dict:
    title = item["title"]
    kind = "withdrawn" if re.match(r"retirada", title, re.I) else "update" if re.match(r"ampliaci", title, re.I) else "alert"
    return {**item, "kind": kind, "allergens": allergens_in(title),
            "products": (detail or {}).get("products", []),
            "ref": (re.search(r"ES\s?\d{4}/\d+", title) or [None])[0]}


def fetch_live(max_details: int = MAX_DETAILS) -> dict:
    headers = {"User-Agent": settings.OFF_USER_AGENT, "Accept-Language": "es-ES"}
    r = requests.get(LIST_URL, headers=headers, timeout=TIMEOUT)
    r.raise_for_status()
    items = parse_list(r.text)
    if not items:
        raise ValueError("AESAN list page had no alerts (layout changed?)")
    alerts = []
    for i, it in enumerate(items):
        detail = None
        if i < max_details:
            try:
                d = requests.get(it["url"], headers=headers, timeout=TIMEOUT)
                d.raise_for_status()
                detail = parse_detail(d.text)
            except requests.RequestException:
                detail = None
        alerts.append(_alert(it, detail))
    return {"source": "live", "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "list_url": LIST_URL, "alerts": alerts}


def load_snapshot() -> dict:
    data = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    return {**data, "source": "snapshot"}


def get(force: bool = False) -> dict:
    """Live (cached 6 h) when reachable; otherwise the committed snapshot, labelled as such."""
    global _cache, _cache_at
    if not force and _cache and time.time() - _cache_at < CACHE_SECONDS:
        return _cache
    if not settings.OFFLINE:
        try:
            _cache, _cache_at = fetch_live(), time.time()
            return _cache
        except (requests.RequestException, ValueError):
            pass
    return load_snapshot()


def normalise(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.lower())
    return re.sub(r"[^a-z0-9 ]+", " ", "".join(c for c in s if not unicodedata.combining(c))).strip()


def refresh_snapshot(path: Path = SNAPSHOT) -> dict:
    """Fetch the live list and write it as the committed snapshot (run daily by .github/workflows/aesan.yml)."""
    live = fetch_live()
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    data = {"_doc": old.get("_doc", "Snapshot of AESAN's public allergen-alert list, fetched by backend/app/aesan.py."),
            "snapshot_of": live["fetched_at"], "list_url": live["list_url"], "alerts": live["alerts"]}
    age_days = (datetime.now(timezone.utc) - datetime.fromisoformat(old["snapshot_of"])).days if old.get("snapshot_of") else 999
    if old.get("alerts") == data["alerts"] and age_days < 7:     # unchanged and recent: no commit noise
        return {"changed": False, "alerts": len(data["alerts"]), "age_days": age_days}
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return {"changed": True, "alerts": len(data["alerts"])}


if __name__ == "__main__":   # python -m backend.app.aesan refresh
    import sys
    if sys.argv[1:] == ["refresh"]:
        print(refresh_snapshot())
    else:
        sys.exit("Usage: python -m backend.app.aesan refresh")
