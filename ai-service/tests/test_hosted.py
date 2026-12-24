"""Hosted mode: the shared secret is enforced, and an empty instance pulls its catalogue from the API."""
import json

from fastapi.testclient import TestClient

import main


def test_shared_secret_required_when_configured(monkeypatch):
    monkeypatch.setattr(main, "SHARED_SECRET", "s3cret")
    c = TestClient(main.app)
    assert c.get("/health").status_code == 403
    assert c.get("/health", headers={"x-ai-secret": "wrong"}).status_code == 403
    assert c.get("/health", headers={"x-ai-secret": "s3cret"}).status_code == 200


def test_empty_instance_loads_catalogue_from_api(monkeypatch):
    items = [{"id": "D001", "name": "Chicken Dum Biryani", "category": "biryani", "cuisine": "Hyderabadi", "food_type": "non-veg", "portion": "regular", "is_combo": False, "description": "", "aliases": []}]
    seen = {}

    class Resp:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def read(self):
            return json.dumps({"items": items}).encode()

    def fake_urlopen(req, timeout):
        seen["secret"] = req.headers.get("X-ai-secret")
        seen["url"] = req.full_url
        return Resp()

    monkeypatch.setattr(main, "SHARED_SECRET", "s3cret")
    monkeypatch.setattr(main, "CATALOG_URL", "https://example.test/api/internal/ai-catalog")
    monkeypatch.setattr(main.urllib.request, "urlopen", fake_urlopen)
    monkeypatch.setattr(main.matcher, "items", [])
    r = TestClient(main.app).post("/search", json={"query": "chicken dum biryani", "top_k": 3}, headers={"x-ai-secret": "s3cret"})
    assert r.status_code == 200, r.text
    assert r.json()["results"][0]["id"] == "D001"
    assert seen == {"secret": "s3cret", "url": "https://example.test/api/internal/ai-catalog"}
