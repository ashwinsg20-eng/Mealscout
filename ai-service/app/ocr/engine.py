"""Local bill OCR for the Smart Bill Scanner.

Everything happens in memory: the uploaded bytes are decoded, preprocessed and read with
RapidOCR (PP-OCRv6 detection + recognition, ONNX Runtime, models bundled in the wheel).
Nothing is written to disk and no recognised text is logged.

Preprocessing (each step is reported back so the UI can show what was done):
  * decode + integrity check (corrupt / non-image bytes are rejected)
  * EXIF orientation correction (camera photos)
  * grayscale
  * inversion of dark-mode screenshots (light text on dark background)
  * resize: upscale narrow screenshots (< 600 px), downscale very large images (> 4000 px)
  * autocontrast (contrast enhancement)
  * median filter on camera photos only (noise reduction; it would soften crisp screenshots)
Text-region detection and per-line orientation (angle classifier) are done by RapidOCR.
"""
from __future__ import annotations

import io
import logging
import statistics
import threading
import time
from typing import Any

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 40_000_000
ENGINE_NAME = "rapidocr (PP-OCRv6, onnxruntime)"

try:  # optional dependency (requirements-ocr.txt)
    from PIL import Image, ImageFilter, ImageOps, ImageStat, UnidentifiedImageError

    Image.MAX_IMAGE_PIXELS = MAX_PIXELS
    _PIL = True
except Exception:  # pragma: no cover
    _PIL = False

_engine = None
_lock = threading.Lock()  # one recognition at a time per process (bounded CPU/memory)


class OcrInputError(ValueError):
    """The upload is not a readable image."""


def available() -> bool:
    try:
        import rapidocr  # noqa: F401
        import numpy  # noqa: F401
    except Exception:
        return False
    return _PIL


def _get_engine():
    global _engine
    if _engine is None:
        from rapidocr import RapidOCR

        # 4 intra-op threads: measured fastest and most stable on a 12-thread laptop CPU (more threads oversubscribe).
        _engine = RapidOCR(params={"EngineConfig.onnxruntime.intra_op_num_threads": 4, "EngineConfig.onnxruntime.inter_op_num_threads": 1})
        for name in ("RapidOCR", "rapidocr"):
            logging.getLogger(name).setLevel(logging.ERROR)
    return _engine


def preprocess(data: bytes) -> tuple[Any, dict]:
    if not data:
        raise OcrInputError("The file is empty.")
    if len(data) > MAX_BYTES:
        raise OcrInputError("The image is larger than 10 MB.")
    try:
        probe = Image.open(io.BytesIO(data))
        fmt = (probe.format or "").upper()
        probe.verify()  # detects truncated / corrupted files
        img = Image.open(io.BytesIO(data))
        img.load()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError) as e:
        raise OcrInputError("This file is not a readable JPG, PNG or WebP image (it may be corrupted).") from e
    if fmt not in {"JPEG", "PNG", "WEBP", "MPO"}:
        raise OcrInputError(f"Unsupported image format ({fmt or 'unknown'}). Use JPG, PNG or WebP.")
    steps: list[str] = []
    w0, h0 = img.size
    if w0 < 120 or h0 < 120:
        raise OcrInputError("The image is too small to read (minimum 120 × 120 pixels).")
    exif_orientation = img.getexif().get(0x0112, 1) if hasattr(img, "getexif") else 1
    camera = fmt in {"JPEG", "MPO"} and bool(img.getexif().get(0x010F))  # EXIF "Make" => camera photo
    if exif_orientation and exif_orientation != 1:
        img = ImageOps.exif_transpose(img)
        steps.append("orientation corrected (EXIF)")
    if img.mode in ("RGBA", "LA", "P"):
        bg = Image.new("RGB", img.size, "white")
        rgba = img.convert("RGBA")
        bg.paste(rgba, mask=rgba.split()[-1])
        img = bg
    g = img.convert("L")
    steps.append("grayscale")
    if ImageStat.Stat(g).mean[0] < 110:
        g = ImageOps.invert(g)
        steps.append("inverted dark-mode screenshot")
    w, h = g.size
    scale = 1.0
    if w < 600:
        scale = min(2.0, 900 / w)
    elif max(w, h) > 4000:
        scale = 4000 / max(w, h)
    if abs(scale - 1.0) > 0.05:
        g = g.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
        steps.append(f"resized ×{scale:.2f}")
    g = ImageOps.autocontrast(g, cutoff=1)
    steps.append("contrast enhanced")
    if camera:
        g = g.filter(ImageFilter.MedianFilter(3))
        steps.append("noise reduced (camera photo)")
    elif scale > 1.2:
        g = g.filter(ImageFilter.SHARPEN)
        steps.append("sharpened after upscaling")
    return g, {"format": fmt, "width": w0, "height": h0, "processedWidth": g.size[0], "processedHeight": g.size[1], "steps": steps, "scale": scale}


def _rows(boxes, txts, scores, scale: float) -> list[dict]:
    """Group recognised text boxes into visual rows (label … amount on one line)."""
    items = []
    for box, txt, sc in zip(boxes, txts, scores):
        xs = [float(p[0]) for p in box]
        ys = [float(p[1]) for p in box]
        y0, y1 = min(ys), max(ys)
        items.append({"text": str(txt).strip(), "score": round(float(sc), 3), "x0": min(xs) / scale, "x1": max(xs) / scale, "y0": y0 / scale, "y1": y1 / scale})
    items = [i for i in items if i["text"]]
    items.sort(key=lambda i: (i["y0"] + i["y1"]) / 2)
    rows: list[dict] = []
    for it in items:
        yc = (it["y0"] + it["y1"]) / 2
        hh = it["y1"] - it["y0"]
        for r in reversed(rows[-3:]):
            if abs(yc - r["yc"]) <= 0.55 * min(hh, r["h"]):
                r["cells"].append(it)
                r["yc"] = (r["yc"] * (len(r["cells"]) - 1) + yc) / len(r["cells"])
                break
        else:
            rows.append({"yc": yc, "h": hh, "cells": [it]})
    out = []
    for r in rows:
        cells = sorted(r["cells"], key=lambda c: c["x0"])
        out.append({
            "y": round(r["yc"]),
            "text": "  ".join(c["text"] for c in cells),
            "cells": [{"text": c["text"], "score": c["score"], "x0": round(c["x0"]), "x1": round(c["x1"])} for c in cells],
            "score": round(min(c["score"] for c in cells), 3),
        })
    return out


def read_bill(data: bytes) -> dict:
    t0 = time.perf_counter()
    img, meta = preprocess(data)
    import numpy as np

    arr = np.asarray(img.convert("RGB"))
    with _lock:
        res = _get_engine()(arr)
    txts = list(res.txts or []) if getattr(res, "txts", None) is not None else []
    boxes = list(res.boxes) if getattr(res, "boxes", None) is not None else []
    scores = list(res.scores or []) if getattr(res, "scores", None) is not None else []
    rows = _rows(boxes, txts, scores, meta["scale"]) if txts else []
    mean_conf = round(statistics.fmean([c["score"] for r in rows for c in r["cells"]]), 3) if rows else None
    del arr, img
    return {
        "engine": ENGINE_NAME,
        "rows": rows,
        "lineCount": sum(len(r["cells"]) for r in rows),
        "meanConfidence": mean_conf,
        "image": {k: meta[k] for k in ("format", "width", "height", "processedWidth", "processedHeight")},
        "preprocessing": meta["steps"],
        "ms": round((time.perf_counter() - t0) * 1000),
    }
