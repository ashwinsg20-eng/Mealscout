# MealScout India dataset: import guide

This guide explains how to rebuild, seed, update, prune, remove and expand the India dataset. All commands run from the
repository root, with the Python virtual environment at `ai-service/.venv` (Python 3.14, standard library only for
these scripts) and Node 20+.

> Before every import: **back up the database.** Imports never delete or overwrite user data, but a backup makes any
> step reversible.

## 0. Prerequisites

- MongoDB is running, with `MONGODB_URI` set in `backend/.env`; the local dev setup uses `backend/local-mongo.mjs`.
- About 400 MB of free disk for Medium (raw downloads, generated files and database) and an estimated 1.5–2 GB for Large.
- Run the Python scripts with `-I -X utf8`, so that UTF-8 native-script text is handled the same on Windows.

## 1. Back up

```bash
node scripts/dataset/backup_db.mjs                    # → backups/<timestamp>/<collection>.jsonl + manifest.json
node scripts/dataset/backup_db.mjs --restore backups/<timestamp>   # restores only EMPTY collections (add --force to replace)
```

Backups contain user accounts and history. They are git-ignored; keep them private.

## 2. Build the source files (deterministic)

```bash
PY=ai-service/.venv/Scripts/python.exe        # Windows; use ai-service/.venv/bin/python on Linux/macOS
$PY -I -X utf8 scripts/dataset/fetch_sources.py             # GeoNames downloads, only if missing (~20 MB)
$PY -I -X utf8 scripts/dataset/build_geo.py                 # → datasets/india/geo/*        (~18 s)
$PY -I -X utf8 scripts/dataset/build_dishes.py              # → datasets/india/dishes.json … (~2 s)
$PY -I -X utf8 scripts/dataset/generate_listings.py --mode medium --seed 20261208   # → datasets/india/generated/medium/ (~7 s)
```

| Mode | Target listings | Cities with outlets | Measured output |
|---|---|---|---|
| `small` | 10,000 | 60 | 473 outlets · 10,038 listings · 179 offers · 8.6 MB · 1.6 s |
| `medium` | 100,000 | 450 | 5,595 outlets · 100,003 listings · 1,709 offers · 87 MB · 6.9 s |
| `large` | 500,000 | 1,500 | **Not run yet.** Run it only after the resource check in §6. |

Check `generated/<mode>/report.json`: every count under `validation` must be 0, and `allRecordsLabelledSimulated` must be `true`.

## 3. Seed MongoDB (incremental and resumable)

```bash
node scripts/dataset/seed_india.mjs --mode medium --dry-run        # validate files, print what would change
node scripts/dataset/seed_india.mjs --mode medium                  # migrate, geo, dishes, listings, offers, stats
node scripts/dataset/seed_india.mjs --mode medium --only listings,offers,stats   # selected steps only
```

- Steps: `migrate` → `geo` → `dishes` → `listings` → `offers` → `stats`. Each one is logged in `datasetimports` with its input checksum.
- If a step's input is unchanged since its last successful run, the step is skipped; `--force` redoes it. A failed or interrupted run can simply be started again.
- Geography and dishes are mode-independent (logged as mode `all`).
- Measured on this laptop:

  | Step | First load | Re-run |
  |---|---|---|
  | 155k localities | 144 s | 74 s |
  | 100k menu listings | 76–79 s | — |
  | Everything else | under 10 s each | — |

- **Safety:**
  - Every write is an upsert keyed by a stable ID.
  - Legacy demo dishes (D001…) only receive the new enrichment fields.
  - Demo localities keep their coordinates (`$setOnInsert`).
  - Users, carts, history, alerts and bill scans are never touched.
- The backend picks up the new catalogue automatically: the catalogue signature changes, and the AI service is resynced on the next search.

### Switching modes or regenerating

Seeding a larger mode adds to the data from a smaller one, and records shared between modes are updated in place.
To remove synthetic records that are no longer in the current files (for example after changing the seed):

