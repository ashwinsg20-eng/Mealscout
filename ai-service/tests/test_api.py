import pytest

fastapi = pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

client = TestClient(main.app)


def test_health_and_flow():
    assert client.get("/health").json()["status"] == "ok"
    assert client.post("/search", json={"query": "biryani"}).status_code in (200, 409)
    r = client.post("/catalog/sync", json={"items": [{"id": "D001", "name": "Chicken Dum Biryani", "category": "biryani", "cuisine": "Hyderabadi", "food_type": "non-veg"}]})
    assert r.json()["count"] == 1
    assert client.post("/search", json={"query": "chiken biryani"}).json()["results"][0]["id"] == "D001"
    m = client.post("/match", json={"reference": {"name": "Chicken Dum Biryani", "foodType": "non-veg"}, "candidates": [{"id": "x", "name": "Veg Dum Biryani", "foodType": "veg"}]}).json()
    assert m["matches"][0]["matchType"] == "non_match"
    p = client.post("/parse-query", json={"text": "dinner for two under 500 near Vashi"}).json()
    assert p["parsed"]["party_size"] == 2


def test_validation_rejects_oversized_input():
    assert client.post("/parse-query", json={"text": "x" * 600}).status_code == 422
