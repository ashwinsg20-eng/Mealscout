"""OCR tests on synthetic, invented bills (see tests/fixtures/make_bills.py). Skipped if OCR deps are absent."""
import io

import pytest

pytest.importorskip("rapidocr")
pytest.importorskip("PIL")
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

import main  # noqa: E402
from tests.fixtures.make_bills import BILLS, render  # noqa: E402

client = TestClient(main.app)


def _png(im):
    b = io.BytesIO()
    im.save(b, "PNG")
    return b.getvalue()


def _text(out):
    return "\n".join(r["text"] for r in out["rows"])


def test_reads_swiggy_bill_rows_with_amounts():
    r = client.post("/ocr/bill", content=_png(render(BILLS["swiggy_multi_coupon"])), headers={"content-type": "image/png"})
    assert r.status_code == 200
    out = r.json()
    txt = _text(out)
    assert "Chicken Dum Biryani" in txt and "To Pay" in txt
    pay = next(row for row in out["rows"] if row["text"].startswith("To Pay"))
    assert "901.35" in pay["cells"][-1]["text"]  # label and amount grouped on one row
    assert out["meanConfidence"] > 0.8


def test_dark_mode_is_inverted_and_read():
    out = client.post("/ocr/bill", content=_png(render(BILLS["zomato_single"], dark=True)), headers={"content-type": "image/png"}).json()
    assert "inverted dark-mode screenshot" in out["preprocessing"]
    assert "Grand Total" in _text(out)


def test_rejects_non_image_and_wrong_type():
    assert client.post("/ocr/bill", content=b"not an image at all" * 20, headers={"content-type": "image/png"}).status_code == 422
    assert client.post("/ocr/bill", content=b"%PDF-1.4", headers={"content-type": "application/pdf"}).status_code == 415
    truncated = _png(render(BILLS["toing_single"]))[:4000]
    assert client.post("/ocr/bill", content=truncated, headers={"content-type": "image/png"}).status_code == 422


def test_tiny_image_rejected():
    assert client.post("/ocr/bill", content=_png(Image.new("RGB", (50, 50), "white")), headers={"content-type": "image/png"}).status_code == 422


def test_blank_image_returns_no_rows_not_fabricated_text():
    out = client.post("/ocr/bill", content=_png(Image.new("RGB", (600, 900), "white")), headers={"content-type": "image/png"}).json()
    assert out["rows"] == [] and out["meanConfidence"] is None
