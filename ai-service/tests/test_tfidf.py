"""The numpy char TF-IDF must give the same vectors as scikit-learn's (when scikit-learn is installed)."""
import json
from pathlib import Path

import numpy as np
import pytest

from app.embeddings.encoder import DOMAIN_TEXT, CharTfidf
from app.matching.normalize import normalise

sk = pytest.importorskip("sklearn.feature_extraction.text")


def test_matches_scikit_learn():
    dishes = json.loads((Path(__file__).resolve().parents[2] / "datasets" / "simulated" / "dishes.json").read_text(encoding="utf-8"))
    corpus = [normalise(d.get("canonicalName") or d.get("name") or "") for d in dishes] + DOMAIN_TEXT
    queries = ["chiken biriyani", "paneer butter masala", "Garlic  Naan", "a", "x y z", "पनीर टिक्का", "coldcoffee!!", ""]
    ref = sk.TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True, min_df=1).fit(corpus)
    mine = CharTfidf().fit(corpus)
    assert len(mine.vocab) == len(ref.vocabulary_)
    order = [mine.vocab[g] for g in sorted(ref.vocabulary_, key=ref.vocabulary_.get)]
    texts = corpus[:300] + queries
    a = ref.transform(texts).toarray()
    b = mine.transform(texts)[:, order]
    assert np.allclose(a, b, atol=1e-9)
