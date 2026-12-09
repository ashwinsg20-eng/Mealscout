"""Build the MealScout India dish master, cuisine and category taxonomies.

Outputs (datasets/india/):  cuisines.json  categories.json  dishes.json  dish_report.json
Usage:  python -I -X utf8 scripts/dataset/build_dishes.py

Honesty rules implemented here:
  * Only curated dishes and genuine style x protein / flavour variants (see catalog/families.py) are produced.
    Names are de-duplicated on a normalised key; no numbered / padded duplicates exist.
  * Nutrition is a per-serving CATEGORY-TEMPLATE ESTIMATE (nutrition.basis='category-template-estimate',
    confidence='low'); it is never presented as lab-verified.
  * Allergens / vegan / Jain flags are DERIVED from the listed key ingredients (basis + confidence stored).
  * Existing demo dish IDs (datasets/simulated/dishes.json, D001-D063) are reused when names match.
"""
import json
import re
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from catalog.taxonomy import CUISINES, CATEGORIES, SECTIONS, TEMPLATES, PROTEIN_ADJ  # noqa: E402
from catalog.aliases import LANGS, SPELLINGS  # noqa: E402
from catalog.curated import TEXT  # noqa: E402
from catalog.families import FAMILIES, FLAVOURS, PROTEIN_LABEL, PROTEIN_INGREDIENT  # noqa: E402

OUT = ROOT / "datasets" / "india"
NOW = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
CUISINE_BY_ID = {c.id: c for c in CUISINES}

