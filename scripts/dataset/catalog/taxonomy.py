"""Cuisine and food-category taxonomy for MealScout's India dataset (editorial, expandable).

Add a cuisine: append a Cuisine(...) row. homeStates are ISO 3166-2:IN codes (see build_geo.py) and drive regional
menu weighting in the synthetic generator: a regional cuisine is only put on menus in/near its home states, plus
metros (where many regional cuisines are genuinely served).
"""
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Cuisine:
    id: str
    name: str
    kind: str  # regional | pan-indian | international | fusion
    homeStates: tuple = ()
    parent: str | None = None
    aliases: tuple = ()


ALL = ()  # served everywhere
METROS = ("MH", "DL", "KA", "TG", "TN", "WB", "GJ")

CUISINES = [
    # ---- pan-Indian ----
    Cuisine("north-indian", "North Indian", "pan-indian", ALL),
    Cuisine("south-indian", "South Indian", "pan-indian", ALL),
    Cuisine("street-food", "Indian Street Food", "pan-indian", ALL, aliases=("chaat",)),
    Cuisine("indian-sweets", "Indian Sweets (Mithai)", "pan-indian", ALL, aliases=("mithai",)),
    Cuisine("indo-chinese", "Indo-Chinese", "fusion", ALL, aliases=("desi chinese", "chinese")),
    Cuisine("beverages", "Beverages", "pan-indian", ALL),
    Cuisine("bakery", "Bakery & Desserts", "international", ALL),
    Cuisine("fast-food", "Fast Food", "international", ALL),
    Cuisine("healthy", "Healthy Food", "international", ALL),
    # ---- regional (states/UTs) ----
    Cuisine("punjabi", "Punjabi", "regional", ("PB", "CH", "HR", "DL"), "north-indian"),
    Cuisine("mughlai", "Mughlai", "regional", ("DL", "UP", "TG"), "north-indian"),
    Cuisine("awadhi", "Awadhi (Lucknowi)", "regional", ("UP",), "north-indian", ("lucknowi",)),
    Cuisine("rajasthani", "Rajasthani", "regional", ("RJ",), "north-indian", ("marwari",)),
    Cuisine("haryanvi", "Haryanvi", "regional", ("HR",), "north-indian"),
    Cuisine("kashmiri", "Kashmiri", "regional", ("JK",), "north-indian", ("wazwan",)),
    Cuisine("himachali", "Himachali", "regional", ("HP",), "north-indian", ("pahadi",)),
    Cuisine("uttarakhandi", "Uttarakhandi (Garhwali & Kumaoni)", "regional", ("UK",), "north-indian", ("garhwali", "kumaoni", "pahadi")),
    Cuisine("ladakhi", "Ladakhi", "regional", ("LA",), None),
    Cuisine("bihari", "Bihari", "regional", ("BR", "JH"), None),
    Cuisine("jharkhandi", "Jharkhandi", "regional", ("JH",), None),
    Cuisine("bengali", "Bengali", "regional", ("WB", "TR", "AS"), None),
    Cuisine("odia", "Odia", "regional", ("OD",), None, ("oriya",)),
    Cuisine("assamese", "Assamese", "regional", ("AS",), None),
    Cuisine("naga", "Naga", "regional", ("NL",), None),
    Cuisine("manipuri", "Manipuri", "regional", ("MN",), None),
    Cuisine("mizo", "Mizo", "regional", ("MZ",), None),
    Cuisine("khasi", "Khasi & Garo (Meghalayan)", "regional", ("ML",), None, ("meghalayan",)),
    Cuisine("tripuri", "Tripuri", "regional", ("TR",), None),
    Cuisine("arunachali", "Arunachali", "regional", ("AR",), None),
    Cuisine("sikkimese", "Sikkimese", "regional", ("SK",), None),
    Cuisine("tibetan", "Tibetan & Himalayan", "regional", ("SK", "HP", "LA", "WB", "AR", "UK"), None),
    Cuisine("nepali", "Nepali", "regional", ("SK", "WB", "UK"), None),
    Cuisine("maharashtrian", "Maharashtrian", "regional", ("MH",), None, ("marathi",)),
    Cuisine("malvani", "Malvani", "regional", ("MH", "GA"), "maharashtrian"),
    Cuisine("kolhapuri", "Kolhapuri", "regional", ("MH",), "maharashtrian"),
    Cuisine("konkani", "Konkani", "regional", ("GA", "MH", "KA"), None),
    Cuisine("goan", "Goan", "regional", ("GA",), None),
    Cuisine("gujarati", "Gujarati", "regional", ("GJ", "DH"), None),
    Cuisine("kathiyawadi", "Kathiyawadi", "regional", ("GJ",), "gujarati"),
    Cuisine("sindhi", "Sindhi", "regional", ("GJ", "RJ", "MH"), None),
    Cuisine("parsi", "Parsi", "regional", ("MH", "GJ"), None),
    Cuisine("bohri", "Bohri", "regional", ("GJ", "MH", "MP"), None),
    Cuisine("malwa", "Malwa & Bundelkhandi (Madhya Pradesh)", "regional", ("MP",), None, ("indori",)),
    Cuisine("chhattisgarhi", "Chhattisgarhi", "regional", ("CG",), None),
    Cuisine("tamil", "Tamil", "regional", ("TN", "PY"), "south-indian"),
    Cuisine("chettinad", "Chettinad", "regional", ("TN",), "tamil"),
    Cuisine("kerala", "Kerala", "regional", ("KL", "LD"), "south-indian", ("malabar",)),
    Cuisine("karnataka", "Karnataka", "regional", ("KA",), "south-indian"),
    Cuisine("udupi", "Udupi", "regional", ("KA",), "karnataka"),
    Cuisine("mangalorean", "Mangalorean", "regional", ("KA",), "karnataka"),
    Cuisine("kodava", "Kodava (Coorgi)", "regional", ("KA",), "karnataka", ("coorgi",)),
    Cuisine("andhra", "Andhra", "regional", ("AP",), "south-indian"),
    Cuisine("telangana", "Telangana", "regional", ("TG",), "south-indian"),
    Cuisine("hyderabadi", "Hyderabadi", "regional", ("TG", "AP"), None),
    Cuisine("puducherry", "Puducherry Creole", "regional", ("PY",), None),
    Cuisine("andaman", "Andaman Coastal", "regional", ("AN",), None),
    Cuisine("lakshadweep", "Lakshadweep", "regional", ("LD",), None),
    # ---- international ----
    Cuisine("chinese", "Chinese", "international", ALL),
    Cuisine("italian", "Italian", "international", ALL),
    Cuisine("pizza", "Pizza", "international", ALL, "italian"),
    Cuisine("american", "American", "international", ALL),
    Cuisine("continental", "Continental", "international", ALL),
    Cuisine("mexican", "Mexican", "international", ALL),
    Cuisine("korean", "Korean", "international", METROS + ("MN", "NL", "MZ")),
    Cuisine("japanese", "Japanese", "international", METROS),
    Cuisine("thai", "Thai", "international", METROS + ("GA",)),
    Cuisine("vietnamese", "Vietnamese", "international", METROS),
    Cuisine("burmese", "Burmese", "international", ("TN", "MN", "MZ", "WB")),
    Cuisine("lebanese", "Lebanese", "international", ALL),
    Cuisine("mediterranean", "Mediterranean", "international", METROS + ("GA",)),
    Cuisine("middle-eastern", "Middle Eastern & Arabian", "international", ALL, aliases=("arabian",)),
    Cuisine("turkish", "Turkish", "international", METROS),
    Cuisine("french", "French", "international", METROS + ("PY",)),
]

