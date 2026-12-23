"""Generate SYNTHETIC (clearly labelled) restaurants, platform listings, menu listings and simulated offers for the
MealScout India dataset, on top of the real GeoNames geography and the editorial dish master.

Usage:  python -I -X utf8 scripts/dataset/generate_listings.py --mode small|medium|large [--seed 20261208]
Output: datasets/india/generated/<mode>/{restaurants,platform_listings,menu_listings}.jsonl, coupons.json,
        menu_listings.csv, report.json

What is real and what is synthetic:
  * Cities, localities, PIN codes and coordinates come from GeoNames (CC BY 4.0) - never invented.
  * Every restaurant, rating, price, packaging fee and offer is SYNTHETIC: fictional names, dataType='simulated',
    isSynthetic=true, verificationStatus='synthetic', address 'Synthetic demo outlet near <locality>'. Outlet
    coordinates are the locality coordinate moved by up to 600 m (so they do not point at a real shop).
  * Which platforms an outlet appears on is a SIMULATED ASSUMPTION based on city tier, not platform coverage data.
  * Offers are simulated (code prefix DEMO-, verificationStatus='simulated'); none is claimed to be live.

Modes are nested and reproducible: restaurant k of a city is generated from a seed derived from (seed, cityId, k),
so 'medium' contains every 'small' restaurant and 'large' contains every 'medium' one; re-running gives identical output.
"""
import argparse
import csv
import gzip
import hashlib
import json
import math
import random
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
IND = ROOT / "datasets" / "india"
GEN_VERSION = "india-v1"
MODES = {"small": 10_000, "medium": 100_000, "large": 500_000}
MODE_CITY_LIMIT = {"small": 60, "medium": 450, "large": 1500}
# Chance per city tier that an outlet is on each app. Toing, EatClub and EatSure are set high enough that most
# dishes can be compared on every app in the larger cities (simulated coverage, not real market share).
PLATFORMS = {
    "swiggy": {"url": "https://www.swiggy.com", "markup": (1.00, 1.12), "tiers": {"metro": .9, "tier1": .85, "tier2": .75, "tier3": .55, "town": .35}},
    "zomato": {"url": "https://www.zomato.com", "markup": (1.00, 1.12), "tiers": {"metro": .9, "tier1": .85, "tier2": .75, "tier3": .5, "town": .3}},
    "eatsure": {"url": "https://www.eatsure.com", "markup": (0.96, 1.06), "tiers": {"metro": .55, "tier1": .4, "tier2": .2, "tier3": .05, "town": 0}},
    "eatclub": {"url": "https://www.eatclub.in", "markup": (0.92, 1.02), "tiers": {"metro": .5, "tier1": .35, "tier2": .15, "tier3": 0, "town": 0}},
    "toing": {"url": "https://www.toing.in", "markup": (0.88, 0.98), "tiers": {"metro": .6, "tier1": .45, "tier2": .25, "tier3": .1, "town": 0}},
}
TIER_PRICE = {"metro": 1.22, "tier1": 1.1, "tier2": 1.0, "tier3": 0.9, "town": 0.82}
SOUTH = {"KA", "TN", "KL", "AP", "TG", "PY", "LD"}
NE = {"AS", "AR", "MN", "ML", "MZ", "NL", "SK", "TR"}
COASTAL = {"MH", "GA", "KA", "KL", "TN", "AP", "OD", "WB", "GJ", "PY", "AN", "LD", "DH"}
HIGH_VEG = {"GJ", "RJ", "HR", "PB", "UP", "MP", "DH"}
SEAFOOD = {"fish", "prawn", "crab", "lobster", "clams", "mussels", "octopus"}

