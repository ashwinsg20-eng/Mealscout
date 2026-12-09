# AI Evaluation Results

_Generated 2026-12-03 12:41:35 by `python -m app.evaluation.evaluate`. Numbers are measured, not estimated._

**Environment:** Python 3.13.18 on Linux x86_64; embeddings = `tfidf-char-ngram`; fuzzy = `difflib-fallback`.

**Data:** 133 hand-labelled pairs → 65 validation / 68 test (stratified, thresholds tuned on validation only). Test labels: {'same': 38, 'similar': 14, 'different': 16}. Search: 33 queries over 63 catalogue dishes.

## Matching (binary: same dish vs not), TEST set

| Method | Threshold(s) | Accuracy | Precision | Recall | F1 | FP | FN | ms/pair |
|---|---|---|---|---|---|---|---|---|
| keyword (token Jaccard) | 0.5 | 0.779 | 0.795 | 0.816 | 0.805 | 8 | 7 | 0.017 |
| fuzzy (difflib-fallback token_set_ratio) | 0.84 | 0.882 | 0.841 | 0.974 | 0.902 | 7 | 1 | 0.062 |
| semantic (tfidf-char-ngram cosine) | 0.58 | 0.868 | 0.837 | 0.947 | 0.889 | 7 | 2 | 0.506 |
| hybrid (fuzzy+semantic+attribute rules) | w_fuzzy=0.7, eq=0.82 | 0.926 | 0.971 | 0.895 | 0.932 | 1 | 4 | 0.658 |

## Hybrid 3-class confusion matrix (TEST; rows = truth, cols = prediction)

| truth \ pred | same | similar | different |
|---|---|---|---|
| same | 34 | 4 | 0 |
| similar | 1 | 10 | 3 |
| different | 0 | 2 | 14 |

## Search ranking (top-5)

| Method | Precision@5 | Recall@5 | MRR | mean ms | P95 ms |
|---|---|---|---|---|---|
| fuzzy only | 0.442 | 0.965 | 1.0 | 11.92 | 15.59 |
| semantic only (tfidf-char-ngram) | 0.436 | 0.97 | 1.0 | 0.6 | 0.75 |
| hybrid | 0.442 | 0.965 | 1.0 | 19.25 | 29.07 |

## Error analysis (hybrid, TEST)

- **Butter Naan** vs **Butter Nan** — truth `same`, predicted `similar` (score 0.867, differences ['portion'])
- **Vada Pav** vs **Wada Pav** — truth `same`, predicted `similar` (score 0.794, differences ['portion'])
- **Peri Peri Fries** vs **Piri Piri Fries** — truth `same`, predicted `similar` (score 0.741, differences [])
- **Masala Chai** vs **Masala Tea** — truth `same`, predicted `similar` (score 0.667, differences ['portion'])
- **Masala Dosa** vs **Mysore Masala Dosa** — truth `similar`, predicted `equivalent` (score 0.904, differences [])
- **Paneer Butter Masala** vs **Dal Makhani** — truth `similar`, predicted `non_match` (score 0.243, differences ['protein'])
- **Chocolate Brownie** vs **Choco Lava Cake** — truth `similar`, predicted `non_match` (score 0.47, differences [])
- **Paneer Tikka Roll** vs **Chicken Kathi Roll** — truth `similar`, predicted `non_match` (score 0.457, differences ['diet', 'protein'])
- **Chicken Club Sandwich** vs **Chicken Burger** — truth `different`, predicted `uncertain` (score 0.529, differences [])
- **Chicken Dum Biryani** vs **Chicken Burger** — truth `different`, predicted `uncertain` (score 0.558, differences [])

## Notes and limitations

- Labels were created by the developer; a second annotator should review them before final submission.
- The dataset is small; confidence intervals are wide. Do not generalise these numbers beyond this catalogue.
- Precision@5 is capped by queries with fewer than 5 relevant dishes, so Recall@5 and MRR are the more informative columns.
- Re-run after installing `requirements-ml.txt` to evaluate real sentence-transformer embeddings; the table header shows which model was used.
