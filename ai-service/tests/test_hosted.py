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
    monkeypatch.setattr(main.matcher, "_snap", None)
    monkeypatch.setattr(main.matcher, "_vecs", None)
    r = TestClient(main.app).post("/search", json={"query": "chicken dum biryani", "top_k": 3}, headers={"x-ai-secret": "s3cret"})
    assert r.status_code == 200, r.text
    assert r.json()["results"][0]["id"] == "D001"
    assert seen == {"secret": "s3cret", "url": "https://example.test/api/internal/ai-catalog"}


def test_catalogue_swaps_are_atomic_under_concurrent_search():
    """Syncs in a different order while searches run must never pair one catalogue's ids with another's data."""
    import random
    import threading

    from app.matching.hybrid import CatalogItem, HybridMatcher

    names = ["Margherita Pizza", "Masala Dosa", "Chicken Dum Biryani", "Idli Sambar", "Paneer Tikka", "Veg Hakka Noodles", "Gulab Jamun", "Cold Coffee"] + [f"Filler Dish {i}" for i in range(300)]
    base = [CatalogItem(id=f"D{i:04d}", name=n, category="x", cuisine="y") for i, n in enumerate(names)]
    by_id = {i.id: i.name for i in base}
    m = HybridMatcher()
    m.set_catalog(base)
    stop = threading.Event()
    wrong = []

    def syncer():
        rng = random.Random(1)
        while not stop.is_set():
            items = base[:]
            rng.shuffle(items)
            m._snap = None  # force a full rebuild every time
            m.set_catalog(items)

    def searcher():
        for _ in range(150):
            for q, want in (("pizza", "Margherita Pizza"), ("dosa", "Masala Dosa")):
                top = m.search(q, 1)
                if top and by_id[top[0]["id"]] != want:
                    wrong.append((q, by_id[top[0]["id"]]))

    t = threading.Thread(target=syncer)
    t.start()
    ss = [threading.Thread(target=searcher) for _ in range(3)]
    for x in ss:
        x.start()
    for x in ss:
        x.join()
    stop.set()
    t.join()
    assert not wrong, wrong[:5]


def test_same_catalogue_sync_is_skipped():
    from app.matching.hybrid import CatalogItem, HybridMatcher

    m = HybridMatcher()
    items = [CatalogItem(id="A", name="Masala Dosa"), CatalogItem(id="B", name="Margherita Pizza")]
    m.set_catalog(items)
    snap = m._snap
    m.set_catalog(list(items))
    assert m._snap is snap
