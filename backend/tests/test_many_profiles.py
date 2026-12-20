"""A class or a birthday party: one scan must give a verdict for 30 people (was capped at 12)."""
import json
from fastapi.testclient import TestClient
from backend.app.main import app


def test_scan_text_for_30_people():
    c = TestClient(app)
    people = [{"id": f"p{i}", "name": f"P{i}", "allergens": ["Milk"] if i % 3 == 0 else []} for i in range(30)]
    r = c.post("/api/scan", data={"text": "Ingredientes: harina de trigo, leche entera, azúcar.", "profiles_json": json.dumps(people)})
    assert r.status_code == 200, r.text
    v = r.json()["verdict"]["members"]
    assert len(v) == 30
    assert sum(m["verdict"] == "CONTAINS" for m in v) == 10


def test_too_many_profiles_is_a_clear_error():
    c = TestClient(app)
    people = [{"id": f"p{i}", "name": f"P{i}", "allergens": []} for i in range(41)]
    r = c.post("/api/scan", data={"text": "leche", "profiles_json": json.dumps(people)})
    assert r.status_code == 422