# archetype: (section weights, veg-only probability, allowed tiers, name parts)
ARCH = {
    "biryani":   ({"biryani": 7, "kebabs & grills": 2, "curries": 1, "indian sweets": 1, "beverages": 1}, .05, None, ("Dum", "Degh", "Kesar Handi", "Nawabi Pot", "Biryani Lane", "Zafrani Deg"), ("House", "Kitchen", "Biryani Co.", "Darbar")),
    "tiffin":    ({"south indian": 7, "breakfast": 2, "rice & dal": 2, "beverages": 1, "indian sweets": 1}, .7, None, ("Annapoorna Leaf", "Banana Leaf", "Tiffin Lane", "Kaapi Corner", "Idli Street", "Dosa Patti"), ("Tiffins", "Cafe", "Bhavan", "Upahara")),
    "dhaba":     ({"curries": 4, "north indian": 3, "indian breads": 3, "rice & dal": 2, "thali": 1, "beverages": 1}, .3, None, ("Highway Tadka", "Sarson Fields", "Tandoor Lane", "Punjab Rasoi", "Lassi & Tadka", "Pind Chulha"), ("Dhaba", "Rasoi", "Kitchen", "Da Dhaba")),
    "chinese":   ({"chinese": 8, "soups & salads": 1, "momos": 1}, .1, None, ("Wok Lane", "Red Lantern Wok", "Hakka Street", "Bamboo Bowl", "Dragon Wok", "Chopstick Lane"), ("Kitchen", "Express", "House", "Corner")),
    "pizza":     ({"pizza": 7, "fast food": 2, "pasta": 2, "beverages": 1, "desserts": 1}, .25, None, ("Crust Theory", "Slice Lane", "Oven Story Lane", "Stone Oven", "Cheesy Crust", "Pizza Patch"), ("Pizzeria", "Pizza Co.", "Kitchen", "Bakehouse")),
    "burgers":   ({"burgers": 7, "fast food": 3, "sandwiches": 1, "beverages": 1}, .2, None, ("Bun Lane", "Patty Shack", "Grill Patty", "Burger Street", "Stack & Bun", "Smash Lane"), ("Burgers", "Co.", "Grill", "Joint")),
    "cafe":      ({"beverages": 4, "sandwiches": 2, "bakery": 2, "desserts": 2, "pasta": 1, "breakfast": 1, "fast food": 1}, .4, {"metro", "tier1", "tier2", "tier3"}, ("Brew Lane", "Bean Theory", "Chai Adda", "Third Window", "Kettle & Crumb", "Monsoon Cup"), ("Cafe", "Coffee House", "Roasters", "Cafe & Bakes")),
    "street":    ({"street food": 5, "snacks": 4, "sandwiches": 1, "beverages": 1, "indian sweets": 1}, .85, None, ("Chaat Gali", "Chowpatty Lane", "Golgappa Point", "Masala Cart", "Tikki Corner", "Bhel Basket"), ("Chaat Bhandar", "Corner", "Snacks", "Street Kitchen")),
    "sweets":    ({"indian sweets": 6, "snacks": 3, "beverages": 1, "desserts": 1}, .95, None, ("Mithas", "Kesar Mithai", "Ghee Lane", "Chashni", "Meetha Mahal", "Rasbhari"), ("Sweets", "Mithai Bhandar", "Sweets & Snacks", "Misthan")),
    "regional":  ({"regional specials": 7, "thali": 2, "rice & dal": 1, "curries": 1, "indian sweets": 1}, .4, None, ("Ghar Ka Swad", "Desi Thaal", "Maati Rasoi", "Aangan", "Chulha Chowki", "Rasoighar"), ("Kitchen", "Bhojanalaya", "Thali House", "Rasoi")),
    "momos":     ({"momos": 6, "rolls": 3, "chinese": 1, "beverages": 1}, .2, None, ("Momo Lane", "Dumpling Hut", "Steam Basket", "Himalayan Steam", "Momo Point", "Thukpa Corner"), ("Momos", "Kitchen", "Express", "Corner")),
    "rolls":     ({"rolls": 7, "kebabs & grills": 2, "fast food": 1, "beverages": 1}, .1, None, ("Roll Lane", "Kathi Corner", "Wrap Street", "Paratha Roll Co.", "Tikka Wrap", "Roll Junction"), ("Rolls", "Kitchen", "Express", "Corner")),
    "juice":     ({"beverages": 8, "ice creams": 2, "desserts": 1}, 1.0, None, ("Fresh Squeeze", "Shake Lane", "Juice Junction", "Cool Sip", "Fruit Basket", "Lassi Point"), ("Juice Bar", "Shakes", "Juice Centre", "& Co.")),
    "bakery":    ({"bakery": 5, "desserts": 3, "ice creams": 2, "beverages": 1}, .6, None, ("Oven Fresh", "Crumb Lane", "Butter Crust", "Sugar Loaf", "Whisk Lane", "Cocoa Crumb"), ("Bakers", "Bakery", "Patisserie", "Cakes")),
    "healthy":   ({"healthy food": 5, "soups & salads": 3, "beverages": 2}, .4, {"metro", "tier1", "tier2"}, ("Green Bowl", "Fit Plate", "Millet Lane", "Salad Theory", "Protein Pot", "Lean Kitchen"), ("Kitchen", "Bowls", "Co.", "Eatery")),
    "seafood":   ({"curries": 4, "regional specials": 3, "rice & dal": 1, "biryani": 1}, 0.0, None, ("Coastal Catch", "Tide Lane", "Fisherman's Cove", "Koliwada Lane", "Bay Leaf Coast", "Konkan Catch"), ("Seafood", "Kitchen", "Fish Curry House", "Coast")),
    "family":    ({"north indian": 2, "curries": 3, "chinese": 2, "indian breads": 2, "biryani": 2, "rice & dal": 1, "desserts": 1, "beverages": 1}, .3, None, ("Family Feast", "Sagar Lane", "Spice Route Lane", "Urban Tadka", "Annapurna Lane", "Royal Spoon"), ("Restaurant", "Family Restaurant", "Dining", "Kitchen")),
    "global":    ({"asian": 4, "mexican": 2, "middle eastern": 2, "pasta": 1, "beverages": 1}, .2, {"metro", "tier1"}, ("Seoul Lane", "Bangkok Street", "Taco Lane", "Shawarma Street", "Pho Corner", "Sushi Lane"), ("Kitchen", "Eatery", "Bowl Co.", "Street")),
    "grill":     ({"kebabs & grills": 6, "rolls": 2, "indian breads": 1, "curries": 1}, .05, None, ("Seekh Lane", "Angaar", "Tandoor Nights", "Grill Lane", "Kebab Street", "Koyla Kebab"), ("Kebabs", "Grill", "Kitchen", "Tandoor")),
    "icecream":  ({"ice creams": 7, "desserts": 2, "beverages": 1}, 1.0, None, ("Scoop Lane", "Kulfi Gali", "Frozen Spoon", "Cone Corner", "Sundae Street", "Gelato Lane"), ("Creamery", "Ice Creams", "Parlour", "Scoops")),
}
BASE_W = {"biryani": 9, "tiffin": 6, "dhaba": 9, "chinese": 9, "pizza": 6, "burgers": 5, "cafe": 6, "street": 7, "sweets": 6, "regional": 8,
          "momos": 5, "rolls": 5, "juice": 4, "bakery": 4, "healthy": 2, "seafood": 3, "family": 9, "global": 2, "grill": 4, "icecream": 3}


