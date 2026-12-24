"""Hybrid matcher: normalisation + fuzzy (RapidFuzz) + semantic (embeddings) + attribute rules.

score = W_FUZZY * fuzzy + W_SEM * semantic           (weights/thresholds tuned on the validation set)
Attribute guards override scores: veg vs non-veg is never a match; half/full, combo vs single and
different protein are at most 'similar'.
"""
from __future__ import annotations

import copy
import hashlib
import json
import threading
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from ..embeddings.encoder import Encoder
from .fuzzy import native_similarity, prepare, query_similarity, query_similarity_pre, token_set_ratio
from .normalize import attributes, conflicts, has_native_script

CONFIG_PATH = Path(__file__).resolve().parents[1] / "models" / "thresholds.json"
DEFAULTS = {"w_fuzzy": 0.5, "w_sem": 0.5, "equivalent": 0.82, "exact": 0.9, "similar": 0.6, "uncertain": 0.5}


def load_thresholds() -> dict:
    try:
        return {**DEFAULTS, **json.loads(CONFIG_PATH.read_text())}
    except Exception:
        return dict(DEFAULTS)


@dataclass
class CatalogItem:
    id: str
    name: str
    category: str = ""
    cuisine: str = ""
    food_type: str | None = None
    portion: str | None = None
    is_combo: bool | None = None
    description: str = ""
    aliases: list = field(default_factory=list)


