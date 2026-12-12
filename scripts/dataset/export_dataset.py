"""Export the MealScout India dataset as CSV, JSON and MongoDB-compatible JSON, split into verified, reference and
synthetic sets, plus a coverage report. Python stdlib only.

    python -X utf8 scripts/dataset/export_dataset.py --mode medium [--nominal-km 3] [--now 2026-12-12T12:00:00Z]

Reads   datasets/india/geo/*, datasets/india/dishes.json, datasets/india/generated/<mode>/*, datasets/simulated/charge_rules.json
Writes  datasets/india/export/<mode>/
          verified/    real, licensed data: GeoNames states, cities, localities (CC BY 4.0) and listings
                       (empty until an authorised or licensed feed is imported, see import_feed.py)
          reference/   editorial MealScout data: food_items (dish master)
          synthetic/   simulated commercial data: food_listings (flat, one row per food x outlet x platform),
                       restaurants, platform_listings, coupons, payment_offers, delivery_charges, platform_availability
          each set in csv/, json/ (array) and mongo/ (one Extended-JSON document per line, for mongoimport or
          import_bundle.mjs), plus manifest.json and coverage_report.json
        DATASET_COVERAGE_REPORT.md (repository root)

Nothing here is presented as real platform data: every synthetic row has is_synthetic=true, verification_status
'synthetic', source_url=null and a data_source naming the generator. Offers are listed on a row only if they are
active at --now (default: the current time); scheduled and expired offers stay in coupons/payment_offers with that status.
"""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import math
import sys
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from listing_rules import (CORE_COLUMNS, FLAT_COLUMNS, FOOD_TYPE_FROM_DB, IND, PLATFORMS, ROOT, now_utc,  # noqa: E402
                           parse_time)

GEONAMES_LICENSE = "CC BY 4.0 - GeoNames (https://www.geonames.org)"
SYN_LICENSE = "MealScout synthetic demo data (not real platform data)"
EDITORIAL_LICENSE = "MealScout editorial catalogue (original work)"
DATE_FIELDS = {"last_updated", "starts_at", "expires_at", "generated_at"}


def rs(paise):
    return None if paise is None else round(paise / 100, 2)


def jsonl(path):
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield json.loads(line)


# ---------------- writers ----------------
class SetWriter:
    """Streams one collection to csv/<name>.csv, json/<name>.json (array) and mongo/<name>.jsonl at once."""

    def __init__(self, base: Path, name: str, columns: list[str], id_field: str):
        self.columns, self.id_field, self.n = columns, id_field, 0
        for sub in ("csv", "json", "mongo"):
            (base / sub).mkdir(parents=True, exist_ok=True)
        self.paths = [base / "csv" / f"{name}.csv", base / "json" / f"{name}.json", base / "mongo" / f"{name}.jsonl"]
        self.fc = open(self.paths[0], "w", newline="", encoding="utf-8")
        self.cw = csv.DictWriter(self.fc, fieldnames=columns, extrasaction="ignore")
        self.cw.writeheader()
        self.fj = open(self.paths[1], "w", encoding="utf-8")
        self.fj.write("[\n")
        self.fm = open(self.paths[2], "w", encoding="utf-8")

    def write(self, rec: dict):
        row = {c: rec.get(c) for c in self.columns}
        self.cw.writerow({k: ("" if v is None else ("true" if v is True else "false" if v is False else
                                                    "|".join(map(str, v)) if isinstance(v, list) else v)) for k, v in row.items()})
        self.fj.write(("," if self.n else "") + json.dumps(row, ensure_ascii=False) + "\n")
        doc = {"_id": str(row[self.id_field]), **{k: ({"$date": v} if k in DATE_FIELDS and v else v) for k, v in row.items()}}
        self.fm.write(json.dumps(doc, ensure_ascii=False) + "\n")
        self.n += 1

    def close(self):
        self.fj.write("]\n")
        for f in (self.fc, self.fj, self.fm):
            f.close()
        return self.n