# Everyday dishes that most outlets of the matching kind actually sell. Without this, menus were sampled from each
# section's pool with a positional bias, so staples like Masala Dosa ended up on only ~80 of 100k listings.
# Names are exact canonical names from dishes.json; weight STAPLE_WEIGHT vs 1 in the weighted half of the picks.
STAPLE_WEIGHT = 12
STAPLES = {
    "Masala Dosa", "Plain Dosa", "Idli", "Medu Vada", "Rava Dosa", "Onion Uttapam", "Upma", "Ven Pongal", "Mysore Masala Dosa",
    "Ghee Roast Dosa", "Sambar Vada", "Idli Vada Combo",
    "Chicken Biryani", "Veg Biryani", "Mutton Biryani", "Hyderabadi Chicken Dum Biryani", "Egg Biryani", "Paneer Biryani", "Chicken Dum Biryani",
    "Paneer Butter Masala", "Butter Chicken", "Dal Makhani", "Kadai Paneer", "Chicken Curry", "Palak Paneer", "Chana Masala", "Dal Tadka",
    "Yellow Dal Fry", "Shahi Paneer", "Chicken Tikka Masala", "Malai Kofta", "Egg Curry", "Chole Bhature", "Rajma Chawal", "Aloo Paratha",
    "Butter Naan", "Tandoori Roti", "Garlic Naan", "Plain Naan", "Butter Roti", "Jeera Rice", "Steamed Rice", "Veg Pulao", "Curd Rice",
    "Dal Khichdi", "Lemon Rice",
    "Veg Fried Rice", "Veg Hakka Noodles", "Chicken Fried Rice", "Chicken Hakka Noodles", "Veg Manchurian Dry", "Veg Manchurian Gravy",
    "Chilli Chicken Dry", "Chilli Paneer Dry", "Gobi Manchurian Dry", "Chicken Manchurian Dry", "Veg Spring Roll", "Veg Hot and Sour Soup",
    "Margherita Pizza", "Farmhouse Pizza", "Paneer Tikka Pizza", "Chicken Tikka Pizza", "Pepperoni Pizza",
    "Veg Burger", "Chicken Burger", "Aloo Tikki Burger", "Paneer Burger", "French Fries", "Peri Peri Fries", "Chicken Nuggets", "Garlic Bread",
    "Pani Puri", "Pav Bhaji", "Vada Pav", "Samosa", "Bhel Puri", "Sev Puri", "Dahi Puri", "Aloo Tikki Chaat", "Papdi Chaat", "Dabeli", "Kachori",
    "Mix Pakora", "Dhokla", "Bread Pakora", "Misal Pav", "Poha",
    "Masala Chai", "Filter Coffee", "Cold Coffee", "Sweet Lassi", "Mango Lassi", "Fresh Lime Soda", "Masala Chaas", "Badam Milk",
    "Gulab Jamun", "Rasgulla", "Kaju Katli", "Rasmalai", "Jalebi", "Gajar Ka Halwa", "Chocolate Brownie",
    "Veg Steamed Momos", "Chicken Steamed Momos", "Veg Fried Momos", "Chicken Fried Momos", "Chicken Kathi Roll", "Paneer Kathi Roll", "Egg Roll",
    "Chicken Tikka", "Paneer Tikka", "Tandoori Chicken", "Chicken Seekh Kebab", "Hara Bhara Kebab",
    "Masala Omelette", "Bread Omelette", "Puri Bhaji", "Veg Thali", "South Indian Thali", "Gujarati Thali", "Chicken Thali", "Fish Thali",
    "Veg Sandwich", "Veg Grilled Sandwich", "Veg Club Sandwich", "Bombay Sandwich", "Cream of Tomato Soup", "Veg Sweet Corn Soup",
    "Veg Manchow Soup", "Vanilla Ice Cream Scoop", "Chocolate Ice Cream Scoop", "Malai Kulfi", "Black Forest Cake", "Veg Puff",
    "Fish Curry", "Prawn Curry",
}