# Food category taxonomy (multi-label). "section" categories double as the dish's primary category and must
# stay compatible with the existing MealScout UI (biryani, pizza, burgers, chinese, north indian, south indian,
# rolls, sandwiches, momos, desserts, beverages, thali, snacks, fast food, healthy food, breakfast).
CATEGORIES = [
    "breakfast", "lunch", "dinner", "snacks", "street food", "fast food", "pizza", "burgers", "sandwiches", "rolls & wraps",
    "momos", "noodles", "fried rice", "biryani", "rice dishes", "dal", "curries", "indian breads", "thalis", "combos",
    "family meals", "chicken", "mutton", "egg", "seafood", "vegetarian", "vegan", "jain", "salads", "soups",
    "healthy meals", "high-protein", "desserts", "indian sweets", "cakes", "pastries", "bakery", "chocolates", "ice creams",
    "kulfi", "tea", "coffee", "cold coffee", "milkshakes", "smoothies", "fruit juices", "lassi", "mocktails",
    "regional beverages", "festival foods", "seasonal",
]
SECTIONS = [
    "biryani", "pizza", "burgers", "chinese", "north indian", "south indian", "rolls", "sandwiches", "momos", "desserts",
    "beverages", "thali", "snacks", "fast food", "healthy food", "breakfast", "curries", "indian breads", "rice & dal",
    "seafood", "street food", "indian sweets", "bakery", "ice creams", "soups & salads", "regional specials", "pasta", "asian",
    "middle eastern", "mexican", "kebabs & grills",
]

