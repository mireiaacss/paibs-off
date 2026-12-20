"""A5: stale and changed records (no network: OFF revisions are mocked)."""
import time

import pytest

from backend.app import freshness, off_client

LIVE = {"found": True, "source": "live", "barcode": "123", "rev": 10, "last_modified_t": int(time.time()),
        "allergens_tags": ["en:gluten"], "traces_tags": [], "ingredients_text": "harina de trigo, azúcar"}


def test_snapshot_diff_reports_added_allergen():
    assert freshness.snapshot_check(LIVE) is None            # first lookup: stored, nothing to compare
    assert freshness.snapshot_check(LIVE) is None            # same record again
    changed = {**LIVE, "rev": 11, "allergens_tags": ["en:gluten", "en:milk"], "traces_tags": ["en:nuts"]}
    c = freshness.snapshot_check(changed)
    assert c["allergens_added"] == ["en:milk"] and c["traces_added"] == ["en:nuts"]
    assert "milk added to the allergens" in c["message_en"].lower()
    badge = freshness.assess(changed, None, c)
    assert badge["possibly_outdated"] and badge["reasons"][0]["code"] == "changed_since_last_lookup"


def test_old_record_and_offline_copy_and_label_disagreement():
    old = {**LIVE, "source": "snapshot", "last_modified_t": int(time.time()) - 5 * 365 * 86400}
    b = freshness.assess(old, {"status": "disagree"}, None)
    codes = [r["code"] for r in b["reasons"]]
    assert codes == ["label_disagrees", "old_record", "offline_copy"] and b["possibly_outdated"]
    fresh = freshness.assess(LIVE, {"status": "agree"}, None)
    assert not fresh["possibly_outdated"] and fresh["reasons"] == []


@pytest.fixture
def fake_history(monkeypatch):
    def rev(code, r):
        tags = ["en:gluten"] if r < 37 else ["en:gluten", "en:milk"]
        return {"rev": r, "last_modified_t": 1_700_000_000 + r, "has_allergen_fields": r >= 5,
                "allergens_tags": tags if r >= 5 else [], "traces_tags": [], "ingredients_text": ""}
    monkeypatch.setattr(off_client, "get_revision", rev)


def test_history_binary_search_finds_the_change(fake_history):
    h = freshness.history("123", {"rev": 100, "allergens_tags": ["en:gluten", "en:milk"], "traces_tags": []})
    assert h["status"] == "changed" and h["changed_at_rev"] == 37 and h["exact"]
    assert h["allergens_added"] == ["en:milk"] and h["requests"] <= 10


def test_history_partial_when_rate_limited(monkeypatch):
    def limited(code, r):
        raise off_client.RateLimited(60)
    monkeypatch.setattr(off_client, "get_revision", limited)
    h = freshness.history("123", {"rev": 100, "allergens_tags": [], "traces_tags": []}, budget_s=5)
    assert h["status"] == "partial" and h["retry_after"] == 60


def test_scan_result_carries_the_badge():
    from backend.app import pipeline
    r = pipeline.scan(profiles=[], barcode="7622210449283", use_live_off=False, live_alternatives=False)
    assert r["freshness"]["reasons"][0]["code"] in ("offline_copy", "old_record")
