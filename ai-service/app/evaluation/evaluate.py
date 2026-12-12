"""AI evaluation: matching (keyword vs fuzzy vs semantic vs hybrid) and search ranking.

Data (hand-labelled, see datasets/validation/):
  match_pairs.csv     pair_id, a_*, b_*, label in {same, similar, different}
  search_queries.csv  query, relevant (pipe-separated canonical dish names)

Protocol
  * Stratified, deterministic 50/50 split of pairs into VALIDATION and TEST (no leakage: thresholds are
    tuned on validation only; all reported numbers are on TEST).
  * Binary task: positive = 'same' (exact/equivalent dish). 'similar' and 'different' are negatives.
  * Latency is measured on this machine and reported with the environment.

Run (from ai-service/):  python -m app.evaluation.evaluate [--save-thresholds]
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import platform
import statistics
import time
from collections import Counter
from pathlib import Path

from ..embeddings.encoder import Encoder
from ..matching.fuzzy import BACKEND as FUZZY_BACKEND
from ..matching.fuzzy import query_similarity, token_set_ratio
from ..matching.hybrid import CONFIG_PATH, CatalogItem, HybridMatcher
from ..matching.normalize import tokens

ROOT = Path(__file__).resolve().parents[3]
VAL = ROOT / "datasets" / "validation"
OUT_JSON = Path(__file__).resolve().parent / "results.json"
OUT_MD = ROOT / "documentation" / "testing" / "AI_EVALUATION.md"


def load_pairs():
    rows = list(csv.DictReader(open(VAL / "match_pairs.csv", encoding="utf-8")))
    for r in rows:
        for k in ("a_combo", "b_combo"):
            r[k] = {"True": True, "False": False}.get(r[k])
    return rows


def split(rows):
    """Stratified deterministic split by hash of pair_id."""
    val, test = [], []
    by = {}
    for r in rows:
        by.setdefault(r["label"], []).append(r)
    for lab, rs in by.items():
        rs = sorted(rs, key=lambda r: hashlib.md5(r["pair_id"].encode()).hexdigest())
        half = len(rs) // 2
        val += rs[:half]
        test += rs[half:]
    return val, test


def metrics(y_true, y_pred):
    tp = sum(1 for t, p in zip(y_true, y_pred) if t and p)
    tn = sum(1 for t, p in zip(y_true, y_pred) if not t and not p)
    fp = sum(1 for t, p in zip(y_true, y_pred) if not t and p)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t and not p)
    prec = tp / (tp + fp) if tp + fp else 0.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
    return {"accuracy": round((tp + tn) / len(y_true), 3), "precision": round(prec, 3), "recall": round(rec, 3), "f1": round(f1, 3), "tp": tp, "tn": tn, "fp": fp, "fn": fn}


def jaccard(a, b):
    A, B = set(tokens(a)), set(tokens(b))
    return len(A & B) / len(A | B) if A | B else 1.0


def tune(scores, labels, grid):
    best = max(grid, key=lambda t: (metrics(labels, [s >= t for s in scores])["f1"], -abs(t - 0.8)))
    return best


def main(save=False):
    rows = load_pairs()
    val, test = split(rows)
    enc = Encoder()
    enc.fit([r["a_name"] for r in rows] + [r["b_name"] for r in rows])
    yv = [r["label"] == "same" for r in val]
    yt = [r["label"] == "same" for r in test]
    grid = [round(0.4 + i * 0.02, 2) for i in range(30)]
    results = {}

    def run_simple(name, fn):
        sv = [fn(r["a_name"], r["b_name"]) for r in val]
        t = tune(sv, yv, grid)
        t0 = time.perf_counter()
        st = [fn(r["a_name"], r["b_name"]) for r in test]
        ms = (time.perf_counter() - t0) * 1000 / len(test)
        results[name] = {"threshold": t, **metrics(yt, [s >= t for s in st]), "ms_per_pair": round(ms, 3)}

    run_simple("keyword (token Jaccard)", jaccard)
    run_simple(f"fuzzy ({FUZZY_BACKEND} token_set_ratio)", token_set_ratio)
    run_simple(f"semantic ({enc.model_name} cosine)", lambda a, b: float(enc.similarity([a], [b])[0, 0]))

    # Hybrid: tune w_fuzzy and equivalent threshold on validation, attribute guards always on
    def hybrid_pred(m, r):
        ref = {"name": r["a_name"], "food_type": r["a_food_type"] or None, "portion": r["a_portion"] or None, "is_combo": r["a_combo"]}
        cand = {"name": r["b_name"], "food_type": r["b_food_type"] or None, "portion": r["b_portion"] or None, "is_combo": r["b_combo"]}
        return m.classify(ref, cand)

    best = None
    for wf in (0.3, 0.4, 0.5, 0.6, 0.7):
        for eq in (0.7, 0.74, 0.78, 0.82, 0.86):
            m = HybridMatcher(encoder=enc, thresholds={"w_fuzzy": wf, "w_sem": round(1 - wf, 2), "equivalent": eq, "exact": max(eq + 0.06, 0.9), "similar": 0.6, "uncertain": 0.5})
            f1 = metrics(yv, [hybrid_pred(m, r)["matchType"] in ("exact", "equivalent") for r in val])["f1"]
            if best is None or f1 > best[0]:
                best = (f1, m.thresholds)
    m = HybridMatcher(encoder=enc, thresholds=best[1])
    t0 = time.perf_counter()
    preds = [hybrid_pred(m, r) for r in test]
    ms = (time.perf_counter() - t0) * 1000 / len(test)
    results["hybrid (fuzzy+semantic+attribute rules)"] = {"thresholds": best[1], **metrics(yt, [p["matchType"] in ("exact", "equivalent") for p in preds]), "ms_per_pair": round(ms, 3)}

    # 3-class confusion for hybrid on TEST
    to3 = lambda mt: "same" if mt in ("exact", "equivalent") else "similar" if mt in ("similar", "uncertain") else "different"
    labels3 = ["same", "similar", "different"]
    conf = {t: {p: 0 for p in labels3} for t in labels3}
    errors = []
    for r, p in zip(test, preds):
        conf[r["label"]][to3(p["matchType"])] += 1
        if to3(p["matchType"]) != r["label"]:
            errors.append({"a": r["a_name"], "b": r["b_name"], "label": r["label"], "pred": p["matchType"], "score": p["score"], "diffs": p["differences"]})

    # Search ranking evaluation over the demo catalogue
    dishes = json.load(open(ROOT / "datasets" / "simulated" / "dishes.json", encoding="utf-8"))
    items = [CatalogItem(id=d["canonicalName"], name=d["canonicalName"], category=d["category"], cuisine=d["cuisine"], food_type=d["foodType"]) for d in dishes]
    hm = HybridMatcher(encoder=Encoder(), thresholds=best[1])
    hm.set_catalog(items)
    queries = list(csv.DictReader(open(VAL / "search_queries.csv", encoding="utf-8")))

    def rank_eval(rank_fn, k=5):
        p_at, r_at, rr, lat = [], [], [], []
        for q in queries:
            rel = set(q["relevant"].split("|"))
            t0 = time.perf_counter()
            ranked = rank_fn(q["query"])
            lat.append((time.perf_counter() - t0) * 1000)
            top = ranked[:k]
            hits = [x in rel for x in top]
            p_at.append(sum(hits) / k)
            r_at.append(sum(hits) / len(rel))
            first = next((i for i, x in enumerate(ranked) if x in rel), None)
            rr.append(0 if first is None else 1 / (first + 1))
        return {f"precision@{k}": round(statistics.mean(p_at), 3), f"recall@{k}": round(statistics.mean(r_at), 3), "mrr": round(statistics.mean(rr), 3), "mean_ms": round(statistics.mean(lat), 2), "p95_ms": round(sorted(lat)[int(0.95 * (len(lat) - 1))], 2)}

    names = [i.name for i in items]
    search = {
        "fuzzy only": rank_eval(lambda q: sorted(names, key=lambda n: -max(query_similarity(q, n), query_similarity(q, next(i.category for i in items if i.name == n)) * 0.92))),
        f"semantic only ({hm.encoder.model_name})": rank_eval(lambda q: [names[i] for i in (-(hm.encoder.encode([q]) @ hm._vecs.T)[0]).argsort()]),
        "hybrid": rank_eval(lambda q: [r["id"] for r in hm.search(q, top_k=len(items))]),
    }

    env = {"python": platform.python_version(), "machine": platform.machine(), "system": platform.system(), "embedding_model": enc.model_name, "fuzzy_backend": FUZZY_BACKEND}
    out = {
        "dataset": {"pairs_total": len(rows), "validation": len(val), "test": len(test), "test_label_counts": dict(Counter(r["label"] for r in test)), "search_queries": len(queries), "catalogue_dishes": len(items)},
        "matching_test": results,
        "hybrid_confusion_test": conf,
        "hybrid_errors_test": errors,
        "search": search,
        "environment": env,
        "generated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }
    OUT_JSON.write_text(json.dumps(out, indent=2))
    write_md(out)
    if save:
        CONFIG_PATH.write_text(json.dumps(best[1], indent=2))
        print(f"saved tuned thresholds -> {CONFIG_PATH}")
    print(json.dumps({"matching_test": results, "search": search}, indent=2))


def write_md(o):
    L = ["# AI Evaluation Results", "", f"_Generated {o['generated_at']} by `python -m app.evaluation.evaluate`. Numbers are measured, not estimated._", ""]
    e = o["environment"]
    L += [f"**Environment:** Python {e['python']} on {e['system']} {e['machine']}; embeddings = `{e['embedding_model']}`; fuzzy = `{e['fuzzy_backend']}`.", ""]
    d = o["dataset"]
    L += [f"**Data:** {d['pairs_total']} hand-labelled pairs → {d['validation']} validation / {d['test']} test (stratified, thresholds tuned on validation only). Test labels: {d['test_label_counts']}. Search: {d['search_queries']} queries over {d['catalogue_dishes']} catalogue dishes.", ""]
    L += ["## Matching (binary: same dish vs not), TEST set", "", "| Method | Threshold(s) | Accuracy | Precision | Recall | F1 | FP | FN | ms/pair |", "|---|---|---|---|---|---|---|---|---|"]
    for k, v in o["matching_test"].items():
        th = v.get("threshold", v.get("thresholds"))
        th = th if not isinstance(th, dict) else f"w_fuzzy={th['w_fuzzy']}, eq={th['equivalent']}"
        L.append(f"| {k} | {th} | {v['accuracy']} | {v['precision']} | {v['recall']} | {v['f1']} | {v['fp']} | {v['fn']} | {v['ms_per_pair']} |")
    L += ["", "## Hybrid 3-class confusion matrix (TEST; rows = truth, cols = prediction)", "", "| truth \\ pred | same | similar | different |", "|---|---|---|---|"]
    for t, row in o["hybrid_confusion_test"].items():
        L.append(f"| {t} | {row['same']} | {row['similar']} | {row['different']} |")
    L += ["", "## Search ranking (top-5)", "", "| Method | Precision@5 | Recall@5 | MRR | mean ms | P95 ms |", "|---|---|---|---|---|---|"]
    for k, v in o["search"].items():
        L.append(f"| {k} | {v['precision@5']} | {v['recall@5']} | {v['mrr']} | {v['mean_ms']} | {v['p95_ms']} |")
    L += ["", "## Error analysis (hybrid, TEST)", ""]
    if not o["hybrid_errors_test"]:
        L.append("No errors on the test split.")
    for er in o["hybrid_errors_test"]:
        L.append(f"- **{er['a']}** vs **{er['b']}** — truth `{er['label']}`, predicted `{er['pred']}` (score {er['score']}, differences {er['diffs']})")
    L += [
        "",
        "## Notes and limitations",
        "",
        "- Labels were created by the developer; a second annotator should review them before final submission.",
        "- The dataset is small; confidence intervals are wide. Do not generalise these numbers beyond this catalogue.",
        "- Precision@5 is capped by queries with fewer than 5 relevant dishes, so Recall@5 and MRR are the more informative columns.",
        "- Re-run after installing `requirements-ml.txt` to evaluate real sentence-transformer embeddings; the table header shows which model was used.",
    ]
    OUT_MD.parent.mkdir(parents=True, exist_ok=True)
    OUT_MD.write_text("\n".join(L) + "\n", encoding="utf-8")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--save-thresholds", action="store_true")
    main(ap.parse_args().save_thresholds)
