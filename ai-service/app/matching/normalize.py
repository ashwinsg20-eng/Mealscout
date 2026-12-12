"""Text normalisation and attribute extraction for Indian food names (mirrors backend textMatch.js)."""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

ABBREV = [
    (r"\b(chkn|chiken|ckn|chicken)\b", "chicken"),
    (r"\b(biriyani|briyani|biriani|birani|biryani)\b", "biryani"),
    (r"\b(pnr|paner)\b", "paneer"),
    (r"\bmasaala\b", "masala"),
    (r"\bmomo\b", "momos"),
    (r"\b(pcs?|pieces?)\b", "pcs"),
    (r"\bmed\b", "medium"),
    (r"\b(non veg|nonveg)\b", "non-veg"),
    (r"\b(hydrabadi|hyderbadi)\b", "hyderabadi"),
    (r"\b(manchurain|manchoorian)\b", "manchurian"),
    (r"\b(noodle)\b", "noodles"),
    (r"\b(fry rice|fried-rice)\b", "fried rice"),
    (r"\b(panir)\b", "paneer"),
    (r"\b(dosai|dosa)\b", "dosa"),
]
STOP = {"the", "a", "an", "with", "and", "of", "special", "bestseller", "new", "spicy", "classic"}
PROTEINS = ["chicken", "mutton", "paneer", "egg", "fish", "prawn", "veg", "aloo", "dal"]
NONVEG_RX = re.compile(r"\b(chicken|mutton|fish|prawn|pepperoni|keema|lamb)\b")


def normalise(s: str | None) -> str:
    t = unicodedata.normalize("NFKD", str(s or "").lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r"\[.*?\]", " ", t)
    t = re.sub(r"[^a-z0-9\- ]+", " ", t)
    for pat, rep in ABBREV:
        t = re.sub(pat, rep, t)
    return re.sub(r"\s+", " ", t).strip()


def tokens(s: str) -> list[str]:
    return [w for w in normalise(s).split(" ") if w and w not in STOP]


@dataclass
class Attributes:
    diet: str | None
    portion: str
    combo: bool
    protein: str | None


def attributes(name: str, food_type: str | None = None, portion: str | None = None, is_combo: bool | None = None) -> Attributes:
    n = normalise(name)
    diet = food_type
    if not diet:
        if NONVEG_RX.search(n):
            diet = "non-veg"
        elif re.search(r"\begg\b", n):
            diet = "egg"
        elif re.search(r"\b(veg|paneer|aloo|dal)\b", n):
            diet = "veg"
    p = normalise(portion) if portion else None
    m = re.search(r"\b(half|full|small|medium|large|regular|\d+ pcs)\b", n)
    if m:
        p = m.group(1)
    combo = is_combo if is_combo is not None else bool(re.search(r"\b(combo|meal|thali|with coke|with drink)\b", n))
    words = n.split(" ")
    protein = next((p_ for p_ in PROTEINS if p_ in words), None)
    return Attributes(diet=diet, portion=p or "regular", combo=bool(combo), protein=protein)


def conflicts(a: Attributes, b: Attributes) -> list[str]:
    out = []
    if a.diet and b.diet and a.diet != b.diet:
        out.append("diet")
    if a.portion != b.portion:
        out.append("portion")
    if a.combo != b.combo:
        out.append("combo")
    if a.protein and b.protein and a.protein != b.protein:
        out.append("protein")
    return out


# ---------- native-script (Indic) text ----------
# normalise() above is ASCII-only (Hinglish / English). Queries typed in Devanagari, Bengali, Tamil, Telugu, Kannada,
# Malayalam, Gujarati, Gurmukhi or Odia script would become empty there, so they are compared separately against the
# dish's native-script aliases, keeping vowel signs and other combining marks (Unicode categories L*, M*, N*).
def normalise_script(s: str | None) -> str:
    t = unicodedata.normalize("NFC", str(s or "").lower())
    t = "".join(c if unicodedata.category(c)[0] in "LMN" else " " for c in t)
    return re.sub(r"\s+", " ", t).strip()


def has_native_script(s: str | None) -> bool:
    return any(ord(c) > 0x024F and unicodedata.category(c)[0] in "LM" for c in str(s or ""))
