"""Optional LLM access (OpenAI or Gemini) with strict limits. Used ONLY to (a) turn a user's sentence
into structured parameters and (b) rephrase explanations from structured facts. Never for prices or
arithmetic. If no key is configured or a call fails, callers fall back to deterministic code."""
from __future__ import annotations

import json
import os
import time
import urllib.request

TIMEOUT = float(os.getenv("LLM_TIMEOUT_SEC", "6"))
MAX_CALLS_PER_MIN = int(os.getenv("LLM_MAX_CALLS_PER_MIN", "20"))
_calls: list[float] = []


def provider() -> str | None:
    # AI_LLM=off keeps the service on its rule-based parser and template explanations even when a key is present
    # in the environment (on Vercel every function sees the project's variables, including the assistant's key).
    if os.getenv("AI_LLM", "on").lower() == "off":
        return None
    if os.getenv("OPENAI_API_KEY"):
        return "openai"
    if os.getenv("GEMINI_API_KEY"):
        return "gemini"
    return None


def _budget_ok() -> bool:
    now = time.time()
    while _calls and now - _calls[0] > 60:
        _calls.pop(0)
    if len(_calls) >= MAX_CALLS_PER_MIN:
        return False
    _calls.append(now)
    return True


def _post(url: str, payload: dict, headers: dict) -> dict:
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers={"content-type": "application/json", **headers}, method="POST")
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:  # noqa: S310 - fixed https endpoints only
        return json.loads(r.read().decode())


def complete_json(system: str, user: str) -> dict | None:
    """Ask the LLM for a JSON object. Returns None on any failure."""
    p = provider()
    if not p or not _budget_ok():
        return None
    try:
        if p == "openai":
            model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
            data = _post(
                "https://api.openai.com/v1/chat/completions",
                {"model": model, "temperature": 0, "response_format": {"type": "json_object"}, "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}], "max_tokens": 300},
                {"authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"},
            )
            return json.loads(data["choices"][0]["message"]["content"])
        model = os.getenv("GEMINI_MODEL", "gemini-1.5-flash")
        data = _post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            {"systemInstruction": {"parts": [{"text": system}]}, "contents": [{"parts": [{"text": user}]}], "generationConfig": {"temperature": 0, "responseMimeType": "application/json", "maxOutputTokens": 300}},
            {"x-goog-api-key": os.environ["GEMINI_API_KEY"]},
        )
        return json.loads(data["candidates"][0]["content"]["parts"][0]["text"])
    except Exception:
        return None
