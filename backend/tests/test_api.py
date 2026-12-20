"""API integration tests (FastAPI TestClient) covering profiles, scanning, cross-check and evaluation."""
import re

import pytest
from fastapi.testclient import TestClient

from backend.app import ocr
from backend.app.main import app


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def test_health_and_seeded_profiles(client):
    h = client.get("/api/health").json()
    assert h["status"] == "ok" and h["additives_in_taxonomy"] > 600
    names = {p["name"] for p in client.get("/api/profiles").json()}
    assert {"Lucía", "Mateo", "Dad"} <= names


def test_profile_crud_and_sync(client):
    p = client.post("/api/profiles", json={"name": "Nora", "allergens": ["Sesame", "Lupin"],
                                           "custom_exclusions": ["kiwi", "Kiwi", " "]}).json()
    assert p["allergens"] == ["Lupin", "Sesame"] and p["custom_exclusions"] == ["kiwi"]
    upd = client.put(f"/api/profiles/{p['id']}", json={**p, "allergens": ["Milk"]}).json()
    assert upd["allergens"] == ["Milk"]
    assert client.post("/api/profiles", json={"name": "X", "allergens": ["Chocolate"]}).status_code == 422
    synced = client.post("/api/profiles/sync", json={"profiles": [
        {"id": "local123", "name": "Offline kid", "role": "child", "allergens": ["Eggs"], "custom_exclusions": [],
         "notes": "", "color": "#14281D", "created_at": "2026-12-01T00:00:00+00:00", "updated_at": "2026-12-01T00:00:00+00:00"}],
        "deleted_ids": [p["id"]]}).json()
    ids = {x["id"] for x in synced}
    assert "local123" in ids and p["id"] not in ids
    assert client.delete("/api/profiles/nope").status_code == 404


def _ids(client, *names):
    return ",".join(p["id"] for p in client.get("/api/profiles").json() if p["name"] in names)


def test_text_scan_verdicts_and_personal_triggers(client):
    r = client.post("/api/scan", data={"text": "Azúcar, caseinato sódico, kiwi. Puede contener trazas de huevo.",
                                       "profile_ids": _ids(client, "Lucía", "Mateo")}).json()
    v = r["verdict"]
    assert v["overall"] == "CONTAINS"
    by = {m["name"]: m["verdict"] for m in v["members"]}
    assert by == {"Lucía": "CONTAINS", "Mateo": "CONTAINS"}       # Mateo: custom exclusion "kiwi"
    top = v["personal_triggers"][0]
    assert top["section"] == "contains"
    kinds = {(t["profile_name"], t["kind"]) for t in v["personal_triggers"]}
    assert ("Mateo", "custom") in kinds and ("Lucía", "allergen") in kinds


def test_no_detected_triggers_and_uncertain(client):
    ids = _ids(client, "Lucía")
    clear = client.post("/api/scan", data={"text": "Arroz, agua, sal", "profile_ids": ids}).json()
    assert clear["verdict"]["overall"] == "NO_DETECTED_TRIGGERS"
    unsure = client.post("/api/scan", data={"text": "Arroz, aromas", "profile_ids": ids}).json()
    assert unsure["verdict"]["overall"] == "UNCERTAIN"
    std = client.post("/api/scan", data={"text": "Arroz, aromas", "profile_ids": ids, "sensitivity": "standard"}).json()
    assert std["verdict"]["overall"] == "NO_DETECTED_TRIGGERS"


def test_barcode_scan_offline_snapshot(client):
    r = client.post("/api/scan", data={"barcode": "3017620422003", "profile_ids": _ids(client, "Lucía")}).json()
    assert r["product"]["source"] == "snapshot"
    assert r["verdict"]["overall"] == "CONTAINS"
    assert r["crosscheck"]["status"] == "unavailable"
    # v2 (A4): alternatives come from the shipped OFF Spain index even with no connection
    assert r["alternatives"]["status"] in {"ok", "none_found"} and r["alternatives"]["source"] == "local"


def test_photo_scan_quality_gate_and_dual_verification(client, blurry_label, sharp_label):
    ids = _ids(client, "Dad")
    rej = client.post("/api/scan", data={"barcode": "8412224028852", "profile_ids": ids},
                      files={"image": ("l.jpg", blurry_label, "image/jpeg")}).json()
    assert rej["status"] == "retake" and rej["quality"]["issues"][0]["code"] == "blurry"
    if "tesseract" not in ocr.available_engines():
        pytest.skip("Tesseract not installed")
    # Label photo (wheat, milk, egg) vs the OFF record for corn & quinoa cakes: must disagree
    r = client.post("/api/scan", data={"barcode": "8412224028852", "profile_ids": ids},
                    files={"image": ("l.jpg", sharp_label, "image/jpeg")}).json()
    assert r["status"] == "ok" and r["input_mode"] == "photo"
    assert r["crosscheck"]["status"] == "disagree"
    assert "Gluten" in r["crosscheck"]["label_only"]
    assert r["verdict"]["overall"] == "CONTAINS"


def test_photo_quality_endpoint(client, sharp_label):
    q = client.post("/api/photo/quality", files={"image": ("l.jpg", sharp_label, "image/jpeg")}).json()
    assert q["ok"]


def test_additive_endpoint(client):
    a = client.get("/api/additives/E322").json()
    assert a["allergen_link"]["allergen"] == "Soy" and a["attention"] == "note"
    assert client.get("/api/additives/E9999").status_code == 404


def test_eval_endpoints(client, tmp_path, monkeypatch):
    from backend.app import settings
    monkeypatch.setattr(settings, "EVAL_RESULTS_PATH", tmp_path / "latest.json")
    monkeypatch.setattr(settings, "FAILURE_LOG_PATH", tmp_path / "failure_log.jsonl")
    assert client.get("/api/eval/latest").status_code == 404
    res = client.post("/api/eval/run").json()
    assert res["summary"]["ai_text"]["recall"] >= 0.95
    assert client.get("/api/eval/latest").status_code == 200


def test_ui_facing_text_never_says_safe(client):
    """Product rule: the word 'safe' must never reach the UI."""
    ids = _ids(client, "Lucía", "Mateo", "Dad")
    for text in ("Arroz, agua, sal", "Leche, E102, E171, E951, aromas", ""):
        body = client.post("/api/scan", data={"text": text or " ", "profile_ids": ids}).text
        body = body.replace("safety_banner", "")
        assert not re.search(r"\bsafe(r|ly)?\b", body, re.I)
