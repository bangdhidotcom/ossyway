#!/usr/bin/env python3
"""fetch_osm_poi.py — kandidat titik kumpul riil dari OSM: sekolah + community.

Fase LIVE 0.5 (OSSYWAY): OSM tak punya emergency=assembly_point di area ini;
halaman sekolah & balai komunitas (bernama) adalah titik kumpul wajar.
Output: scripts/pipeline/osm_poi_raw.json
"""

from __future__ import annotations

import json
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
SOUTH, WEST, NORTH, EAST = -8.072, 112.813, -7.812, 113.093

QUERY = (
    f"[out:json][timeout:120];"
    f'(node["amenity"="school"]({SOUTH},{WEST},{NORTH},{EAST});'
    f'way["amenity"="school"]({SOUTH},{WEST},{NORTH},{EAST});'
    f'node["amenity"="community_centre"]({SOUTH},{WEST},{NORTH},{EAST});'
    f'way["amenity"="community_centre"]({SOUTH},{WEST},{NORTH},{EAST}););'
    f"out tags center;"
)

OUT = pathlib.Path(__file__).resolve().parent / "osm_poi_raw.json"
USER_AGENT = "OSSYWAY-MAGMA-Hackathon/1.0 (open-source evacuation wayfinder)"


def main() -> None:
    if OUT.exists() and "--force" not in sys.argv:
        print(f"cache ada → {OUT}")
        return
    body = urllib.parse.urlencode({"data": QUERY}).encode("utf-8")
    payload = None
    last_err: Exception | None = None
    for url in OVERPASS_URLS:
        for attempt in range(2):
            req = urllib.request.Request(
                url, data=body, headers={"User-Agent": USER_AGENT}
            )
            try:
                with urllib.request.urlopen(req, timeout=150) as resp:
                    payload = json.load(resp)
                last_err = None
                break
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
                last_err = exc
                print(f"{url.split('/')[2]} gagal: {exc}")
                time.sleep(3)
        if payload is not None:
            break
    if payload is None:
        sys.exit(f"semua mirror gagal: {last_err}")

    elements = payload.get("elements", [])
    OUT.write_text(
        json.dumps({"elements": elements}, ensure_ascii=False), encoding="utf-8"
    )
    print(f"OK: {len(elements)} elemen → {OUT}")


if __name__ == "__main__":
    main()