# Core items: what nearly every outlet of a kind sells (name, probability). Added first, still subject to the
# veg-only / regional / restricted rules in MenuPicker.allowed(); the rest of the menu is sampled as before.
ARCH_CORE = {
    "tiffin": [("Masala Dosa", .9), ("Idli", .9), ("Medu Vada", .8), ("Plain Dosa", .7), ("Filter Coffee", .6), ("Rava Dosa", .4), ("Onion Uttapam", .4), ("Upma", .3)],
    "biryani": [("Chicken Biryani", .9), ("Veg Biryani", .7), ("Mutton Biryani", .6), ("Egg Biryani", .4)],
    "dhaba": [("Dal Makhani", .8), ("Paneer Butter Masala", .7), ("Butter Naan", .8), ("Tandoori Roti", .8), ("Jeera Rice", .6), ("Butter Chicken", .5), ("Dal Tadka", .5)],
    "family": [("Paneer Butter Masala", .7), ("Butter Naan", .7), ("Veg Fried Rice", .5), ("Dal Tadka", .5), ("Jeera Rice", .4), ("Chicken Biryani", .4)],
    "chinese": [("Veg Fried Rice", .9), ("Veg Hakka Noodles", .9), ("Veg Manchurian Dry", .7), ("Chilli Chicken Dry", .6), ("Chicken Fried Rice", .6), ("Chilli Paneer Dry", .5)],
    "pizza": [("Margherita Pizza", .95), ("Farmhouse Pizza", .7), ("Paneer Tikka Pizza", .5), ("Garlic Bread", .6)],
    "burgers": [("Veg Burger", .9), ("Aloo Tikki Burger", .7), ("Chicken Burger", .7), ("French Fries", .8)],
    "street": [("Pani Puri", .8), ("Pav Bhaji", .7), ("Bhel Puri", .6), ("Sev Puri", .5), ("Samosa", .5), ("Vada Pav", .5)],
    "sweets": [("Gulab Jamun", .8), ("Rasgulla", .6), ("Kaju Katli", .6), ("Samosa", .4), ("Jalebi", .5)],
    "momos": [("Veg Steamed Momos", .9), ("Chicken Steamed Momos", .8), ("Veg Fried Momos", .6)],
    "rolls": [("Chicken Kathi Roll", .8), ("Paneer Kathi Roll", .8), ("Egg Roll", .7)],
    "cafe": [("Cold Coffee", .8), ("Veg Sandwich", .6), ("Masala Chai", .5), ("Chocolate Brownie", .4)],
    "juice": [("Fresh Lime Soda", .7), ("Mango Lassi", .5), ("Sweet Lassi", .5), ("Cold Coffee", .4)],
    "grill": [("Chicken Tikka", .9), ("Tandoori Chicken", .8), ("Paneer Tikka", .7), ("Chicken Seekh Kebab", .6)],
    "bakery": [("Veg Puff", .7), ("Black Forest Cake", .6), ("Chocolate Brownie", .5)],
    "icecream": [("Vanilla Ice Cream Scoop", .8), ("Chocolate Ice Cream Scoop", .8), ("Malai Kulfi", .5)],
}


# Dishes whose cuisine has a home region but which are sold all over India today (generic biryanis, momos, kathi
# rolls, tandoor items, butter chicken, lassi ...). They keep their recorded origin (cuisine / regionalStates) but the
# home-state menu rule does not apply to them. Truly regional dishes (Misal Pav, Ven Pongal, Gujarati Thali ...) are
# deliberately NOT listed here.
NATIONWIDE = {
    "Chicken Biryani", "Veg Biryani", "Mutton Biryani", "Egg Biryani", "Paneer Biryani", "Chicken Dum Biryani", "Hyderabadi Chicken Dum Biryani",
    "Veg Steamed Momos", "Chicken Steamed Momos", "Veg Fried Momos", "Chicken Fried Momos", "Chicken Kathi Roll", "Paneer Kathi Roll",
    "Chicken Seekh Kebab", "Chicken Tikka", "Paneer Tikka", "Chicken Tikka Masala", "Tandoori Chicken", "Butter Chicken", "Chole Bhature",
    "Rajma Chawal", "Aloo Tikki Chaat", "Mango Lassi", "Sweet Lassi", "Gajar Ka Halwa",
}


def h(*parts):
    return int(hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest()[:12], 16)


def arch_weights(state, tier):
    w = dict(BASE_W)
    if state in SOUTH:
        w["tiffin"] *= 3.5; w["biryani"] *= 1.4; w["dhaba"] *= .4
    if state in NE:
        w["momos"] *= 3; w["regional"] *= 1.6; w["pizza"] *= .6; w["tiffin"] *= .3
    if state in HIGH_VEG:
        w["sweets"] *= 1.8; w["street"] *= 1.5; w["dhaba"] *= 1.3
    if state in {"WB", "OD", "BR", "JH", "AS", "TR"}:
        w["rolls"] *= 1.8; w["sweets"] *= 1.5
    if state in COASTAL:
        w["seafood"] *= 2.5
    else:
        w["seafood"] = 0
    for a, (_, _, tiers, *_r) in ARCH.items():
        if tiers and tier not in tiers:
            w[a] = 0
    if tier == "town":
        w["global"] = 0; w["healthy"] = 0; w["cafe"] *= .4
    return w


def wchoice(rng, weights):
    items = [(k, v) for k, v in weights.items() if v > 0]
    t = rng.random() * sum(v for _, v in items)
    for k, v in items:
        t -= v
        if t <= 0:
            return k
    return items[-1][0]


def jitter(rng, lat, lng, max_m=600):
    d = rng.uniform(80, max_m)
    b = rng.uniform(0, 2 * math.pi)
    return round(lat + d * math.cos(b) / 111_320, 6), round(lng + d * math.sin(b) / (111_320 * math.cos(math.radians(lat))), 6)


