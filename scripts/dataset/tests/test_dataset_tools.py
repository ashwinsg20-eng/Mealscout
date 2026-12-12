"""Tests for the dataset tools (listing_rules, export_dataset helpers, import_feed end to end on a fixture).

Run:  ai-service/.venv/Scripts/python -m pytest scripts/dataset/tests -q
The fixture rows (tests/fixtures/*.csv) are invented test data at example.com URLs - never import them as real data.
"""
import csv
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATASET = HERE.parent
ROOT = DATASET.parents[1]
sys.path.insert(0, str(DATASET))

import export_dataset as ex  # noqa: E402
import import_feed as feed  # noqa: E402
import listing_rules as lr  # noqa: E402

NOW = datetime(2026, 12, 12, 12, tzinfo=timezone.utc)


def good_row(**kw):
    r = {"food_id": "X1", "food_name": "Paneer Tikka", "restaurant_name": "A", "platform": "swiggy", "state": "Maharashtra", "city": "Mumbai",
         "pincode": "400018", "price": 250.0, "original_price": 300.0, "discount_percentage": 16.7, "rating": 4.1, "rating_type": "restaurant",
         "food_type": "Veg", "source_url": "https://example.com/x", "last_updated": "2026-12-10T10:00:00+00:00", "is_synthetic": False}
    r.update(kw)
    return r


def codes(issues, level="error"):
    return sorted(i["code"] for i in issues if i["level"] == level)


def test_valid_verified_row_has_no_issues():
    assert lr.validate_flat(good_row(), expect_synthetic=False, now=NOW) == []


def test_validation_rules():
    v = lambda **kw: codes(lr.validate_flat(good_row(**kw), expect_synthetic=False, now=NOW))
    assert v(price=-5.0) == ["invalid_amount", "non_positive_price"]
    assert v(price=0.0) == ["non_positive_price"]
    assert v(original_price=200.0) == ["original_below_price"]
    assert v(discount_percentage=120.0) == ["invalid_discount"]
    assert v(rating=5.5) == ["invalid_rating"]
    assert v(rating_type=None) == ["invalid_rating_type"]
    assert v(food_type="veggie") == ["invalid_food_type"]
    assert v(pincode="012345") == ["invalid_pincode"]
    assert v(pincode="40001") == ["invalid_pincode"]
    assert v(platform="ubereats") == ["unknown_platform"]
    assert v(state="Atlantis") == ["unknown_state"]
    assert v(last_updated="yesterday") == ["invalid_timestamp"]
    assert v(is_synthetic=True) == ["separation"]
    assert v(source_url=None) == ["missing_source"]
    assert v(food_name=None) == ["missing_required"]
    # synthetic set: must be synthetic and must not claim a source URL
    assert codes(lr.validate_flat(good_row(is_synthetic=True), expect_synthetic=True, now=NOW)) == ["synthetic_with_source_url"]
    assert codes(lr.validate_flat(good_row(), expect_synthetic=True, now=NOW)) == ["separation", "synthetic_with_source_url"]


def test_warnings_outdated_pin_mismatch_and_veg_conflict():
    w = lambda **kw: codes(lr.validate_flat(good_row(**kw), expect_synthetic=False, now=NOW), "warning")
    assert w(last_updated="2026-09-01T00:00:00Z") == ["outdated"]
    assert w(pincode="560034") == ["pincode_state_mismatch"]  # a Bengaluru PIN on a Maharashtra row
    assert w(food_name="Chicken Tikka") == ["veg_name_conflict"]
    assert w(food_name="Veg Seekh Kebab") == []  # veg version of a meat-style name is fine
    assert w(food_name="Eggless Chocolate Cake") == []


def test_standardisation():
    assert lr.standard_state("Orissa")["name"] == "Odisha"
    assert lr.standard_state("pondicherry")["name"] == "Puducherry"
    assert lr.standard_city("Bangalore", "KA")["name"] == "Bengaluru"
    assert lr.standard_city("Navi Mumbai")["stateId"] == "MH"
    assert lr.platform_id("Eat Sure") == "eatsure" and lr.platform_id("ZOMATO") == "zomato" and lr.platform_id("ubereats") is None
    assert lr.title_name("PANEER  TIKKA") == "Paneer Tikka"
    assert lr.title_name("McAloo Tikki") == "McAloo Tikki"  # mixed case is kept
    assert lr.clean_text("   ") is None


def test_portion_split():
    assert feed.split_portion("Paneer Butter Masala (Full)", None) == ("Paneer Butter Masala", "full")
    assert feed.split_portion("Chicken Momos - 8 Pcs", None) == ("Chicken Momos", "8 pcs")
    assert feed.split_portion("Paneer Butter Masala", None) == ("Paneer Butter Masala", None)
    assert feed.split_portion("Dal Makhani Half", "Full") == ("Dal Makhani", "full")  # explicit column wins


