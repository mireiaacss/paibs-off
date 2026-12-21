"""AESAN alerts: parsing real (trimmed) AESAN pages, and the offline snapshot fallback."""
from pathlib import Path

from fastapi.testclient import TestClient

from backend.app import aesan
from backend.app.main import app

FIX = Path(__file__).parent / "fixtures"


def test_list_parses_title_date_and_id():
    items = aesan.parse_list((FIX / "aesan_list.html").read_text(encoding="utf-8"))
    assert len(items) >= 3
    first = items[0]
    assert first["id"] == "2026_89" and first["date"] == "2026-11-27"
    assert first["title"].startswith("Advertencia para personas con alergia a la mostaza")
    assert len({i["id"] for i in items}) == len(items)


def test_detail_parses_products_brand_and_lot():
    d = aesan.parse_detail((FIX / "aesan_detail.html").read_text(encoding="utf-8"))
    names = [p["name"] for p in d["products"]]
    assert "Helado de chocolate" in names and "Helado de maní" in names
    assert all(p["brand"].lower() == "la quindianita" for p in d["products"])
    assert d["products"][0]["lot"].startswith("todos")


def test_allergen_words_include_typos_and_derivatives():
    assert aesan.allergens_in("alergia a la soja y/o el cachuete e intolerancia a los sulfitos") == ["Peanuts", "Soy", "Sulphites"]
    assert aesan.allergens_in("Lactosa no declarada") == ["Milk"]
    assert aesan.allergens_in("presencia de almendras") == ["Nuts"]


def test_withdrawn_and_update_kinds():
    assert aesan._alert({"id": "x", "url": "", "date": None, "title": "Retirada de la alerta por presencia de sulfitos"}, None)["kind"] == "withdrawn"
    assert aesan._alert({"id": "x", "url": "", "date": None, "title": "Ampliación de información sobre la alerta"}, None)["kind"] == "update"


def test_offline_serves_labelled_snapshot(monkeypatch):
    monkeypatch.setattr(aesan.settings, "OFFLINE", True)
    monkeypatch.setattr(aesan, "_cache", None)
    r = TestClient(app).get("/api/alerts/aesan")
    assert r.status_code == 200
    body = r.json()
    assert body["source"] == "snapshot" and body["snapshot_of"]
    assert len(body["alerts"]) >= 5
    assert all({"id", "title", "allergens", "products", "kind", "url"} <= a.keys() for a in body["alerts"])


def test_never_empty_when_aesan_unreachable(monkeypatch):
    """Live fetch failing must fall back to the committed, dated snapshot (never an empty page)."""
    import requests
    from backend.app import aesan
    monkeypatch.setattr(aesan.settings, "OFFLINE", False)
    monkeypatch.setattr(aesan, "_cache", None)
    def boom(*a, **k): raise requests.ConnectionError("no route")
    monkeypatch.setattr(aesan, "fetch_live", boom)
    r = aesan.get(force=True)
    assert r["source"] == "snapshot" and len(r["alerts"]) >= 5 and r["snapshot_of"]


def test_refresh_snapshot_writes_only_on_change(tmp_path, monkeypatch):
    from datetime import datetime, timezone
    from backend.app import aesan
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    alerts = [{"id": "1", "title": "Advertencia para personas con alergia al huevo", "url": "u", "date": "2026-12-01"}]
    monkeypatch.setattr(aesan, "fetch_live", lambda: {"source": "live", "fetched_at": now, "list_url": "L", "alerts": alerts})
    p = tmp_path / "snap.json"
    assert aesan.refresh_snapshot(p)["changed"] is True
    assert aesan.refresh_snapshot(p)["changed"] is False       # same alerts, recent copy: no rewrite