# Per-serving ESTIMATES by section (kcal, protein g, carbs g, fat g) and reference price range in Rs for ONE regular
# serving in a tier-2 city. Editorial category templates, not lab values: stored with nutritionBasis + low confidence.
TEMPLATES = {
    "biryani": ((600, 22, 75, 22), (160, 380)), "pizza": ((800, 30, 90, 34), (199, 549)), "burgers": ((480, 18, 48, 22), (79, 259)),
    "chinese": ((480, 14, 62, 18), (129, 299)), "north indian": ((420, 14, 18, 30), (160, 380)), "south indian": ((330, 8, 52, 9), (50, 180)),
    "rolls": ((420, 16, 48, 18), (70, 220)), "sandwiches": ((350, 12, 42, 14), (70, 220)), "momos": ((320, 13, 42, 10), (80, 220)),
    "desserts": ((330, 5, 45, 15), (60, 220)), "beverages": ((160, 4, 26, 4), (30, 180)), "thali": ((850, 25, 120, 28), (150, 450)),
    "snacks": ((260, 6, 32, 12), (30, 150)), "fast food": ((380, 6, 46, 19), (79, 199)), "healthy food": ((380, 24, 38, 12), (180, 380)),
    "breakfast": ((300, 8, 46, 9), (40, 160)), "curries": ((380, 18, 14, 26), (160, 420)), "indian breads": ((220, 6, 36, 6), (20, 90)),
    "rice & dal": ((420, 13, 68, 9), (90, 250)), "seafood": ((380, 30, 10, 22), (220, 650)), "street food": ((280, 6, 38, 11), (30, 140)),
    "indian sweets": ((300, 5, 44, 12), (30, 160)), "bakery": ((330, 5, 42, 16), (40, 180)), "ice creams": ((260, 4, 30, 14), (50, 200)),
    "soups & salads": ((180, 8, 18, 8), (110, 280)), "regional specials": ((450, 15, 55, 17), (90, 320)), "pasta": ((560, 17, 70, 22), (179, 399)),
    "asian": ((480, 18, 58, 17), (199, 449)), "middle eastern": ((520, 26, 46, 24), (129, 349)), "mexican": ((520, 18, 58, 22), (149, 349)),
    "kebabs & grills": ((360, 32, 8, 22), (199, 499)),
}
PROTEIN_ADJ = {"chicken": (1.1, 1.25), "mutton": (1.3, 1.35), "fish": (1.25, 1.3), "prawn": (1.45, 1.35), "egg": (0.85, 1.1),
               "paneer": (1.05, 1.1), "veg": (0.8, 0.85), "pork": (1.3, 1.3), "beef": (1.2, 1.3), "crab": (1.6, 1.3)}
