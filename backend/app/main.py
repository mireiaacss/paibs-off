"""FastAPI REST API for the allergen label scanner.

Run:  uvicorn backend.app.main:app --reload --port 8000
"""
from __future__ import annotations

import json
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import additives, db, llm, ocr, off_client, photo_quality, pipeline, settings
from .embeddings import get_dense_embedder
from .ontology import get_ontology
from .schemas import Profile, ProfileIn, TextScanRequest


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.seed_if_empty()
    yield


app = FastAPI(title="PAIBS Allergen Label Scanner API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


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


@app.post("/api/photo/quality")
async def quality(image: UploadFile = File(...)):
    return photo_quality.assess(await image.read())


@app.post("/api/scan")
async def scan(barcode: str | None = Form(None), text: str | None = Form(None), profile_ids: str = Form(""),
               sensitivity: str = Form("maximum"), live_alternatives: bool = Form(True),
               skip_quality_gate: bool = Form(False), image: UploadFile | None = File(None)):
    profiles = _profiles([p for p in profile_ids.split(",") if p])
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


# ---- Serve the built frontend (production) --------------------------------------
_dist = settings.ROOT / "frontend" / "dist"
if _dist.exists():
    app.mount("/assets", StaticFiles(directory=_dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = _dist / path
        return FileResponse(f if path and f.is_file() else _dist / "index.html")
