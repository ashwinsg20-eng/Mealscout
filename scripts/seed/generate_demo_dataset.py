#!/usr/bin/env python3
"""
MealScout - SIMULATED demo dataset generator (Priority-5 data source).

Everything this script produces is FICTIONAL and labelled Data_Type=simulated:
restaurant brands, prices, ratings, coupons (all codes start with "DEMO-"), and
price history. Locality coordinates are approximate public map centroids.

Deterministic: the same seed always produces the same files.

Usage (PowerShell or bash):
    python scripts/seed/generate_demo_dataset.py            # default seed 42
    python scripts/seed/generate_demo_dataset.py --seed 7
Outputs go to datasets/simulated/.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "datasets" / "simulated"

# Approximate locality centroids (lat, lng) and a common PIN for each locality.
LOCALITIES = [
    ("Vashi", "Navi Mumbai", "400703", 19.0771, 72.9986),
    ("Nerul", "Navi Mumbai", "400706", 19.0330, 73.0297),
    ("Seawoods", "Navi Mumbai", "400706", 19.0213, 73.0187),
    ("Belapur", "Navi Mumbai", "400614", 19.0235, 73.0380),
    ("Kharghar", "Navi Mumbai", "410210", 19.0470, 73.0699),
    ("Panvel", "Navi Mumbai", "410206", 18.9894, 73.1175),
    ("Sanpada", "Navi Mumbai", "400705", 19.0620, 73.0090),
    ("Juinagar", "Navi Mumbai", "400705", 19.0520, 73.0180),
    ("Airoli", "Navi Mumbai", "400708", 19.1590, 72.9986),
    ("Ghansoli", "Navi Mumbai", "400701", 19.1220, 73.0060),
    ("Thane", "Thane", "400601", 19.2183, 72.9781),
    ("Andheri", "Mumbai", "400053", 19.1197, 72.8468),
    ("Bandra", "Mumbai", "400050", 19.0596, 72.8295),
    ("Dadar", "Mumbai", "400014", 19.0178, 72.8478),
    ("Powai", "Mumbai", "400076", 19.1176, 72.9060),
]

# Mumbai Metropolitan Region expansion (Thane, Mumbai, Navi Mumbai). Kept in a separate list so the
# original outlets above are generated exactly as before (same IDs, prices and history).
# Coordinates are approximate area centroids; PINs follow the GeoNames postal data where it lists the area.
MMR_LOCALITIES = [
    # Thane
    ("Naupada", "Thane", "400602", 19.1930, 72.9740),
    ("Kopri", "Thane", "400603", 19.1880, 72.9820),
    ("Wagle Estate", "Thane", "400604", 19.2030, 72.9520),
    ("Kalwa", "Thane", "400605", 19.1980, 72.9970),
    ("Vartak Nagar", "Thane", "400606", 19.2110, 72.9650),
    ("Majiwada", "Thane", "400601", 19.2150, 72.9850),
    ("Manpada", "Thane", "400607", 19.2340, 72.9750),
    ("Hiranandani Estate", "Thane", "400607", 19.2575, 72.9710),
    ("Ghodbunder Road", "Thane", "400615", 19.2700, 72.9690),
    # Mumbai
    ("Borivali", "Mumbai", "400092", 19.2307, 72.8567),
    ("Kandivali", "Mumbai", "400067", 19.2047, 72.8510),
    ("Malad", "Mumbai", "400064", 19.1874, 72.8484),
    ("Goregaon", "Mumbai", "400062", 19.1663, 72.8526),
    ("Juhu", "Mumbai", "400049", 19.1075, 72.8263),
    ("Vile Parle", "Mumbai", "400057", 19.0997, 72.8448),
    ("Santacruz", "Mumbai", "400054", 19.0815, 72.8410),
    ("Kurla", "Mumbai", "400070", 19.0726, 72.8845),
    ("Chembur", "Mumbai", "400071", 19.0522, 72.9005),
    ("Ghatkopar", "Mumbai", "400077", 19.0860, 72.9081),
    ("Mulund", "Mumbai", "400080", 19.1726, 72.9565),
    ("Worli", "Mumbai", "400018", 19.0176, 72.8170),
    ("Lower Parel", "Mumbai", "400013", 18.9953, 72.8300),
    ("Fort", "Mumbai", "400001", 18.9338, 72.8356),
    ("Colaba", "Mumbai", "400005", 18.9067, 72.8147),
    # Navi Mumbai
    ("Kopar Khairane", "Navi Mumbai", "400709", 19.1030, 73.0110),
    ("Rabale", "Navi Mumbai", "400701", 19.1380, 73.0040),
    ("Turbhe", "Navi Mumbai", "400703", 19.0760, 73.0170),
    ("Kamothe", "Navi Mumbai", "410206", 19.0190, 73.0960),
    ("Kalamboli", "Navi Mumbai", "410218", 19.0330, 73.1020),
    ("Ulwe", "Navi Mumbai", "410206", 18.9700, 73.0250),
]

# Second expansion: Kalyan-Dombivli and the Thane-side railway towns. City names follow the GeoNames gazetteer.
EXTRA_LOCALITIES = [
    ("Kalyan", "Kalyan", "421301", 19.2437, 73.1355),
    ("Dombivali", "Dombivali", "421201", 19.2167, 73.0833),
    ("Diva", "Thane", "400612", 19.1876, 73.0435),
    ("Mumbra", "Thane", "400612", 19.1860, 73.0230),
]
# Existing localities that get extra outlets in the same pass.
DENSER_LOCALITIES = ["Airoli", "Juinagar", "Nerul", "Kharghar", "Panvel"]

PLATFORMS = [
    {"platformId": "swiggy", "name": "Swiggy", "url": "https://www.swiggy.com",
     "integrationType": "demo", "supportedModes": ["demo", "curated", "partner_blocked"],
     "notes": "Official Swiggy MCP / Builders Club requires approval; demo data only."},
    {"platformId": "zomato", "name": "Zomato", "url": "https://www.zomato.com",
     "integrationType": "demo", "supportedModes": ["demo", "curated"],
     "notes": "Zomato MCP is end-user OAuth; no bulk comparison feed. Demo data only."},
    {"platformId": "eatclub", "name": "EatClub", "url": "https://www.eatclub.in",
     "integrationType": "demo", "supportedModes": ["demo", "curated"],
     "notes": "No public API found. Lists its own brands only (simulated)."},
    {"platformId": "eatsure", "name": "EatSure", "url": "https://www.eatsure.com",
     "integrationType": "demo", "supportedModes": ["demo", "curated"],
     "notes": "No public API found. Lists Rebel Foods brands (simulated brands here)."},
    {"platformId": "toing", "name": "Toing", "url": "https://www.toing.in",
     "integrationType": "demo", "supportedModes": ["demo", "curated"],
     "notes": "Swiggy's budget app. Public claim: no platform fee, no packaging charges."},
    # Not an app: local restaurants that are on no delivery platform. Order by phone, WhatsApp or walk-in.
    {"platformId": "direct", "name": "Direct from restaurant", "url": None,
     "integrationType": "demo", "supportedModes": ["demo", "curated"],
     "notes": "Local restaurants not listed on any delivery app. No platform fee; the restaurant's own delivery over a short radius."},
]

# Simulated charge rules (all money in paise). taxRatePct applies to food+packaging.
# Convention: 0 = "not charged"; None = UNKNOWN (bill becomes "estimated").
CHARGE_RULES = {
    "swiggy": dict(deliveryBasePaise=2500, deliveryPerKmPaise=800, freeDeliveryAbovePaise=None,
                   platformFeePaise=1000, smallOrderFeePaise=2500, smallOrderThresholdPaise=14900,
                   taxRatePct=5, maxServiceKm=8, membershipName="Demo One"),
    "zomato": dict(deliveryBasePaise=3000, deliveryPerKmPaise=900, freeDeliveryAbovePaise=None,
                   platformFeePaise=1200, smallOrderFeePaise=2500, smallOrderThresholdPaise=14900,
                   taxRatePct=5, maxServiceKm=8, membershipName="Demo Gold"),
    "eatclub": dict(deliveryBasePaise=1900, deliveryPerKmPaise=500, freeDeliveryAbovePaise=29900,
                    platformFeePaise=500, smallOrderFeePaise=0, smallOrderThresholdPaise=0,
                    taxRatePct=5, maxServiceKm=6, membershipName="Demo Club"),
    "eatsure": dict(deliveryBasePaise=2900, deliveryPerKmPaise=600, freeDeliveryAbovePaise=39900,
                    platformFeePaise=800, smallOrderFeePaise=0, smallOrderThresholdPaise=0,
                    taxRatePct=5, maxServiceKm=7, membershipName=None),
    # Toing: platform fee and packaging 0 per its public claim; delivery values simulated.
    "toing": dict(deliveryBasePaise=1500, deliveryPerKmPaise=700, freeDeliveryAbovePaise=None,
                  platformFeePaise=0, smallOrderFeePaise=0, smallOrderThresholdPaise=0,
                  taxRatePct=5, maxServiceKm=6, membershipName=None),
    # Direct: the restaurant's own delivery, short radius, no platform or small-order fee (simulated).
    "direct": dict(deliveryBasePaise=2000, deliveryPerKmPaise=1000, freeDeliveryAbovePaise=49900,
                   platformFeePaise=0, smallOrderFeePaise=0, smallOrderThresholdPaise=0,
                   taxRatePct=5, maxServiceKm=3, membershipName=None),
}

# Canonical dish catalogue: (name, category, cuisine, foodType, portion, basePriceRs, ingredients, isCombo)
DISHES = [
    ("Chicken Dum Biryani", "biryani", "Hyderabadi", "non-veg", "regular", 249, "basmati rice, chicken, yogurt, saffron, fried onion", False),
    ("Chicken Dum Biryani (Half)", "biryani", "Hyderabadi", "non-veg", "half", 169, "basmati rice, chicken, yogurt, saffron", False),
    ("Hyderabadi Chicken Biryani", "biryani", "Hyderabadi", "non-veg", "regular", 269, "basmati rice, chicken, mint, saffron", False),
    ("Boneless Chicken Biryani", "biryani", "Mughlai", "non-veg", "regular", 289, "basmati rice, boneless chicken, spices", False),
    ("Chicken Tikka Biryani", "biryani", "North Indian", "non-veg", "regular", 299, "basmati rice, chicken tikka, spices", False),
    ("Mutton Biryani", "biryani", "Mughlai", "non-veg", "regular", 349, "basmati rice, mutton, spices", False),
    ("Veg Dum Biryani", "biryani", "Hyderabadi", "veg", "regular", 199, "basmati rice, mixed vegetables, saffron", False),
    ("Paneer Biryani", "biryani", "North Indian", "veg", "regular", 229, "basmati rice, paneer, spices", False),
    ("Egg Biryani", "biryani", "Hyderabadi", "egg", "regular", 189, "basmati rice, boiled egg, spices", False),
    ("Chicken Biryani Combo with Coke", "biryani", "Hyderabadi", "non-veg", "regular", 299, "chicken biryani, raita, soft drink", True),
    ("Margherita Pizza (Medium)", "pizza", "Italian", "veg", "medium", 249, "pizza base, mozzarella, tomato sauce", False),
    ("Margherita Pizza (Regular)", "pizza", "Italian", "veg", "regular", 179, "pizza base, mozzarella, tomato sauce", False),
    ("Farmhouse Pizza (Medium)", "pizza", "Italian", "veg", "medium", 329, "capsicum, onion, tomato, mushroom, cheese", False),
    ("Paneer Tikka Pizza (Medium)", "pizza", "Fusion", "veg", "medium", 359, "paneer tikka, onion, capsicum, cheese", False),
    ("Chicken Pepperoni Pizza (Medium)", "pizza", "Italian", "non-veg", "medium", 399, "chicken pepperoni, cheese", False),
    ("BBQ Chicken Pizza (Medium)", "pizza", "Italian", "non-veg", "medium", 379, "bbq chicken, onion, cheese", False),
    ("Veg Burger", "burgers", "American", "veg", "regular", 99, "veg patty, bun, lettuce, mayo", False),
    ("Aloo Tikki Burger", "burgers", "Indian", "veg", "regular", 69, "aloo tikki patty, bun, onion", False),
    ("Chicken Burger", "burgers", "American", "non-veg", "regular", 149, "chicken patty, bun, lettuce", False),
    ("Crispy Chicken Burger Meal", "burgers", "American", "non-veg", "regular", 249, "chicken burger, fries, soft drink", True),
    ("Paneer Burger", "burgers", "Indian", "veg", "regular", 129, "paneer patty, bun, sauce", False),
    ("Veg Hakka Noodles", "chinese", "Indo-Chinese", "veg", "regular", 169, "noodles, cabbage, carrot, soy sauce", False),
    ("Chicken Hakka Noodles", "chinese", "Indo-Chinese", "non-veg", "regular", 199, "noodles, chicken, soy sauce", False),
    ("Veg Fried Rice", "chinese", "Indo-Chinese", "veg", "regular", 159, "rice, vegetables, soy sauce", False),
    ("Chicken Fried Rice", "chinese", "Indo-Chinese", "non-veg", "regular", 189, "rice, chicken, egg, soy sauce", False),
    ("Chilli Chicken Dry", "chinese", "Indo-Chinese", "non-veg", "regular", 239, "chicken, capsicum, chilli sauce", False),
    ("Veg Manchurian Gravy", "chinese", "Indo-Chinese", "veg", "regular", 179, "veg balls, manchurian sauce", False),
    ("Paneer Butter Masala", "north indian", "North Indian", "veg", "regular", 249, "paneer, butter, tomato gravy", False),
    ("Butter Chicken", "north indian", "North Indian", "non-veg", "regular", 299, "chicken, butter, tomato cream gravy", False),
    ("Dal Makhani", "north indian", "North Indian", "veg", "regular", 199, "black lentils, butter, cream", False),
    ("Chole Bhature", "north indian", "Punjabi", "veg", "regular", 149, "chickpeas, bhatura", False),
    ("Butter Naan", "north indian", "North Indian", "veg", "1 pc", 49, "flour, butter", False),
    ("Masala Dosa", "south indian", "South Indian", "veg", "regular", 99, "rice batter, potato masala, chutney, sambar", False),
    ("Mysore Masala Dosa", "south indian", "South Indian", "veg", "regular", 119, "rice batter, red chutney, potato masala", False),
    ("Idli Sambar (2 pcs)", "south indian", "South Indian", "veg", "2 pcs", 69, "idli, sambar, chutney", False),
    ("Medu Vada (2 pcs)", "south indian", "South Indian", "veg", "2 pcs", 79, "urad dal vada, sambar", False),
    ("Chicken Kathi Roll", "rolls", "Kolkata", "non-veg", "regular", 149, "paratha, chicken tikka, onion", False),
    ("Paneer Tikka Roll", "rolls", "North Indian", "veg", "regular", 139, "paratha, paneer tikka, onion", False),
    ("Egg Roll", "rolls", "Kolkata", "egg", "regular", 99, "paratha, egg, onion", False),
    ("Veg Grilled Sandwich", "sandwiches", "Street Food", "veg", "regular", 99, "bread, vegetables, cheese", False),
    ("Chicken Club Sandwich", "sandwiches", "Continental", "non-veg", "regular", 179, "bread, chicken, egg, lettuce", False),
    ("Bombay Masala Toast Sandwich", "sandwiches", "Street Food", "veg", "regular", 89, "bread, potato masala, chutney", False),
    ("Veg Steamed Momos (8 pcs)", "momos", "Tibetan", "veg", "8 pcs", 109, "flour, cabbage, carrot", False),
    ("Chicken Steamed Momos (8 pcs)", "momos", "Tibetan", "non-veg", "8 pcs", 139, "flour, chicken", False),
    ("Chicken Fried Momos (8 pcs)", "momos", "Tibetan", "non-veg", "8 pcs", 159, "flour, chicken, fried", False),
    ("Gulab Jamun (2 pcs)", "desserts", "Indian", "veg", "2 pcs", 69, "khoya, sugar syrup", False),
    ("Chocolate Brownie", "desserts", "Continental", "veg", "1 pc", 119, "chocolate, flour, butter", False),
    ("Choco Lava Cake", "desserts", "Continental", "veg", "1 pc", 109, "chocolate, flour", False),
    ("Cold Coffee", "beverages", "Beverages", "veg", "300 ml", 119, "milk, coffee, sugar, ice", False),
    ("Masala Chai", "beverages", "Beverages", "veg", "150 ml", 39, "tea, milk, spices", False),
    ("Fresh Lime Soda", "beverages", "Beverages", "veg", "300 ml", 79, "lime, soda, sugar", False),
    ("Veg Thali", "thali", "North Indian", "veg", "regular", 199, "dal, sabzi, rice, roti, sweet", True),
    ("Chicken Thali", "thali", "North Indian", "non-veg", "regular", 279, "chicken curry, dal, rice, roti", True),
    ("Maharashtrian Thali", "thali", "Maharashtrian", "veg", "regular", 229, "bhaji, varan, rice, chapati, solkadhi", True),
    ("Vada Pav", "snacks", "Street Food", "veg", "1 pc", 29, "potato vada, pav, chutney", False),
    ("Pav Bhaji", "snacks", "Street Food", "veg", "regular", 129, "mixed vegetable bhaji, butter pav", False),
    ("Samosa (2 pcs)", "snacks", "Street Food", "veg", "2 pcs", 49, "potato, peas, flour", False),
    ("French Fries", "fast food", "American", "veg", "regular", 99, "potato, salt", False),
    ("Peri Peri Fries", "fast food", "American", "veg", "regular", 119, "potato, peri peri seasoning", False),
    ("Grilled Chicken Salad Bowl", "healthy food", "Continental", "non-veg", "regular", 279, "grilled chicken, lettuce, quinoa", False),
    ("Paneer Protein Bowl", "healthy food", "Continental", "veg", "regular", 249, "paneer, brown rice, vegetables", False),
    ("Poha", "breakfast", "Maharashtrian", "veg", "regular", 59, "flattened rice, peanuts, onion", False),
    ("Upma", "breakfast", "South Indian", "veg", "regular", 59, "semolina, vegetables", False),
]

# Fictional brands: (brand, cuisines/categories served, house platform or None, quality 0..1, priceFactor)
BRANDS = [
    ("Biryani Bay", ["biryani", "desserts", "beverages"], None, 0.80, 1.00),
    ("Nawab's Handi", ["biryani", "north indian", "desserts"], None, 0.85, 1.10),
    ("Deccan Dum House", ["biryani", "beverages"], None, 0.75, 0.95),
    ("Slice Street", ["pizza", "fast food", "beverages", "desserts"], None, 0.70, 0.95),
    ("Crust & Co", ["pizza", "fast food", "desserts"], None, 0.82, 1.15),
    ("Bun Junction", ["burgers", "fast food", "beverages"], None, 0.72, 0.90),
    ("Wok This Way", ["chinese", "momos"], None, 0.78, 1.00),
    ("Dragon Bowl Express", ["chinese", "momos", "beverages"], None, 0.68, 0.90),
    ("Punjab Tadka", ["north indian", "thali", "rolls"], None, 0.80, 1.00),
    ("Udupi Corner", ["south indian", "breakfast", "beverages"], None, 0.86, 0.85),
    ("Konkan Kitchen", ["thali", "snacks", "breakfast"], None, 0.80, 0.90),
    ("Roll Republic", ["rolls", "sandwiches", "beverages"], None, 0.74, 0.95),
    ("Mumbai Munchies", ["snacks", "sandwiches", "beverages"], None, 0.70, 0.80),
    ("Green Fork", ["healthy food", "beverages", "sandwiches"], None, 0.83, 1.20),
    ("Sweet Spoon", ["desserts", "beverages"], None, 0.88, 1.05),
    ("Momo Mountain", ["momos", "chinese"], None, 0.76, 0.85),
    # House brands that appear on their own platform (simulated, fictional names)
    ("Box Bowl Desi", ["north indian", "biryani", "thali", "rolls"], "eatclub", 0.79, 0.95),
    ("Pie Planet", ["pizza", "desserts"], "eatclub", 0.74, 0.90),
    ("Wrap Lab", ["rolls", "burgers", "beverages"], "eatsure", 0.77, 0.95),
    ("Oven Tales", ["pizza", "fast food"], "eatsure", 0.75, 1.00),
    ("Biryani Brothers", ["biryani"], "eatsure", 0.81, 1.00),
    # Budget-focused brands frequently on Toing (simulated)
    ("Pocket Plate", ["snacks", "fast food", "burgers", "rolls"], "toing", 0.68, 0.75),
    ("Thrifty Tiffin", ["thali", "breakfast", "north indian"], "toing", 0.72, 0.80),
]

# Extra fictional brands used only by the MMR expansion.
MMR_BRANDS = [
    ("Malvani Ghar", ["thali", "snacks", "breakfast"], None, 0.82, 0.95),
    ("Station Road Snacks", ["snacks", "sandwiches", "beverages"], None, 0.71, 0.78),
    ("Lakeview Biryani Kitchen", ["biryani", "north indian", "desserts"], None, 0.79, 1.00),
    ("Harbour Wok", ["chinese", "momos", "beverages"], None, 0.74, 0.92),
    ("Creekside Pizzeria", ["pizza", "fast food", "desserts"], None, 0.77, 1.05),
    ("Upvan Udupi", ["south indian", "breakfast", "beverages"], None, 0.84, 0.82),
    ("Tiffin Trunk", ["thali", "north indian", "rolls"], "eatclub", 0.76, 0.92),
    ("Grill Garage", ["burgers", "rolls", "fast food"], "eatsure", 0.75, 0.97),
    ("Paisa Vasool Plates", ["snacks", "fast food", "thali"], "toing", 0.69, 0.74),
]

# Fictional neighbourhood eateries that are NOT on any delivery app (platform "direct").
LOCAL_BRANDS = [
    ("Annapurna Bhojanalay", ["thali", "breakfast", "snacks"], "direct", 0.80, 0.75),
    ("Gajanan Vada Pav Centre", ["snacks", "beverages"], "direct", 0.78, 0.70),
    ("Sai Krupa Lunch Home", ["thali", "north indian", "chinese"], "direct", 0.74, 0.78),
    ("Corner Chinese Cart", ["chinese", "momos"], "direct", 0.70, 0.72),
    ("Aai Cha Dabba", ["thali", "breakfast"], "direct", 0.83, 0.74),
    ("Dosa Point Darshini", ["south indian", "breakfast", "beverages"], "direct", 0.79, 0.70),
    ("Bhaiyya Roll Stall", ["rolls", "sandwiches"], "direct", 0.68, 0.72),
    ("Galli Sandwich Wala", ["sandwiches", "snacks", "beverages"], "direct", 0.71, 0.70),
    ("Naka Biryani Ghar", ["biryani"], "direct", 0.76, 0.80),
    ("Mithai Mandir", ["desserts", "beverages"], "direct", 0.80, 0.78),
]

# Chance that an app kitchen not already on Toing / EatClub / EatSure is also listed there (cross-listing pass).
CROSS_LIST_PROBABILITY = {"toing": 0.55, "eatclub": 0.45, "eatsure": 0.45}

PLATFORM_PRICE_FACTOR = {"swiggy": (1.00, 1.12), "zomato": (1.00, 1.13), "eatclub": (0.92, 1.02),
                         "eatsure": (0.95, 1.06), "toing": (0.85, 0.95),
                         "direct": (0.75, 0.90)}
PACKAGING_RS = {"swiggy": (10, 30), "zomato": (10, 30), "eatclub": (0, 15), "eatsure": (5, 20), "toing": (0, 0),
                "direct": (0, 10)}

COUPONS = [
    # code, platform, type, value, minOrderRs, maxDiscountRs, firstOrderOnly, membershipRequired, paymentMethod, description
    ("DEMO-SWG60", "swiggy", "percentage", 60, 159, 120, True, False, None, "60% off up to ₹120 on first order (demo)"),
    ("DEMO-SWG30", "swiggy", "flat", 30, 199, None, False, False, None, "Flat ₹30 off above ₹199 (demo)"),
    ("DEMO-SWGFREE", "swiggy", "free_delivery", 0, 149, None, False, True, None, "Free delivery for Demo One members (demo)"),
    ("DEMO-SWGHDFC", "swiggy", "percentage", 10, 300, 100, False, False, "hdfc_card", "10% off with HDFC cards (demo)"),
    ("DEMO-ZOM50", "zomato", "percentage", 50, 149, 100, True, False, None, "50% off up to ₹100 for new users (demo)"),
    ("DEMO-ZOM20", "zomato", "flat", 20, 179, None, False, False, None, "Flat ₹20 off (demo)"),
    ("DEMO-ZOMGOLD", "zomato", "free_delivery", 0, 199, None, False, True, None, "Free delivery for Demo Gold (demo)"),
    ("DEMO-ZOMUPI", "zomato", "flat", 40, 349, None, False, False, "upi", "₹40 off with UPI (demo)"),
    ("DEMO-EC30", "eatclub", "percentage", 30, 0, 150, False, True, None, "30% off for Demo Club members (demo)"),
    ("DEMO-EC20", "eatclub", "flat", 20, 199, None, False, False, None, "Flat ₹20 off (demo)"),
    ("DEMO-ES40", "eatsure", "percentage", 40, 199, 120, True, False, None, "40% off first order (demo)"),
    ("DEMO-ES30", "eatsure", "flat", 30, 249, None, False, False, None, "Flat ₹30 off (demo)"),
    ("DEMO-TG15", "toing", "flat", 15, 149, None, False, False, None, "Flat ₹15 off (demo)"),
    ("DEMO-TGFREE", "toing", "free_delivery", 0, 199, None, False, False, None, "Free delivery above ₹199 (demo)"),
    ("DEMO-SWGOLD", "swiggy", "flat", 75, 399, None, False, False, None, "EXPIRED demo coupon (for testing)"),
]


def order_url(platform_id: str) -> str:
    """The app's home page (simulated outlets have no real page)."""
    url = next(x["url"] for x in PLATFORMS if x["platformId"] == platform_id)
    return f"https://www.{url.split('//www.')[-1]}/"


