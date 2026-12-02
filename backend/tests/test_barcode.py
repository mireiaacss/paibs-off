"""Barcode validation and Open Food Facts lookup (live, cache, snapshot fallbacks)."""
import requests

from backend.app import db, off_client, settings
from backend.app.barcode import upce_to_upca, validate


class FakeResp:
    def __init__(self, status, payload=None):
        self.status_code, self._payload = status, payload or {}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))

    def json(self):
        return self._payload


def test_ean13_checksum():
    assert validate("3017620422003") == {**validate("3017620422003"), "valid": True, "format": "EAN-13"}
    assert not validate("3017620422004")["valid"]


def test_ean8_upca_upce():
    assert validate("96385074")["format"] == "EAN-8"
    v = validate("036000291452")
    assert v["valid"] and v["format"] == "UPC-A" and v["normalized"] == "0036000291452"
    assert upce_to_upca("04252614") == "042100005264"
    u = validate("04252614")
    assert u["valid"] and u["format"] == "UPC-E" and u["normalized"] == "0042100005264"


def test_ambiguous_8_digit_code_keeps_upce_alternate():
    v = validate("01234565")
    assert v["format"] == "EAN-8" and v["alternates"] == ["0012345000065"]


def test_rejects_bad_lengths_and_empty():
    assert not validate("")["valid"]
    assert "not a supported length" in validate("12345")["error"]


def test_snapshot_fallback_when_offline():
    p = off_client.get_product("3017620422003", use_live=True)   # settings.OFFLINE is on in tests
    assert p["found"] and p["source"] == "snapshot" and p["product_name"] == "Nutella"
    assert "en:milk" in p["allergens_tags"]


def test_live_lookup_is_normalised_and_cached(monkeypatch):
    monkeypatch.setattr(settings, "OFFLINE", False)
    payload = {"status": 1, "product": {"product_name_es": "Yogur natural", "brands": "Granja",
               "ingredients_text_es": "Leche pasteurizada, fermentos lácticos", "allergens_tags": ["en:milk"],
               "nova_group": 1, "nutriscore_grade": "A", "categories_tags": ["en:dairies", "en:plain-yogurts"]}}
    calls = []
    monkeypatch.setattr(off_client.requests, "get", lambda url, **kw: calls.append(url) or FakeResp(200, payload))
    p = off_client.get_product("8410000000001"[:12] + "0")
    assert p["source"] == "live" and p["product_name"] == "Yogur natural" and p["nova_group"] == 1
    assert p["nutriscore_grade"] == "a" and p["ingredients_lang"] == "es"
    # Network now down: the SQLite cache answers
    monkeypatch.setattr(off_client.requests, "get", lambda url, **kw: (_ for _ in ()).throw(requests.ConnectionError()))
    again = off_client.get_product("8410000000001"[:12] + "0")
    assert again["source"] == "cache" and again["product_name"] == "Yogur natural"
    assert "unreachable" in again["error"]
    assert db.cached_product(p["barcode"])


def test_not_found(monkeypatch):
    monkeypatch.setattr(settings, "OFFLINE", False)
    monkeypatch.setattr(off_client.requests, "get", lambda url, **kw: FakeResp(404))
    p = off_client.get_product("4006381333931")
    assert not p["found"] and p["source"] == "none" and "not found" in p["error"].lower()
