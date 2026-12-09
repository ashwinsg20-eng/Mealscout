"""Download the open geographic sources used by build_geo.py (only if missing). Python stdlib only.

GeoNames data is licensed CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Credit: GeoNames, https://www.geonames.org.
Usage: python scripts/dataset/fetch_sources.py [--force]
"""
import sys
import urllib.request
from pathlib import Path

RAW = Path(__file__).resolve().parents[2] / "datasets" / "raw" / "geonames"
FILES = {
    "IN_postal.zip": "https://download.geonames.org/export/zip/IN.zip",
    "IN_gazetteer.zip": "https://download.geonames.org/export/dump/IN.zip",
    "admin1CodesASCII.txt": "https://download.geonames.org/export/dump/admin1CodesASCII.txt",
    "admin2Codes.txt": "https://download.geonames.org/export/dump/admin2Codes.txt",
}

if __name__ == "__main__":
    RAW.mkdir(parents=True, exist_ok=True)
    for name, url in FILES.items():
        dest = RAW / name
        if dest.exists() and "--force" not in sys.argv:
            print(f"have  {name} ({dest.stat().st_size:,} bytes)")
            continue
        print(f"fetch {url}")
        req = urllib.request.Request(url, headers={"User-Agent": "MealScout-dataset-builder"})
        with urllib.request.urlopen(req, timeout=600) as r, open(dest.with_suffix(".part"), "wb") as fh:
            while chunk := r.read(1 << 16):
                fh.write(chunk)
        dest.with_suffix(".part").replace(dest)
        print(f"saved {name} ({dest.stat().st_size:,} bytes)")