def slug(s: str) -> str:
    return "".join(c.lower() if c.isalnum() else "-" for c in s).strip("-").replace("--", "-")


def jitter_coord(rng, lat, lng, km=1.6):
    # random offset within ~km
    r = km * math.sqrt(rng.random())
    t = rng.random() * 2 * math.pi
    dlat = (r * math.cos(t)) / 111.0
    dlng = (r * math.sin(t)) / (111.0 * math.cos(math.radians(lat)))
    return round(lat + dlat, 6), round(lng + dlng, 6)


def round_price(rs: float) -> int:
    """Round to a menu-like price ending in 9 (e.g. 249)."""
    v = int(round(rs / 10.0) * 10) - 1
    return max(v, 19)


def main(seed: int) -> None:
    rng = random.Random(seed)
    OUT.mkdir(parents=True, exist_ok=True)
    now = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)
    now_iso = now.isoformat().replace("+00:00", "Z")

    dishes = []
    for i, (name, cat, cui, ft, portion, price, ingr, combo) in enumerate(DISHES, start=1):
        dishes.append(dict(dishId=f"D{i:03d}", canonicalName=name, category=cat, cuisine=cui,
                           foodType=ft, portionSize=portion, isCombo=combo, ingredients=ingr,
                           description=f"{name} - {ingr}.", referencePriceRs=price))
    dishes_by_cat = {}
    for d in dishes:
        dishes_by_cat.setdefault(d["category"], []).append(d)

    restaurants, listings_rows, platform_listings = [], [], []
    r_idx = 0

    def add_outlet(rng, brand, cats, house, quality, pfactor, loc):
        nonlocal r_idx
        r_idx += 1
        locality, city, pin, lat, lng = loc
        olat, olng = jitter_coord(rng, lat, lng)
        rid = f"R{r_idx:04d}"
        q = min(0.98, max(0.4, quality + rng.uniform(-0.08, 0.08)))
        # platforms this outlet is on
        if house in ("eatclub", "eatsure"):
            plats = [house] + rng.sample(["swiggy", "zomato"], rng.randint(1, 2))
        elif house == "direct":
            plats = ["direct"]  # on no delivery app
        elif house == "toing":
            plats = ["toing"] + rng.sample(["swiggy", "zomato"], rng.randint(1, 2))
        else:
            plats = rng.sample(["swiggy", "zomato"], rng.randint(1, 2))
            if rng.random() < 0.45:
                plats.append("toing")
        food_type = "veg" if all(c in ("south indian", "breakfast", "desserts") for c in cats) else "mixed"
        restaurants.append(dict(
            restaurantId=rid, name=brand, outletName=f"{brand} - {locality}",
            cuisines=sorted({d["cuisine"] for c in cats for d in dishes_by_cat.get(c, [])})[:4],
            categories=cats, foodType=food_type, address=f"Shop {rng.randint(1, 40)}, {locality}, {city}",
            locality=locality, city=city, pinCode=pin, lat=olat, lng=olng, quality=round(q, 3),
            prepMinutes=rng.randint(12, 25), dataType="simulated"))
        # menu
        menu = []
        for c in cats:
            pool = dishes_by_cat.get(c, [])
            k = min(len(pool), rng.randint(2, 5))
            menu += rng.sample(pool, k)
        outlet_factor = pfactor * rng.uniform(0.95, 1.05)
        for p in plats:
            rating = round(min(4.9, max(3.0, 3.0 + 2.0 * q + rng.uniform(-0.25, 0.25))), 1)
            reviews = int(rng.uniform(50, 6000) * q)
            direct = p == "direct"
            if direct:  # no app, so no app rating and no order link
                rating, reviews = None, None
            platform_listings.append(dict(
                restaurantId=rid, platformId=p, externalId=f"{p}-{rid.lower()}",
                externalName=f"{brand} ({locality})", rating=rating, totalReviews=reviews,
                avgPrepMinutes=restaurants[-1]["prepMinutes"] + rng.randint(-3, 5),
                orderUrl=None if direct else order_url(p),
                dataType="simulated", collectedAt=now_iso))
            lo, hi = PLATFORM_PRICE_FACTOR[p]
            for d in menu:
                base = round_price(d["referencePriceRs"] * outlet_factor * rng.uniform(lo, hi))
                pk_lo, pk_hi = PACKAGING_RS[p]
                packaging = rng.randint(pk_lo, pk_hi) if pk_hi else 0
                rule = CHARGE_RULES[p]
                available = rng.random() > 0.04
                listings_rows.append({
                    "Record_ID": f"{p}-{rid}-{d['dishId']}",
                    "Platform": p, "Restaurant_ID": rid, "Restaurant_Name": brand,
                    "Outlet_Name": f"{brand} - {locality}", "Dish_ID": d["dishId"],
                    "Dish_Name": d["canonicalName"] if rng.random() > 0.3 else variant_name(rng, d["canonicalName"]),
                    "Dish_Description": d["description"], "Category": d["category"],
                    "Cuisine": d["cuisine"], "Food_Type": d["foodType"], "Ingredients": d["ingredients"],
                    "Portion_Size": d["portionSize"], "Quantity": 1, "Base_Price": base,
                    "Delivery_Fee": round(rule["deliveryBasePaise"] / 100, 2),
                    "Platform_Fee": round(rule["platformFeePaise"] / 100, 2),
                    "Packaging_Fee": packaging, "Tax_Amount": "",
                    "Small_Order_Fee": "" if rule["smallOrderFeePaise"] is None else rule["smallOrderFeePaise"] / 100,
                    "Other_Charges": 0, "Coupon_Code": "", "Discount_Type": "", "Discount_Amount": "",
                    "Minimum_Order_Value": "", "Maximum_Discount": "",
                    "Rating": "" if rating is None else rating, "Total_Reviews": "" if reviews is None else reviews,
                    "Delivery_Time_Minutes": "", "City": city, "Locality": locality, "PIN_Code": pin,
                    "Latitude": olat, "Longitude": olng, "Availability": "available" if available else "unavailable",
                    "Image_URL": "", "Order_URL": "", "Data_Source": "MealScout demo generator v1",
                    "Data_Type": "simulated", "Collected_At": now_iso, "Last_Updated": now_iso,
                    "Pricing_Conditions": ("Simulated menu price; order by phone, WhatsApp or walk-in; own delivery within 3 km"
                                           if direct else "Simulated menu price; delivery fee varies with distance at query time"),
                })

    for brand, cats, house, quality, pfactor in BRANDS:
        # each brand gets outlets in 4-8 localities
        n_outlets = rng.randint(4, 8)
        for loc in rng.sample(LOCALITIES, n_outlets):
            add_outlet(rng, brand, cats, house, quality, pfactor, loc)

    # MMR expansion: its own random stream, so the original records above never change.
    mmr_rng = random.Random(seed + 1000)
    pool = BRANDS + MMR_BRANDS
    general = [b for b in pool if b[2] is None]
    house_brands = [b for b in pool if b[2] is not None]
    for loc in MMR_LOCALITIES:
        picks = mmr_rng.sample(general, mmr_rng.randint(3, 5)) + mmr_rng.sample(house_brands, mmr_rng.randint(1, 2))
        for brand, cats, house, quality, pfactor in picks:
            add_outlet(mmr_rng, brand, cats, house, quality, pfactor, loc)

    # Local eateries on no delivery app: 2-3 per locality, again on their own random stream.
    local_rng = random.Random(seed + 2000)
    for loc in LOCALITIES + MMR_LOCALITIES:
        for brand, cats, house, quality, pfactor in local_rng.sample(LOCAL_BRANDS, local_rng.randint(2, 3)):
            add_outlet(local_rng, brand, cats, house, quality, pfactor, loc)

    # Kalyan, Dombivali, Diva, Mumbra (new) plus more outlets in five busy Navi Mumbai localities.
    # Own random stream again; a brand never gets a second outlet in the same locality.
    extra_rng = random.Random(seed + 3000)
    by_name = {l[0]: l for l in LOCALITIES + MMR_LOCALITIES}
    for loc in EXTRA_LOCALITIES + [by_name[n] for n in DENSER_LOCALITIES]:
        present = {r["name"] for r in restaurants if r["locality"] == loc[0] and r["city"] == loc[1]}
        new = lambda bs: [b for b in bs if b[0] not in present]
        picks = (extra_rng.sample(new(general), min(len(new(general)), extra_rng.randint(4, 6)))
                 + extra_rng.sample(new(house_brands), min(len(new(house_brands)), extra_rng.randint(1, 2)))
                 + extra_rng.sample(new(LOCAL_BRANDS), min(len(new(LOCAL_BRANDS)), extra_rng.randint(2, 3))))
        for brand, cats, house, quality, pfactor in picks:
            add_outlet(extra_rng, brand, cats, house, quality, pfactor, loc)

    # Cross-listing: many kitchens are also on Toing, EatClub and EatSure, so most dishes can be compared on every
    # app. Appended on its own random stream; prices are re-derived from the kitchen's existing menu price.
    cross_rng = random.Random(seed + 4000)
    dish_by_id = {d["dishId"]: d for d in dishes}
    pl_by_outlet, rows_by_outlet = {}, {}
    for pl in platform_listings:
        pl_by_outlet.setdefault(pl["restaurantId"], {})[pl["platformId"]] = pl
    for row in listings_rows:
        rows_by_outlet.setdefault((row["Restaurant_ID"], row["Platform"]), []).append(row)
    for r in list(restaurants):
        rid = r["restaurantId"]
        have = pl_by_outlet.get(rid, {})
        if not have or "direct" in have:
            continue  # local restaurants stay off the apps
        src = "swiggy" if "swiggy" in have else "zomato" if "zomato" in have else sorted(have)[0]
        src_pl, src_rows = have[src], rows_by_outlet[(rid, src)]
        s_lo, s_hi = PLATFORM_PRICE_FACTOR[src]
        for p, prob in CROSS_LIST_PROBABILITY.items():
            if p in have or cross_rng.random() >= prob:
                continue
            rating = round(min(4.9, max(3.0, src_pl["rating"] + cross_rng.uniform(-0.2, 0.2))), 1)
            reviews = max(20, int(src_pl["totalReviews"] * cross_rng.uniform(0.1, 0.5)))
            platform_listings.append(dict(
                restaurantId=rid, platformId=p, externalId=f"{p}-{rid.lower()}",
                externalName=f"{r['name']} ({r['locality']})", rating=rating, totalReviews=reviews,
                avgPrepMinutes=src_pl["avgPrepMinutes"], orderUrl=order_url(p),
                dataType="simulated", collectedAt=now_iso))
            lo, hi = PLATFORM_PRICE_FACTOR[p]
            rule = CHARGE_RULES[p]
            pk_lo, pk_hi = PACKAGING_RS[p]
            for x in src_rows:
                d = dish_by_id[x["Dish_ID"]]
                listings_rows.append({
                    **x,
                    "Record_ID": f"{p}-{rid}-{d['dishId']}", "Platform": p,
                    "Dish_Name": d["canonicalName"] if cross_rng.random() > 0.3 else variant_name(cross_rng, d["canonicalName"]),
                    "Base_Price": round_price(x["Base_Price"] / ((s_lo + s_hi) / 2) * cross_rng.uniform(lo, hi)),
                    "Delivery_Fee": round(rule["deliveryBasePaise"] / 100, 2),
                    "Platform_Fee": round(rule["platformFeePaise"] / 100, 2),
                    "Packaging_Fee": cross_rng.randint(pk_lo, pk_hi) if pk_hi else 0,
                    "Small_Order_Fee": rule["smallOrderFeePaise"] / 100,
                    "Rating": rating, "Total_Reviews": reviews,
                    "Availability": "available" if cross_rng.random() > 0.04 else "unavailable",
                })

    # Price history for ~25% of listings: weekly observations over ~90 days.
    observations = []
    for row in listings_rows:
        if rng.random() > 0.25:
            continue
        current = row["Base_Price"]
        pts = 13
        for w in range(pts):
            t = now - timedelta(days=7 * (pts - 1 - w))
            if w == pts - 1:
                price = current
            else:
                drift = rng.choice([0, 0, 0, 10, -10, 20, -20, 30])
                price = max(19, current + drift + (rng.choice([0, 0, -30]) if rng.random() < 0.15 else 0))
            observations.append(dict(recordId=row["Record_ID"], platformId=row["Platform"],
                                     restaurantId=row["Restaurant_ID"], dishId=row["Dish_ID"],
                                     basePricePaise=int(price * 100), packagingPaise=int(row["Packaging_Fee"] * 100),
                                     observedAt=t.isoformat().replace("+00:00", "Z"), dataType="simulated",
                                     source="MealScout demo generator v1",
                                     conditions="menu price only; fees computed at query time"))

    coupons = []
    for code, plat, typ, val, mn, cap, first, member, pay, desc in COUPONS:
        expired = code == "DEMO-SWGOLD"
        coupons.append(dict(code=code, platformId=plat, discountType=typ,
                            value=val if typ == "percentage" else val * 100,
                            minOrderPaise=mn * 100, maxDiscountPaise=None if cap is None else cap * 100,
                            firstOrderOnly=first, membershipRequired=member, paymentMethod=pay,
                            eligibleRestaurantIds=[], description=desc,
                            startsAt=(now - timedelta(days=30)).isoformat().replace("+00:00", "Z"),
                            expiresAt=((now - timedelta(days=1)) if expired else (now + timedelta(days=365))).isoformat().replace("+00:00", "Z"),
                            verificationStatus="simulated", dataType="simulated"))

    localities = [dict(locality=l, city=c, pinCode=p, lat=la, lng=ln, approximate=True) for l, c, p, la, ln in LOCALITIES + MMR_LOCALITIES + EXTRA_LOCALITIES]
    rules = [dict(platformId=k, city="*", **v, dataType="simulated") for k, v in CHARGE_RULES.items()]

    def dump(name, obj):
        (OUT / name).write_text(json.dumps(obj, indent=1, ensure_ascii=False), encoding="utf-8")

    dump("localities.json", localities)
    dump("platforms.json", PLATFORMS)
    dump("charge_rules.json", rules)
    dump("dishes.json", dishes)
    dump("restaurants.json", restaurants)
    dump("platform_listings.json", platform_listings)
    dump("coupons.json", coupons)
    dump("price_observations.json", observations)
    with open(OUT / "listings.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(listings_rows[0].keys()))
        w.writeheader()
        w.writerows(listings_rows)
    meta = dict(generator="scripts/seed/generate_demo_dataset.py", seed=seed, generatedAt=now_iso,
                dataType="simulated", license="Generated for MealScout; free to use for this project",
                disclaimer="All restaurants, prices, ratings, coupons and history are fictional.",
                counts=dict(platforms=len(PLATFORMS), localities=len(localities), outlets=len(restaurants),
                            dishes=len(dishes), platformListings=len(platform_listings),
                            menuListings=len(listings_rows), coupons=len(coupons),
                            priceObservations=len(observations)))
    (ROOT / "datasets" / "metadata").mkdir(parents=True, exist_ok=True)
    (ROOT / "datasets" / "metadata" / "simulated_dataset.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(json.dumps(meta["counts"], indent=2))


VARIANT_PATTERNS = [
    lambda n: n.replace("Chicken", "Chkn") if "Chicken" in n else n,
    lambda n: n.replace("Biryani", "Biriyani") if "Biryani" in n else n,
    lambda n: n.upper(),
    lambda n: n + " [Bestseller]",
    lambda n: n.replace("(", "- ").replace(")", "") if "(" in n else n,
]


def variant_name(rng, name):
    """Platform-specific spelling of the same dish, to exercise the matcher."""
    return rng.choice(VARIANT_PATTERNS)(name)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=42)
    main(ap.parse_args().seed)