def price_paise(rng, rs_range, tier, level):
    lo, hi = rs_range
    base = rng.uniform(lo, hi) * TIER_PRICE[tier] * level
    rs = max(15, int(round(base / 10.0) * 10) - (1 if base > 60 else 0))  # e.g. 249, 180
    return rs * 100


def load():
    cities = json.loads((IND / "geo" / "cities.json").read_text(encoding="utf-8"))
    locs = defaultdict(list)
    with gzip.open(IND / "geo" / "localities.jsonl.gz", "rt", encoding="utf-8") as f:
        for line in f:
            l = json.loads(line)
            if l["cityId"]:
                locs[l["cityId"]].append(l)
    dishes = json.loads((IND / "dishes.json").read_text(encoding="utf-8"))
    cuisines = {c["cuisineId"]: c for c in json.loads((IND / "cuisines.json").read_text(encoding="utf-8"))}
    return cities, locs, dishes, cuisines


def select_cities(cities, locs, mode):
    """Cities with real localities only. Every state/UT's largest city first, then by population."""
    have = [c for c in cities if locs.get(c["cityId"])]
    have.sort(key=lambda c: -(c["population"] or 0))
    chosen, seen = [], set()
    for c in have:  # largest city of every state / UT
        if c["stateId"] not in seen:
            seen.add(c["stateId"])
            chosen.append(c)
    for c in have:
        if len(chosen) >= MODE_CITY_LIMIT[mode]:
            break
        if c not in chosen:
            chosen.append(c)
    return chosen


def allocate(chosen, target_restaurants):
    w = {c["cityId"]: (c["population"] or 5000) ** 0.75 for c in chosen}  # metros get markedly denser coverage
    tot = sum(w.values())
    return {cid: max(3, round(target_restaurants * v / tot)) for cid, v in w.items()}


class MenuPicker:
    def __init__(self, dishes, cuisines):
        self.by_section = defaultdict(list)
        for d in dishes:
            self.by_section[d["section"]].append(d)
        self.cuisines = cuisines
        self.by_name = {d["canonicalName"]: d for d in dishes}
        missing = (STAPLES | NATIONWIDE | {n for v in ARCH_CORE.values() for n, _ in v}) - set(self.by_name)
        if missing:
            raise SystemExit(f"STAPLES not in dishes.json: {sorted(missing)}")

    def allowed(self, d, state, tier, veg_only, arch):
        if veg_only and d["foodType"] != "veg":
            return False
        if d["restrictedToStates"] and state not in d["restrictedToStates"]:
            return False
        if d["canonicalName"] in NATIONWIDE:
            return True
        if d["regionalStates"] and state not in d["regionalStates"]:
            return False  # regional specialities are only menued in their own states
        home = self.cuisines[d["cuisineId"]]["homeStates"]
        kind = self.cuisines[d["cuisineId"]]["kind"]
        if home and state not in home and not (kind in ("international", "pan-indian") and tier in ("metro", "tier1")) and arch != "family":
            if kind == "regional":
                return False
            if tier not in ("metro", "tier1"):
                return False
        if arch == "seafood" and d["mainProtein"] not in SEAFOOD:
            return False
        return True

    def pick(self, rng, arch, state, tier, veg_only, n):
        weights = ARCH[arch][0]
        pools = {s: [d for d in self.by_section.get(s, []) if self.allowed(d, state, tier, veg_only, arch)] for s in weights}
        if arch in ("regional", "seafood") and not pools.get("regional specials"):
            return []
        menu, used, tries = [], set(), 0
        for name, prob in ARCH_CORE.get(arch, []):
            d = self.by_name[name]
            if len(menu) < n and rng.random() < prob and self.allowed(d, state, tier, veg_only, arch):
                used.add(d["dishId"])
                menu.append(d)
        while len(menu) < n and tries < n * 12:
            tries += 1
            s = wchoice(rng, {k: v for k, v in weights.items() if pools.get(k)}) if any(pools.values()) else None
            if not s:
                break
            pool = pools[s]
            # half the picks favour everyday staples, half are uniform so menus stay varied
            d = rng.choices(pool, weights=[STAPLE_WEIGHT if x["canonicalName"] in STAPLES else 1 for x in pool], k=1)[0] if rng.random() < .5 else rng.choice(pool)
            if d["dishId"] in used:
                continue
            used.add(d["dishId"])
            menu.append(d)
        return menu


