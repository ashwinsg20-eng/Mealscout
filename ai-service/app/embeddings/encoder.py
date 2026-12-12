"""Sentence embeddings with a graceful fallback.

* Preferred: sentence-transformers `all-MiniLM-L6-v2` (384-d), if installed (requirements-ml.txt).
* Fallback:  character n-gram TF-IDF (scikit-learn) - a lexical "semantic-lite" embedding that needs
  no model download. The active model is always reported so results are never mislabelled.

Vectors are L2-normalised, so cosine similarity = dot product:
    cos(A, B) = (A · B) / (||A|| × ||B||)
"""
from __future__ import annotations

import os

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
        from sklearn.feature_extraction.text import TfidfVectorizer

        corpus = [normalise(t) for t in texts] + DOMAIN_TEXT
        self._tfidf = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True, min_df=1)
        self._tfidf.fit(corpus)

    def encode(self, texts: list[str]) -> np.ndarray:
        texts = [normalise(t) for t in texts]
        if self._st is not None:  # pragma: no cover
            return np.asarray(self._st.encode(texts, normalize_embeddings=True, batch_size=64))
        if self._tfidf is None:
            self.fit(texts)
        m = self._tfidf.transform(texts).toarray().astype(np.float32)
        n = np.linalg.norm(m, axis=1, keepdims=True)
        return m / np.clip(n, 1e-12, None)

    def similarity(self, a: list[str], b: list[str]) -> np.ndarray:
        return cosine_matrix(self.encode(a), self.encode(b))
