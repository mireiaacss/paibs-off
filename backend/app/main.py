"""FastAPI REST API for the allergen label scanner, also serving the built React app.

Development:  uvicorn backend.app.main:app --reload --port 8000   (plus `npm run dev` in frontend/)
Single service (e.g. Render):
    python -m backend.app.main build            # npm ci + npm run build -> frontend/dist
    uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT
The API lives under /api; every other path serves frontend/dist, falling back to index.html.
"""
from __future__ import annotations

import json
import mimetypes
import os
import shutil
import subprocess
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import BaseModel, Field, ValidationError

from . import additives, aesan, db, explore, menu, freshness, llm, ocr, off_client, photo_quality, pipeline, priors, settings
from .embeddings import get_dense_embedder
from .ontology import get_ontology
from .schemas import Profile, ProfileIn, TextScanRequest


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.seed_if_empty()
    yield


app = FastAPI(title="PAIBS Allergen Label Scanner API", version="1.0.0", lifespan=lifespan)
# Compress JSON and the built JS/CSS (the main bundle is ~365 kB raw); Lighthouse measured 3.5 s FCP without it.
app.add_middleware(GZipMiddleware, minimum_size=1024)
# Frontend and API share one origin, so CORS is off unless a separate frontend origin is listed
if _origins := [o.strip() for o in os.environ.get("PAIBS_CORS_ORIGINS", "").split(",") if o.strip()]:
    app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["*"], allow_headers=["*"])


class InlineProfile(ProfileIn):
    id: str = Field(min_length=1, max_length=64)


MAX_PROFILES = 40   # classes, birthday parties: the UI is designed for 2–30 people


def _inline_profiles(raw: str) -> list[dict]:
    """Profiles sent with the scan (the PWA keeps the family on the device). Validated like stored ones."""
    try:
        items = json.loads(raw)
        if not isinstance(items, list) or len(items) > MAX_PROFILES:
            raise ValueError(f"expected a list of up to {MAX_PROFILES} profiles")
        return [InlineProfile(**x).model_dump() for x in items]
    except (ValueError, TypeError, ValidationError) as exc:
        raise HTTPException(422, f"Invalid profiles: {exc}") from exc


def _profiles(ids: list[str]) -> list[dict]:
    out = []
    for pid in ids:
        p = db.get_profile(pid)
        if p is None:
            raise HTTPException(404, f"Profile {pid} not found")
        out.append(p)
    return out


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "ocr_engines": ocr.available_engines(), "llm": llm.status(),
            "dense_embeddings": bool(get_dense_embedder()), "offline_mode": settings.OFFLINE,
            "additives_in_taxonomy": len(additives.taxonomy()), "safety_banner": settings.SAFETY_BANNER}


@app.get("/api/allergens")
def allergens() -> list[dict]:
    onto = get_ontology()
    return [{"key": k, "label_en": v["label_en"], "label_es": v["label_es"], "description": v["description_en"],
             "term_count": len(v["plain"]) + len(v["derivatives"])} for k, v in onto.allergens.items()]


# ---- Profiles ------------------------------------------------------------------
@app.get("/api/profiles", response_model=list[Profile])
def list_profiles():
    return db.list_profiles()


def _check_allergens(p: ProfileIn) -> None:
    unknown = set(p.allergens) - set(get_ontology().allergens)
    if unknown:
        raise HTTPException(422, f"Unknown allergen(s): {sorted(unknown)}")


@app.post("/api/profiles", response_model=Profile, status_code=201)
def create_profile(p: ProfileIn):
    _check_allergens(p)
    return db.create_profile(p.model_dump())


@app.put("/api/profiles/{pid}", response_model=Profile)
def update_profile(pid: str, p: ProfileIn):
    _check_allergens(p)
    out = db.update_profile(pid, p.model_dump())
    if out is None:
        raise HTTPException(404, "Profile not found")
    return out


@app.delete("/api/profiles/{pid}", status_code=204)
def delete_profile(pid: str):
    if not db.delete_profile(pid):
        raise HTTPException(404, "Profile not found")


@app.post("/api/profiles/sync", response_model=list[Profile])
def sync_profiles(payload: dict):
    return db.sync_profiles(payload.get("profiles", []), payload.get("deleted_ids", []))


# ---- Scanning ------------------------------------------------------------------
@app.get("/api/barcode/{code}")
def barcode(code: str, live: bool = True):
    return off_client.get_product(code, use_live=live)


@app.get("/api/barcode/{code}/history")
def barcode_history(code: str):
    """On demand: when did Open Food Facts last change this product's allergen tags?"""
    if settings.OFFLINE:
        raise HTTPException(503, "The edit history needs a connection to Open Food Facts.")
    p = off_client.get_product(code)
    if not p.get("found"):
        raise HTTPException(404, "Product not found")
    return freshness.history(p["barcode"], p)


@app.post("/api/photo/quality")
async def quality(image: UploadFile = File(...)):
    return photo_quality.assess(await image.read())


@app.post("/api/scan")
async def scan(barcode: str | None = Form(None), text: str | None = Form(None), profile_ids: str = Form(""),
               profiles_json: str = Form(""),
               sensitivity: str = Form("maximum"), live_alternatives: bool = Form(True),
               skip_quality_gate: bool = Form(False), image: UploadFile | None = File(None)):
    profiles = _inline_profiles(profiles_json) if profiles_json else _profiles([p for p in profile_ids.split(",") if p])
    image_bytes = await image.read() if image is not None else None
    if not (barcode or text or image_bytes):
        raise HTTPException(422, "Provide a barcode, a label photo or ingredient text.")
    return await run_in_threadpool(
        pipeline.scan, profiles=profiles, barcode=barcode, image_bytes=image_bytes,
        image_mime=(image.content_type if image else None) or "image/jpeg", text=text, sensitivity=sensitivity,
        live_alternatives=live_alternatives, skip_quality_gate=skip_quality_gate)