def build(mode, seed):
    cities, locs, dishes, cuisines = load()
    picker = MenuPicker(dishes, cuisines)
    now = datetime.now(timezone.utc).replace(microsecond=0)
    stamp = now.isoformat()
    # nested allocation: compute every smaller mode first so counts never shrink
    alloc = {}
    for m in MODES:
        chosen_m = select_cities(cities, locs, m)
        a = allocate(chosen_m, MODES[m] / 15.0)  # ~15-20 listings per outlet; generation stops at the target
        for cid, n in a.items():
            alloc.setdefault(m, {})[cid] = max(n, max((alloc[p].get(cid, 0) for p in alloc if p != m), default=0))
        if m == mode:
            chosen = chosen_m
            break
    mode_rank = {m: i for i, m in enumerate(MODES)}
    first_mode = {}
    for m in MODES:
        for cid, n in alloc.get(m, {}).items():
            for k in range(n):
                first_mode.setdefault((cid, k), m)

    restaurants, plist, mlist = [], [], []
    target = MODES[mode]
    goods = {}
    for c in chosen:
        cl = sorted(locs[c["cityId"]], key=lambda l: (l["coordinateQuality"] != "matched", l["localityId"]))
        good = [l for l in cl if l["coordinateQuality"] in ("matched", "gazetteer-name-match")] or cl
        # outlets concentrate where people are: weight localities by closeness to the city centre
        scale = max(2.0, c["radiusKm"] * 0.3)
        wts = [math.exp(-math.hypot((l["lat"] - c["lat"]) * 111.0, (l["lng"] - c["lng"]) * 111.0 * math.cos(math.radians(c["lat"]))) / scale) for l in good]
        goods[c["cityId"]] = (good, wts)
    # proportional interleave: the k-th of n outlets is placed at fraction (k+0.5)/n, so a size cap trims every city evenly
    slots = sorted(((k, i, c) for i, c in enumerate(chosen) for k in range(alloc[mode][c["cityId"]])), key=lambda x: ((x[0] + 0.5) / alloc[mode][x[2]["cityId"]], x[1]))
    for k, _i, c in slots:
        good, wts = goods[c["cityId"]]
        rng = random.Random(h(seed, c["cityId"], k))
        loc = rng.choices(good, weights=wts, k=1)[0]
        arch = wchoice(rng, arch_weights(c["stateId"], c["tier"]))
        veg_only = rng.random() < (ARCH[arch][1] + (0.2 if c["stateId"] in HIGH_VEG else 0))
        menu = picker.pick(rng, arch, c["stateId"], c["tier"], veg_only, rng.randint(6, 14))
        if len(menu) < 4:
            arch = "family"
            menu = picker.pick(rng, arch, c["stateId"], c["tier"], veg_only, rng.randint(6, 12))
        if len(menu) < 4:
            continue
        a, b = ARCH[arch][3], ARCH[arch][4]
        name = f"{rng.choice(a)} {rng.choice(b)}"
        rid = f"IN-R-{c['cityId']}-{k:04d}"
        lat, lng = jitter(rng, loc["lat"], loc["lng"])
        level = round(rng.uniform(0.82, 1.35), 2)
        cuis = sorted({d["cuisine"] for d in menu})
        secs = sorted({d["category"] for d in menu})
        ftype = "veg" if all(d["foodType"] == "veg" for d in menu) else "mixed"
        platforms = [p for p, cfg in PLATFORMS.items() if rng.random() < cfg["tiers"][c["tier"]]]
        if not platforms:
            platforms = [rng.choice(["swiggy", "zomato"])]
        restaurants.append({
            "restaurantId": rid, "name": name, "outletName": f"{name} - {loc['locality']}", "normalizedName": re.sub(r"[^a-z0-9]+", " ", name.lower()).strip(),
            "cuisines": cuis, "categories": secs, "foodType": ftype, "archetype": arch,
            "address": f"Synthetic demo outlet near {loc['locality']}, {c['name']}, {c['state']} {loc['pinCode']}",
            "locality": loc["locality"], "localityId": loc["localityId"], "city": c["name"], "cityId": c["cityId"],
            "district": loc["district"], "state": c["state"], "stateId": c["stateId"], "pinCode": loc["pinCode"],
            "location": {"type": "Point", "coordinates": [lng, lat]}, "coordinateBasis": "synthetic outlet placed within 600 m of a GeoNames locality coordinate",
            "localityCoordinateQuality": loc["coordinateQuality"], "cityTier": c["tier"],
            "priceLevel": 1 if level < .95 else 2 if level < 1.12 else 3 if level < 1.25 else 4,
            "openingHours": rng.choice(["07:00-22:30", "11:00-23:00", "11:30-23:30", "12:00-00:30", "08:00-21:00", "17:00-01:00"]),
            "prepMinutes": rng.randint(10, 30), "available": True, "isSynthetic": True, "verificationStatus": "synthetic",
            "dataType": "simulated", "datasetTag": GEN_VERSION, "datasetMode": first_mode.get((c["cityId"], k), mode),
            "source": f"mealscout-india-generator {GEN_VERSION} seed={seed}",
        })
        for p in platforms:
            prng = random.Random(h(seed, rid, p))
            plist.append({"restaurantId": rid, "platformId": p, "externalName": name, "rating": round(min(4.8, max(3.2, prng.gauss(4.0, .3))), 1),
                          "totalReviews": int(prng.lognormvariate(5.2 if c["tier"] in ("metro", "tier1") else 4.3, 1.0)),
                          "avgPrepMinutes": prng.randint(12, 35), "serviceable": None, "orderUrl": PLATFORMS[p]["url"],
                          "dataType": "simulated", "isSynthetic": True, "datasetTag": GEN_VERSION, "source": "synthetic rating (not a real review score)",
                          "collectedAt": stamp})
            mk = prng.uniform(*PLATFORMS[p]["markup"])
            for d in menu:
                drng = random.Random(h(seed, rid, p, d["dishId"]))
                mlist.append({
                    "recordId": f"IN-M-{rid[5:]}-{p}-{d['dishId']}", "restaurantId": rid, "dishId": d["dishId"], "platformId": p,
                    "externalName": d["canonicalName"], "normalizedName": d["normalizedName"],
                    "pricePaise": price_paise(drng, d["referencePriceRange"], c["tier"], level * mk),
                    "packagingPaise": 0 if p == "toing" else drng.choice([0, 500, 1000, 1500, 2000, 2500, 3000]),
                    "portionSize": d["servingSizes"][0], "quantity": 1, "available": drng.random() > .04, "orderUrl": PLATFORMS[p]["url"],
                    "pricingConditions": "Simulated demo price - not a real-time platform price", "dataType": "simulated",
                    "isSynthetic": True, "datasetTag": GEN_VERSION, "source": f"mealscout-india-generator {GEN_VERSION}", "collectedAt": stamp,
                })
        if len(mlist) >= target:
            break
    return restaurants, plist, mlist, chosen, now


