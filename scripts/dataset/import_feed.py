"""Clean, validate and match a VERIFIED food-listing feed (authorised partner export, licensed dataset, or manually
collected public menu prices) so refresh_dataset.mjs can load it into MongoDB next to - never mixed with - the
synthetic data.

    python -X utf8 scripts/dataset/import_feed.py --file feed.csv --feed-id acme-2026-12 \
        --source-name "Acme licensed menu feed" --license "Commercial licence #123, redistribution not allowed" \
        [--data-type licensed|curated|user_provided] [--offers offers.csv] [--fx USD=84.2] [--stale-days 30] [--now ISO]

Input: a CSV with the flat columns (datasets/metadata/verified_listing_template.csv). Required per row: food_name,
restaurant_name, platform, city, price, source_url, last_updated. Optional: everything else (empty = unknown = null;
nothing is invented). A `currency` column (default INR) is converted with --fx.

Steps
 1. standardise: platform id, state/city names (GeoNames), PIN, food type (veg / non veg / egg / unknown), names, INR
 2. validate with listing_rules.validate_flat (expect_synthetic=False); rows with errors go to rejected.csv with reasons
 3. de-duplicate on platform + outlet + food + portion, keeping the most recent last_updated
 4. match: portion words (half/full/large/2 pcs ...) are split off the name, the rest is matched against the dish
    master with the AI service's hybrid matcher (fuzzy + semantic); a match needs score >= the 'equivalent' threshold
    and no veg/non-veg conflict. Unmatched rows go to unmatched.csv for review (not imported).
 5. outlet identity: same normalised restaurant name + same PIN (or locality) + city => one restaurant_id across
    platforms, so a dish can be compared between platforms at the same kitchen.
Writes datasets/verified/<feed-id>/{listings.cleaned.csv, rejected.csv, unmatched.csv, restaurants.jsonl,
platform_listings.jsonl, menu_listings.jsonl, coupons.jsonl, report.json}.
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from listing_rules import (FLAT_COLUMNS, FOOD_TYPE_TO_DB, GEO, IND, PLATFORMS, ROOT, clean_text, dedupe_key, norm_key,  # noqa: E402
                           now_utc, parse_time, platform_id, standard_city, standard_state, title_name, to_bool, to_float,
                           validate_flat, validate_offer)

PORTION_RX = re.compile(r"[\(\[\-–,]?\s*\b(half|full|quarter|small|regular|medium|large|family|mini|jumbo|\d+\s*(?:pcs?|pieces?|pc)|\d+\s*ml|\d+\s*(?:g|gm|gms|grams?))\b\s*[\)\]]?", re.I)
FOOD_TYPE_IN = {"veg": "Veg", "v": "Veg", "vegetarian": "Veg", "pure veg": "Veg", "non veg": "Non-Veg", "nonveg": "Non-Veg",
                "non-veg": "Non-Veg", "nv": "Non-Veg", "non vegetarian": "Non-Veg", "egg": "Egg", "eggetarian": "Egg",
                "contains egg": "Egg", "unknown": "Unknown", "": "Unknown"}


def split_portion(name: str, portion: str | None) -> tuple[str, str | None]:
    """'Paneer Butter Masala (Full)' -> ('Paneer Butter Masala', 'full'). An explicit portion column wins."""
    m = PORTION_RX.search(name or "")
    base = PORTION_RX.sub(" ", name or "").strip(" -–,()") if m else name
    base = re.sub(r"\s+", " ", base).strip()
    p = clean_text(portion)
    if not p and m:
        p = re.sub(r"\s+", " ", m.group(1).lower())
        p = re.sub(r"^(\d+)\s*(pcs?|pieces?|pc)$", r"\1 pcs", p)
    return base or name, (p.lower() if p else None)


def sid(*parts) -> str:
    return hashlib.sha256("|".join(norm_key(p) for p in parts).encode()).hexdigest()[:12]


def load_matcher():
    sys.path.insert(0, str(ROOT / "ai-service"))
    from app.matching.hybrid import CatalogItem, HybridMatcher  # noqa: E402
    dishes = json.loads((IND / "dishes.json").read_text(encoding="utf-8"))
    m = HybridMatcher()
    m.set_catalog([CatalogItem(id=d["dishId"], name=d["canonicalName"], category=d["category"], cuisine=d["cuisine"], food_type=d["foodType"],
                               aliases=[a["text"] for a in d.get("aliases") or []]) for d in dishes])
    return m, {d["dishId"]: d for d in dishes}


def pin_points():
    pts = {}
    with gzip.open(GEO / "localities.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            l = json.loads(line)
            pts.setdefault(l["pinCode"], []).append(l)
    return pts


def standardise(raw: dict, fx: dict) -> tuple[dict, list[dict]]:
    pre = []
    r = {c: clean_text(raw.get(c)) for c in FLAT_COLUMNS}
    r["platform"] = platform_id(raw.get("platform")) or clean_text(raw.get("platform"))
    r["restaurant_name"] = title_name(raw.get("restaurant_name"))
    r["food_name"] = title_name(raw.get("food_name"))
    st = standard_state(raw.get("state"))
    r["state"] = st["name"] if st else clean_text(raw.get("state"))
    city = standard_city(raw.get("city"), st["stateId"] if st else None) or (standard_city(raw.get("city")) if not st else None)
    if city:
        r["city"], r["city_id"] = city["name"], city["cityId"]
        if not st:  # state inferred from an unambiguous city name
            r["state"] = city["state"]
    r["pincode"] = re.sub(r"\s+", "", raw.get("pincode") or "") or None
    for c in ("price", "original_price", "discount_percentage", "rating", "packaging_charge", "delivery_fee_base", "delivery_fee_per_km",
              "free_delivery_above", "platform_fee", "small_order_fee", "small_order_threshold", "tax_rate_pct", "estimated_delivery_minutes"):
        r[c] = to_float(raw.get(c))
    cur = (raw.get("currency") or "INR").strip().upper()
    if cur != "INR":
        if cur not in fx:
            pre.append({"level": "error", "code": "currency", "message": f"currency {cur} needs --fx {cur}=<rate to INR>"})
        else:
            for c in ("price", "original_price", "packaging_charge", "delivery_fee_base", "delivery_fee_per_km", "free_delivery_above", "platform_fee", "small_order_fee", "small_order_threshold"):
                if r[c] is not None and r[c] == r[c]:
                    r[c] = round(r[c] * fx[cur], 2)
    if r["price"] is not None and r["original_price"] is not None and r["discount_percentage"] is None and r["original_price"] > 0 and r["original_price"] >= r["price"]:
        r["discount_percentage"] = round((1 - r["price"] / r["original_price"]) * 100, 1)  # derived from the two given prices
    ft = norm_key(raw.get("food_type"))
    r["food_type"] = FOOD_TYPE_IN.get(ft, clean_text(raw.get("food_type")))
    rt = norm_key(raw.get("rating_type"))
    r["rating_type"] = rt or ("restaurant" if r["rating"] is not None else None)
    r["available"] = to_bool(raw.get("available"))
    r["prices_include_tax"] = to_bool(raw.get("prices_include_tax"))
    r["is_synthetic"] = to_bool(raw.get("is_synthetic")) or False
    ts = parse_time(raw.get("last_updated"))
    r["last_updated"] = ts.isoformat() if ts else clean_text(raw.get("last_updated"))
    r["portion_size"] = clean_text(raw.get("portion_size"))
    return r, pre


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", required=True)
    ap.add_argument("--feed-id", required=True, help="short id, e.g. acme-2026-12 (letters, digits, dashes)")
    ap.add_argument("--source-name", required=True)
    ap.add_argument("--license", required=True, help="licence / permission under which this data may be used")
    ap.add_argument("--data-type", default="licensed", choices=["licensed", "curated", "user_provided", "live"])
    ap.add_argument("--offers", help="optional structured offers CSV (code, platform, discount_type, value, min_order, ...)")
    ap.add_argument("--fx", action="append", default=[], help="currency conversion, e.g. USD=84.2")
    ap.add_argument("--stale-days", type=int, default=30)
    ap.add_argument("--now")
    ap.add_argument("--out", help="output folder (default datasets/verified/<feed-id>)")
    args = ap.parse_args()
    if not re.fullmatch(r"[a-z0-9][a-z0-9\-]{1,40}", args.feed_id):
        sys.exit("--feed-id must be lower-case letters, digits and dashes")
    now = parse_time(args.now) if args.now else now_utc()
    fx = {k.upper(): float(v) for k, v in (x.split("=", 1) for x in args.fx)}
    out = Path(args.out) if args.out else ROOT / "datasets" / "verified" / args.feed_id
    out.mkdir(parents=True, exist_ok=True)
    tag = f"feed:{args.feed_id}"

    rows, rejected, rep = [], [], Counter()
    with open(args.file, encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        missing_cols = [c for c in ("food_name", "restaurant_name", "platform", "city", "price", "source_url", "last_updated") if c not in (reader.fieldnames or [])]
        if missing_cols:
            sys.exit(f"feed is missing required columns: {missing_cols}")
        for i, raw in enumerate(reader, start=2):
            rep["rows_in"] += 1
            r, issues = standardise(raw, fx)
            r["food_id"] = clean_text(raw.get("food_id")) or f"VF-{args.feed_id}-{i}"
            issues += validate_flat(r, expect_synthetic=False, now=now, stale_days=args.stale_days)
            errs = [x for x in issues if x["level"] == "error"]
            for x in issues:
                rep[f"{x['level']}:{x['code']}"] += 1
            if errs:
                rejected.append({"line": i, "food_name": raw.get("food_name"), "reasons": "; ".join(f"{x['code']}: {x['message']}" for x in errs)})
                continue
            r["_line"], r["_outdated"] = i, any(x["code"] == "outdated" for x in issues)
            rows.append(r)

    # outlet identity (restaurant + location matching) and portion split, before de-duplication
    for r in rows:
        r["food_base"], r["portion_size"] = split_portion(r["food_name"], r["portion_size"])
        loc_key = r["pincode"] or norm_key(r.get("locality")) or ""
        r["restaurant_id"] = f"VF-R-{sid(r['restaurant_name'], loc_key, r['city'])}"
    best = {}
    for r in rows:
        k = dedupe_key(r)
        if k not in best or (parse_time(r["last_updated"]) or now) > (parse_time(best[k]["last_updated"]) or now):
            if k in best:
                rep["duplicates_removed"] += 1
            best[k] = r
        else:
            rep["duplicates_removed"] += 1
    rows = list(best.values())

    # dish matching
    matcher, dishes = load_matcher()
    thr = matcher.thresholds["equivalent"]
    matched, unmatched = [], []
    for r in rows:
        hits = matcher.search(r["food_base"], top_k=5)
        pick = None
        for h in hits:
            d = dishes[h["id"]]
            want = FOOD_TYPE_TO_DB.get(r["food_type"])
            if h["score"] < thr:
                break
            if want and d["foodType"] != want:
                continue  # never match across veg / non-veg / egg
            pick = (d, h)
            break
        if not pick:
            unmatched.append({"line": r["_line"], "food_name": r["food_name"], "best_candidate": dishes[hits[0]["id"]]["canonicalName"] if hits else None,
                              "best_score": hits[0]["score"] if hits else None})
            continue
        d, h = pick
        r["dish_id"], r["match_score"] = d["dishId"], h["score"]
        r["category"] = r.get("category") or d["category"]
        r["cuisine"] = r.get("cuisine") or d["cuisine"]
        if r["food_type"] == "Unknown":
            r["food_type"] = {"veg": "Veg", "non-veg": "Non-Veg", "egg": "Egg"}[d["foodType"]]
            r["food_type_basis"] = "dish master"
        matched.append(r)

    # outputs
    pts = pin_points()
    restaurants, plats, menus = {}, {}, []
    for r in matched:
        rid = r["restaurant_id"]
        if rid not in restaurants:
            cands = pts.get(r["pincode"] or "", [])
            loc = next((l for l in cands if norm_key(l["locality"]) == norm_key(r.get("locality"))), cands[0] if cands else None)
            if loc:
                coords, basis = [loc["lng"], loc["lat"]], f"GeoNames locality point for PIN {loc['pinCode']} (not the outlet's exact address)"
            else:
                c = standard_city(r["city"], (standard_state(r["state"]) or {}).get("stateId"))
                coords, basis = ([c["lng"], c["lat"]], "city centre (no PIN match)") if c else (None, "unknown")
            restaurants[rid] = {
                "restaurantId": rid, "name": r["restaurant_name"], "outletName": f"{r['restaurant_name']} - {r.get('locality') or r['city']}",
                "normalizedName": norm_key(r["restaurant_name"]), "cuisines": sorted({x["cuisine"] for x in matched if x["restaurant_id"] == rid and x.get("cuisine")}),
                "address": ", ".join(x for x in (r.get("locality"), r["city"], r.get("state"), r.get("pincode")) if x), "locality": r.get("locality") or r["city"],
                "city": r["city"], "cityId": r.get("city_id"), "state": r.get("state"), "pinCode": r.get("pincode"),
                **({"location": {"type": "Point", "coordinates": coords}} if coords else {}), "coordinateBasis": basis,
                "foodType": "veg" if all(x["food_type"] == "Veg" for x in matched if x["restaurant_id"] == rid) else "mixed",
                "available": True, "isSynthetic": False, "verificationStatus": "verified", "dataType": args.data_type, "datasetTag": tag,
                "source": f"{args.source_name} ({args.license})",
            }
        pk = (rid, r["platform"])
        if pk not in plats:
            plats[pk] = {"restaurantId": rid, "platformId": r["platform"], "externalName": r["restaurant_name"],
                         "rating": r["rating"] if r["rating_type"] == "restaurant" else None, "totalReviews": None, "avgPrepMinutes": None,
                         "serviceable": None, "orderUrl": PLATFORMS[r["platform"]]["url"], "dataType": args.data_type, "isSynthetic": False,
                         "datasetTag": tag, "source": r["source_url"], "collectedAt": r["last_updated"]}
        menus.append({
            "recordId": f"VF-M-{args.feed_id}-{sid(r['platform'], rid, r['dish_id'], r['portion_size'] or 'regular')}", "restaurantId": rid,
            "dishId": r["dish_id"], "platformId": r["platform"], "externalName": r["food_name"], "normalizedName": norm_key(r["food_base"]),
            "pricePaise": round(r["price"] * 100), "originalPricePaise": round(r["original_price"] * 100) if r["original_price"] is not None else None,
            "packagingPaise": round(r["packaging_charge"] * 100) if r["packaging_charge"] is not None else None,
            "itemRating": r["rating"] if r["rating_type"] == "food" else None,
            "portionSize": r["portion_size"] or "regular", "quantity": 1, "available": r["available"] is not False,
            "orderUrl": PLATFORMS[r["platform"]]["url"], "pricingConditions": r.get("offer_conditions") or "Verified price from the source on the date shown",
            "offerNote": " | ".join(x for x in (r.get("coupon_code"), r.get("coupon_discount"), r.get("payment_offer")) if x) or None,
            "dataType": args.data_type, "isSynthetic": False, "verificationStatus": "verified", "datasetTag": tag,
            "source": r["source_url"], "sourceUrl": r["source_url"], "collectedAt": r["last_updated"], "matchScore": r["match_score"],
        })

    coupons, offer_rejects = [], []
    if args.offers:
        with open(args.offers, encoding="utf-8-sig") as f:
            for i, o in enumerate(csv.DictReader(f), start=2):
                rec = {"code": clean_text(o.get("code")), "platform": platform_id(o.get("platform")), "discount_type": clean_text(o.get("discount_type")),
                       "value": to_float(o.get("value")), "starts_at": clean_text(o.get("starts_at")), "expires_at": clean_text(o.get("expires_at")),
                       "status": "active", "verification_status": "verified"}
                exp, start = parse_time(rec["expires_at"]), parse_time(rec["starts_at"])
                if exp and exp <= now:
                    rec["status"] = "expired"
                elif start and start > now:
                    rec["status"] = "scheduled"
                errs = [x for x in validate_offer(rec, now) if x["level"] == "error"]
                if not rec["code"] or rec["discount_type"] not in ("percentage", "flat", "free_delivery", "bogo", "combo", "cashback") or not o.get("source_url") or not exp:
                    errs.append({"code": "offer_fields", "message": "code, discount_type, expires_at and source_url are required"})
                if errs:
                    offer_rejects.append({"line": i, "code": rec["code"], "reasons": "; ".join(x["message"] for x in errs)})
                    continue
                rids = [rid for rid, rr in restaurants.items() if o.get("restaurant_name") and norm_key(rr["name"]) == norm_key(o["restaurant_name"])
                        and (not o.get("pincode") or rr["pinCode"] == o["pincode"].strip())]
                mult = 100 if rec["discount_type"] in ("flat", "combo") else 1
                coupons.append({"code": rec["code"], "platformId": rec["platform"], "discountType": rec["discount_type"],
                                "value": round((rec["value"] or 0) * mult), "minOrderPaise": round((to_float(o.get("min_order")) or 0) * 100),
                                "maxDiscountPaise": round(to_float(o.get("max_discount")) * 100) if to_float(o.get("max_discount")) is not None else None,
                                "paymentMethod": clean_text(o.get("payment_method")), "firstOrderOnly": bool(to_bool(o.get("first_order_only"))),
                                "membershipRequired": bool(to_bool(o.get("membership_required"))), "eligibleRestaurantIds": rids,
                                "stackable": bool(to_bool(o.get("stackable"))), "startsAt": rec["starts_at"], "expiresAt": rec["expires_at"],
                                "status": "active" if rec["status"] == "active" else ("retired" if rec["status"] == "scheduled" else "expired"),
                                "verificationStatus": "verified", "dataType": args.data_type, "isSynthetic": False, "datasetTag": tag,
                                "description": clean_text(o.get("description")) or f"{rec['code']} ({args.source_name})", "source": o.get("source_url")})

    def wjsonl(name, items):
        with open(out / name, "w", encoding="utf-8") as f:
            for x in items:
                f.write(json.dumps(x, ensure_ascii=False) + "\n")

    def wcsv(name, items, cols):
        with open(out / name, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
            w.writeheader()
            for x in items:
                w.writerow({k: ("" if x.get(k) is None else x.get(k)) for k in cols})

    for r in matched:
        r["verification_status"], r["data_source"], r["source_license"] = "verified", args.source_name, args.license
    wcsv("listings.cleaned.csv", matched, FLAT_COLUMNS + ["match_score"])
    wcsv("rejected.csv", rejected, ["line", "food_name", "reasons"])
    wcsv("unmatched.csv", unmatched, ["line", "food_name", "best_candidate", "best_score"])
    wcsv("offers_rejected.csv", offer_rejects, ["line", "code", "reasons"])
    wjsonl("restaurants.jsonl", restaurants.values())
    wjsonl("platform_listings.jsonl", plats.values())
    wjsonl("menu_listings.jsonl", menus)
    wjsonl("coupons.jsonl", coupons)
    report = {"feedId": args.feed_id, "datasetTag": tag, "source": args.source_name, "license": args.license, "dataType": args.data_type,
              "processedAt": now.isoformat(), "input": str(Path(args.file).name),
              "counts": {"rows_in": rep["rows_in"], "rejected": len(rejected), "duplicates_removed": rep["duplicates_removed"],
                         "matched": len(matched), "unmatched": len(unmatched), "restaurants": len(restaurants),
                         "platform_listings": len(plats), "menu_listings": len(menus), "offers": len(coupons), "offers_rejected": len(offer_rejects),
                         "outdated_rows": sum(r["_outdated"] for r in matched)},
              "issues": {k: v for k, v in sorted(rep.items()) if ":" in k}, "matchThreshold": thr}
    (out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(report, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