@dataclass
class HybridMatcher:
    encoder: Encoder = field(default_factory=Encoder)
    thresholds: dict = field(default_factory=load_thresholds)
    items: list[CatalogItem] = field(default_factory=list)
    _vecs: np.ndarray | None = None
    _snap: tuple | None = None  # (signature, items, encoder, vectors, prepared names, native aliases): read as one unit
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False, compare=False)

    # ---------- catalogue ----------
    def set_catalog(self, items: list[CatalogItem]) -> None:
        """Build the whole search state on the side, then swap it in with one assignment.

        Searches read one consistent snapshot, so a sync arriving while other requests run (several API instances
        syncing one serverless AI instance) can never pair one catalogue's dishes with another's vectors.
        A sync with the same catalogue as the current one is skipped.
        """
        sig = hashlib.sha256(json.dumps([[i.id, i.name, i.category, i.cuisine, list(i.aliases or [])] for i in items], ensure_ascii=False).encode()).hexdigest()
        with self._lock:
            if self._snap is not None and self._snap[0] == sig:
                return
            texts = [self._text(i) for i in items]
            enc = copy.copy(self.encoder)  # fit() replaces the TF-IDF model on the copy; the live encoder is untouched
            enc.fit(texts)
            vecs = enc.encode(texts) if items else None  # precomputed & reused
            # pre-normalised strings per item: (weight, normalised, tokens, joined tokens); native aliases separately
            cache: dict[str, tuple] = {}

            def prep(t: str) -> tuple:
                if t not in cache:
                    cache[t] = prepare(t)
                return cache[t]

            pre, native = [], []
            for it in items:
                rows = [(1.0, *prep(it.name)), (0.92, *prep(it.category)), (0.85, *prep(it.cuisine))]
                rows += [(0.97, *prep(a)) for a in (it.aliases or []) if not has_native_script(a)]
                pre.append(rows)
                native.append([a for a in (it.aliases or []) if has_native_script(a)])
            items = list(items)
            self._snap = (sig, items, enc, vecs, pre, native)
            self.encoder, self.items, self._vecs = enc, items, vecs

    @staticmethod
    def _text(i: CatalogItem) -> str:
        ascii_aliases = " ".join(a for a in (i.aliases or []) if not has_native_script(a))
        return f"{i.name} {i.category} {i.cuisine} {ascii_aliases}".strip()

    # ---------- search ----------
    def search(self, query: str, top_k: int = 10, ids: list[str] | None = None) -> list[dict]:
        snap = self._snap
        if snap is None or not snap[1]:
            return []
        _, items, enc, vecs, pre_all, native_all = snap
        native = has_native_script(query)
        q = enc.encode([query])
        sem = (q @ vecs.T)[0]
        allowed = set(ids) if ids is not None else None
        qn, qt, qj = prepare(query)
        memo: dict = {}  # category / cuisine strings repeat across items
        out = []
        for idx, it in enumerate(items):
            if allowed is not None and it.id not in allowed:
                continue
            if native:
                # native-script query: only the dish's native-script aliases can match it
                fz = max((native_similarity(query, a) for a in native_all[idx]), default=0.0)
                out.append({"id": it.id, "score": round(fz, 4), "fuzzy": round(fz, 4), "semantic": 0.0})
                continue
            fz = 0.0
            for w, n, nt, nj in pre_all[idx]:
                if w <= fz:
                    continue  # cannot beat the current best
                key = (n, w)
                v = memo.get(key)
                if v is None:
                    v = memo[key] = query_similarity_pre(qn, qt, qj, n, nt, nj) * w
                fz = max(fz, v)
            s = float(sem[idx])
            # Fuzzy dominates for short, exact-ish queries; semantic helps with paraphrases.
            score = max(fz, self.thresholds["w_fuzzy"] * fz + self.thresholds["w_sem"] * s)
            out.append({"id": it.id, "score": round(score, 4), "fuzzy": round(fz, 4), "semantic": round(s, 4)})
        out.sort(key=lambda r: r["score"], reverse=True)
        return out[:top_k]

    # ---------- pairwise classification ----------
    def score_pair(self, a: str, b: str, sem: float | None = None) -> tuple[float, float, float]:
        fz = token_set_ratio(a, b)
        if sem is None:
            sem = float(self.encoder.similarity([a], [b])[0, 0])
        return self.thresholds["w_fuzzy"] * fz + self.thresholds["w_sem"] * sem, fz, sem

    def classify(self, ref: dict, cand: dict, sem: float | None = None) -> dict:
        t = self.thresholds
        score, fz, s = self.score_pair(ref["name"], cand["name"], sem)
        ra = attributes(ref["name"], ref.get("food_type") or ref.get("foodType"), ref.get("portion") or ref.get("portionSize"), ref.get("is_combo", ref.get("isCombo")))
        ca = attributes(cand["name"], cand.get("food_type") or cand.get("foodType"), cand.get("portion") or cand.get("portionSize"), cand.get("is_combo", cand.get("isCombo")))
        diffs = conflicts(ra, ca)
        same_outlet = ref.get("restaurantId") and ref.get("restaurantId") == cand.get("restaurantId")
        same_canonical = ref.get("dishId") and ref.get("dishId") == cand.get("dishId")
        if "diet" in diffs:
            mt = "non_match"
        elif diffs:
            mt = "similar" if score >= 0.45 or (ref.get("category") and ref.get("category") == cand.get("category")) else "non_match"
        elif same_canonical or score >= t["exact"]:
            mt = "exact" if same_outlet else "equivalent"
        elif score >= t["equivalent"]:
            mt = "equivalent"
        elif score >= t["similar"]:
            mt = "similar"
        elif score >= t["uncertain"]:
            mt = "uncertain"
        else:
            mt = "non_match"
        if "diet" in diffs:
            expl = "Different diet type (veg/non-veg/egg) - never treated as the same dish."
        elif diffs:
            expl = f"Similar dish but differs in {', '.join(diffs)}."
        elif mt == "exact":
            expl = "Same outlet and same dish on another platform."
        elif mt == "equivalent":
            expl = "Same dish from a different outlet or with a different name."
        else:
            expl = f"Name similarity {score * 100:.0f}% (fuzzy {fz * 100:.0f}%, semantic {s * 100:.0f}%)."
        conf = max(score, 0.95) if mt == "exact" else score
        return {"matchType": mt, "score": round(score, 3), "confidence": round(conf, 3), "fuzzy": round(fz, 3), "semantic": round(s, 3), "differences": diffs, "explanation": expl, "method": f"hybrid({self.encoder.model_name})"}

    def classify_many(self, ref: dict, cands: list[dict]) -> list[dict]:
        if not cands:
            return []
        sims = self.encoder.similarity([ref["name"]], [c["name"] for c in cands])[0]
        return [{"id": c.get("id"), **self.classify(ref, c, float(sims[i]))} for i, c in enumerate(cands)]