@app.post("/api/scan/text")
async def scan_text(req: TextScanRequest):
    return await run_in_threadpool(pipeline.scan, profiles=_profiles(req.profile_ids), text=req.text,
                                   sensitivity=req.sensitivity, live_alternatives=req.live_alternatives)


@app.get("/api/demo")
def demo():
    """Demo family + 20 frozen real scans (scripts/build_demo.py) for ?demo=1 and screenshots."""
    path = settings.DATA_DIR / "demo" / "demo.json"
    if not path.exists():
        raise HTTPException(404, "No demo data: run scripts/build_demo.py")
    return json.loads(path.read_text(encoding="utf-8"))


@app.get("/api/priors")
def category_priors():
    """The whole n>=30 prior table (234 kB), cached by the PWA so hints work offline."""
    return priors.load()


class CheckTextRequest(BaseModel):
    text: str = Field(..., max_length=12000)
    mode: str = Field("menu", pattern="^(menu|recipe)$")


@app.post("/api/check-text")
def check_text(req: CheckTextRequest):
    """Comprobar receta o menú: parse pasted text; menus are checked line by line plus typical recipes."""
    return menu.check(req.text, req.mode)


@app.get("/api/explore/categories")
def explore_categories():
    return explore.categories()


@app.get("/api/explore")
def explore_products(category: str | None = None, q: str = "", avoid: str = "", exclusions: str = "",
                     family: bool = True, sort: str = "nutri", limit: int = 40, offset: int = 0):
    """Browse the shipped OFF Spain index; `avoid` = comma-separated EU allergen keys of the whole family."""
    if not category and not q.strip():
        raise HTTPException(422, "category or q is required")
    return explore.explore(category, q, [a for a in avoid.split(",") if a], [e for e in exclusions.split("|") if e],
                           family_only=family, sort=sort, limit=max(1, min(limit, 100)), offset=max(0, offset))


@app.get("/api/alerts/aesan")
def aesan_alerts():
    """AESAN allergen alerts: live (cached 6 h) or the committed snapshot, with `source` saying which.
    Matching against the user's scans is done on the device; the server never sees the history."""
    return aesan.get()


@app.get("/api/additives/{code}")
def additive(code: str):
    rec = additives.lookup(code)
    if rec is None:
        raise HTTPException(404, f"{code} is not in the additive taxonomy")
    return additives.explain(rec["code"], rec)


# ---- Evaluation ----------------------------------------------------------------
@app.get("/api/eval/latest")
def eval_latest():
    if not settings.EVAL_RESULTS_PATH.exists():
        raise HTTPException(404, "No benchmark results yet. Run: python -m eval.runner")
    return json.loads(settings.EVAL_RESULTS_PATH.read_text())


@app.post("/api/eval/run")
async def eval_run(ocr_mode: bool = False):
    from eval.runner import run_and_save
    return await run_in_threadpool(run_and_save, with_ocr=ocr_mode)


# ---- Built frontend (single-service deployment) -----------------------------------
# Registered last, so every /api route above takes precedence over the catch-all.
FRONTEND_DIR = settings.ROOT / "frontend"
DIST = Path(os.environ.get("PAIBS_FRONTEND_DIST", FRONTEND_DIR / "dist")).resolve()
mimetypes.add_type("application/manifest+json", ".webmanifest")
_IMMUTABLE = {"Cache-Control": "public, max-age=31536000, immutable"}   # Vite hashes asset names
_NO_CACHE = {"Cache-Control": "no-cache"}                              # so new deploys are picked up


def build_frontend() -> None:
    """Install frontend dependencies and build frontend/dist (needs Node 20+ and npm)."""
    npm = shutil.which("npm")
    if npm is None:
        sys.exit("npm not found: install Node.js 20+ to build the frontend.")
    install = "ci" if (FRONTEND_DIR / "package-lock.json").exists() else "install"
    subprocess.run([npm, install, "--include=dev"], cwd=FRONTEND_DIR, check=True)
    subprocess.run([npm, "run", "build"], cwd=FRONTEND_DIR, check=True)
    print(f"Frontend built into {DIST}")


@app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
def frontend(path: str):
    if path == "api" or path.startswith("api/"):
        raise HTTPException(404, f"Unknown API route: /{path}")
    index = DIST / "index.html"
    if not index.is_file():
        return PlainTextResponse("Frontend not built. Run: python -m backend.app.main build", status_code=503)
    if path:
        f = (DIST / path).resolve()
        if f.is_relative_to(DIST) and f.is_file():
            return FileResponse(f, headers=_IMMUTABLE if path.startswith("assets/") else _NO_CACHE)
        if "." in path.rsplit("/", 1)[-1]:
            # A missing file (old asset hash, typo) must 404, not return HTML with a 200
            raise HTTPException(404, "File not found")
    return FileResponse(index, headers=_NO_CACHE)   # client-side route: let React handle it


if __name__ == "__main__":
    if sys.argv[1:] == ["build"]:
        build_frontend()
    else:
        sys.exit("Usage: python -m backend.app.main build")
