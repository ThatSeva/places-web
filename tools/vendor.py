#!/usr/bin/env python3
"""Download the map libraries into vendor/ (run once, needs internet).

    python tools/vendor.py

After this the app loads Leaflet and the clustering plugin from vendor/ instead of a CDN: no outside
server is needed to start it, it works offline from the first visit, and nobody else's code runs on
your address. Upload the vendor/ folder together with the rest when you host the app.
"""
import argparse
import hashlib
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = {   # local name -> path on the CDN (exact versions, never "latest")
    "leaflet.js": "leaflet@1.9.4/dist/leaflet.js",
    "leaflet.css": "leaflet@1.9.4/dist/leaflet.css",
    "leaflet.markercluster.js": "leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js",
    "MarkerCluster.css": "leaflet.markercluster@1.5.3/dist/MarkerCluster.css",
}
EXPECT = {   # a few words each file must contain, to catch an error page saved by mistake
    "leaflet.js": b"Leaflet", "leaflet.css": b".leaflet-", "leaflet.markercluster.js": b"markerClusterGroup", "MarkerCluster.css": b".marker-cluster",
}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--base", default="https://unpkg.com", help="where to download from (default: unpkg.com)")
    args = parser.parse_args()
    target = ROOT / "vendor"
    target.mkdir(exist_ok=True)
    failed = False
    for name, path in FILES.items():
        url = f"{args.base.rstrip('/')}/{path}"
        try:
            with urllib.request.urlopen(url, timeout=30) as response:
                data = response.read()
            if len(data) < 200 or EXPECT[name] not in data:
                raise ValueError("the download does not look like the right file")
        except Exception as err:  # noqa: BLE001 - reported to the person
            print(f"FAILED  {name}: {err} ({url})")
            failed = True
            continue
        part = target / (name + ".part")
        part.write_bytes(data)
        part.replace(target / name)          # a half-written file never replaces a good one
        print(f"ok      {name:28s} {len(data) // 1024:4d} KB   sha256 {hashlib.sha256(data).hexdigest()[:16]}")
    if failed:
        print("\nSome files could not be downloaded. The app still works: it uses the CDN for whatever is missing.")
        sys.exit(1)
    print("\nDone. Now run: python tools/release.py   (so the offline file list includes vendor/)")


if __name__ == "__main__":
    main()
