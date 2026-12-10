#!/usr/bin/env python3
"""
fetch_hazards.py — LANGKAH 1 pipeline ingest (BLUEPRINT §5.7, §2.2 defer).

Urutan kerja:
  1. `requests` ambil:
       - NASA EONET  (event vulkanik / abu, API terbuka, tanpa kunci)
       - NASA FIRMS  (anomali termal; kunci MAP_KEY opsional via env
         NASA_FIRMS_API_KEY — §8.4 A5: tanpa kunci tetap jalan)
       - Open-Meteo  (hujan hulu + arah/kecepatan angin, tanpa kunci)
       - OSM/Overpass (road graph versi mingguan, tanpa kunci)
  2. Validasi + simpan ke raw/:
       raw/firms.json, raw/eonet.json, raw/openmeteo.json, raw/road_graph.geojson

CATATAN STATUS (MVP):
  - Pipeline live DI-DEFER (§2.2): skrip ini WAJIB ADA & terdokumentasi
    (poin keberlanjutan 15%), tapi saat demo dataset tetap hasil
    `build_mock_dataset.py` (angka persis mockup §6.3).
  - GRACEFUL: tanpa `requests` / tanpa jaringan / API gagal → skrip exit 0
    dan menuliskan marker `raw/last_fetch_error.json` supaya
    `build_corridors.py` tahu sumber live tidak ada.
  - TIDAK ada secret wajib: semua sumber terbuka; hanya MAP_KEY opsional.
"""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = REPO_ROOT / "raw"

# Kotak studi kasus (BLUEPRINT §6.3): -7.942 / 112.953
SUMMIT_LAT = -7.942
SUMMIT_LNG = 112.953
BBOX = {  # overpass: south, west, north, east
    # Dibulatkan 4 desimal: str(float) menghasilkan 113.10300000000000001 yang
    # membuat NASA FIRMS menolak (HTTP 400) — temuan QA D2.
    "south": round(SUMMIT_LAT - 0.15, 4),
    "west": round(SUMMIT_LNG - 0.15, 4),
    "north": round(SUMMIT_LAT + 0.15, 4),
    "east": round(SUMMIT_LNG + 0.15, 4),
}

TIMEOUT_S = 30


def log(msg: str) -> None:
    print(f"[fetch_hazards] {msg}")


def fetch_json(url: str, params: dict | None = None, data: dict | None = None, env_key: str | None = None, method: str = "GET") -> dict:
    """GET/POST JSON ringan. `env_key` = nama env yang (bila ada) ditambahkan
    sebagai parameter (mis. MAP_KEY untuk FIRMS)."""
    import requests  # import lokal: tanpa requests, main() exit 0 dengan pesan jelas

    if env_key and os.environ.get(env_key):
        p = dict(params or {})
        p["MAP_KEY" if env_key == "NASA_FIRMS_API_KEY" else env_key] = os.environ[env_key]
        params = p
    if method == "POST":
        r = requests.post(url, data=data, timeout=TIMEOUT_S)
    else:
        r = requests.get(url, params=params, timeout=TIMEOUT_S)
    r.raise_for_status()
    return r.json()