def test_estimated_bill_matches_the_bill_formula():
    rule = {"deliveryBasePaise": 2500, "deliveryPerKmPaise": 800, "freeDeliveryAbovePaise": None, "platformFeePaise": 1000,
            "smallOrderFeePaise": 2500, "smallOrderThresholdPaise": 14900, "taxRatePct": 5}
    # Rs 99 + 20 packaging + 33 delivery (25 + 8 x 1 km) + 10 platform + 25 small order + 5.95 GST = 192.95
    assert ex.estimated_bill(9900, 2000, rule, 3, []) == (19295, None)
    flat = {"code": "F", "discountType": "flat", "value": 10000, "minOrderPaise": 40000}
    assert ex.estimated_bill(9900, 2000, rule, 3, [flat]) == (19295, None)  # min order not met
    pct = {"code": "P", "discountType": "percentage", "value": 20, "minOrderPaise": 0, "maxDiscountPaise": 1500}
    assert ex.estimated_bill(9900, 2000, rule, 3, [pct]) == (19295 - 1500, "P")  # 20% of 99 = 19.8, capped at 15
    upi = {"code": "U", "discountType": "flat", "value": 2500, "paymentMethod": "upi"}
    assert ex.estimated_bill(9900, 2000, rule, 3, [upi])[1] is None  # conditional offers are not assumed


def test_offer_status():
    assert ex.offer_status({"startsAt": "2026-12-20T00:00:00Z", "expiresAt": "2026-12-26T00:00:00Z"}, NOW) == "scheduled"
    assert ex.offer_status({"startsAt": "2026-10-01T00:00:00Z", "expiresAt": "2026-11-30T00:00:00Z"}, NOW) == "expired"
    assert ex.offer_status({"startsAt": "2026-12-01T00:00:00Z", "expiresAt": "2027-03-31T00:00:00Z"}, NOW) == "active"
    assert ex.offer_status({"status": "paused"}, NOW) == "paused"


def test_import_feed_fixture_end_to_end(tmp_path):
    out = tmp_path / "feed"
    cmd = [sys.executable, "-X", "utf8", str(DATASET / "import_feed.py"), "--file", str(HERE / "fixtures" / "feed_fixture.csv"),
           "--offers", str(HERE / "fixtures" / "offers_fixture.csv"), "--feed-id", "fixture-test", "--source-name", "fixture",
           "--license", "test only", "--fx", "USD=84", "--now", "2026-12-12T12:00:00Z", "--out", str(out)]
    subprocess.run(cmd, check=True, capture_output=True, cwd=ROOT)
    rep = json.loads((out / "report.json").read_text(encoding="utf-8"))
    assert rep["counts"] == {"rows_in": 14, "rejected": 5, "duplicates_removed": 1, "matched": 6, "unmatched": 2, "restaurants": 3,
                             "platform_listings": 4, "menu_listings": 6, "offers": 3, "offers_rejected": 1, "outdated_rows": 1}
    menus = [json.loads(l) for l in (out / "menu_listings.jsonl").read_text(encoding="utf-8").splitlines()]
    pbm = [m for m in menus if "Paneer" in m["externalName"] and "Masala" in m["externalName"]]
    # same outlet on two platforms, two different names -> one restaurant id and one dish id
    regular = [m for m in pbm if m["portionSize"] == "regular"]
    assert {m["platformId"] for m in regular} == {"swiggy", "zomato"}
    assert len({m["restaurantId"] for m in regular}) == 1 and len({m["dishId"] for m in regular}) == 1
    assert {m["externalName"] for m in regular} == {"Paneer Butter Masala", "Butter Paneer Masala"}
    assert next(m for m in pbm if m["portionSize"] == "full")["pricePaise"] == 38000  # kept as its own portion
    assert next(m for m in pbm if m["platformId"] == "swiggy")["pricePaise"] == 28000  # newest duplicate kept, not 27000
    dosa = next(m for m in menus if m["externalName"] == "Masala Dosa")
    assert dosa["pricePaise"] == 12600 and dosa["itemRating"] == 4.4  # USD 1.5 x 84; a food rating stays on the item
    assert all(m["dataType"] == "licensed" and m["verificationStatus"] == "verified" and m["sourceUrl"] for m in menus)
    rows = list(csv.DictReader(open(out / "listings.cleaned.csv", encoding="utf-8")))
    assert {r["city"] for r in rows} == {"Navi Mumbai", "Bengaluru", "Bhubaneswar"}
    assert any(r["state"] == "Odisha" for r in rows)
    unmatched = {r["food_name"] for r in csv.DictReader(open(out / "unmatched.csv", encoding="utf-8"))}
    assert unmatched == {"Chicken Biryani", "Xyzzy Quantum Fusion Bowl"}  # a non-veg dish marked Veg is never matched
    offers = {json.loads(l)["code"]: json.loads(l)["status"] for l in (out / "coupons.jsonl").read_text(encoding="utf-8").splitlines()}
    assert offers == {"FIXTURE20": "active", "FIXTUREOLD": "expired", "FIXTURECB": "active"}
