#!/usr/bin/env python3
"""shelters_multi.py — fetch + build titik kumpul riil untuk area tambahan.

Tugas "perbanyak jalur" (12 Des 2026): satu script gabungan (fetch Overpass +
build) untuk Merapi, Semeru, Sinabung — logika IDENTIK build_live_shelters.py
tapi diparameterisasi per area (bbox + puncak).

Output: public/data/shelters_<area>.json (bentuk Shelter src/lib/types.ts)
Pemakaian: python scripts/pipeline/shelters_multi.py [--force]
"""

from __future__ import annotations

import json
import math
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

HERE = pathlib.Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / "public" / "data"

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
USER_AGENT = "OSSYWAY-MAGMA-Hackathon/1.0 (open-source evacuation wayfinder)"

# area -> (south, west, north, east, peak_lat, peak_lon)
AREAS: dict[str, tuple[float, float, float, float, float, float]] = {
    "merapi": (-7.65, 110.33, -7.43, 110.57, -7.5407, 110.4467),
    "semeru": (-8.22, 112.81, -8.00, 113.03, -8.108, 112.922),
    "sinabung": (3.06, 98.28, 3.28, 98.50, 3.17, 98.392),
}

MAX_SCHOOL_M = 12_000
MIN_VILLAGE_M = 5_000
MAX_VILLAGE_M = 11_000
DEDUPE_M = 600
N_SCHOOLS = 4
N_VILLAGES = 3


def hav(a, b) -> float:
    la1, lo1 = math.radians(a[0]), math.radians(a[1])
    la2, lo2 = math.radians(b[0]), math.radians(b[1])
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6_371_000 * math.asin(math.sqrt(h))


def center(el: dict):
    lat = el.get("lat") or (el.get("center") or {}).get("lat")
    lon = el.get("lon") or (el.get("center") or {}).get("lon")
    return (lat, lon) if lat is not None and lon is not None else None


def query_overpass(s, w, n, e) -> list[dict]:
    q = (
        "[out:json][timeout:120];"
        f'(node["amenity"="school"]({s},{w},{n},{e});'
        f'way["amenity"="school"]({s},{w},{n},{e});'
        f'node["emergency"="assembly_point"]({s},{w},{n},{e});'
        f'node["amenity"="shelter"]({s},{w},{n},{e});'
        f'way["amenity"="shelter"]({s},{w},{n},{e});'
        f'node["place"]({s},{w},{n},{e});'
        f'way["place"]({s},{w},{n},{e}););'
        "out tags center;"
    )
    body = urllib.parse.urlencode({"data": q}).encode("utf-8")
    for url in OVERPASS_URLS:
        for attempt in range(2):
            req = urllib.request.Request(url, data=body, headers={"User-Agent": USER_AGENT})
            try:
                with urllib.request.urlopen(req, timeout=150) as resp:
                    return json.load(resp).get("elements", [])
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
                print(f"  {url.split('/')[2]} percobaan {attempt+1}/2 gagal: {exc}", flush=True)
                time.sleep(3)
    return []


def fetch_elevation(points) -> list[float]:
    lats = ",".join(f"{p[0]:.6f}" for p in points)
    lons = ",".join(f"{p[1]:.6f}" for p in points)
    url = f"https://api.open-meteo.com/v1/elevation?latitude={lats}&longitude={lons}"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = json.load(resp)
            elev = data.get("elevation")
            if isinstance(elev, list) and len(elev) == len(points):
                return [round(float(x)) for x in elev]
        except Exception as exc:  # noqa: BLE001
            print(f"  elevasi percobaan {attempt+1}/3 gagal: {exc}", flush=True)
            time.sleep(3)
    return [0] * len(points)  # elevasi gagal → 0 (bukan penghalang)


def build(area: str, bb, peak, force: bool) -> None:
    out_path = PUBLIC / f"shelters_{area}.json"
    if out_path.exists() and not force:
        print(f"SKIP {area} (sudah ada {out_path.name})", flush=True)
        return
    s, w, n, e = bb[0], bb[1], bb[2], bb[3]
    elements = query_overpass(s, w, n, e)
    if not elements:
        print(f"GAGAL {area}: Overpass kosong", flush=True)
        return

    # sekolah unik
    schools = []
    for el in elements:
        t = el.get("tags", {})
        if t.get("amenity") != "school" or not t.get("name"):
            continue
        c = center(el)
        if not c:
            continue
        d = hav(c, peak)
        if d > MAX_SCHOOL_M:
            continue
        schools.append({"name": t["name"], "lat": c[0], "lon": c[1], "dist": d})
    schools.sort(key=lambda x: x["dist"])
    uniq = []
    for sc in schools:
        if any(hav((sc["lat"], sc["lon"]), (u["lat"], u["lon"])) < DEDUPE_M for u in uniq):
            continue
        uniq.append(sc)
    schools = uniq[:N_SCHOOLS]

    # desa/pelekan terdekat
    villages, seen = [], set()
    for el in elements:
        t = el.get("tags", {})
        if t.get("place") not in {"village", "hamlet", "town"} or not t.get("name"):
            continue
        if t["name"] in seen:
            continue
        c = center(el)
        if not c:
            continue
        d = hav(c, peak)
        if d < MIN_VILLAGE_M or d > MAX_VILLAGE_M:
            continue
        villages.append({"name": t["name"], "lat": c[0], "lon": c[1], "dist": d})
    villages.sort(key=lambda x: x["dist"])
    villages = [
        v for v in villages
        if all(hav((v["lat"], v["lon"]), (sc["lat"], sc["lon"])) > DEDUPE_M for sc in schools)
    ][:N_VILLAGES]

    picked = [{**x, "kind": "sekolah"} for x in schools] + [{**x, "kind": "desa"} for x in villages]
    if not picked:
        print(f"GAGAL {area}: tidak ada kandidat shelter", flush=True)
        return

    elevations = fetch_elevation([(p["lat"], p["lon"]) for p in picked])
    for p, ev in zip(picked, elevations):
        p["elevation_m"] = ev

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
        })

    PUBLIC.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(shelters, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{out_path.name}: {len(shelters)} titik kumpul", flush=True)


def main() -> None:
    force = "--force" in sys.argv
    for area, bb in AREAS.items():
        build(area, bb, (bb[4], bb[5]), force)
        time.sleep(5)
    print("SELESAI", flush=True)


if __name__ == "__main__":
    main()