# ---------------------------------------------------------------------------
# Sumber 1: NASA EONET — event vulkanik terbuka (tanpa kunci)
# ---------------------------------------------------------------------------
def fetch_eonet() -> dict:
    url = "https://www.eonets.nasa.gov/api/v3/events"
    start = (datetime.now(timezone.utc) - timedelta(days=30)).strftime("%Y-%m-%dT00:00:00Z")
    end = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    data = fetch_json(url, params={"category": "volcanic", "start": start, "end": end, "limit": 50})
    out = {
        "source": "NASA EONET v3",
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "events": data.get("events", []),
    }
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    (RAW_DIR / "eonet.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    log(f"EONET ok ({len(out['events'])} event)")
    return out


# ---------------------------------------------------------------------------
# Sumber 2: NASA FIRMS — anomali termal (kunci MAP_KEY OPSIONAL, §8.4 A5)
# ---------------------------------------------------------------------------
def fetch_firms() -> dict:
    base = "https://firms.modaps.eosdis.nasa.gov/api/query"
    today = datetime.now(timezone.utc)
    params = {
        "sat": "VIIRS-Noaa20",
        "mag": "0.4",
        "confidence": "50",
        "areaMinLat1": str(BBOX["south"]),
        "areaMinLong1": str(BBOX["west"]),
        "areaMaxLat1": str(BBOX["north"]),
        "areaMaxLong1": str(BBOX["east"]),
        "datefrom": (today - timedelta(days=2)).strftime("%m-%d-%Y"),
        "dateto": today.strftime("%m-%d-%Y"),
    }
    data = fetch_json(base, params=params, env_key="NASA_FIRMS_API_KEY")
    feats = []
    for f in data.get("features", []):
        c = f.get("properties", {})
        feats.append(
            {
                "id": c.get("id"),
                "coords": [float(c.get("longitude")), float(c.get("latitude"))],
                "brightness_c": c.get("bright_c"),
                "confidence": c.get("confidence"),
                "scan": c.get("scan"),
                "acq_time": c.get("acq_time"),
            }
        )
    out = {
        "source": "NASA FIRMS (VIIRS-Noaa20)",
        "fetched_at": datetime.now(timezone.utc).isoformat(),
        "features": feats,
    }
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    (RAW_DIR / "firms.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    log(f"FIRMS ok ({len(feats)} anomali)")
    return out


# ---------------------------------------------------------------------------
# Sumber 3: Open-Meteo — hujan hulu + angin di kawah (tanpa kunci)
# ---------------------------------------------------------------------------
def fetch_openmeteo() -> dict:
    url = "https://api.open-meteo.com/v1/forecast"
    params = {
        "latitude": SUMMIT_LAT,
        "longitude": SUMMIT_LNG,
        "hourly": "precipitation,wind_speed_10m,wind_direction_10m",
        "timezone": "Asia/Jakarta",
        "forecast_days": 2,
    }
    data = fetch_json(url, params=params)
    out = {"source": "Open-Meteo", "fetched_at": datetime.now(timezone.utc).isoformat(), "data": data}
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    (RAW_DIR / "openmeteo.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    log("Open-Meteo ok")
    return out


# ---------------------------------------------------------------------------
# Sumber 4: OSM/Overpass — road graph versi mingguan (tanpa kunci)
# ---------------------------------------------------------------------------
OVERPASS_QUERY = """
[out:json][timeout:60];
way({south},{west},{north},{east})[highway];
out geom;
""".format(**BBOX)


def fetch_road_graph() -> dict:
    url = "https://overpass-api.de/api/interpreter"
    data = fetch_json(url, data={"data": OVERPASS_QUERY}, method="POST")
    elements = data.get("elements")
    if not isinstance(elements, list):
        # Respons rusak / berubah bentuk — jangan menulis file kosong (QA D2).
        raise ValueError(f"respons Overpass tidak valid: keys={list(data.keys())}")
    # `out geom` menyertakan koordinat langsung di tiap way (geometry[]), jadi
    # titik diambil dari way itu sendiri — bukan dari elemen node terpisah yang
    # tidak dikirim oleh query ini (akar "0 way" pada temuan QA D2).
    features = []
    for w in [e for e in elements if e.get("type") == "way"]:
        pts = [(p["lon"], p["lat"]) for p in w.get("geometry") or [] if "lon" in p and "lat" in p]
        if len(pts) < 2:
            continue
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": pts},
                "properties": {
                    "id": f"osm-way-{w['id']}",
                    "highway": w.get("tags", {}).get("highway"),
                    "name": w.get("tags", {}).get("name", ""),
                },
            }
        )
    if not features:
        raise ValueError("Overpass mengembalikan 0 way valid — periksa BBOX/tag highway")
    out = {
        "type": "FeatureCollection",
        "features": features,
        "meta": {"source": "OpenStreetMap/Overpass (versi mingguan)", "fetched_at": datetime.now(timezone.utc).isoformat()},
    }
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    (RAW_DIR / "road_graph.geojson").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    log(f"Road graph ok ({len(features)} way)")
    return out


# ---------------------------------------------------------------------------
# main — graceful: kegagalan satu sumber TIDAK menghentikan skrip; kegagalan
# total (tanpa requests / tanpa network) tetap exit 0 + marker error,
# karena dataset MVP datang dari build_mock_dataset.py (§2.2/§D8).
# ---------------------------------------------------------------------------
def main() -> None:
    try:
        import requests  # noqa: F401
    except ImportError:
        RAW_DIR.mkdir(parents=True, exist_ok=True)
        marker = {
            "error": "module 'requests' tidak terpasang",
            "hint": "pip install -r scripts/pipeline/requirements.txt",
            "fallback": "dataset mock (build_mock_dataset.py)",
            "at": datetime.now(timezone.utc).isoformat(),
        }
        (RAW_DIR / "last_fetch_error.json").write_text(json.dumps(marker, indent=2), encoding="utf-8")
        log("requests tidak terpasang — lewati fetch live (defer §2.2). Dataset mock tetap dipakai.")
        sys.exit(0)

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    (RAW_DIR / "last_fetch_error.json").unlink(missing_ok=True)

    jobs = [
        ("EONET", fetch_eonet),
        ("FIRMS", fetch_firms),
        ("Open-Meteo", fetch_openmeteo),
        ("RoadGraph", fetch_road_graph),
    ]
    failures: list[str] = []
    for name, fn in jobs:
        try:
            fn()
        except Exception as exc:  # noqa: BLE001 — per sumber, jangan jatuhkan pipeline
            log(f"{name} GAGAL: {exc}")
            failures.append(f"{name}: {exc}")

    if failures:
        marker = {"failed": failures, "at": datetime.now(timezone.utc).isoformat()}
        (RAW_DIR / "last_fetch_error.json").write_text(json.dumps(marker, indent=2), encoding="utf-8")
        log(f"Selesai dengan {len(failures)} sumber gagal — marker tertulis; build_corridors.py akan skip/ fallback mock.")
    else:
        log("Semua sumber ok — raw/ siap untuk build_corridors.py.")
    # Exit 0 selalu: kegagalan fetch bukan kegagalan build MVP (§D8).
    sys.exit(0)


if __name__ == "__main__":
    main()
