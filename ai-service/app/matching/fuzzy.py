"""Fuzzy string similarity. Uses RapidFuzz when installed; otherwise a pure-Python fallback with the
same 0..1 interface (difflib SequenceMatcher), so the service still runs without compiled wheels."""
from __future__ import annotations

from difflib import SequenceMatcher

from .normalize import normalise, tokens

try:  # pragma: no cover - depends on environment
    from rapidfuzz import fuzz as _rf

    BACKEND = "rapidfuzz"
except Exception:  # pragma: no cover
    _rf = None
    BACKEND = "difflib-fallback"


def ratio(a: str, b: str) -> float:
    if _rf:
        return _rf.ratio(a, b) / 100.0
    if not a and not b:
        return 1.0
    return SequenceMatcher(None, a, b).ratio()


def token_set_ratio(a: str, b: str) -> float:
    a_n, b_n = normalise(a), normalise(b)
    if _rf:
        return _rf.token_set_ratio(" ".join(tokens(a_n)), " ".join(tokens(b_n))) / 100.0
    A, B = set(tokens(a_n)), set(tokens(b_n))
    inter = " ".join(sorted(A & B))
    t2 = (inter + " " + " ".join(sorted(A - B))).strip()
    t3 = (inter + " " + " ".join(sorted(B - A))).strip()
    if not t2 and not t3:
        return 1.0
    return max(ratio(inter, t2), ratio(inter, t3), ratio(t2, t3))


def query_similarity(query: str, name: str) -> float:
    """Short query vs dish name: substring bonus + best per-token fuzzy coverage (typo tolerant)."""
    q, n = normalise(query), normalise(name)
    if not q:
        return 0.0
    if q in n:
        return min(1.0, 0.9 + len(q) / (len(n) * 10))
    qt, nt = tokens(q), tokens(n)
    if not qt or not nt:
        return 0.0
    per = [max(ratio(t, u) for u in nt) for t in qt]
    coverage = sum(per) / len(qt)
    return max(coverage * 0.95, token_set_ratio(q, n) * 0.85)


def native_similarity(query: str, text: str) -> float:
    """Query and alias both in an Indian script: substring bonus, else best per-word fuzzy coverage."""
    from .normalize import normalise_script

    q, n = normalise_script(query), normalise_script(text)
    if not q or not n:
        return 0.0
    if q in n:
        return min(1.0, 0.9 + len(q) / (len(n) * 10))
    qt, nt = q.split(" "), n.split(" ")
    per = [max(ratio(t, u) for u in nt) for t in qt]
    return max(sum(per) / len(qt) * 0.95, ratio(q, n) * 0.85)


def prepare(text: str) -> tuple[str, list[str], str]:
    """Pre-normalise a catalogue string once (name, alias...) for query_similarity_pre."""
    n = normalise(text)
    t = tokens(n)
    return n, t, " ".join(t)


def query_similarity_pre(q: str, qt: list[str], qj: str, n: str, nt: list[str], nj: str) -> float:
    """Same result as query_similarity(query, name) but with both sides already normalised (fast path)."""
    if not q:
        return 0.0
    if q in n:
        return min(1.0, 0.9 + len(q) / (len(n) * 10))
    if not qt or not nt:
        return 0.0
    per = [max(ratio(t, u) for u in nt) for t in qt]
    coverage = sum(per) / len(qt)
    if _rf:
        tsr = _rf.token_set_ratio(qj, nj) / 100.0
    else:
        tsr = token_set_ratio(q, n)
    return max(coverage * 0.95, tsr * 0.85)
