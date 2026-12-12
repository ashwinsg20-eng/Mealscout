"""Shared column spec, standardisation and validation rules for MealScout flat food-listing records.

Used by export_dataset.py (writes records), validate_dataset.py (checks exported files) and import_feed.py
(cleans a verified / licensed feed before it reaches MongoDB), so every path applies the same rules.
Python stdlib only.
"""
from __future__ import annotations

import gzip
import json
import re
import unicodedata
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
IND = ROOT / "datasets" / "india"
GEO = IND / "geo"

# The five platforms integrated in backend/src/integrations (no others exist in the codebase).
PLATFORMS = {
    "swiggy": {"name": "Swiggy", "url": "https://www.swiggy.com"},
    "zomato": {"name": "Zomato", "url": "https://www.zomato.com"},
    "eatclub": {"name": "EatClub", "url": "https://www.eatclub.in"},
    "eatsure": {"name": "EatSure", "url": "https://www.eatsure.com"},
    "toing": {"name": "Toing", "url": "https://www.toing.in"},
}
PLATFORM_ALIASES = {"swiggy": "swiggy", "zomato": "zomato", "eatclub": "eatclub", "eat club": "eatclub", "box8": "eatclub",
                    "eatsure": "eatsure", "eat sure": "eatsure", "toing": "toing"}

# ---- the flat listing record (one row = one food item, at one outlet, on one platform) ----
# The first 20 columns are the ones in the dataset brief; the rest carry fees, ETA and provenance.
CORE_COLUMNS = [
    "food_id", "food_name", "restaurant_name", "platform", "state", "city", "locality", "pincode",
    "price", "original_price", "discount_percentage", "coupon_code", "coupon_discount", "payment_offer",
    "offer_conditions", "rating", "rating_type", "food_type", "source_url", "last_updated",
]
EXTRA_COLUMNS = [
    "dish_id", "restaurant_id", "category", "cuisine", "portion_size", "available",
    "packaging_charge", "delivery_fee_base", "delivery_fee_per_km", "free_delivery_above", "platform_fee",
    "small_order_fee", "small_order_threshold", "tax_rate_pct", "prices_include_tax", "estimated_delivery_minutes",
    "estimated_final_price", "final_price_is_estimate", "final_price_basis",
    "data_source", "source_license", "is_synthetic", "verification_status",
]
FLAT_COLUMNS = CORE_COLUMNS + EXTRA_COLUMNS
# Columns a verified feed row must carry (everything else may be empty -> null).
FEED_REQUIRED = ["food_name", "restaurant_name", "platform", "city", "price", "source_url", "last_updated"]
FOOD_TYPES = {"Veg", "Non-Veg", "Egg", "Unknown"}
FOOD_TYPE_FROM_DB = {"veg": "Veg", "non-veg": "Non-Veg", "egg": "Egg"}
FOOD_TYPE_TO_DB = {"Veg": "veg", "Non-Veg": "non-veg", "Egg": "egg", "Unknown": None}
RATING_TYPES = {"food", "restaurant"}
NONVEG_RX = re.compile(r"\b(chicken|mutton|fish|prawns?|keema|lamb|beef|pork|crab|egg|omelette|seekh|tangdi|kheema)\b", re.I)
VEG_MARKER_RX = re.compile(r"\b(veg|vegetable|soya|soy|paneer|mushroom|jackfruit|kathal|mock)\b", re.I)
STYLE_WORDS = {"seekh", "tangdi", "keema", "kheema"}  # cooking styles that also exist in veg versions (veg seekh, soya keema)


def name_suggests_nonveg(name) -> bool:
    words = {m.group(1).lower() for m in NONVEG_RX.finditer(str(name or ""))}
    if not words:
        return False
    if VEG_MARKER_RX.search(str(name)) and words <= STYLE_WORDS:
        return False
    return True


PIN_RX = re.compile(r"^[1-9][0-9]{5}$")
STATE_ALIASES = {
    "orissa": "Odisha", "pondicherry": "Puducherry", "uttaranchal": "Uttarakhand", "delhi": "Delhi",
    "nct of delhi": "Delhi", "new delhi": "Delhi", "j&k": "Jammu and Kashmir", "jammu & kashmir": "Jammu and Kashmir",
    "andaman & nicobar islands": "Andaman and Nicobar Islands", "telengana": "Telangana",
    "dadra and nagar haveli": "Dadra and Nagar Haveli and Daman and Diu", "daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
}


def now_utc() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def clean_text(s) -> str | None:
    """Trim, collapse whitespace, NFC-normalise. Empty -> None (never invent a value)."""
    if s is None:
        return None
    t = unicodedata.normalize("NFC", str(s)).strip()
    t = re.sub(r"\s+", " ", t)
    return t or None


