"""Sentence embeddings with a graceful fallback.

* Preferred: sentence-transformers `all-MiniLM-L6-v2` (384-d), if installed (requirements-ml.txt).
* Fallback:  character n-gram TF-IDF - a lexical "semantic-lite" embedding that needs no model
  download. Implemented in numpy (same maths as scikit-learn's TfidfVectorizer(analyzer="char_wb",
  ngram_range=(2, 4), sublinear_tf=True); tests check they agree) so the service fits a 500 MB
  serverless bundle without scikit-learn and scipy. The active model is always reported so results are never mislabelled.

Vectors are L2-normalised, so cosine similarity = dot product:
    cos(A, B) = (A · B) / (||A|| × ||B||)
"""
from __future__ import annotations

import math
import os
import re

import numpy as np

from ..matching.normalize import normalise

# Domain vocabulary so TF-IDF has sensible n-gram statistics even for a tiny catalogue
DOMAIN_TEXT = [
    "chicken biryani dum hyderabadi mutton veg paneer egg boneless tikka",
    "pizza margherita farmhouse pepperoni bbq cheese medium regular large",
    "burger veg chicken aloo tikki paneer crispy meal combo fries",
    "noodles hakka fried rice manchurian chilli chicken schezwan",
    "dosa masala mysore idli vada sambar upma poha",
    "roll kathi wrap paneer chicken egg sandwich grilled club",
    "momos steamed fried veg chicken",
    "thali veg chicken maharashtrian dal sabzi roti rice",
    "dessert gulab jamun brownie lava cake ice cream",
    "beverage cold coffee masala chai lime soda shake",
]


_WS = re.compile(r"\s\s+")


def char_wb_ngrams(text: str, lo: int = 2, hi: int = 4) -> list[str]:
    """Character n-grams inside word boundaries, padded with one space (scikit-learn's "char_wb")."""
    out: list[str] = []
    for w in _WS.sub(" ", text.lower()).split():
        w = f" {w} "
        for n in range(lo, hi + 1):
            off = 0
            out.append(w[off : off + n])
            while off + n < len(w):
                off += 1
                out.append(w[off : off + n])
            if off == 0:  # a word shorter than n is counted once
                break
    return out


class CharTfidf:
    """TF-IDF over char_wb 2-4-grams: tf = 1 + ln(count), idf = ln((1 + n) / (1 + df)) + 1, rows L2-normalised."""

    def fit(self, corpus: list[str]) -> "CharTfidf":
        df: dict[str, int] = {}
        for t in corpus:
            for g in set(char_wb_ngrams(t)):
                df[g] = df.get(g, 0) + 1
        self.vocab = {g: i for i, g in enumerate(sorted(df))}
        n = len(corpus)
        self.idf = np.array([math.log((1 + n) / (1 + df[g])) + 1.0 for g in sorted(df)], dtype=np.float64)
        return self

    def transform(self, texts: list[str]) -> np.ndarray:
        m = np.zeros((len(texts), len(self.vocab)), dtype=np.float64)
        for r, t in enumerate(texts):
            counts: dict[int, int] = {}
            for g in char_wb_ngrams(t):
                j = self.vocab.get(g)
                if j is not None:
                    counts[j] = counts.get(j, 0) + 1
            for j, c in counts.items():
                m[r, j] = (1.0 + math.log(c)) * self.idf[j]
        return m / np.clip(np.linalg.norm(m, axis=1, keepdims=True), 1e-12, None)


def cosine_matrix(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    a = a / np.clip(np.linalg.norm(a, axis=1, keepdims=True), 1e-12, None)
    b = b / np.clip(np.linalg.norm(b, axis=1, keepdims=True), 1e-12, None)
    return a @ b.T


class Encoder:
    def __init__(self, prefer: str | None = None):
        prefer = (prefer or os.getenv("EMBEDDINGS", "auto")).lower()
        self.model_name = "tfidf-char-ngram"
        self._st = None
        self._tfidf = None
        if prefer in ("auto", "st", "sentence-transformers"):
            try:  # pragma: no cover - heavy optional dependency
                from sentence_transformers import SentenceTransformer

                name = os.getenv("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2")
                self._st = SentenceTransformer(name)
                self.model_name = name
            except Exception:
                self._st = None
        self.version = f"{self.model_name}@v1"

    def fit(self, texts: list[str]) -> None:
        if self._st is not None:
            return
        corpus = [normalise(t) for t in texts] + DOMAIN_TEXT
        self._tfidf = CharTfidf().fit(corpus)

    def encode(self, texts: list[str]) -> np.ndarray:
        texts = [normalise(t) for t in texts]
        if self._st is not None:  # pragma: no cover
            return np.asarray(self._st.encode(texts, normalize_embeddings=True, batch_size=64))
        if self._tfidf is None:
            self.fit(texts)
        m = self._tfidf.transform(texts).astype(np.float32)
        n = np.linalg.norm(m, axis=1, keepdims=True)
        return m / np.clip(n, 1e-12, None)

    def similarity(self, a: list[str], b: list[str]) -> np.ndarray:
        return cosine_matrix(self.encode(a), self.encode(b))
