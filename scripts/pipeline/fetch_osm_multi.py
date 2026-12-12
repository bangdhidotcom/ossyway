#!/usr/bin/env python3
"""fetch_osm_multi.py — unduh jaringan jalan OSM untuk BEBERAPA area gunung.

Bagian tugas "perbanyak jalur" (12 Des 2026): memperluas cakupan di luar
studi kasus Bromo ke Merapi (Jawa Tengah), Semeru (Jawa Timur) dan Sinabung
(Sumatra Utara). Overpass = API terbuka tanpa kredensial.

Output (per area): scripts/pipeline/osm_roads_raw_<area>.json (cache mentah,
TIDAK di-bundle — bisa diunduh ulang dengan --force).

Pemakaian:
    python scripts/pipeline/fetch_osm_multi.py           # pakai cache bila ada
    python scripts/pipeline/fetch_osm_multi.py --force   # unduh ulang
"""

from __future__ import annotations

import json
import pathlib
import sys
import time
import urllib.parse
import urllib.request

# Windows pipe sering memakai encoding locale (cp1252) → karakter non-ASCII
# (mis. "→") membuat print melempar UnicodeEncodeError. Paksa UTF-8.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
USER_AGENT = "OSSYWAY-MAGMA-Hackathon/1.0 (open-source evacuation wayfinder)"
HERE = pathlib.Path(__file__).resolve().parent

# bbox per area (south, west, north, east) — radius ~12 km dari puncak agar
# hasil Overpass tetap ringan di kawasan padat penduduk (Merapi).
AREAS: dict[str, dict[str, float]] = {
    "merapi": dict(south=-7.65, west=110.33, north=-7.43, east=110.57),
    "semeru": dict(south=-8.22, west=112.81, north=-8.00, east=113.03),
    "sinabung": dict(south=3.06, west=98.28, north=3.28, east=98.50),
}


def fetch(name: str, bb: dict[str, float]) -> None:
    query = (
        "[out:json][timeout:180];"
        f'(way["highway"]({bb["south"]},{bb["west"]},{bb["north"]},{bb["east"]}););'
        "out tags geom;"
    )
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    req = urllib.request.Request(OVERPASS_URL, data=body, headers={"User-Agent": USER_AGENT})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=200) as resp:
                payload = json.load(resp)
            ways = payload.get("elements", [])
            out = HERE / f"osm_roads_raw_{name}.json"
            out.write_text(json.dumps({"elements": ways}, ensure_ascii=False), encoding="utf-8")
            print(f"OK {name}: {len(ways)} ways -> {out}", flush=True)
            return
        except Exception as exc:  # noqa: BLE001 — laporkan semua error jaringan
            print(f"{name} percobaan {attempt + 1}/3 gagal: {exc}", flush=True)
            time.sleep(8 * (attempt + 1))
    print(f"GAGAL {name} setelah 3 percobaan", flush=True)


def main() -> None:
    force = "--force" in sys.argv
    todo = [
        (name, bb)
        for name, bb in AREAS.items()
        if force or not (HERE / f"osm_roads_raw_{name}.json").exists()
    ]
    if not todo:
        print("semua area sudah ada cache — pakai --force untuk unduh ulang", flush=True)
        return
    for i, (name, bb) in enumerate(todo):
        fetch(name, bb)
        if i < len(todo) - 1:
            time.sleep(15)  # jeda antar area — hormati batas Overpass
    print("SELESAI", flush=True)


if __name__ == "__main__":
    main()
