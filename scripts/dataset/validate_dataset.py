"""Validate an exported MealScout dataset (output of export_dataset.py). Python stdlib only.

    python -X utf8 scripts/dataset/validate_dataset.py --mode medium [--stale-days 30] [--now ISO]

Checks every flat food listing (synthetic and verified sets) and every coupon / payment offer with the shared rules
in listing_rules.py: required fields, known platform, positive INR prices, original_price >= price, discount 0-100,
rating 0-5 with a rating_type, food type enum and veg/non-veg name conflicts, 6-digit PIN present in GeoNames and in
the stated state, state names, timestamps and staleness, duplicates (platform + outlet + food + portion), synthetic vs
verified separation, expired/not-started offers marked active, DEMO- prefix on simulated codes, and that every
coupon code shown on a listing row is an active offer.

Writes datasets/india/export/<mode>/validation_report.json. Exit code 1 if any error is found.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listing_rules import IND, dedupe_key, now_utc, parse_time, validate_flat, validate_offer  # noqa: E402

NUM = {"price", "original_price", "discount_percentage", "rating", "packaging_charge", "platform_fee", "estimated_final_price"}
BOOL = {"is_synthetic", "available", "final_price_is_estimate", "prices_include_tax"}


def typed(row: dict) -> dict:
    out = {}
    for k, v in row.items():
        if v == "":
            out[k] = None
        elif k in NUM:
            try:
                out[k] = float(v)
            except ValueError:
                out[k] = float("nan")
        elif k in BOOL:
            out[k] = v.lower() == "true"
        else:
            out[k] = v
    return out


def check_listings(path: Path, expect_synthetic: bool, active_codes: set, now, stale_days, rep: dict):
    issues, seen, n, samples = Counter(), {}, 0, []
    with open(path, encoding="utf-8") as f:
        for raw in csv.DictReader(f):
            n += 1
            row = typed(raw)
            found = validate_flat(row, expect_synthetic=expect_synthetic, now=now, stale_days=stale_days)
            if row.get("coupon_code") and expect_synthetic and f"{row['platform']}:{row['coupon_code']}" not in active_codes:
                found.append({"level": "error", "code": "inactive_offer_shown", "message": f"{row['coupon_code']} is not an active offer"})
            k = dedupe_key(row)
            if k in seen:
                found.append({"level": "error", "code": "duplicate", "message": f"same listing as {seen[k]}"})
            else:
                seen[k] = row.get("food_id")
            for i in found:
                issues[(i["level"], i["code"])] += 1
                if len(samples) < 25:
                    samples.append({"food_id": row.get("food_id"), **i})
    rep[path.stem] = {"records": n, "errors": sum(v for (lv, _), v in issues.items() if lv == "error"),
                      "warnings": sum(v for (lv, _), v in issues.items() if lv == "warning"),
                      "byCode": {f"{lv}:{c}": v for (lv, c), v in sorted(issues.items())}, "samples": samples}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", default="medium")
    ap.add_argument("--stale-days", type=int, default=30)
    ap.add_argument("--now", help="ISO time for expiry/staleness checks (default: now)")
    args = ap.parse_args()
    now = parse_time(args.now) if args.now else now_utc()
    base = IND / "export" / args.mode
    if not (base / "manifest.json").exists():
        sys.exit(f"no export at {base} - run export_dataset.py --mode {args.mode} first")
    rep = {"mode": args.mode, "checkedAt": now.isoformat(), "staleDays": args.stale_days, "collections": {}}

    # offers first (the listing check needs the set of active codes)
    active, offer_issues, offer_n = set(), Counter(), 0
    for name in ("coupons", "payment_offers"):
        for o in json.loads((base / "synthetic" / "json" / f"{name}.json").read_text(encoding="utf-8")):
            offer_n += 1
            st = o["status"]
            exp, start = parse_time(o.get("expires_at")), parse_time(o.get("starts_at"))
            # re-derive the status at the check time, so an export that has aged is caught too
            if st == "active" and ((exp and exp <= now) or (start and start > now)):
                pass
            elif st == "active":
                active.add(o["offer_id"])
            for i in validate_offer(o, now):
                offer_issues[(i["level"], i["code"])] += 1
    rep["collections"]["offers"] = {"records": offer_n, "activeAtCheck": len(active),
                                    "errors": sum(v for (lv, _), v in offer_issues.items() if lv == "error"),
                                    "byCode": {f"{lv}:{c}": v for (lv, c), v in sorted(offer_issues.items())}}

    check_listings(base / "synthetic" / "csv" / "food_listings.csv", True, active, now, args.stale_days, rep["collections"])
    check_listings(base / "verified" / "csv" / "listings.csv", False, active, now, args.stale_days, rep["collections"])

    # referential checks across collections
    rids = {r["restaurant_id"] for r in csv.DictReader(open(base / "synthetic" / "csv" / "restaurants.csv", encoding="utf-8"))}
    dish_ids = {r["dish_id"] for r in csv.DictReader(open(base / "reference" / "csv" / "food_items.csv", encoding="utf-8"))}
    dangling = Counter()
    with open(base / "synthetic" / "csv" / "food_listings.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            dangling["unknown_restaurant"] += r["restaurant_id"] not in rids
            dangling["unknown_dish"] += r["dish_id"] not in dish_ids
    rep["collections"]["references"] = {"errors": sum(dangling.values()), "byCode": dict(dangling)}

    errors = sum(c.get("errors", 0) for c in rep["collections"].values())
    rep["ok"] = errors == 0
    rep["errors"] = errors
    (base / "validation_report.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: ({n: {kk: vv for kk, vv in c.items() if kk != "samples"} for n, c in v.items()} if k == "collections" else v)
                      for k, v in rep.items()}, indent=1))
    sys.exit(0 if rep["ok"] else 1)


if __name__ == "__main__":
    main()
