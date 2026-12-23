#!/usr/bin/env python3
"""
Validate, normalise and de-duplicate a MealScout listings CSV.

- Preserves the raw file (never modified).
- Writes datasets/processed/<name>.cleaned.csv and datasets/validation/<name>.quality.json
- Unknown charges stay EMPTY (null), never 0.
- Rejects rows with invalid platform, price, PIN code or coordinates (reported, not silently dropped).

Usage:
    python scripts/preprocessing/clean_listings.py datasets/simulated/listings.csv
"""
from __future__ import annotations

import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PLATFORMS = {"swiggy", "zomato", "eatclub", "eatsure", "toing", "direct"}  # direct = local restaurant on no app
FOOD_TYPES = {"veg", "non-veg", "egg", "vegan"}
REQUIRED = ["Record_ID", "Platform", "Restaurant_ID", "Restaurant_Name", "Dish_Name", "Base_Price",
            "City", "Locality", "Latitude", "Longitude", "Data_Type", "Collected_At"]
MONEY = ["Base_Price", "Delivery_Fee", "Platform_Fee", "Packaging_Fee", "Tax_Amount", "Small_Order_Fee",
         "Other_Charges", "Discount_Amount", "Minimum_Order_Value", "Maximum_Discount"]
DATA_TYPES = {"live", "licensed", "curated", "user_provided", "simulated"}
FORMULA_PREFIX = ("=", "+", "-", "@", "\t", "\r")

ABBREVIATIONS = {r"\bchkn\b": "chicken", r"\bbiriyani\b": "biryani", r"\bbriyani\b": "biryani",
                 r"\bpnr\b": "paneer", r"\bveg\.\b": "veg", r"\bpcs?\b": "pcs"}


def normalise_name(s: str) -> str:
    s = s.lower()
    s = re.sub(r"\[.*?\]", " ", s)            # [Bestseller] tags
    s = re.sub(r"[^a-z0-9() ]+", " ", s)
    for pat, rep in ABBREVIATIONS.items():
        s = re.sub(pat, rep, s)
    return re.sub(r"\s+", " ", s).strip()


def money(v: str):
    v = (v or "").strip().replace("₹", "").replace(",", "")
    if v == "":
        return None
    x = float(v)
    if x < 0 or x > 100000:
        raise ValueError(f"money out of range: {v}")
    return round(x, 2)


def main(path: str) -> int:
    src = Path(path)
    rows = list(csv.DictReader(open(src, encoding="utf-8")))
    seen, cleaned, rejects = set(), [], []
    stats = Counter()
    for i, r in enumerate(rows, start=2):
        try:
            for k in REQUIRED:
                if not (r.get(k) or "").strip():
                    raise ValueError(f"missing {k}")
            for k, v in r.items():
                if isinstance(v, str) and v.startswith(FORMULA_PREFIX) and k not in MONEY:
                    raise ValueError(f"possible spreadsheet formula in {k}")
            p = r["Platform"].strip().lower()
            if p not in PLATFORMS:
                raise ValueError(f"unknown platform {p}")
            if r["Data_Type"] not in DATA_TYPES:
                raise ValueError("invalid Data_Type")
            lat, lng = float(r["Latitude"]), float(r["Longitude"])
            if not (6 <= lat <= 37 and 68 <= lng <= 98):
                raise ValueError("coordinates outside India")
            if r.get("PIN_Code") and not re.fullmatch(r"[1-9]\d{5}", r["PIN_Code"].strip()):
                raise ValueError("invalid PIN code")
            ft = (r.get("Food_Type") or "").strip().lower()
            if ft and ft not in FOOD_TYPES:
                raise ValueError("invalid Food_Type")
            out = dict(r)
            out["Platform"] = p
            for k in MONEY:
                if k in out:
                    out[k] = money(out[k])
            if out["Base_Price"] is None or out["Base_Price"] <= 0:
                raise ValueError("Base_Price must be > 0")
            out["Normalized_Dish_Name"] = normalise_name(r["Dish_Name"])
            key = (p, r["Restaurant_ID"], out["Normalized_Dish_Name"], r.get("Portion_Size", ""))
            if key in seen:
                stats["duplicates"] += 1
                continue
            seen.add(key)
            for k in ("Delivery_Fee", "Platform_Fee", "Packaging_Fee", "Tax_Amount", "Small_Order_Fee"):
                if out.get(k) is None:
                    stats[f"null_{k}"] += 1
            cleaned.append(out)
            stats[f"platform_{p}"] += 1
        except (ValueError, KeyError) as e:
            rejects.append({"line": i, "record": r.get("Record_ID"), "reason": str(e)})

    (ROOT / "datasets" / "processed").mkdir(parents=True, exist_ok=True)
    (ROOT / "datasets" / "validation").mkdir(parents=True, exist_ok=True)
    out_csv = ROOT / "datasets" / "processed" / f"{src.stem}.cleaned.csv"
    if cleaned:
        with open(out_csv, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(cleaned[0].keys()))
            w.writeheader()
            for c in cleaned:
                w.writerow({k: ("" if v is None else v) for k, v in c.items()})
    report = dict(source=str(src.relative_to(ROOT)) if src.is_absolute() and ROOT in src.parents else str(src),
                  totalRows=len(rows), accepted=len(cleaned), rejected=len(rejects),
                  duplicates=stats["duplicates"], stats=dict(stats), rejects=rejects[:200])
    (ROOT / "datasets" / "validation" / f"{src.stem}.quality.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({k: report[k] for k in ("totalRows", "accepted", "rejected", "duplicates")}))
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    sys.exit(main(sys.argv[1]))