```bash
node scripts/dataset/seed_india.mjs --mode medium --only listings,offers,stats --prune --force
```

`--prune` only deletes records with `datasetTag: "india-v1"` **and** `isSynthetic: true` that are missing from the
current files. It requires `--force` and the `listings` and `offers` steps.

### Removing the dataset completely

```bash
node scripts/dataset/seed_india.mjs --remove-synthetic
```

This removes every synthetic outlet, listing and offer. Geography and dishes stay, because they are real or editorial
data and the original demo records refer to them. Add `--dry-run` to see the counts first. Afterwards, run
`seed_india.mjs --only stats --force` so the per-city outlet counts in the location picker are refreshed.

## 4. Verify

1. Open **Admin → Dataset**. The counts, integrity checks (all should be 0), alias languages and recent imports are computed live from the database.
2. Measure latency against the running backend (paced to stay under the API's own rate limits):
   ```bash
   node scripts/dataset/benchmark.mjs --rounds 1 --label medium
   ```
   The result is written to `datasets/india/performance_<label>.json`.
3. Run the tests: `cd backend && npm test`, `cd ai-service && .venv/Scripts/python -m pytest -q`, `cd frontend && npx vitest run`.

## 5. Admin tools (API)

All routes require an admin session and are audited.

| Route | Purpose |
|---|---|
| `GET /api/admin/dataset/stats` | Quality dashboard data |
| `GET /api/admin/dataset/dishes?q=&page=&origin=&disabled=true` | Browse the dish master |
| `PUT /api/admin/dataset/dishes/:dishId` | Add or update a dish (strict schema) |
| `PATCH /api/admin/dataset/dishes/:dishId` with `{disabled}` / `{verified: true}` | Disable, enable or verify a dish |
| `PATCH /api/admin/dataset/restaurants/:restaurantId` with `{disabled}` | Disable an outlet and its menu listings |
| `GET /api/admin/dataset/export?collection=dishes\|restaurants\|menulistings\|cities&format=csv\|json` | Export, up to 200k rows |

## 6. Large mode (500k listings): resource check first

Do **not** run Large mode without checking resources and getting approval.

- **Machine checked on 8 Dec 2026:** 15.7 GB RAM (4.6 GB free at the time), 273 GB free disk, 12 logical CPUs.
- **Estimate from Medium × 5** (unverified until measured):
  - about 430 MB of generated files;
  - about 0.8 GB of MongoDB data, 0.25 GB of indexes and about 6–7 minutes of seeding.
- The local dev database runs in `mongodb-memory-server`. Keep at least 2–3 GB of RAM free, or use a real MongoDB install.

```bash
node scripts/dataset/backup_db.mjs
$PY -I -X utf8 scripts/dataset/generate_listings.py --mode large --seed 20261208
node scripts/dataset/seed_india.mjs --mode large --dry-run
node scripts/dataset/seed_india.mjs --mode large --only listings,offers,stats
node scripts/dataset/benchmark.mjs --rounds 1 --label large
```

## Expanding the dataset

- **More dishes:** add lines to `scripts/dataset/catalog/curated.py`. The format is `Name | key ingredients | aka=… spice=… season=… p=…` under an `@ section | cuisine | states | categories` header.
  - Each name must be a real, distinct dish. `build_dishes.py` rejects duplicate normalised names and reports them in `dish_report.json`.
  - Re-run `build_dishes.py` and then `seed_india.mjs --only dishes`.
- **More variants:** add a style family to `catalog/families.py`, listing only the proteins that are genuinely cooked in that style.
- **More languages or aliases:** add words to the tables in `catalog/aliases.py`. A native-script alias is only emitted when every word of the dish name is in the table.
- **More cities with outlets:** use a larger mode, or raise `MODE_CITY_LIMIT` in `generate_listings.py`.
- **Real data:** use a licensed feed through a platform adapter or Admin → Import, with `dataType: "licensed"` or `"live"` (see [DATASET_SOURCES.md](DATASET_SOURCES.md)).
