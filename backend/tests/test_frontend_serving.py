"""Single-service mode: FastAPI serves the built React app at / with SPA fallback."""
import pytest
from fastapi.testclient import TestClient

from backend.app import main


@pytest.fixture
def client(tmp_path, monkeypatch):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><title>Label Check</title>")
    (tmp_path / "assets" / "index-abc123.js").write_text("console.log(1)")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    (tmp_path.parent / "secret.txt").write_text("nope")
    monkeypatch.setattr(main, "DIST", tmp_path.resolve())
    with TestClient(main.app) as c:
        yield c


def test_root_and_client_routes_serve_index(client):
    for path in ("/", "/scan", "/family/edit/123"):
        r = client.get(path)
        assert r.status_code == 200 and "Label Check" in r.text and r.headers["cache-control"] == "no-cache"


def test_static_files_and_cache_headers(client):
    js = client.get("/assets/index-abc123.js")
    assert js.status_code == 200 and "javascript" in js.headers["content-type"]
    assert "immutable" in js.headers["cache-control"]
    assert client.get("/favicon.svg").status_code == 200
    assert client.get("/assets/index-old999.js").status_code == 404     # stale hash: 404, not HTML


def test_api_routes_win_and_unknown_api_is_json_404(client):
    assert client.get("/api/health").json()["status"] == "ok"
    r = client.get("/api/nope")
    assert r.status_code == 404 and r.headers["content-type"] == "application/json"


def test_no_path_traversal(client):
    assert "nope" not in client.get("/..%2Fsecret.txt").text
    assert "nope" not in client.get("/assets/../../secret.txt").text


def test_unbuilt_frontend_says_how_to_build(client, tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DIST", tmp_path / "missing")
    r = client.get("/")
    assert r.status_code == 503 and "backend.app.main build" in r.text
