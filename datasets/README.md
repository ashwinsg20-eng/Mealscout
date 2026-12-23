# Datasets

| Folder | Contents |
|---|---|
| `raw/` | Original files exactly as received (never edited). Put licensed/curated CSVs here. |
| `processed/` | Output of `scripts/preprocessing/clean_listings.py` |
| `simulated/` | **Fictional** demo data from `scripts/seed/generate_demo_dataset.py` (`Data_Type=simulated`) |
| `validation/` | Quality reports and the hand-labelled matching pairs used for AI evaluation |
| `metadata/` | CSV template, dataset provenance and licence notes |
| `metadata/mmr/` | Template and locality list for adding **real**, hand-checked listings in Thane, Mumbai and Navi Mumbai |

**Rules:** every record carries `Data_Type` (live / licensed / curated / user_provided / simulated) and `Collected_At`. Unknown charges are left empty (null), never 0. Simulated data must never be presented as live.

To add real data, copy `metadata/listings_template.csv`, fill rows, then either run the cleaner or upload it from the Admin → Import page.
