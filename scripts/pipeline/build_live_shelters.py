#!/usr/bin/env python3
"""build_live_shelters.py — pilih titik kumpul riil dari hasil OSM + elevasi nyata.

Fase LIVE 0.5 (OSSYWAY):
  - kandidat: 4 sekolah unik (dedupe bangunan berdekatan) + desa terdekat
    (place=village/hamlet dalam radius) — nama & koordinat NYATA dari OSM.
  - elevasi: Open-Meteo Elevation API (terbuka tanpa kredensial, §8.4).
  - output: scripts/pipeline/shelters_live.json (review manual lalu
    tempel ke syntheticDataset.ts — Fase 0.7 rename jadi sumber live).

Pemakaian: python scripts/pipeline/build_live_shelters.py
"""

from __future__ import annotations

import json
import math
import pathlib
import sys
import time
import urllib.parse
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
POI = HERE / "osm_poi_raw.json"
SHELTERS_RAW = HERE / "osm_shelters_raw.json"
OUT = HERE / "shelters_live.json"

PEAK = (-7.942, 112.953)  # lat, lon
MAX_SCHOOL_M = 12_000
MIN_VILLAGE_M = 5_000  # titik aman jangan justru di lereng atas (<5 km puncak)
MAX_VILLAGE_M = 10_000
DEDUPE_M = 600  # bangunan sekolah berdekatan = 1 sekolah
N_VILLAGES = 3


def hav(a: tuple[float, float], b: tuple[float, float]) -> float:
    la1, lo1 = math.radians(a[0]), math.radians(a[1])
    la2, lo2 = math.radians(b[0]), math.radians(b[1])
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6_371_000 * math.asin(math.sqrt(h))


def center(el: dict) -> tuple[float, float] | None:
    lat = el.get("lat") or (el.get("center") or {}).get("lat")
    lon = el.get("lon") or (el.get("center") or {}).get("lon")
    return (lat, lon) if lat is not None and lon is not None else None


def fetch_elevation(points: list[tuple[float, float]]) -> list[float]:
    """Open-Meteo Elevation API — batch, tanpa kredensial."""
    lats = ",".join(f"{p[0]:.6f}" for p in points)
    lons = ",".join(f"{p[1]:.6f}" for p in points)
    url = (
        "https://api.open-meteo.com/v1/elevation"
        f"?latitude={lats}&longitude={lons}"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "OSSYWAY/1.0"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = json.load(resp)
            elev = data.get("elevation")
            if isinstance(elev, list) and len(elev) == len(points):
                return [round(float(x)) for x in elev]
        except Exception as exc:  # noqa: BLE001 — retry sederhana
            print(f"elevasi percobaan {attempt + 1}/3 gagal: {exc}")
            time.sleep(3)
    sys.exit("Open-Meteo elevation gagal")


def main() -> None:
    if not POI.exists() or not SHELTERS_RAW.exists():
        sys.exit("jalankan fetch_osm_poi.py & fetch_osm_shelters.py dulu")

    poi = json.loads(POI.read_text(encoding="utf-8"))["elements"]
    raw = json.loads(SHELTERS_RAW.read_text(encoding="utf-8"))["elements"]

    # --- sekolah unik -------------------------------------------------------
    schools = []
    for el in poi:
        t = el.get("tags", {})
        if t.get("amenity") != "school" or not t.get("name"):
            continue
        c = center(el)
        if not c:
            continue
        d = hav(c, PEAK)
        if d > MAX_SCHOOL_M:
            continue
        schools.append({"name": t["name"], "lat": c[0], "lon": c[1], "dist": d})
    schools.sort(key=lambda s: s["dist"])
    unique: list[dict] = []
    for s in schools:
        if any(hav((s["lat"], s["lon"]), (u["lat"], u["lon"])) < DEDUPE_M for u in unique):
            continue
        unique.append(s)
    schools = unique[:4]

    # --- desa terdekat (nama unik) -----------------------------------------
    villages = []
    seen_names = set()
    for el in raw:
        t = el.get("tags", {})
        place = t.get("place")
        if place not in {"village", "hamlet", "town"} or not t.get("name"):
            continue
        if t["name"] in seen_names:
            continue
        c = center(el)
        if not c:
            continue
        d = hav(c, PEAK)
        if d < MIN_VILLAGE_M or d > MAX_VILLAGE_M:
            continue
        villages.append({"name": t["name"], "lat": c[0], "lon": c[1], "dist": d})
    villages.sort(key=lambda v: v["dist"])
    # desa tak boleh menimpa lokasi sekolah
    villages = [
        v for v in villages
        if all(hav((v["lat"], v["lon"]), (s["lat"], s["lon"])) > DEDUPE_M for s in schools)
    ][:N_VILLAGES]

    picked = [
        {**s, "kind": "sekolah"} for s in schools
    ] + [
        {**v, "kind": "desa"} for v in villages
    ]
    if len(picked) < 5:
        sys.exit(f"kandidat kurang ({len(picked)}) — longgarkan filter")

    # --- elevasi nyata ------------------------------------------------------
    elevations = fetch_elevation([(p["lat"], p["lon"]) for p in picked])
    for p, e in zip(picked, elevations):
        p["elevation_m"] = e

    # --- format Shelter (src/lib/types.ts) ----------------------------------
    # type: 'sekolah' | 'desa' (union diperluas di types.ts, Fase 0.5)
    # capacity/facilities = PERKIRAAN karakteristik tipe (bukan data resmi) —
    # ditandai "±" di UI. Lokasi, nama, elevasi = DATA NYATA.
    shelters = []
    for i, p in enumerate(picked, start=1):
        if p["kind"] == "sekolah":
            stype, cap, fac = "sekolah", 250, ["Halaman Terbuka"]
        else:
            stype, cap, fac = "desa", 500, ["Lapangan Desa"]
        shelters.append({
            "id": f"tk-{i:02d}",
            "name": p["name"],
            "type": stype,
            "coords": [round(p["lon"], 6), round(p["lat"], 6)],
            "elevation_m": p["elevation_m"],
            "capacity": cap,
            "status": "AMAN",
            "inLaharCorridor": False,
            "inAshSector": False,
            "facilities": fac,
            "_source": "OSM (nama+koordinat), Open-Meteo (elevasi)",
            "_dist_peak_km": round(p["dist"] / 1000, 1),
        })

    OUT.write_text(json.dumps(shelters, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{len(shelters)} titik kumpul → {OUT}")
    for s in shelters:
        print(
            f"  {s['name'][:40]:40s} | {s['type']:8s} | {s['elevation_m']:4d} mdpl "
            f"| {s['_dist_peak_km']:4.1f} km dari puncak"
        )


if __name__ == "__main__":
    main()