def title_name(s) -> str | None:
    """Standardise a restaurant / food display name: collapse spaces, title-case only if it is all one case."""
    t = clean_text(s)
    if not t:
        return None
    if t.isupper() or t.islower():
        t = " ".join(w if w.isdigit() else w[:1].upper() + w[1:].lower() for w in t.split(" "))
    return t


def norm_key(s) -> str:
    """Lower-case ASCII key for de-duplication and matching (mirrors ai-service normalise())."""
    t = unicodedata.normalize("NFKD", str(s or "").lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r"[^a-z0-9]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def to_float(v) -> float | None:
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    try:
        return float(str(v).replace(",", "").replace("₹", "").replace("Rs.", "").replace("Rs", "").strip())
    except ValueError:
        return float("nan")


def to_bool(v) -> bool | None:
    if v is None or (isinstance(v, str) and not v.strip()):
        return None
    return str(v).strip().lower() in ("1", "true", "yes", "y")


def parse_time(v) -> datetime | None:
    if not v:
        return None
    s = str(v).strip().replace("Z", "+00:00")
    for fmt in (None, "%Y-%m-%d %H:%M:%S", "%Y-%m-%d", "%d-%m-%Y %H:%M", "%d/%m/%Y %H:%M", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            d = datetime.fromisoformat(s) if fmt is None else datetime.strptime(s, fmt)
            return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def platform_id(v) -> str | None:
    return PLATFORM_ALIASES.get(norm_key(v)) if v else None


# ---------------- geography lookups (GeoNames, CC BY 4.0) ----------------
@lru_cache(maxsize=1)
def geo_index():
    states = json.loads((GEO / "states.json").read_text(encoding="utf-8"))
    cities = json.loads((GEO / "cities.json").read_text(encoding="utf-8"))
    state_by_key = {norm_key(s["name"]): s for s in states}
    for alias, canon in STATE_ALIASES.items():
        s = state_by_key.get(norm_key(canon))
        if s:
            state_by_key.setdefault(norm_key(alias), s)
    city_by_key = {}  # (stateId, key) -> city ; key -> [cities]
    city_any = {}
    for c in sorted(cities, key=lambda c: -(c.get("population") or 0)):
        for n in [c["name"], *(c.get("alternateNames") or [])]:
            k = norm_key(n)
            if not k:
                continue
            city_by_key.setdefault((c["stateId"], k), c)
            city_any.setdefault(k, []).append(c)
    pins = {}
    with gzip.open(GEO / "localities.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            loc = json.loads(line)
            pins.setdefault(loc["pinCode"], set()).add(loc["stateId"])
    return {"states": states, "state_by_key": state_by_key, "city_by_key": city_by_key, "city_any": city_any, "pins": pins}


def standard_state(name) -> dict | None:
    return geo_index()["state_by_key"].get(norm_key(name)) if name else None


def standard_city(name, state_id: str | None = None) -> dict | None:
    if not name:
        return None
    g, k = geo_index(), norm_key(name)
    if state_id:
        return g["city_by_key"].get((state_id, k))
    hits = g["city_any"].get(k) or []
    return hits[0] if hits else None  # most populous city of that name


# ---------------- validation ----------------
def _issue(level, code, msg):
    return {"level": level, "code": code, "message": msg}


def validate_flat(row: dict, *, expect_synthetic: bool | None, now: datetime | None = None, stale_days: int = 30) -> list[dict]:
    """Rules for one flat listing record (values already typed: numbers as float/None, bools as bool/None).

    expect_synthetic: True for the synthetic set, False for the verified set, None to skip the separation check.
    Returns a list of issues; level 'error' rejects the record, 'warning' keeps it but reports it.
    """
    now = now or now_utc()
    out = []
    for c in ("food_id", "food_name", "restaurant_name", "platform", "city", "price", "last_updated"):
        if row.get(c) in (None, ""):
            out.append(_issue("error", "missing_required", f"{c} is empty"))
    if row.get("platform") and row["platform"] not in PLATFORMS:
        out.append(_issue("error", "unknown_platform", f"platform {row['platform']!r} is not integrated"))
    price, orig, disc = row.get("price"), row.get("original_price"), row.get("discount_percentage")
    for name, v in (("price", price), ("original_price", orig), ("packaging_charge", row.get("packaging_charge")),
                    ("platform_fee", row.get("platform_fee")), ("estimated_final_price", row.get("estimated_final_price"))):
        if v is not None and (v != v or v < 0):
            out.append(_issue("error", "invalid_amount", f"{name} must be a non-negative number in INR, got {v}"))
    if price is not None and price == price and price <= 0:
        out.append(_issue("error", "non_positive_price", f"price must be > 0, got {price}"))
    if price is not None and orig is not None and price == price and orig == orig and orig < price:
        out.append(_issue("error", "original_below_price", f"original_price {orig} < price {price}"))
    if disc is not None and (disc != disc or not 0 <= disc <= 100):
        out.append(_issue("error", "invalid_discount", f"discount_percentage must be 0-100, got {disc}"))
    r = row.get("rating")
    if r is not None and (r != r or not 0 <= r <= 5):
        out.append(_issue("error", "invalid_rating", f"rating must be 0-5, got {r}"))
    if r is not None and row.get("rating_type") not in RATING_TYPES:
        out.append(_issue("error", "invalid_rating_type", "rating_type must be 'food' or 'restaurant' when a rating is present"))
    ft = row.get("food_type")
    if ft not in FOOD_TYPES:
        out.append(_issue("error", "invalid_food_type", f"food_type must be one of {sorted(FOOD_TYPES)}, got {ft!r}"))
    elif ft == "Veg" and name_suggests_nonveg(row.get("food_name")):
        out.append(_issue("warning", "veg_name_conflict", f"marked Veg but the name suggests otherwise: {row.get('food_name')!r}"))
    pin = row.get("pincode")
    if pin is not None:
        if not PIN_RX.match(str(pin)):
            out.append(_issue("error", "invalid_pincode", f"PIN code must be 6 digits not starting with 0, got {pin!r}"))
        else:
            states = geo_index()["pins"].get(str(pin))
            st = standard_state(row.get("state"))
            if states is None:
                out.append(_issue("warning", "unknown_pincode", f"PIN {pin} is not in the GeoNames postal list"))
            elif st and st["stateId"] not in states:
                out.append(_issue("warning", "pincode_state_mismatch", f"PIN {pin} belongs to {sorted(states)}, row says {row.get('state')}"))
    if row.get("state") and not standard_state(row["state"]):
        out.append(_issue("error", "unknown_state", f"state {row['state']!r} is not an Indian state/UT name"))
    ts = parse_time(row.get("last_updated")) if not isinstance(row.get("last_updated"), datetime) else row["last_updated"]
    if row.get("last_updated") and ts is None:
        out.append(_issue("error", "invalid_timestamp", f"last_updated is not a date: {row.get('last_updated')!r}"))
    elif ts and (now - ts).days > stale_days:
        out.append(_issue("warning", "outdated", f"last_updated is {(now - ts).days} days old (> {stale_days})"))
    if ts and ts > now.replace(year=now.year + 1):
        out.append(_issue("error", "future_timestamp", "last_updated is in the future"))
    syn = row.get("is_synthetic")
    if expect_synthetic is True and syn is not True:
        out.append(_issue("error", "separation", "non-synthetic record in the synthetic set"))
    if expect_synthetic is False:
        if syn:
            out.append(_issue("error", "separation", "synthetic record in the verified set"))
        if not row.get("source_url"):
            out.append(_issue("error", "missing_source", "verified records need source_url"))
    if expect_synthetic is True and row.get("source_url"):
        out.append(_issue("error", "synthetic_with_source_url", "synthetic records must not point at a source URL"))
    return out


def validate_offer(o: dict, now: datetime | None = None) -> list[dict]:
    """Rules for one exported coupon / payment-offer record."""
    now = now or now_utc()
    out = []
    exp = parse_time(o.get("expires_at"))
    start = parse_time(o.get("starts_at"))
    if o.get("status") == "active" and exp and exp <= now:
        out.append(_issue("error", "expired_but_active", f"{o.get('code')} expired {o.get('expires_at')} but is marked active"))
    if o.get("status") == "active" and start and start > now:
        out.append(_issue("error", "not_started_but_active", f"{o.get('code')} starts {o.get('starts_at')} but is marked active"))
    if o.get("platform") not in PLATFORMS:
        out.append(_issue("error", "unknown_platform", f"platform {o.get('platform')!r}"))
    if o.get("verification_status") == "simulated" and not str(o.get("code") or "").startswith("DEMO-"):
        out.append(_issue("error", "simulated_code_unlabelled", f"simulated offer code {o.get('code')!r} lacks the DEMO- prefix"))
    v = o.get("value")
    if o.get("discount_type") == "percentage" and v is not None and not 0 < v <= 100:
        out.append(_issue("error", "invalid_discount", f"percentage {v}"))
    return out


def dedupe_key(row: dict) -> tuple:
    """Two rows describe the same listing when platform, outlet, normalised food name and portion all match."""
    return (row.get("platform"), row.get("restaurant_id") or norm_key(row.get("restaurant_name")),
            norm_key(row.get("food_name")), norm_key(row.get("portion_size") or "regular"))
