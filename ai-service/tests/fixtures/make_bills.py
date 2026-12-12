"""Synthetic, fully invented checkout bills for OCR tests (no real customer data).

Layouts imitate the *structure* of each platform's bill summary (labels/ordering), not its branding.
Run:  python tests/fixtures/make_bills.py <out_dir>
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT = "C:/Windows/Fonts/segoeui.ttf"
BOLD = "C:/Windows/Fonts/segoeuib.ttf"


def _font(size, bold=False):
    try:
        return ImageFont.truetype(BOLD if bold else FONT, size)
    except OSError:  # non-Windows CI
        return ImageFont.load_default(size)


def render(lines, *, w=720, dark=False, size=30):
    h = 80 + 60 * len(lines)
    bg, fg, rule = ("#121212", "#EDEDED", "#333") if dark else ("white", "#111", "#ddd")
    im = Image.new("RGB", (w, h), bg)
    d = ImageDraw.Draw(im)
    y = 40
    for l in lines:
        if l == "---":
            d.line((40, y + 18, w - 40, y + 18), fill=rule, width=2)
            y += 40
            continue
        t = tuple(l) if isinstance(l, tuple) else (l,)
        bold = bool(t and t[-1] is True)
        t = tuple(x for x in t if not isinstance(x, bool))
        left, mid, right = (t[0], None, t[1] if len(t) > 1 else None) if len(t) < 3 else t
        f = _font(size, bold)
        d.text((40, y), left, font=f, fill=fg)
        if mid:
            d.text((int(w * 0.62), y), mid, font=f, fill=fg)
        if right:
            d.text((w - 40 - d.textlength(right, font=f), y), right, font=f, fill=fg)
        y += 56
    return im


BILLS = {
    "swiggy_multi_coupon": [("Swiggy", None, True), "Konkan Kitchen - Nerul", "---",
        ("Chicken Dum Biryani x 2", "₹598"), ("Paneer Butter Masala x 1", "₹289"), "---",
        ("Item Total", "₹887"), ("Delivery Fee | 4.2 kms", "₹46"), ("Platform fee", "₹10"), ("Restaurant Packaging", "₹30"),
        ("GST and Restaurant Charges", "₹48.35"), ("Item Discount (TRYNEW)", "-₹120"), "---", ("To Pay", "₹901.35", True)],
    "zomato_single": [("zomato", None, True), "Box Bowl Desi", "Order #ZM93812 · Delivered", "---",
        ("1 x Veg Dum Biryani", "₹249"), "---",
        ("Item total", "₹249.00"), ("Delivery charge", "₹35.00"), ("Platform fee", "₹6.00"), ("Packaging charges", "₹20.00"),
        ("Taxes", "₹13.45"), "---", ("Grand Total", "₹323.45", True)],
    "eatclub_multi": [("EatClub", None, True), "Mumbai Munchies", "---",
        ("Masala Dosa", "2", "₹238"), ("Cold Coffee", "1", "₹129"), "---",
        ("Subtotal", "₹367"), ("Delivery Charges", "₹25"), ("Packing Charges", "₹15"), ("GST", "₹18.35"),
        ("Coupon discount", "- ₹40"), "---", ("Total Payable", "₹385.35", True)],
    "eatsure_free_delivery": [("EatSure", None, True), "Behrouz Biryani", "---",
        ("Mutton Biryani (Half) x 1", "₹379"), "---",
        ("Item Total", "₹379"), ("Delivery Fee", "FREE"), ("Handling Fee", "₹12"), ("Taxes & Charges", "₹19"),
        "---", ("Amount Payable", "₹410", True)],
    "toing_single": [("Toing", None, True), "Vada Pav Corner", "---",
        ("Vada Pav x 3", "₹105"), "---",
        ("Item total", "₹105"), ("Delivery fee", "₹29"), ("Platform fee", "₹0"), ("Packaging", "₹0"), ("Taxes", "₹5.25"),
        "---", ("Total", "₹139.25", True)],
}


def make(out: Path):
    out.mkdir(parents=True, exist_ok=True)
    for name, lines in BILLS.items():
        render(lines).save(out / f"{name}.png")
    render(BILLS["swiggy_multi_coupon"], dark=True).save(out / "swiggy_dark.png")
    render(BILLS["zomato_single"]).filter(ImageFilter.GaussianBlur(1.6)).save(out / "zomato_blurry.jpg", quality=70)
    # camera-style photo: rotated 90° with EXIF orientation 6 (viewer must rotate back)
    photo = render(BILLS["toing_single"]).rotate(90, expand=True)
    exif = Image.Exif()
    exif[0x0112] = 6
    exif[0x010F] = "SyntheticCam"
    photo.save(out / "toing_photo_exif.jpg", quality=88, exif=exif.tobytes())
    render(BILLS["eatclub_multi"], w=1080, size=44).save(out / "eatclub_large.webp", quality=90)
    return sorted(p.name for p in out.iterdir())


if __name__ == "__main__":
    print(make(Path(sys.argv[1] if len(sys.argv) > 1 else "bills")))
