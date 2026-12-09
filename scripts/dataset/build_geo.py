"""Build MealScout's India geography (State -> District -> City/Town -> Locality -> PIN) from GeoNames.

Sources (CC BY 4.0, https://www.geonames.org, attribution required; see DATASET_SOURCES.md):
  datasets/raw/geonames/IN_postal.zip         GeoNames postal codes for India (post offices, PIN, district, state, lat/lng, accuracy)
  datasets/raw/geonames/IN_gazetteer.zip      GeoNames gazetteer for India (populated places with population)
  datasets/raw/geonames/admin1CodesASCII.txt  state / UT names (current: includes Ladakh, DNH & DD)
Fetch them with:  python scripts/dataset/fetch_sources.py

Nothing is invented: every coordinate and PIN comes from GeoNames. Coordinates GeoNames itself marks as
estimated (accuracy 1 = averaged from neighbouring PINs) are flagged coordinateQuality='estimated'.
Cities/towns are GeoNames populated places (PPL*, population >= MIN_TOWN_POP, or administrative seats);
a locality is attached to the nearest such town within a tier-dependent radius in the same state, otherwise
to its sub-district (tehsil/taluk) name, flagged cityKind='subdistrict'.

Output (datasets/india/geo/): states.json, districts.json, cities.json, localities.jsonl.gz, geo_report.json
Usage: python scripts/dataset/build_geo.py   (deterministic; about 20 s)
"""
from __future__ import annotations

import gzip
import json
import math
import re
import sys
import time
import unicodedata
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "datasets" / "raw" / "geonames"
OUT = ROOT / "datasets" / "india" / "geo"
SOURCE_POSTAL = "GeoNames postal codes (CC BY 4.0)"
SOURCE_GAZ = "GeoNames gazetteer (CC BY 4.0)"
MIN_TOWN_POP = 5000

# ISO 3166-2:IN codes (2023 revision) keyed by GeoNames admin1 code.
STATES = {
    "01": ("AN", "Andaman and Nicobar Islands", "ut"), "02": ("AP", "Andhra Pradesh", "state"), "03": ("AS", "Assam", "state"),
    "05": ("CH", "Chandigarh", "ut"), "07": ("DL", "Delhi", "ut"), "09": ("GJ", "Gujarat", "state"), "10": ("HR", "Haryana", "state"),
    "11": ("HP", "Himachal Pradesh", "state"), "12": ("JK", "Jammu and Kashmir", "ut"), "13": ("KL", "Kerala", "state"),
    "14": ("LD", "Lakshadweep", "ut"), "16": ("MH", "Maharashtra", "state"), "17": ("MN", "Manipur", "state"), "18": ("ML", "Meghalaya", "state"),
    "19": ("KA", "Karnataka", "state"), "20": ("NL", "Nagaland", "state"), "21": ("OD", "Odisha", "state"), "22": ("PY", "Puducherry", "ut"),
    "23": ("PB", "Punjab", "state"), "24": ("RJ", "Rajasthan", "state"), "25": ("TN", "Tamil Nadu", "state"), "26": ("TR", "Tripura", "state"),
    "28": ("WB", "West Bengal", "state"), "29": ("SK", "Sikkim", "state"), "30": ("AR", "Arunachal Pradesh", "state"), "31": ("MZ", "Mizoram", "state"),
    "33": ("GA", "Goa", "state"), "34": ("BR", "Bihar", "state"), "35": ("MP", "Madhya Pradesh", "state"), "36": ("UP", "Uttar Pradesh", "state"),
    "37": ("CG", "Chhattisgarh", "state"), "38": ("JH", "Jharkhand", "state"), "39": ("UK", "Uttarakhand", "state"), "40": ("TG", "Telangana", "state"),
    "41": ("LA", "Ladakh", "ut"), "52": ("DH", "Dadra and Nagar Haveli and Daman and Diu", "ut"),
}
BY_NAME = {name: (sid, name, kind) for sid, name, kind in STATES.values()}
# Postal-file state names that differ from the current names.
POSTAL_STATE = {
    "Andaman & Nicobar Islands": "Andaman and Nicobar Islands", "Jammu & Kashmir": "Jammu and Kashmir", "Pondicherry": "Puducherry",
}
LADAKH_DISTRICTS = {"leh", "kargil", "leh ladakh"}
OFFICE_SUFFIX = re.compile(r"\s*\b(g\.?\s?p\.?\s?o\.?|h\.?\s?o\.?|s\.?\s?o\.?|b\.?\s?o\.?|e\.?\s?d\.?\s?s\.?\s?o\.?)\s*$", re.I)
# Tier thresholds (MealScout-defined, GeoNames population; NOT an official classification).
TIERS = [(4_000_000, "metro", 30), (1_000_000, "tier1", 20), (100_000, "tier2", 11), (20_000, "tier3", 6), (0, "town", 4)]


