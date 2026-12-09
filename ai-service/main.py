"""MealScout AI service (FastAPI).

Run (from ai-service/):   uvicorn main:app --reload --port 8000
Endpoints: GET /health · POST /catalog/sync · POST /search · POST /match · POST /parse-query · POST /explain · POST /ocr/bill
Only the backend should call this service (bind to localhost / private network in production).
"""
from __future__ import annotations

import os
import time

from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

from app.matching.fuzzy import BACKEND as FUZZY_BACKEND
from app.ocr import engine as ocr
from app.matching.hybrid import CatalogItem, HybridMatcher
from app.models.schemas import CatalogSync, ExplainIn, MatchIn, ParseIn, SearchIn
from app.recommendations.explain import explain as explain_facts
from app.recommendations.llm import provider
from app.recommendations.query_parser import parse

app = FastAPI(title="MealScout AI service", version="0.1.0", docs_url="/docs" if os.getenv("AI_DOCS", "true") == "true" else None)
app.add_middleware(CORSMiddleware, allow_origins=[], allow_methods=["GET", "POST"])  # server-to-server only
matcher = HybridMatcher()
stats = {"search": 0, "match": 0, "parse": 0, "explain": 0, "ocr": 0, "search_ms": 0.0, "match_ms": 0.0, "ocr_ms": 0.0}


@app.get("/health")
def health():
    return {
        "status": "ok",
        "embedding_model": matcher.encoder.model_name,
        "embedding_version": matcher.encoder.version,
        "fuzzy_backend": FUZZY_BACKEND,
        "catalog_size": len(matcher.items),
        "llm_enabled": provider() is not None,
        "ocr": {"available": ocr.available(), "engine": ocr.ENGINE_NAME if ocr.available() else None},
        "thresholds": matcher.thresholds,
        "stats": stats,
    }


@app.post("/catalog/sync")
def catalog_sync(body: CatalogSync):
    t = time.perf_counter()
    matcher.set_catalog([CatalogItem(**i.model_dump()) for i in body.items])
    return {"ok": True, "count": len(matcher.items), "model": matcher.encoder.model_name, "ms": round((time.perf_counter() - t) * 1000, 1)}


@app.post("/search")
def search(body: SearchIn):
    if not matcher.items:
        raise HTTPException(status_code=409, detail="catalog not loaded; call /catalog/sync")
    t = time.perf_counter()
    res = matcher.search(body.query, body.top_k, body.ids)
    stats["search"] += 1
    stats["search_ms"] += (time.perf_counter() - t) * 1000
    return {"results": res, "method": f"hybrid({matcher.encoder.model_name}+{FUZZY_BACKEND})"}


@app.post("/match")
def match(body: MatchIn):
    t = time.perf_counter()
    ref = body.reference.model_dump()
    out = matcher.classify_many(ref, [c.model_dump() for c in body.candidates])
    stats["match"] += 1
    stats["match_ms"] += (time.perf_counter() - t) * 1000
    return {"matches": out}


@app.post("/parse-query")
def parse_query(body: ParseIn):
    parsed, source = parse(body.text)
    stats["parse"] += 1
    return {"parsed": parsed.model_dump(), "source": source}


@app.post("/explain")
def explain(body: ExplainIn):
    stats["explain"] += 1
    return explain_facts(body.facts)


@app.post("/ocr/bill")
async def ocr_bill(request: Request):
    """Raw image bytes in (image/jpeg|png|webp), recognised rows out. In memory only; text is never logged."""
    if not ocr.available():
        raise HTTPException(status_code=503, detail="OCR engine not installed (pip install -r requirements-ocr.txt)")
    ctype = (request.headers.get("content-type") or "").split(";")[0].strip().lower()
    if ctype not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(status_code=415, detail="Send a JPG, PNG or WebP image")
    length = int(request.headers.get("content-length") or 0)
    if length > ocr.MAX_BYTES:
        raise HTTPException(status_code=413, detail="Image larger than 10 MB")
    data = await request.body()
    try:
        out = await run_in_threadpool(ocr.read_bill, data)
    except ocr.OcrInputError as e:
        raise HTTPException(status_code=422, detail=str(e))
    finally:
        del data
    stats["ocr"] += 1
    stats["ocr_ms"] += out["ms"]
    return out
