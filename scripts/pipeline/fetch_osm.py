#!/usr/bin/env python3
"""fetch_osm.py — unduh jaringan jalan OSM (Overpass API) untuk area studi OSSYWAY.

Bagian dari Fase LIVE (10 Des 2026): menggantikan SYNTHETIC_ROAD_GRAPH buatan
dengan jaringan jalan nyata. Overpass = API terbuka tanpa kredensial (§8.4).

Pemakaian:
    python scripts/pipeline/fetch_osm.py           # pakai cache bila ada
    python scripts/pipeline/fetch_osm.py --force   # unduh ulang

Output: scripts/pipeline/osm_roads_raw.json (cache mentah, TIDAK di-bundle).
"""

from __future__ import annotations

import json
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

OVERPASS_URL = "https://overpass-api.de/api/interpreter"

# Area studi: puncak gunung -7.942 / 112.953 (blueprint §D8) — bbox ~29 x 31 km
# (sudah termasuk kaki gunung, desa penyangga, dan koridor evakuasi utara-selatan).
SOUTH, WEST, NORTH, EAST = -8.072, 112.813, -7.812, 113.093

QUERY = (
    f"[out:json][timeout:120];"
    f'(way["highway"]({SOUTH},{WEST},{NORTH},{EAST}););'
    f"out tags geom;"
)

OUT = pathlib.Path(__file__).resolve().parent / "osm_roads_raw.json"
USER_AGENT = "OSSYWAY-MAGMA-Hackathon/1.0 (open-source evacuation wayfinder)"


def main() -> None:
    if OUT.exists() and "--force" not in sys.argv:
        data = json.loads(OUT.read_text(encoding="utf-8"))
        print(f"cache ada ({len(data.get('elements', []))} ways) → {OUT}")
        print("pakai --force untuk unduh ulang")
        return

    body = urllib.parse.urlencode({"data": QUERY}).encode("utf-8")
    req = urllib.request.Request(
        OVERPASS_URL, data=body, headers={"User-Agent": USER_AGENT}
    )

    payload = None
    last_err: Exception | None = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=150) as resp:
                payload = json.load(resp)
            last_err = None
            break
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_err = exc
            print(f"percobaan {attempt + 1}/3 gagal: {exc}")
            time.sleep(5 * (attempt + 1))
    if payload is None or last_err is not None:
        sys.exit(f"Overpass gagal 3x: {last_err}")

    ways = payload.get("elements", [])
    OUT.write_text(
        json.dumps({"elements": ways}, ensure_ascii=False), encoding="utf-8"
    )
    print(f"OK: {len(ways)} ways jalan → {OUT}")


if __name__ == "__main__":
    main()
