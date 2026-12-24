"""Vercel Python Function for the MealScout AI service (ai-service/main.py).

Requests arrive as /_ai/<endpoint> (vercel.json rewrite); the mount strips the prefix, so the
service's own routes (/health, /search, /ocr/bill, ...) are unchanged. Every call needs the
AI_SHARED_SECRET header, checked inside the service.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ai-service"))

from fastapi import FastAPI  # noqa: E402

from main import app as service  # noqa: E402

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.mount("/_ai", service)
app.mount("/api/aiservice", service)