FESTIVALS = [  # simulated festival campaigns (dates are the festival dates; the offers themselves are demo)
    ("XMAS", "Christmas", "2026-12-20", "2026-12-26"), ("NY27", "New Year", "2026-12-30", "2027-01-02"),
    ("PONGAL", "Pongal / Makar Sankranti / Lohri / Bihu", "2027-01-12", "2027-01-16"), ("RDAY", "Republic Day", "2027-01-24", "2027-01-27"),
    ("HOLI", "Holi", "2027-03-20", "2027-03-23"), ("EID", "Eid al-Fitr", "2027-03-08", "2027-03-12"),
]


def coupons_for(restaurants, plist, seed):
    rng = random.Random(h(seed, "coupons"))
    out = []
    plats = sorted(PLATFORMS)
    for code, label, start, end in FESTIVALS:
        for p in plats:
            pct = rng.choice([15, 20, 25, 30])
            out.append({"code": f"DEMO-{code}-{p[:3].upper()}", "platformId": p, "discountType": "percentage", "value": pct,
                        "minOrderPaise": rng.choice([19900, 24900, 29900]), "maxDiscountPaise": rng.choice([7500, 10000, 12500]),
                        "campaign": label, "offerKind": "festival", "description": f"{label}: {pct}% off (demo festival offer)",
                        "startsAt": start + "T00:00:00Z", "expiresAt": end + "T23:59:59Z"})
    for p in plats:
        out.append({"code": f"DEMO-UPI-{p[:3].upper()}", "platformId": p, "discountType": "flat", "value": 2500, "minOrderPaise": 14900,
                    "paymentMethod": "upi", "offerKind": "payment-method", "description": "Rs 25 off when paying by UPI (demo)"})
        out.append({"code": f"DEMO-CARD-{p[:3].upper()}", "platformId": p, "discountType": "percentage", "value": 10, "minOrderPaise": 29900,
                    "maxDiscountPaise": 10000, "paymentMethod": "card", "offerKind": "payment-method", "description": "10% off with a card (demo)"})
        out.append({"code": f"DEMO-MEMBER-{p[:3].upper()}", "platformId": p, "discountType": "free_delivery", "value": 0, "minOrderPaise": 19900,
                    "membershipRequired": True, "offerKind": "membership", "description": "Free delivery for members (demo)"})
        # cashback is credited after the order, so it never reduces the amount payable (shown separately in the app)
        out.append({"code": f"DEMO-WALLET-{p[:3].upper()}", "platformId": p, "discountType": "cashback", "value": 10, "minOrderPaise": 19900,
                    "maxDiscountPaise": 5000, "paymentMethod": "wallet", "offerKind": "payment-method",
                    "description": "10% wallet cashback up to Rs 50, credited after delivery (demo)"})
    by_r = defaultdict(list)
    for pl in plist:
        by_r[pl["restaurantId"]].append(pl["platformId"])
    for r in restaurants:
        rr = random.Random(h(seed, "offer", r["restaurantId"]))
        if rr.random() > .3:
            continue
        p = rr.choice(by_r[r["restaurantId"]])
        kind = rr.choice(["percentage", "flat", "bogo", "combo", "free_delivery", "first_order"])
        base = {"platformId": p, "eligibleRestaurantIds": [r["restaurantId"]], "offerKind": "restaurant-specific",
                "code": f"DEMO-{r['restaurantId'][5:].replace('-', '')}-{kind[:4].upper()}"}
        if kind == "percentage":
            v = rr.choice([10, 15, 20, 30, 40, 50])
            base.update(discountType="percentage", value=v, minOrderPaise=rr.choice([14900, 19900, 24900]), maxDiscountPaise=rr.choice([5000, 7500, 10000]),
                        description=f"{v}% off at this outlet (demo)")
        elif kind == "flat":
            v = rr.choice([3000, 5000, 7500, 10000])
            base.update(discountType="flat", value=v, minOrderPaise=v * 4, description=f"Rs {v // 100} off above Rs {v * 4 // 100} (demo)")
        elif kind == "bogo":
            base.update(discountType="bogo", value=0, minOrderPaise=0, description="Buy 1 get 1 on selected items (demo)")
        elif kind == "combo":
            v = rr.choice([2000, 3000, 4000])
            base.update(discountType="combo", value=v, minOrderPaise=0, minItems=2, description=f"Rs {v // 100} off any 2 items ordered together (demo)")
        elif kind == "free_delivery":
            base.update(discountType="free_delivery", value=0, minOrderPaise=rr.choice([9900, 14900, 19900]), description="Free delivery from this outlet (demo)")
        else:
            base.update(discountType="percentage", value=50, minOrderPaise=12900, maxDiscountPaise=10000, firstOrderOnly=True,
                        offerKind="first-order", description="50% off your first order from this outlet (demo)")
        out.append(base)
    for o in out:
        o.setdefault("startsAt", "2026-12-01T00:00:00Z")
        o.setdefault("expiresAt", "2027-03-31T23:59:59Z")
        o.update(verificationStatus="simulated", dataType="simulated", isSynthetic=True, datasetTag=GEN_VERSION, stackable=False,
                 source="mealscout-india-generator (simulated offer - not a live coupon)")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=list(MODES), default="small")
    ap.add_argument("--seed", type=int, default=20261208)
    args = ap.parse_args()
    t0 = datetime.now()
    restaurants, plist, mlist, chosen, now = build(args.mode, args.seed)
    coupons = coupons_for(restaurants, plist, args.seed)
    out = IND / "generated" / args.mode
    out.mkdir(parents=True, exist_ok=True)
    for name, rows in (("restaurants", restaurants), ("platform_listings", plist), ("menu_listings", mlist)):
        with open(out / f"{name}.jsonl", "w", encoding="utf-8") as f:
            for r in rows:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
    (out / "coupons.json").write_text(json.dumps(coupons, ensure_ascii=False, indent=1), encoding="utf-8")
    rmap = {r["restaurantId"]: r for r in restaurants}
    dishes = {d["dishId"]: d for d in json.loads((IND / "dishes.json").read_text(encoding="utf-8"))}
    with open(out / "menu_listings.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["recordId", "platformId", "restaurantId", "restaurant", "city", "state", "pinCode", "dishId", "dish", "cuisine", "category", "foodType", "priceRs", "packagingRs", "dataType"])
        for m in mlist:
            r, d = rmap[m["restaurantId"]], dishes[m["dishId"]]
            w.writerow([m["recordId"], m["platformId"], r["restaurantId"], r["outletName"], r["city"], r["state"], r["pinCode"], d["dishId"], d["canonicalName"], d["cuisine"], d["category"], d["foodType"], m["pricePaise"] / 100, (m["packagingPaise"] or 0) / 100, "simulated"])
    rec_ids = [m["recordId"] for m in mlist]
    report = {
        "mode": args.mode, "seed": args.seed, "generatedAt": now.isoformat(), "seconds": round((datetime.now() - t0).total_seconds(), 1),
        "restaurants": len(restaurants), "platformListings": len(plist), "menuListings": len(mlist), "coupons": len(coupons),
        "cities": len({r["cityId"] for r in restaurants}), "states": len({r["stateId"] for r in restaurants}),
        "localities": len({r["localityId"] for r in restaurants}), "uniqueDishesListed": len({m["dishId"] for m in mlist}),
        "byPlatform": dict(Counter(m["platformId"] for m in mlist)), "byArchetype": dict(Counter(r["archetype"] for r in restaurants).most_common()),
        "byTier": dict(Counter(r["cityTier"] for r in restaurants)), "vegOnlyRestaurants": sum(r["foodType"] == "veg" for r in restaurants),
        "byState": dict(sorted(Counter(r["stateId"] for r in restaurants).items())),
        "validation": {
            "duplicateRecordIds": len(rec_ids) - len(set(rec_ids)),
            "duplicateRestaurantIds": len(restaurants) - len(rmap),
            "listingsWithUnknownDish": sum(m["dishId"] not in dishes for m in mlist),
            "listingsWithUnknownRestaurant": sum(m["restaurantId"] not in rmap for m in mlist),
            "nonPositivePrices": sum(m["pricePaise"] <= 0 for m in mlist),
            "vegRestaurantsWithNonVegItems": sum(1 for m in mlist if rmap[m["restaurantId"]]["foodType"] == "veg" and dishes[m["dishId"]]["foodType"] != "veg"),
            "regionalDishesOutsideHomeState": sum(1 for m in mlist if dishes[m["dishId"]]["regionalStates"] and dishes[m["dishId"]]["canonicalName"] not in NATIONWIDE
                                                  and rmap[m["restaurantId"]]["stateId"] not in dishes[m["dishId"]]["regionalStates"]),
            "nationwideDishesOutsideOriginState": sum(1 for m in mlist if dishes[m["dishId"]]["canonicalName"] in NATIONWIDE and dishes[m["dishId"]]["regionalStates"]
                                                      and rmap[m["restaurantId"]]["stateId"] not in dishes[m["dishId"]]["regionalStates"]),
            "restrictedDishesOutsideAllowedStates": sum(1 for m in mlist if dishes[m["dishId"]]["restrictedToStates"] and rmap[m["restaurantId"]]["stateId"] not in dishes[m["dishId"]]["restrictedToStates"]),
            "allRecordsLabelledSimulated": all(x["dataType"] == "simulated" for x in restaurants + plist + mlist + coupons),
        },
    }
    (out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k != "byState"}, indent=1))


if __name__ == "__main__":
    main()