def sha_file(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        while chunk := f.read(1 << 20):
            h.update(chunk)
    return h.hexdigest()[:16]


# ---------------- offers ----------------
def offer_status(c, now):
    start, end = parse_time(c.get("startsAt")), parse_time(c.get("expiresAt"))
    if c.get("status") and c["status"] != "active":
        return c["status"]
    if end and end <= now:
        return "expired"
    if start and start > now:
        return "scheduled"
    return "active"


def offer_value_text(c):
    t = c["discountType"]
    cap = f" up to Rs {c['maxDiscountPaise'] // 100}" if c.get("maxDiscountPaise") else ""
    if t == "percentage":
        return f"{c['value']}% off{cap}"
    if t == "flat":
        return f"Rs {c['value'] // 100} off"
    if t == "free_delivery":
        return "free delivery"
    if t == "bogo":
        return "buy 1 get 1 (cheaper item free)"
    if t == "combo":
        return f"Rs {c['value'] // 100} off {c.get('minItems', 2)}+ items"
    if t == "cashback":
        return f"{c['value']}% cashback{cap} (credited later, not deducted)"
    return t


def offer_conditions(c):
    parts = []
    if c.get("minOrderPaise"):
        parts.append(f"min order Rs {c['minOrderPaise'] // 100}")
    if c.get("maxDiscountPaise") and c["discountType"] != "cashback":
        parts.append(f"max discount Rs {c['maxDiscountPaise'] // 100}")
    if c.get("minItems"):
        parts.append(f"at least {c['minItems']} items")
    if c.get("firstOrderOnly"):
        parts.append("first order only")
    if c.get("membershipRequired"):
        parts.append("membership required")
    if c.get("paymentMethod"):
        parts.append(f"pay by {c['paymentMethod']}")
    if c.get("eligibleRestaurantIds"):
        parts.append("this outlet only")
    if c.get("expiresAt"):
        parts.append(f"valid till {c['expiresAt'][:10]}")
    parts.append("one offer per order" if not c.get("stackable") else "can be combined")
    return "; ".join(parts)


def unconditional_discount(c, price_p, delivery_p):
    """Discount of an offer on ONE unit, only if it needs nothing from the user (no payment method, membership,
    first order) and does not need 2+ items. Mirrors couponDiscount() in backend/src/algorithms/bill.js."""
    if c.get("paymentMethod") or c.get("membershipRequired") or c.get("firstOrderOnly"):
        return 0
    if c.get("minOrderPaise") and price_p < c["minOrderPaise"]:
        return 0
    t = c["discountType"]
    d = {"percentage": price_p * c["value"] // 100, "flat": c["value"], "free_delivery": delivery_p}.get(t, 0)
    if c.get("maxDiscountPaise") is not None:
        d = min(d, c["maxDiscountPaise"])
    if t != "free_delivery":
        d = min(d, price_p)
    return max(0, d)


def estimated_bill(price_p, pack_p, rule, km, offers):
    """Final price for 1 unit at `km` km, by the bill formula. Returns (final_paise, best_code)."""
    delivery = None
    if rule.get("deliveryBasePaise") is not None:
        if rule.get("freeDeliveryAbovePaise") and price_p >= rule["freeDeliveryAbovePaise"]:
            delivery = 0
        else:
            delivery = round((rule["deliveryBasePaise"] + (rule.get("deliveryPerKmPaise") or 0) * max(0, km - 2)) / 100) * 100
    small = rule["smallOrderFeePaise"] if rule.get("smallOrderFeePaise") and rule.get("smallOrderThresholdPaise") and price_p < rule["smallOrderThresholdPaise"] else 0
    tax = round((price_p + pack_p) * rule["taxRatePct"] / 100)
    gross = price_p + pack_p + (delivery or 0) + (rule.get("platformFeePaise") or 0) + small + tax
    best, code = 0, None
    for c in offers:
        d = unconditional_discount(c, price_p, delivery or 0)
        if d > best:
            best, code = d, c["code"]
    return max(0, gross - best), code


# ---------------- main ----------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", default="medium", choices=["small", "medium", "large"])
    ap.add_argument("--nominal-km", type=float, default=3.0, help="distance used for the estimated final price")
    ap.add_argument("--now", help="ISO time used to decide which offers are active (default: now)")
    args = ap.parse_args()
    now = parse_time(args.now) if args.now else now_utc()
    gen = IND / "generated" / args.mode
    if not (gen / "menu_listings.jsonl").exists():
        sys.exit(f"missing {gen}/menu_listings.jsonl - run generate_listings.py --mode {args.mode} first")
    out = IND / "export" / args.mode
    t0 = datetime.now()

    dishes = {d["dishId"]: d for d in json.loads((IND / "dishes.json").read_text(encoding="utf-8"))}
    states = json.loads((IND / "geo" / "states.json").read_text(encoding="utf-8"))
    cities = json.loads((IND / "geo" / "cities.json").read_text(encoding="utf-8"))
    rules = {r["platformId"]: r for r in json.loads((ROOT / "datasets" / "simulated" / "charge_rules.json").read_text(encoding="utf-8"))}
    restaurants = {r["restaurantId"]: r for r in jsonl(gen / "restaurants.jsonl")}
    plist = {(p["restaurantId"], p["platformId"]): p for p in jsonl(gen / "platform_listings.jsonl")}
    coupons = json.loads((gen / "coupons.json").read_text(encoding="utf-8"))
    generated_at = json.loads((gen / "report.json").read_text(encoding="utf-8")).get("generatedAt")

    # ---- offers: split coupons vs payment offers; index the active ones by (platform, restaurant) ----
    by_scope = defaultdict(list)  # (platform, restaurantId|None) -> active non-payment offers
    pay_by_platform = defaultdict(list)
    w_coupon = SetWriter(out / "synthetic", "coupons", ["offer_id", "code", "platform", "offer_kind", "campaign", "discount_type", "value", "value_text",
                                                         "min_order", "max_discount", "min_items", "first_order_only", "membership_required",
                                                         "restaurant_ids", "stackable", "starts_at", "expires_at", "status", "conditions",
                                                         "description", "verification_status", "is_synthetic", "data_source"], "offer_id")
    w_pay = SetWriter(out / "synthetic", "payment_offers", ["offer_id", "code", "platform", "payment_method", "discount_type", "value", "value_text",
                                                             "is_cashback", "min_order", "max_discount", "stackable", "starts_at", "expires_at",
                                                             "status", "conditions", "description", "verification_status", "is_synthetic", "data_source"], "offer_id")
    offer_status_counts = Counter()
    for c in coupons:
        st = offer_status(c, now)
        offer_status_counts[st] += 1
        rec = {"offer_id": f"{c['platformId']}:{c['code']}", "code": c["code"], "platform": c["platformId"], "offer_kind": c.get("offerKind"),
               "campaign": c.get("campaign"), "discount_type": c["discountType"], "value": c["value"] if c["discountType"] != "flat" else rs(c["value"]),
               "value_text": offer_value_text(c), "min_order": rs(c.get("minOrderPaise")), "max_discount": rs(c.get("maxDiscountPaise")),
               "min_items": c.get("minItems"), "first_order_only": bool(c.get("firstOrderOnly")), "membership_required": bool(c.get("membershipRequired")),
               "restaurant_ids": c.get("eligibleRestaurantIds") or [], "stackable": bool(c.get("stackable")), "starts_at": c.get("startsAt"),
               "expires_at": c.get("expiresAt"), "status": st, "conditions": offer_conditions(c), "description": c.get("description"),
               "verification_status": "simulated", "is_synthetic": True, "data_source": c.get("source"),
               "payment_method": c.get("paymentMethod"), "is_cashback": c["discountType"] == "cashback"}
        if c.get("paymentMethod"):
            w_pay.write(rec)
            if st == "active":
                pay_by_platform[c["platformId"]].append(c)
        else:
            w_coupon.write(rec)
            if st == "active":
                for rid in (c.get("eligibleRestaurantIds") or [None]):
                    by_scope[(c["platformId"], rid)].append(c)

    # ---- delivery charges ----
    w_fee = SetWriter(out / "synthetic", "delivery_charges", ["rule_id", "platform", "city_scope", "delivery_fee_base", "delivery_fee_per_km",
                                                               "delivery_base_km", "free_delivery_above", "platform_fee", "small_order_fee",
                                                               "small_order_threshold", "tax_rate_pct", "prices_include_tax", "max_service_km",
                                                               "membership_name", "basis", "is_synthetic"], "rule_id")
    for p, r in sorted(rules.items()):
        w_fee.write({"rule_id": f"{p}:{r['city']}", "platform": p, "city_scope": "all cities" if r["city"] == "*" else r["city"],
                     "delivery_fee_base": rs(r["deliveryBasePaise"]), "delivery_fee_per_km": rs(r["deliveryPerKmPaise"]), "delivery_base_km": 2,
                     "free_delivery_above": rs(r.get("freeDeliveryAbovePaise")), "platform_fee": rs(r.get("platformFeePaise")),
                     "small_order_fee": rs(r.get("smallOrderFeePaise")), "small_order_threshold": rs(r.get("smallOrderThresholdPaise")),
                     "tax_rate_pct": r["taxRatePct"], "prices_include_tax": False, "max_service_km": r.get("maxServiceKm"),
                     "membership_name": r.get("membershipName"),
                     "basis": "simulated fee model (Toing: Rs 0 platform & packaging per its public claim; all other values simulated)",
                     "is_synthetic": True})

    # ---- restaurants & platform listings ----
    w_rest = SetWriter(out / "synthetic", "restaurants", ["restaurant_id", "restaurant_name", "outlet_name", "archetype", "cuisines", "categories",
                                                           "food_type", "state", "state_id", "city", "city_id", "city_tier", "district", "locality",
                                                           "locality_id", "pincode", "latitude", "longitude", "coordinate_basis", "price_level",
                                                           "opening_hours", "prep_minutes", "platforms", "verification_status", "is_synthetic", "data_source"], "restaurant_id")
    plats_by_r = defaultdict(list)
    for (rid, p) in plist:
        plats_by_r[rid].append(p)
    for r in restaurants.values():
        lng, lat = r["location"]["coordinates"]
        w_rest.write({"restaurant_id": r["restaurantId"], "restaurant_name": r["name"], "outlet_name": r["outletName"], "archetype": r["archetype"],
                      "cuisines": r["cuisines"], "categories": r["categories"], "food_type": "Veg" if r["foodType"] == "veg" else "Mixed",
                      "state": r["state"], "state_id": r["stateId"], "city": r["city"], "city_id": r["cityId"], "city_tier": r["cityTier"],
                      "district": r["district"], "locality": r["locality"], "locality_id": r["localityId"], "pincode": r["pinCode"],
                      "latitude": lat, "longitude": lng, "coordinate_basis": r["coordinateBasis"], "price_level": r["priceLevel"],
                      "opening_hours": r["openingHours"], "prep_minutes": r["prepMinutes"], "platforms": sorted(plats_by_r[r["restaurantId"]]),
                      "verification_status": "synthetic", "is_synthetic": True, "data_source": r["source"]})
    w_pl = SetWriter(out / "synthetic", "platform_listings", ["platform_listing_id", "restaurant_id", "platform", "listed_name", "rating", "rating_type",
                                                               "rating_basis", "total_reviews", "avg_prep_minutes", "platform_url", "last_updated",
                                                               "is_synthetic"], "platform_listing_id")
    for (rid, p), pl in plist.items():
        w_pl.write({"platform_listing_id": f"{rid}:{p}", "restaurant_id": rid, "platform": p, "listed_name": pl["externalName"], "rating": pl["rating"],
                    "rating_type": "restaurant", "rating_basis": pl["source"], "total_reviews": pl["totalReviews"], "avg_prep_minutes": pl["avgPrepMinutes"],
                    "platform_url": pl["orderUrl"], "last_updated": pl["collectedAt"], "is_synthetic": True})

    # ---- flat food listings ----
    w_food = SetWriter(out / "synthetic", "food_listings", FLAT_COLUMNS, "food_id")
    cov = {"platform": Counter(), "state": Counter(), "city": Counter(), "category": Counter(), "cuisine": Counter(), "food_type": Counter(),
           "rest_by_state": defaultdict(set), "rest_by_city": defaultdict(set), "rest_by_platform": defaultdict(set), "cities_by_state": defaultdict(set),
           "with_coupon": 0, "with_payment_offer": 0, "unavailable": 0}
    city_platform = defaultdict(set)
    for m in jsonl(gen / "menu_listings.jsonl"):
        r, d, p = restaurants[m["restaurantId"]], dishes[m["dishId"]], m["platformId"]
        pl, rule = plist[(r["restaurantId"], p)], rules[p]
        outlet_offers = by_scope.get((p, r["restaurantId"]), []) + by_scope.get((p, None), [])
        payments = pay_by_platform.get(p, [])
        price_p, pack_p = m["pricePaise"], m["packagingPaise"] or 0
        final_p, est_code = estimated_bill(price_p, pack_p, rule, args.nominal_km, outlet_offers)
        # the coupon shown on the row: the one used in the estimate, else the outlet's own offer, else a platform-wide one
        shown = next((c for c in outlet_offers if c["code"] == est_code), None) or next((c for c in outlet_offers if c.get("eligibleRestaurantIds")), None) \
            or (outlet_offers[0] if outlet_offers else None)
        pct = shown["value"] if shown and shown["discountType"] == "percentage" else None
        conds = []
        if shown:
            conds.append(f"{shown['code']}: {offer_conditions(shown)}")
        conds += [f"{c['code']}: {offer_conditions(c)}" for c in payments]
        eta = round(pl["avgPrepMinutes"] + args.nominal_km / 18 * 60 + 5)
        rec = {
            "food_id": m["recordId"], "food_name": m["externalName"], "restaurant_name": r["name"], "platform": p,
            "state": r["state"], "city": r["city"], "locality": r["locality"], "pincode": r["pinCode"],
            "price": rs(price_p), "original_price": rs(price_p), "discount_percentage": pct,
            "coupon_code": shown["code"] if shown else None, "coupon_discount": offer_value_text(shown) if shown else None,
            "payment_offer": "; ".join(f"{c['code']}: {offer_value_text(c)} via {c['paymentMethod']}" for c in payments) or None,
            "offer_conditions": " | ".join(conds) or None,
            "rating": pl["rating"], "rating_type": "restaurant", "food_type": FOOD_TYPE_FROM_DB.get(d["foodType"], "Unknown"),
            "source_url": None, "last_updated": m["collectedAt"],
            "dish_id": d["dishId"], "restaurant_id": r["restaurantId"], "category": d["category"], "cuisine": d["cuisine"],
            "portion_size": m.get("portionSize"), "available": m["available"],
            "packaging_charge": rs(pack_p), "delivery_fee_base": rs(rule["deliveryBasePaise"]), "delivery_fee_per_km": rs(rule["deliveryPerKmPaise"]),
            "free_delivery_above": rs(rule.get("freeDeliveryAbovePaise")), "platform_fee": rs(rule.get("platformFeePaise")),
            "small_order_fee": rs(rule.get("smallOrderFeePaise")), "small_order_threshold": rs(rule.get("smallOrderThresholdPaise")),
            "tax_rate_pct": rule["taxRatePct"], "prices_include_tax": False, "estimated_delivery_minutes": eta,
            "estimated_final_price": rs(final_p), "final_price_is_estimate": True,
            "final_price_basis": f"estimate: 1 unit, {args.nominal_km:g} km, simulated fees, 5% GST on food+packaging, best offer needing no "
                                 f"payment method/membership/first order; cashback excluded",
            "data_source": m["source"], "source_license": SYN_LICENSE, "is_synthetic": True, "verification_status": "synthetic",
        }
        w_food.write(rec)
        cov["platform"][p] += 1; cov["state"][r["state"]] += 1; cov["city"][(r["state"], r["city"])] += 1
        cov["category"][d["category"]] += 1; cov["cuisine"][d["cuisine"]] += 1; cov["food_type"][rec["food_type"]] += 1
        cov["rest_by_state"][r["state"]].add(r["restaurantId"]); cov["rest_by_city"][(r["state"], r["city"])].add(r["restaurantId"])
        cov["rest_by_platform"][p].add(r["restaurantId"]); cov["cities_by_state"][r["state"]].add(r["cityId"])
        cov["with_coupon"] += any(c.get("eligibleRestaurantIds") for c in outlet_offers); cov["with_payment_offer"] += bool(payments); cov["unavailable"] += not m["available"]
        city_platform[r["cityId"]].add(p)

    # ---- platform availability per city (all 6,576 GeoNames cities x 5 platforms) ----
    w_av = SetWriter(out / "synthetic", "platform_availability", ["availability_id", "city_id", "city", "state", "city_tier", "platform", "status", "basis"], "availability_id")
    av = Counter()
    for c in cities:
        listed = city_platform.get(c["cityId"])
        for p in PLATFORMS:
            st = "no_data" if listed is None else ("available" if p in listed else "unavailable")
            av[st] += 1
            w_av.write({"availability_id": f"{c['cityId']}:{p}", "city_id": c["cityId"], "city": c["name"], "state": c["state"], "city_tier": c["tier"],
                        "platform": p, "status": st,
                        "basis": "no outlets in this dataset - platform presence unknown" if st == "no_data" else
                                 "simulated presence (generator tier assumption) - not real platform coverage"})

    # ---- reference: dish master ----
    w_dish = SetWriter(out / "reference", "food_items", ["dish_id", "food_name", "aliases", "cuisine", "category", "section", "food_type", "is_vegan",
                                                          "is_jain", "main_protein", "spice_level", "serving_sizes", "is_combo", "ingredients", "allergens",
                                                          "regional_states", "restricted_to_states", "reference_price_min", "reference_price_max",
                                                          "nutrition_basis", "origin", "source_license"], "dish_id")
    for d in dishes.values():
        lo, hi = d.get("referencePriceRange") or (None, None)
        w_dish.write({"dish_id": d["dishId"], "food_name": d["canonicalName"], "aliases": [a["text"] for a in d.get("aliases") or []], "cuisine": d["cuisine"],
                      "category": d["category"], "section": d.get("section"), "food_type": FOOD_TYPE_FROM_DB.get(d["foodType"], "Unknown"),
                      "is_vegan": d.get("isVegan"), "is_jain": d.get("isJain"), "main_protein": d.get("mainProtein"), "spice_level": d.get("spiceLevel"),
                      "serving_sizes": d.get("servingSizes"), "is_combo": d.get("isCombo"), "ingredients": d.get("ingredients"), "allergens": d.get("allergens"),
                      "regional_states": d.get("regionalStates"), "restricted_to_states": d.get("restrictedToStates"),
                      "reference_price_min": lo, "reference_price_max": hi, "nutrition_basis": (d.get("nutrition") or {}).get("basis"),
                      "origin": d.get("origin"), "source_license": EDITORIAL_LICENSE})

    # ---- verified: geography + the (empty) verified listing set ----
    w_st = SetWriter(out / "verified", "locations_states", ["state_id", "state", "kind", "districts", "cities", "localities", "source_license"], "state_id")
    for s in states:
        w_st.write({"state_id": s["stateId"], "state": s["name"], "kind": s["kind"], "districts": s.get("districts"), "cities": s.get("cities"),
                    "localities": s.get("localities"), "source_license": GEONAMES_LICENSE})
    w_ct = SetWriter(out / "verified", "locations_cities", ["city_id", "city", "state", "state_id", "district", "tier", "population", "latitude", "longitude",
                                                             "radius_km", "alternate_names", "source_license"], "city_id")
    for c in cities:
        w_ct.write({"city_id": c["cityId"], "city": c["name"], "state": c["state"], "state_id": c["stateId"], "district": c["district"], "tier": c["tier"],
                    "population": c.get("population"), "latitude": c["lat"], "longitude": c["lng"], "radius_km": c["radiusKm"],
                    "alternate_names": c.get("alternateNames") or [], "source_license": GEONAMES_LICENSE})
    w_loc = SetWriter(out / "verified", "locations", ["location_id", "locality", "pincode", "city", "city_id", "district", "state", "state_id",
                                                       "latitude", "longitude", "coordinate_quality", "source_license"], "location_id")
    with gzip.open(IND / "geo" / "localities.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            l = json.loads(line)
            w_loc.write({"location_id": l["localityId"], "locality": l["locality"], "pincode": l["pinCode"], "city": l["city"], "city_id": l.get("cityId"),
                         "district": l["district"], "state": l["state"], "state_id": l["stateId"], "latitude": l["lat"], "longitude": l["lng"],
                         "coordinate_quality": l["coordinateQuality"], "source_license": GEONAMES_LICENSE})
    w_ver = SetWriter(out / "verified", "listings", FLAT_COLUMNS, "food_id")  # header only until a verified feed exists

    writers = {"verified": [w_st, w_ct, w_loc, w_ver], "reference": [w_dish],
               "synthetic": [w_food, w_rest, w_pl, w_coupon, w_pay, w_fee, w_av]}
    manifest = {"mode": args.mode, "exportedAt": now_utc().isoformat(), "offersEvaluatedAt": now.isoformat(), "generatedAt": generated_at,
                "nominalKm": args.nominal_km, "sets": {}}
    for set_name, ws in writers.items():
        for w in ws:
            n = w.close()
            manifest["sets"].setdefault(set_name, {})[w.paths[0].stem] = {"records": n, "files": {p.parent.name: {"path": str(p.relative_to(ROOT)).replace("\\", "/"),
                                                                                                                  "bytes": p.stat().st_size, "sha256_16": sha_file(p)} for p in w.paths}}

    # ---- coverage report ----
    top = lambda counter, n=None: [[k if not isinstance(k, tuple) else " / ".join(reversed(k)), v] for k, v in counter.most_common(n)]
    report = {
        "mode": args.mode, "offersEvaluatedAt": now.isoformat(),
        "totals": {"food_listings": w_food.n, "verified_listings": w_ver.n, "restaurants": w_rest.n, "platform_listings": w_pl.n,
                   "food_items": w_dish.n, "coupons": w_coupon.n,
                   "payment_offers": w_pay.n, "states_with_listings": len(cov["state"]), "cities_with_listings": len(cov["city"]),
                   "states_in_geography": len(states), "cities_in_geography": len(cities), "localities_in_geography": w_loc.n,
                   "listings_with_coupon": cov["with_coupon"], "listings_with_payment_offer": cov["with_payment_offer"],
                   "listings_unavailable": cov["unavailable"]},
        "offers_by_status": dict(offer_status_counts),
        "platform_availability": dict(av),
        "by_platform": {p: {"listings": cov["platform"][p], "restaurants": len(cov["rest_by_platform"][p])} for p in PLATFORMS},
        "by_state": {s: {"listings": n, "restaurants": len(cov["rest_by_state"][s]), "cities": len(cov["cities_by_state"][s])} for s, n in sorted(cov["state"].items())},
        "by_city_top50": top(cov["city"], 50),
        "by_city_all": {f"{c} / {s}": {"listings": n, "restaurants": len(cov["rest_by_city"][(s, c)])} for (s, c), n in sorted(cov["city"].items())},
        "by_category": dict(cov["category"].most_common()), "by_cuisine_top30": dict(cov["cuisine"].most_common(30)),
        "by_food_type": dict(cov["food_type"]),
        "seconds": round((datetime.now() - t0).total_seconds(), 1),
    }
    (out / "coverage_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    write_markdown(report, manifest)
    print(json.dumps({"out": str(out), **report["totals"], "offers_by_status": report["offers_by_status"], "seconds": report["seconds"]}, indent=1))


def write_markdown(rep, man):
    t = rep["totals"]
    fmt = lambda n: f"{n:,}"
    L = ["# MealScout dataset coverage report", "",
         f"_Generated by `scripts/dataset/export_dataset.py --mode {rep['mode']}` · offers evaluated at {rep['offersEvaluatedAt'][:16].replace('T', ' ')} UTC_", "",
         "> **Read this first.** Every restaurant, price, rating, fee, delivery time, platform presence and offer counted below is",
         "> **synthetic demo data** produced by `generate_listings.py`. None of it is real platform data and it is not real-time.",
         "> The **verified** set currently holds only the GeoNames geography (CC BY 4.0); it has **0 verified food listings**,",
         "> because no platform offers licence-cleared price data (see DATASET_SOURCES.md).", "",
         "## Totals", "", "| Item | Count |", "|---|---|"]
    for k, label in [("food_listings", "Synthetic food listings (food × outlet × platform)"), ("verified_listings", "Verified food listings (verified/listings)"),
                     ("restaurants", "Synthetic restaurants (outlets)"), ("platform_listings", "Outlet × platform listings"),
                     ("food_items", "Food items in the dish master (editorial)"), ("coupons", "Simulated coupons / restaurant offers"),
                     ("payment_offers", "Simulated payment offers (UPI, card, wallet cashback)"), ("states_with_listings", "States/UTs with listings"),
                     ("cities_with_listings", "Cities with listings"), ("states_in_geography", "States/UTs in the geography"),
                     ("cities_in_geography", "Cities/towns in the geography"), ("localities_in_geography", "Localities (PIN-coded) in the geography"),
                     ("listings_with_coupon", "Listings whose outlet has its own active offer"), ("listings_with_payment_offer", "Listings with an active payment offer (platform-wide, conditional)"),
                     ("listings_unavailable", "Listings marked unavailable")]:
        L.append(f"| {label} | {fmt(t[k])} |")
    L += ["", "Offer status at the evaluation time: " + ", ".join(f"{k} {v:,}" for k, v in sorted(rep["offers_by_status"].items())) +
          ". Only `active` offers appear on listing rows. Platform-wide offers (membership free delivery, UPI / card / wallet) are conditional and appear on every row of that platform with their conditions.", "",
          "## Platform-wise", "", "| Platform | Listings | Restaurants |", "|---|---|---|"]
    for p, v in rep["by_platform"].items():
        L.append(f"| {PLATFORMS[p]['name']} | {fmt(v['listings'])} | {fmt(v['restaurants'])} |")
    a = rep["platform_availability"]
    L += ["", f"Platform availability rows (6,576 cities × 5 platforms): available {a.get('available', 0):,}, unavailable {a.get('unavailable', 0):,}, "
              f"no data {a.get('no_data', 0):,}. `available`/`unavailable` is the generator's simulated assumption by city tier; `no_data` means the "
              "dataset has no outlets there, so the app shows a coverage notice instead of listings from another city.", "",
          "## State-wise", "", "| State / UT | Listings | Restaurants | Cities |", "|---|---|---|---|"]
    for s, v in rep["by_state"].items():
        L.append(f"| {s} | {fmt(v['listings'])} | {fmt(v['restaurants'])} | {v['cities']} |")
    L += ["", "## Top 50 cities", "", "| City / State | Listings |", "|---|---|"]
    for c, n in rep["by_city_top50"]:
        L.append(f"| {c} | {fmt(n)} |")
    L += ["", f"All {t['cities_with_listings']} cities are in `coverage_report.json` → `by_city_all`.", "",
          "## Food category distribution", "", "| Category | Listings |", "|---|---|"]
    for c, n in rep["by_category"].items():
        L.append(f"| {c} | {fmt(n)} |")
    L += ["", "## Food type", "", "| Type | Listings |", "|---|---|"]
    for c, n in rep["by_food_type"].items():
        L.append(f"| {c} | {fmt(n)} |")
    L += ["", "## Files", "", "| Set | Collection | Records |", "|---|---|---|"]
    for set_name, cols in man["sets"].items():
        for name, v in cols.items():
            L.append(f"| {set_name} | {name} | {fmt(v['records'])} |")
    L += ["", f"Each collection is written as `csv/`, `json/` and `mongo/` under `datasets/india/export/{rep['mode']}/<set>/`. "
              "Those files are regenerated, not committed (see .gitignore)."]
    (ROOT / "DATASET_COVERAGE_REPORT.md").write_text("\n".join(L) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