def slug(s: str) -> str:
    t = unicodedata.normalize("NFKD", s.lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def clean_place(name: str) -> str:
    n = OFFICE_SUFFIX.sub("", name.strip()).strip(" .,-")
    return re.sub(r"\s+", " ", n) or name.strip()


def tier_of(pop: int):
    for th, tier, radius in TIERS:
        if pop >= th:
            return tier, radius
    return "town", 4


def hav(lat1, lon1, lat2, lon2):
    r = math.pi / 180
    a = math.sin((lat2 - lat1) * r / 2) ** 2 + math.cos(lat1 * r) * math.cos(lat2 * r) * math.sin((lon2 - lon1) * r / 2) ** 2
    return 12742 * math.asin(math.sqrt(a))


def state_for_postal(state_name: str, district: str):
    name = POSTAL_STATE.get(state_name, state_name)
    if name == "Jammu and Kashmir" and district.strip().lower() in LADAKH_DISTRICTS:
        name = "Ladakh"
    return BY_NAME.get(name)


def main() -> None:
    t0 = time.time()
    for f in ("IN_postal.zip", "IN_gazetteer.zip"):
        if not (RAW / f).exists():
            sys.exit(f"Missing {RAW / f}. Run: python scripts/dataset/fetch_sources.py")
    OUT.mkdir(parents=True, exist_ok=True)

    # ---------- postal localities ----------
    postal = [l.split("\t") for l in zipfile.ZipFile(RAW / "IN_postal.zip").read("IN.txt").decode("utf-8").splitlines()]
    report = Counter()
    districts = {}
    raw_locs = []
    for r in postal:
        st = state_for_postal(r[3], r[5])
        if not st:
            report["skipped_unknown_state"] += 1
            continue
        sid, sname, _ = st
        dname = r[5].strip() or "Unknown district"
        did = f"{sid}-{slug(dname)}"
        districts.setdefault(did, {"districtId": did, "name": dname, "stateId": sid, "state": sname})
        try:
            lat, lng = float(r[9]), float(r[10])
        except ValueError:
            report["skipped_no_coordinates"] += 1
            continue
        if not (6 <= lat <= 37.5 and 68 <= lng <= 97.5):
            report["skipped_outside_india_bbox"] += 1
            continue
        raw_locs.append({
            "pinCode": r[1], "officeName": r[2].strip(), "locality": clean_place(r[2]), "subdistrict": None if (r[7] or "").strip().upper() in ("", "NA", "N/A") else r[7].strip(),
            "stateId": sid, "state": sname, "districtId": did, "district": dname, "lat": lat, "lng": lng,
            "coordinateQuality": "estimated" if r[11] == "1" else "matched",
        })

    # ---------- cities / towns ----------
    gaz = zipfile.ZipFile(RAW / "IN_gazetteer.zip").read("IN.txt").decode("utf-8").splitlines()
    cities = []
    gidx = defaultdict(list)  # (stateId, slug(name)) -> [(lat, lng)], used to re-geocode post offices
    for line in gaz:
        g = line.split("\t")
        if g[6] != "P" or g[7] in ("PPLQ", "PPLH", "PPLW", "PPLCH"):
            continue
        st0 = STATES.get(g[10])
        if st0:
            for nm in {g[1], g[2]}:
                gidx[(st0[0], slug(nm))].append((float(g[4]), float(g[5])))
        pop = int(g[14] or 0)
        if g[7] == "PPLX" and pop < 100_000:  # city sections are localities, unless a large urban unit (e.g. Navi Mumbai)
            continue
        seat = g[7] in ("PPLC", "PPLA", "PPLA2")
        if pop < MIN_TOWN_POP and not seat:
            continue
        st = STATES.get(g[10])
        if not st:
            report["city_skipped_unknown_state"] += 1
            continue
        tier, radius = tier_of(pop)
        alts = [a for a in (g[3] or "").split(",") if a and len(a) <= 40]
        cities.append({
            "cityId": f"C{g[0]}", "geonameId": int(g[0]), "name": g[2] or g[1], "nameWithDiacritics": g[1] if g[1] != g[2] else None, "stateId": st[0], "state": st[1],
            "lat": float(g[4]), "lng": float(g[5]), "population": pop or None, "tier": tier, "radiusKm": radius,
            "featureCode": g[7], "isAdminSeat": seat, "alternateNames": alts[:25],
        })
    # nearest-district for each city via the postal localities of the same state (grid search)
    grid = defaultdict(list)
    for i, l in enumerate(raw_locs):
        grid[(l["stateId"], int(l["lat"] * 4), int(l["lng"] * 4))].append(i)

    def near_locs(sid, lat, lng, ring=2):
        cy, cx = int(lat * 4), int(lng * 4)
        for dy in range(-ring, ring + 1):
            for dx in range(-ring, ring + 1):
                yield from grid.get((sid, cy + dy, cx + dx), [])

    for c in cities:
        best = min(((hav(c["lat"], c["lng"], raw_locs[i]["lat"], raw_locs[i]["lng"]), i) for i in near_locs(c["stateId"], c["lat"], c["lng"])), default=None)
        if best:
            l = raw_locs[best[1]]
            c["districtId"], c["district"] = l["districtId"], l["district"]
        else:
            c["districtId"], c["district"] = None, None
            report["city_without_district"] += 1
    # de-duplicate same-name towns within 3 km in the same state (GeoNames sometimes lists a town twice)
    cities.sort(key=lambda c: -(c["population"] or 0))
    kept = []
    seen = defaultdict(list)
    for c in cities:
        key = (c["stateId"], slug(c["name"]))
        if any(hav(c["lat"], c["lng"], o["lat"], o["lng"]) < 3 for o in seen[key]):
            report["city_duplicates_removed"] += 1
            continue
        seen[key].append(c)
        kept.append(c)
    cities = kept

    # ---------- re-geocode post offices whose name uniquely matches a gazetteer place nearby ----------
    # GeoNames postal coordinates are often PIN-level estimates (sometimes 20-50 km off). If exactly ONE populated
    # place with the same name lies within 60 km in the same state, its gazetteer coordinate is used instead
    # (the postal coordinate is kept in postalLat/postalLng).
    node_rx = re.compile(r"[\s-]*(node|sec(tor)?)[\s-]*[\w-]*$", re.I)
    for l in raw_locs:
        cands = gidx.get((l["stateId"], slug(node_rx.sub("", l["locality"]))))
        if not cands:
            continue
        la, ln = l["lat"], l["lng"]
        near = {(round(a, 3), round(b, 3)) for a, b in cands if abs(a - la) < 0.55 and abs(b - ln) < 0.65 and hav(la, ln, a, b) <= 60}
        if len(near) != 1:
            report["regeocode_skipped_ambiguous"] += 1 if near else 0
            continue
        a, b = next(iter(near))
        if hav(l["lat"], l["lng"], a, b) > 1:
            l["postalLat"], l["postalLng"] = l["lat"], l["lng"]
            l["lat"], l["lng"], l["coordinateQuality"] = a, b, "gazetteer-name-match"
            report["regeocoded_from_gazetteer"] += 1

    # ---------- attach localities to towns ----------
    cgrid = defaultdict(list)
    for i, c in enumerate(cities):
        cgrid[(c["stateId"], int(c["lat"] * 4), int(c["lng"] * 4))].append(i)
    localities = []
    seen_loc = set()
    by_district_name = {}
    for c in cities:  # largest first (cities are sorted by population)
        by_district_name.setdefault((c["districtId"], slug(c["name"])), c)
    for l in raw_locs:
        cy, cx = int(l["lat"] * 4), int(l["lng"] * 4)
        best = None
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                for i in cgrid.get((l["stateId"], cy + dy, cx + dx), []):
                    c = cities[i]
                    d = hav(l["lat"], l["lng"], c["lat"], c["lng"])
                    # relative distance: a big city's radius wins over a small neighbouring town's
                    if d <= c["radiusKm"] and (best is None or d / c["radiusKm"] < best[0]):
                        best = (d / c["radiusKm"], c)
        if not best and l["subdistrict"]:
            # postal coordinate may be a poor estimate: fall back to the sub-district name ("Pune City" -> Pune)
            sub = slug(re.sub(r"\b(city|town|urban|corporation|m\.?\s?corp\.?)\b", "", l["subdistrict"], flags=re.I))
            c = by_district_name.get((l["districtId"], sub))
            if c:
                best = (None, c)
                report["town_from_subdistrict_name"] += 1
        if best:
            c = best[1]
            city, city_id, kind = c["name"], c["cityId"], "town"
        else:
            city, city_id, kind = l["subdistrict"] or l["district"], None, "subdistrict" if l["subdistrict"] else "district"
        key = (slug(l["locality"]), slug(city), l["pinCode"])
        if key in seen_loc:
            report["locality_duplicates_removed"] += 1
            continue
        seen_loc.add(key)
        localities.append({
            "localityId": f"IN-{l['pinCode']}-{slug(l['locality'])[:40]}", "locality": l["locality"], "officeName": l["officeName"],
            "city": city, "cityId": city_id, "cityKind": kind, "subdistrict": l["subdistrict"], "district": l["district"], "districtId": l["districtId"],
            "state": l["state"], "stateId": l["stateId"], "pinCode": l["pinCode"], "lat": l["lat"], "lng": l["lng"],
            "coordinateQuality": l["coordinateQuality"], "postalLat": l.get("postalLat"), "postalLng": l.get("postalLng"),
            "source": SOURCE_POSTAL if l["coordinateQuality"] != "gazetteer-name-match" else f"{SOURCE_POSTAL}; coordinates: {SOURCE_GAZ}",
            "dataType": "licensed",
        })
    # unique localityId
    ids = Counter(x["localityId"] for x in localities)
    dup = Counter()
    for x in localities:
        if ids[x["localityId"]] > 1:
            dup[x["localityId"]] += 1
            x["localityId"] += f"-{dup[x['localityId']]}"

    # ---------- states with counts ----------
    by_state = Counter(x["stateId"] for x in localities)
    city_count = Counter(c["stateId"] for c in cities)
    dist_count = Counter(d["stateId"] for d in districts.values())
    states = [{"stateId": sid, "name": name, "kind": kind, "geonamesAdmin1": code, "localities": by_state[sid], "cities": city_count[sid], "districts": dist_count[sid]}
              for code, (sid, name, kind) in sorted(STATES.items(), key=lambda kv: kv[1][1])]
    for c in cities:
        c["localities"] = 0
    cidx = {c["cityId"]: c for c in cities}
    for x in localities:
        if x["cityId"]:
            cidx[x["cityId"]]["localities"] += 1

    (OUT / "states.json").write_text(json.dumps(states, ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT / "districts.json").write_text(json.dumps(sorted(districts.values(), key=lambda d: (d["stateId"], d["name"])), ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT / "cities.json").write_text(json.dumps(cities, ensure_ascii=False), encoding="utf-8")
    with gzip.open(OUT / "localities.jsonl.gz", "wt", encoding="utf-8") as fh:
        for x in localities:
            fh.write(json.dumps(x, ensure_ascii=False) + "\n")
    rep = {
        "builtAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "sources": [SOURCE_POSTAL, SOURCE_GAZ],
        "states": len(states), "statesWithLocalities": sum(1 for s in states if s["localities"]), "districts": len(districts),
        "cities": len(cities), "citiesByTier": Counter(c["tier"] for c in cities), "localities": len(localities),
        "distinctPins": len({x["pinCode"] for x in localities}), "localitiesByCityKind": Counter(x["cityKind"] for x in localities),
        "coordinateQuality": Counter(x["coordinateQuality"] for x in localities), "postalRowsRead": len(postal), **report,
        "seconds": round(time.time() - t0, 1),
    }
    (OUT / "geo_report.json").write_text(json.dumps(rep, indent=1), encoding="utf-8")
    print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    main()