# ----------------------------------------------------------------------------------------- helpers
def norm(s, strip_parens=False):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    if strip_parens:
        s = re.sub(r"\(.*?\)", " ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(s.split())


def slug(s):
    return norm(s).replace(" ", "-")


MEAT_WORDS = [  # (protein, regex on name+ingredients) checked in order
    ("prawn", r"\b(prawns?|shrimps?|chingri|chingudi|jhinga|kolambi|royyala|eral)\b"),
    ("crab", r"\b(crabs?|nandu|kurlya)\b"),
    ("lobster", r"\blobster\b"), ("clams", r"\b(clams?|tisrya)\b"), ("mussels", r"\b(mussels?|kallummakkaya)\b"),
    ("octopus", r"\b(octopus|squid|calamari)\b"),
    ("fish", r"\b(fish|meen|machha?|macher|maach|ilish|hilsa|pomfret|surmai|kingfish|bombil|bombay duck|tuna|salmon|rohu|bhetki|karimeen|anjal|trout|ladyfish|nga|mas)\b"),
    ("pork", r"\b(pork|pork pepperoni|bacon|sorpotel|pandi|wahan|vawksa|dohneiiong|doh khlieh|smoked pork)\b"),
    ("beef", r"\b(beef|buffalo meat)\b"),
    ("duck", r"\bduck\b"),
    ("mutton", r"\b(mutton|lamb|gosht|maas|mangsho|mansa|keema(?! dosa)|nalli|nihari|raan|paya|rista|gushtaba|yakhni pulao|tabak maaz|galouti(?! kebab veg)|kakori|shami|boti|seekh(?! kebab veg)|meat|mince)\b"),
    ("chicken", r"\b(chicken|murgh?|kozhi|kodi|kombdi|koli|chooza|wings|nuggets)\b"),
    ("egg", r"\b(eggs?|anda|anday|omelette|mutta|muttai|dimer|dim)\b"),
]
EGG_INGREDIENT = re.compile(r"\begg\b")
DAIRY = re.compile(r"\b(milk|paneer|ghee|butter(?!milk alt)|cream|curd|yogurt|yoghurt|cheese|khoya|mawa|chhena|chenna|dahi|malai|rabdi|rabri|buttermilk|lassi|ice cream|kulfi|condensed|mascarpone|ricotta|feta|parmesan|mozzarella|chhurpi|whey|tzatziki|basundi|shrikhand|chaas|custard)\b")
HONEY = re.compile(r"\bhoney\b")
JAIN_EXCLUDE = re.compile(r"\b(onion|garlic|potato|aloo|batata|carrot|beetroot|radish|mooli|ginger|adrak|sweet potato|yam|colocasia|arbi|mushroom|shallots?|spring onion|leek|tapioca|kappa|turnip|garadu|honey|bamboo shoot|cassava|pyaaz|pyaz|kanda|lasun|lasooni|jimikand|suran)\b")
ALLERGENS = {
    "milk": DAIRY,
    "gluten": re.compile(r"\b(wheat|maida|atta|bread|pav|pao|bun|buns|semolina|rava|sooji|suji|noodles|pasta|penne|spaghetti|macaroni|lasagna|naan|roti|paratha|parotta|porotta|kulcha|bhatura|bhature|puri|luchi|barley|vermicelli|seviyan|semiya|soy sauce|pizza base|pizza dough|tortilla|pita|kuboos|baguette|croissant|crepe|pastry|phyllo|kataifi|breadcrumbs|biscuit|cookies?|cake|sponge|cornflakes|dumpling wrapper|wrapper|bao|ladyfinger|samosa|kachori|baati|bafla|dalia|broken wheat|oats|bulgur|croutons|ciabatta|sourdough|waffle|pancake|khakhra|gujiya|ghevar|malpua|balushahi|khaja|sheermal|girda|khambir|tingmo|skyu|thukpa|momos?|sub roll|wafers?|batter|flour)\b"),
    "peanut": re.compile(r"\b(peanuts?|groundnut|chikki|kadalai)\b"),
    "tree nuts": re.compile(r"\b(cashew|kaju|almonds?|badam|pistachio|pista|walnut|hazelnut|nuts|dry fruits?|dryfruit|pine nut)\b"),
    "sesame": re.compile(r"\b(sesame|til|tahini|gingelly)\b"),
    "soy": re.compile(r"\b(soy|soya|tofu|edamame|soybean|kinema|axone|tungrymbai|miso|hoisin)\b"),
    "egg": re.compile(r"\b(egg|eggs|omelette|mayonnaise|mayo|egg white|egg yolk|meringue)\b"),
    "fish": re.compile(r"\b(fish|tuna|salmon|hilsa|pomfret|kingfish|anchovy|fish sauce|bombay duck|ladyfish|trout|rohu|bhetki)\b"),
    "crustaceans": re.compile(r"\b(prawns?|shrimp|crab|lobster)\b"),
    "molluscs": re.compile(r"\b(clams?|mussels?|octopus|squid|oyster)\b"),
    "mustard": re.compile(r"\b(mustard|kasundi|shorshe|sarson)\b"),
}
# ingredient strings that look like allergens but are not
NOT_GLUTEN = re.compile(r"\b(rice noodles|glass noodles|rice paper|rice ada|rice wafers|rice cakes|gram flour|rice flour|maize flour|corn flour|cornflour|millet flour|jowar flour|sorghum flour|pearl millet flour|finger millet flour|buckwheat|bajra flour|ragi flour|tapioca flour|rice batter|ragi|jowar|bajra)\b")

SERVINGS = {
    "biryani": ["half", "full", "family pack (3-4)"], "pizza": ["regular 7\"", "medium 10\"", "large 13\""],
    "beverages": ["regular 300 ml", "large 450 ml"], "curries": ["half", "full"], "north indian": ["half", "full"],
    "indian breads": ["1 pc", "2 pcs"], "indian sweets": ["2 pcs", "250 g", "500 g"], "momos": ["6 pcs", "10 pcs"],
    "kebabs & grills": ["half (4 pcs)", "full (8 pcs)"], "chinese": ["half", "full"], "bakery": ["1 pc"],
    "ice creams": ["1 scoop", "2 scoops"], "thali": ["1 thali"], "rice & dal": ["half", "full"],
}
PREP = [("tandoor", r"tandoor|tikka|seekh|kebab|kabab|tangdi|malai tikka|angara|kalmi|boti"), ("dum", r"\bdum\b|biryani|haleem|nihari"),
        ("deep-fried", r"fried|fry|pakora|pakoda|bhaji|bajji|samosa|kachori|vada|vade|bonda|65|lollipop|fritter|puri|bhatura|jalebi|nuggets|popcorn|chips|fries|cutlet|kabiraji|chop|wings|crispy|kurkure|churros|donut"),
        ("steamed", r"steamed|idli|momos|dhokla|puttu|idiyappam|modak|patrode|dim sum|bao|gyoza|pitha|kadubu"),
        ("griddle", r"dosa|uttapam|paratha|chilla|roti|thepla|pesarattu|tawa|omelette|toast|crepe|pancake|waffle|appam|bhakri|rotla|rotti"),
        ("baked", r"pizza|cake|pastry|brownie|cookies|muffin|puff|croissant|lasagna|baked|calzone|bread|pie|quiche|garlic bread|cheesecake"),
        ("grilled", r"grilled|sizzler|steak|panini|al faham|bbq|shish|shawarma|doner"),
        ("raw / assembled", r"salad|chaat|bhel|pani puri|sev puri|dahi puri|puri|juice|shake|lassi|smoothie|sharbat|mocktail|soda|chaas|raita|sushi|kimbap"),
        ("brewed", r"tea|chai|coffee|kahwa|latte|cappuccino|espresso|americano|mocha"),
        ("frozen", r"ice cream|kulfi|sundae|falooda"),
        ("simmered curry", r"curry|masala|korma|kadai|handi|makhani|makhanwala|butter masala|jalfrezi|do pyaza|bhuna|kalia|jhol|kosha|rezala|stew|roast|sukka|xacuti|vindaloo|saag|palak|dal|rajma|chole|kadhi|sambar|rasam|kuzhambu|gravy|manchurian|chilli")]
SPICE_WORDS = ["mild", "mild", "medium", "hot", "very hot"]
ART = {"biryani": "biryani", "pizza": "pizza", "burgers": "burgers", "momos": "momos", "south indian": "south indian", "rolls": "rolls",
       "thali": "thali", "desserts": "desserts", "beverages": "beverages", "chinese": "chinese", "sandwiches": "sandwiches",
       "snacks": "snacks", "fast food": "fast food", "healthy food": "healthy food", "north indian": "north indian",
       "breakfast": "breakfast", "curries": "north indian", "indian breads": "north indian", "rice & dal": "thali",
       "seafood": "north indian", "street food": "snacks", "indian sweets": "desserts", "bakery": "desserts", "ice creams": "desserts",
       "soups & salads": "healthy food", "regional specials": "thali", "pasta": "fast food", "asian": "chinese",
       "middle eastern": "rolls", "mexican": "fast food", "kebabs & grills": "north indian"}
# legacy UI category for each section (the existing frontend filters on these 16)
LEGACY_CATEGORY = {"curries": "north indian", "indian breads": "north indian", "rice & dal": "north indian", "seafood": "north indian",
                   "kebabs & grills": "north indian", "street food": "snacks", "indian sweets": "desserts", "bakery": "desserts",
                   "ice creams": "desserts", "soups & salads": "healthy food", "regional specials": "thali", "pasta": "fast food",
                   "asian": "chinese", "middle eastern": "rolls", "mexican": "fast food"}
JAIN_SAFE_SECTIONS = {"beverages", "indian sweets", "desserts", "bakery", "ice creams"}
NONVEG = {"chicken", "mutton", "fish", "prawn", "pork", "beef", "crab", "duck", "lobster", "clams", "mussels", "octopus"}
RESTRICTED = {"beef": ["KL", "GA", "NL", "MZ", "ML", "AR", "SK", "TR"],  # where beef dishes are commonly sold; elsewhere not menued
              "pork": ["NL", "MN", "MZ", "ML", "AR", "AS", "SK", "TR", "GA", "KA", "KL", "WB", "MH", "DL", "TN", "TG", "PY", "LA"]}


# ----------------------------------------------------------------------------------------- parse curated
def parse_curated():
    rows, defaults = [], None
    for raw in TEXT.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("@"):
            parts = [p.strip() for p in line[1:].split("|")]
            parts += [""] * (4 - len(parts))
            defaults = dict(section=parts[0], cuisine=parts[1], states=[s for s in parts[2].split(",") if s],
                            cats=[c for c in parts[3].split("/") if c])
            continue
        name, ing, opt = ([p.strip() for p in line.split("|")] + ["", ""])[:3]
        opts = {}
        for kv in [o.strip() for o in opt.split(";") if o.strip()]:
            k, _, v = kv.partition("=")
            opts[k.strip()] = v.strip()
        rows.append(dict(name=name, ingredients=[i.strip() for i in ing.split(",") if i.strip()],
                         section=opts.get("section", defaults["section"]), cuisine=defaults["cuisine"],
                         states=list(defaults["states"]), cats=defaults["cats"] + [c for c in opts.get("cats", "").split("/") if c],
                         spice=int(opts.get("spice", 1)), season=opts.get("season"), protein=opts.get("p"),
                         aka=[a.strip() for a in opts.get("aka", "").split("/") if a.strip()], desc=opts.get("desc"),
                         origin="curated"))
    return rows


def expand_families():
    rows = []
    for tpl, section, cuisine, spice, extra, proteins, opts in FAMILIES:
        for p in proteins:
            name = tpl.format(p=PROTEIN_LABEL[p]).replace("  ", " ").strip()
            ing = [i for i in (PROTEIN_INGREDIENT[p] + "," + extra).split(",") if i]
            rows.append(dict(name=name, ingredients=ing, section=section, cuisine=cuisine, states=[],
                             cats=[c for c in opts.get("cats", "").split("/") if c], spice=spice, season=opts.get("season"),
                             protein=None, aka=[], desc=None, origin="variant-family", family=tpl))
    for tpl, section, cuisine, base, flavours, opts in FLAVOURS:
        for f in flavours:
            name = tpl.format(f=f)
            rows.append(dict(name=name, ingredients=[i for i in (f.lower() + "," + base).split(",") if i], section=section,
                             cuisine=cuisine, states=[], cats=[c for c in opts.get("cats", "").split("/") if c], spice=0 if section in ("beverages", "ice creams", "bakery", "desserts", "indian sweets") else 1,
                             season=opts.get("season"), protein=None, aka=[], desc=None, origin="flavour-family", family=tpl))
    return rows


# ----------------------------------------------------------------------------------------- enrich
def detect_protein(r):
    if r.get("protein"):
        return r["protein"]
    text = norm(r["name"]) + " | " + " ".join(r["ingredients"]).lower()
    name = norm(r["name"])
    if re.search(r"\b(veg|paneer|jain|soya|mushroom|aloo|gobi|tofu|falafel)\b", name) and not re.search(r"\b(chicken|mutton|fish|prawn|egg|keema|pork|beef|crab)\b", name):
        return "veg"
    for scope in (name, text):  # the dish name decides first (e.g. 'Chicken Pepperoni Pizza' is chicken)
        for prot, rx in MEAT_WORDS:
            if re.search(rx, scope):
                return prot
    return "veg"


def food_type(prot, ingredients):
    if prot in NONVEG:
        return "non-veg"
    if prot == "egg" or any(EGG_INGREDIENT.search(i) for i in ingredients):
        return "egg"
    return "veg"


def allergens(text):
    found = []
    for a, rx in ALLERGENS.items():
        if a == "gluten":
            t = NOT_GLUTEN.sub(" ", text)
            if rx.search(t):
                found.append(a)
        elif rx.search(text):
            found.append(a)
    return found


def prep_style(name):
    n = norm(name)
    for style, rx in PREP:
        if re.search(rx, n):
            return style
    return "cooked"


def nutrition(section, prot):
    (kcal, pro, carb, fat), _ = TEMPLATES.get(section, TEMPLATES["regional specials"])
    km, pm = PROTEIN_ADJ.get(prot, (1.0, 1.0)) if section not in ("beverages", "ice creams", "bakery", "desserts", "indian sweets") else (1.0, 1.0)
    return {"calories": round(kcal * km / 10) * 10, "proteinG": round(pro * pm), "carbsG": round(carb * (1 if km >= 1 else km)),
            "fatG": round(fat * km), "per": "1 regular serving", "basis": "category-template-estimate", "confidence": "low",
            "note": "Estimated from the dish category; actual values vary by recipe and portion. Not lab-verified."}


def native_aliases(name):
    words = norm(name).split()
    out = []
    for lang, table in LANGS.items():
        if words and all(w in table for w in words):
            out.append({"lang": lang, "text": " ".join(table[w] for w in words), "source": "editorial-transliteration"})
    # de-dup identical script strings across languages (hi/mr share Devanagari)
    seen, res = set(), []
    for a in out:
        if a["text"] not in seen:
            seen.add(a["text"])
            res.append(a)
    return res


def spelling_aliases(name):
    words = norm(name).split()
    out = set()
    for i, w in enumerate(words):
        for v in SPELLINGS.get(w, []):
            out.add(" ".join(words[:i] + [v] + words[i + 1:]))
    return sorted(out)[:8]


def describe(r, prot, ft):
    if r.get("desc"):
        return r["desc"]
    c = CUISINE_BY_ID.get(r["cuisine"])
    cname = c.name if c else r["cuisine"].title()
    ing = ", ".join(r["ingredients"][:4])
    kind = {"veg": "Vegetarian", "egg": "Egg", "non-veg": "Non-vegetarian"}[ft]
    return f"{kind} {cname} dish ({r['section']}) made with {ing}."


def build():
    legacy = json.loads((ROOT / "datasets" / "simulated" / "dishes.json").read_text(encoding="utf-8"))
    legacy_by_key = {}
    for d in legacy:
        legacy_by_key.setdefault(norm(d["canonicalName"], True), []).append(d)

    rows = parse_curated() + expand_families()
    # also keep every legacy dish name reachable: add legacy names (portion-stripped) that are not otherwise present
    keys = {norm(r["name"]) for r in rows}
    for d in legacy:
        k = norm(d["canonicalName"], True)
        if k not in keys:
            keys.add(k)
            rows.append(dict(name=re.sub(r"\s*\(.*?\)", "", d["canonicalName"]).strip(), ingredients=d.get("ingredients", []),
                             section=d["category"], cuisine=slug(d["cuisine"]) if slug(d["cuisine"]) in CUISINE_BY_ID else "north-indian",
                             states=[], cats=["combos"] if d.get("isCombo") else [], spice=1, season=None, protein=None, aka=[],
                             desc=d.get("description"), origin="legacy-demo"))

    dishes, seen, dupes, n = [], {}, [], 0
    for r in rows:
        k = norm(r["name"])
        if k in seen:
            dupes.append(r["name"])
            continue
        seen[k] = True
        if r["cuisine"] not in CUISINE_BY_ID:
            raise SystemExit(f"unknown cuisine {r['cuisine']} for {r['name']}")
        prot = detect_protein(r)
        ft = food_type(prot, r["ingredients"])
        text = " ".join(r["ingredients"]).lower() + " " + k
        alg = allergens(text)
        vegan = ft == "veg" and "milk" not in alg and not HONEY.search(text) and "egg" not in alg
        if "vegan" in r["cats"] and not vegan:
            vegan = False  # ingredient evidence wins over an editorial tag
        # Jain: True only where the whole category is normally Jain-compatible or the dish is explicitly Jain;
        # False when a listed ingredient rules it out; None (unknown - recipes vary, ask the restaurant) otherwise.
        if ft != "veg" or JAIN_EXCLUDE.search(text):
            jain = False
        elif "jain" in k or r["section"] in JAIN_SAFE_SECTIONS:
            jain = True
        else:
            jain = None
        legacy_ids = [d["dishId"] for d in legacy_by_key.get(k, [])]
        if legacy_ids:
            did = legacy_ids[0]
        else:
            n += 1
            did = f"IN-D{n:05d}"
        section = r["section"] if r["section"] in TEMPLATES else "regional specials"
        cats = set(r["cats"])
        cats.discard("vegan")
        if vegan:
            cats.add("vegan")
        if ft == "veg":
            cats.add("vegetarian")
        if jain is True:
            cats.add("jain")
        if "chocolate" in k or "cocoa" in text:
            cats.add("chocolates")
        if section in ("rice & dal", "biryani") or re.search(r"\b(rice|pulao|bhaat|bhat|annam|chawal|khichdi|khichuri)\b", k):
            cats.add("rice dishes")
        if prot in ("chicken",):
            cats.add("chicken")
        if prot == "mutton":
            cats.add("mutton")
        if prot == "egg" or ft == "egg":
            cats.add("egg")
        if prot in ("fish", "prawn", "crab", "lobster", "clams", "mussels", "octopus"):
            cats.add("seafood")
        sec_to_cat = {"biryani": "biryani", "pizza": "pizza", "burgers": "burgers", "sandwiches": "sandwiches", "rolls": "rolls & wraps",
                      "momos": "momos", "indian breads": "indian breads", "curries": "curries", "indian sweets": "indian sweets",
                      "bakery": "bakery", "ice creams": "ice creams", "street food": "street food", "fast food": "fast food",
                      "breakfast": "breakfast", "snacks": "snacks", "thali": "thalis", "desserts": "desserts", "healthy food": "healthy meals"}
        if section in sec_to_cat:
            cats.add(sec_to_cat[section])
        if re.search(r"noodles|chowmein|chopsuey|ramen|ramyeon|pho|thukpa|pad thai|soba|khow suey", k):
            cats.add("noodles")
        if "fried rice" in k:
            cats.add("fried rice")
        if re.search(r"\bdal\b|dalma|pappu|amti|varan", k):
            cats.add("dal")
        if section == "soups & salads":
            cats.add("salads" if "salad" in k or "kosambari" in k else "soups")
        if r.get("season"):
            cats.add("seasonal")
        cats = sorted(c for c in cats if c in CATEGORIES)
        c = CUISINE_BY_ID[r["cuisine"]]
        states = r["states"] or []
        if prot in RESTRICTED and not states:
            states_note = RESTRICTED[prot]
        else:
            states_note = None
        aliases = [{"lang": "en", "text": a, "source": "editorial"} for a in r["aka"]]
        aliases += [{"lang": "hinglish", "text": a, "source": "spelling-variant"} for a in spelling_aliases(r["name"])]
        aliases += native_aliases(r["name"])
        dishes.append({
            "dishId": did, "canonicalName": r["name"], "normalizedName": k, "aliases": aliases,
            "cuisine": c.name, "cuisineId": c.id, "subCuisine": c.parent and CUISINE_BY_ID[c.parent].name,
            "category": LEGACY_CATEGORY.get(section, section), "section": section, "categories": cats,
            "description": describe(r, prot, ft), "descriptionSource": "editorial" if r.get("desc") else "template",
            "ingredients": r["ingredients"], "mainProtein": prot,
            "foodType": ft, "isVegan": vegan, "isJain": jain,
            "dietBasis": "derived-from-listed-key-ingredients", "dietConfidence": "medium" if r["origin"] == "curated" else "low",
            "spiceLevel": r["spice"], "spiceLabel": SPICE_WORDS[r["spice"]] if r["spice"] < 4 else "very hot",
            "servingSizes": SERVINGS.get(section, ["regular"]), "preparationStyle": prep_style(r["name"]),
            "nutrition": nutrition(section, prot), "allergens": alg,
            "allergenBasis": "derived from listed key ingredients; restaurant recipes may contain other allergens",
            "seasonality": r.get("season"), "regionalStates": states, "restrictedToStates": states_note,
            "isCombo": "combos" in cats or "combo" in k,
            "image": {"type": "illustration", "key": ART.get(section, "thali"), "representative": True,
                      "attribution": "MealScout original illustration (representative, not the actual dish)"},
            "recipeRef": None, "referencePriceRange": TEMPLATES.get(section, TEMPLATES["regional specials"])[1],
            "origin": r["origin"], "family": r.get("family"), "legacyDishIds": legacy_ids,
            "source": "mealscout-editorial", "confidence": "medium" if r["origin"] == "curated" else "low",
            "dataType": "curated", "createdAt": NOW, "updatedAt": NOW,
        })
    return dishes, dupes


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    dishes, dupes = build()
    cuisines = [{"cuisineId": c.id, "name": c.name, "kind": c.kind, "homeStates": list(c.homeStates), "parent": c.parent,
                 "aliases": list(c.aliases), "dishCount": sum(1 for d in dishes if d["cuisineId"] == c.id)} for c in CUISINES]
    cats = [{"categoryId": slug(c), "name": c, "dishCount": sum(1 for d in dishes if c in d["categories"])} for c in CATEGORIES]
    (OUT / "cuisines.json").write_text(json.dumps(cuisines, ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT / "categories.json").write_text(json.dumps({"categories": cats, "sections": SECTIONS}, ensure_ascii=False, indent=1), encoding="utf-8")
    (OUT / "dishes.json").write_text(json.dumps(dishes, ensure_ascii=False), encoding="utf-8")

    by = lambda key: dict(sorted(((v, sum(1 for d in dishes if d[key] == v)) for v in {d[key] for d in dishes}), key=lambda x: -x[1]))
    states_with_specials = sorted({s for d in dishes for s in d["regionalStates"]})
    lang_cov = {}
    for d in dishes:
        for a in d["aliases"]:
            lang_cov[a["lang"]] = lang_cov.get(a["lang"], 0) + 1
    report = {
        "generatedAt": NOW, "dishes": len(dishes), "byOrigin": by("origin"), "byFoodType": by("foodType"), "bySection": by("section"),
        "vegan": sum(d["isVegan"] for d in dishes), "jainTrue": sum(d["isJain"] is True for d in dishes),
        "jainUnknown": sum(d["isJain"] is None for d in dishes),
        "cuisinesWithDishes": sum(1 for c in cuisines if c["dishCount"]), "cuisinesTotal": len(cuisines),
        "cuisinesWithoutDishes": [c["cuisineId"] for c in cuisines if not c["dishCount"]],
        "categoriesTotal": len(cats), "categoriesWithoutDishes": [c["name"] for c in cats if not c["dishCount"]],
        "statesWithRegionalSpecialties": len(states_with_specials), "statesList": states_with_specials,
        "aliasesByLanguage": lang_cov, "dishesWithNativeScriptAlias": sum(1 for d in dishes if any(a["lang"] not in ("en", "hinglish") for a in d["aliases"])),
        "legacyIdsReused": sum(1 for d in dishes if d["dishId"].startswith("D")), "duplicateNamesSkipped": len(dupes),
        "duplicateNamesSample": dupes[:40],
        "target": {"uniqueDishes": 10000, "met": len(dishes) >= 10000,
                   "note": "Only curated dishes and real style/protein or flavour variants are generated; the count is not padded."},
    }
    (OUT / "dish_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in report.items() if k not in ("bySection", "duplicateNamesSample", "statesList")}, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
