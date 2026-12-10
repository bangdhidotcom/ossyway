#!/usr/bin/env python3
"""fetch_osm_shelters.py — cari titik kumpul/shelter nyata di OSM (Overpass).

Fase LIVE 0.5 (OSSYWAY): kandidat pengganti shelter sintetis.
Kandidut: emergency=assembly_point, amenity=shelter, place=square
(lapangan = titik kumpul desa lazim), leisure=playground/stadium besar?
— terbatas pada tiga tag inti dulu agar kualitas terjaga.

Output: scripts/pipeline/osm_shelters_raw.json (cache).
Pemakaian: python scripts/pipeline/fetch_osm_shelters.py [--force]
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
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
SOUTH, WEST, NORTH, EAST = -8.072, 112.813, -7.812, 113.093

QUERY = (
    f"[out:json][timeout:120];"
    f"(node[\"emergency\"=\"assembly_point\"]({SOUTH},{WEST},{NORTH},{EAST});"
    f"node[\"amenity\"=\"shelter\"]({SOUTH},{WEST},{NORTH},{EAST});"
    f"way[\"amenity\"=\"shelter\"]({SOUTH},{WEST},{NORTH},{EAST});"
    f"node[\"place\"]({SOUTH},{WEST},{NORTH},{EAST});"
    f"way[\"place\"]({SOUTH},{WEST},{NORTH},{EAST}););"
    f"out tags center;"
)

OUT = pathlib.Path(__file__).resolve().parent / "osm_shelters_raw.json"
USER_AGENT = "OSSYWAY-MAGMA-Hackathon/1.0 (open-source evacuation wayfinder)"


def main() -> None:
    if OUT.exists() and "--force" not in sys.argv:
        data = json.loads(OUT.read_text(encoding="utf-8"))
        print(f"cache ada ({len(data.get('elements', []))} elemen) → {OUT}")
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
                print(f"{url.split('/')[2]} percobaan {attempt + 1}/2 gagal: {exc}")
                time.sleep(3)
        if payload is not None:
            print(f"server: {url.split('/')[2]}")
            break
    if payload is None or last_err is not None:
        sys.exit(f"Semua mirror Overpass gagal: {last_err}")

    elements = payload.get("elements", [])
    OUT.write_text(
        json.dumps({"elements": elements}, ensure_ascii=False), encoding="utf-8"
    )
    print(f"OK: {len(elements)} elemen → {OUT}")


if __name__ == "__main__":
    main()
