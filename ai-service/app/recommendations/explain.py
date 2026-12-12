"""Grounded explanations. The deterministic template (computed by the backend) is authoritative.
An LLM may rephrase it; the rephrasing is rejected if it introduces any number that is not present
in the facts (no invented prices/ratings/times)."""
from __future__ import annotations

import json
import re

from .llm import complete_json, provider

SYSTEM = (
    "Rephrase the given MealScout comparison summary in 2-3 friendly sentences for an Indian user. Use ONLY the facts provided. "
    "Do not add, change or compute any numbers. Return JSON: {\"text\": string}."
)


def _numbers(s: str) -> set[str]:
    return set(re.findall(r"\d+(?:\.\d+)?", s.replace(",", "")))


def explain(facts: dict) -> dict:
    template = str(facts.get("template") or "")
    if not provider():
        return {"text": template, "source": "template"}
    out = complete_json(SYSTEM, json.dumps(facts, ensure_ascii=False)[:4000])
    text = (out or {}).get("text") if isinstance(out, dict) else None
    if not text or not isinstance(text, str):
        return {"text": template, "source": "template"}
    allowed = _numbers(json.dumps(facts)) | _numbers(template)
    # paise values in facts appear as e.g. 27900; allow their rupee forms too
    allowed |= {str(int(n) // 100) for n in list(allowed) if n.isdigit() and len(n) >= 3}
    if not _numbers(text) <= allowed:
        return {"text": template, "source": "template (llm output rejected: ungrounded number)"}
    return {"text": text[:800], "source": f"llm:{provider()}"}
