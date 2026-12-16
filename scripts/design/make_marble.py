"""Generate frontend/public/img/marble.webp: a seamless, very light marble used behind editorial sections.

Original artwork (no source photo). Needs numpy and Pillow: python scripts/design/make_marble.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

N = 1100
rng = np.random.default_rng(11)


def noise(power, seed_scale=1.0):
    """Tileable smooth noise: white noise shaped in frequency space."""
    f = np.fft.fftfreq(N)
    r = np.hypot(*np.meshgrid(f, f))
    r[0, 0] = 1
    spec = np.fft.fft2(rng.standard_normal((N, N))) / r**power
    spec[0, 0] = 0
    out = np.real(np.fft.ifft2(spec)) * seed_scale
    return (out - out.mean()) / out.std()


cloud = noise(1.9)
warp = noise(2.1)
veins = np.zeros((N, N))
for k in range(3):  # a vein is a thin band where warped noise crosses zero
    n = noise(1.85) + 0.35 * warp
    strength = np.clip(noise(1.7), 0, 2)  # fades in and out along its length
    veins += np.exp(-((n / 0.018) ** 2)) * strength * (0.9 - 0.25 * k)
    veins += np.exp(-((n / 0.11) ** 2)) * strength * 0.22
base = np.array([249, 247, 242], float)
tone = np.array([-11, -10.5, -9.5])
vein = np.array([-17, -17, -16])
img = base + cloud[..., None] * tone * 0.28 + np.clip(veins, 0, 1.6)[..., None] * vein
im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))
out = Path(__file__).resolve().parents[2] / "frontend" / "public" / "img" / "marble.webp"
out.parent.mkdir(parents=True, exist_ok=True)
im.save(out, quality=88, method=6)
print(out, out.stat().st_size // 1024, "KB")
