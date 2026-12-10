#!/usr/bin/env python3
"""
build_mock_dataset.py — Generator dataset sintetis OSSYWAY.

Referensi: BLUEPRINT_OSSYWAY.md §5.7 (pipeline), §6.2 (aturan GeoJSON), §6.3
(angka WAJIB konsisten mockup), §D8 (dataset 1 gunung sintetis), §D9 (<350 KB).

SKRIP INI WAJIB JALAN DI MVP (BLUEPRINT §5.7): ia adalah sumber
`public/data/*.geojson` default. Deterministik (hanya stdlib Python), jadi
dapat dijalankan berulang dengan hasil identik, kecuali timestamp
`generated_at` di manifest.json.

Output (di <repo>/public/data/):
  volcano.geojson          titik kawah (-7.942/112.953, Level III SIAGA)
                           + 2 titik anomali termal NASA FIRMS (sintetis §6.3)
  krb.geojson              poligon KRB I/II/III konsentris (radius 2/3/4 km)
  lahar_corridors.geojson  alur sungai berhulu kawah -> tenggara
                           + Kali Selatan (tributari; jembatan-nya yang terblokir)
  ash_sector.geojson       sektor sebaran abu (barat laut, azimuth 275°–355°, r 12 km)
  roads.geojson            graph jalan statis: 10 node + 9 edge (ID segmen utk blokir)
  shelters.geojson         3 titik kumpul (angka persis mockup §6.3)
  hazard_layers.json       registry 10 HazardType (§D12: 4 ber-geometri + 6 status-only)
  manifest.json            ukuran per file, checksum sha256, updated_at, sumber,
                           atribusi PVMBG

Konsistensi angka yang di-assert skrip ini (jika gagal, build GAGAL):
  user -> puncak = 8.4 km; R1 = 4.2 km / 12 mnt; R2 = 6.8 km / 19 mnt;
  R3 = 3.1 km / 9 mnt; ETA memakai kecepatan motor 350 m/mnt (§6.3 mockup).
"""

from __future__ import annotations

import hashlib
import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = REPO_ROOT / "public" / "data"

# ---------------------------------------------------------------------------
# Konstanta studi kasus (BLUEPRINT §6.3 / §D8 — PERSIS mockup)
# ---------------------------------------------------------------------------
ORIGIN_LNG = 112.95300  # kawah / puncak
ORIGIN_LAT = -7.94200
KM_PER_DEG_LAT = 111.32
KM_PER_DEG_LNG = 110.24  # ≈ 111.32 * cos(7.94°) pada latitude studi kasus

DATA_UPDATED_AT = "2026-12-08T10:00:00Z"  # baseline telemetri mockup (volcano.status)
ROADS_UPDATED_AT = "2026-12-08T06:00:00Z"  # "OSM Road Graph: Versi Mingguan [OK]"

SOURCE_VOLCANIC = "MAGMA Indonesia, PVMBG (studi kasus sintetis)"
SOURCE_ROADS = "OpenStreetMap Road Graph (versi mingguan, sintetis)"
SOURCE_FIRMS = "NASA FIRMS (sintetis — 2 titik sesuai mockup §6.3)"

R_EARTH_M = 6371000.0
SPEED_MOTOR_M_PER_MIN = 350  # mockup: 4.2 km -> 12 mnt, 6.8 km -> 19 mnt (≈21 km/jam)
SIZE_LIMIT_KB = 350


# ---------------------------------------------------------------------------
# Helpers geometri
# ---------------------------------------------------------------------------
def round5(x: float) -> float:
    """Presisi 5 desimal (instruksi pipeline); tetap kompak di JSON."""
    return round(x, 5)


def to_deg(x_east_km: float, y_south_km: float) -> list[float]:
    """Grid km lokal (x=timur dari kawah, y=selatan dari kawah) -> [lng, lat]."""
    return [
        round5(ORIGIN_LNG + x_east_km / KM_PER_DEG_LNG),
        round5(ORIGIN_LAT - y_south_km / KM_PER_DEG_LAT),
    ]


def haversine_m(p1: tuple[float, float], p2: tuple[float, float]) -> float:
    """p = (lng, lat) derajat -> jarak meter (Haversine)."""
    lat1, lat2 = math.radians(p1[1]), math.radians(p2[1])
    dlat = lat2 - lat1
    dlng = math.radians(p2[0] - p1[0])
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 2 * R_EARTH_M * math.asin(math.sqrt(a))


def dist_to_polyline_km(p_km: tuple[float, float], poly_km: list[tuple[float, float]]) -> float:
    """Jarak minimum (km) dari titik ke poliline, dalam grid km lokal."""
    best = math.inf
    for (ax, ay), (bx, by) in zip(poly_km, poly_km[1:]):
        dx, dy = bx - ax, by - ay
        px, py = p_km
        if dx == 0 and dy == 0:
            d = math.hypot(px - ax, py - ay)
        else:
            t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
            d = math.hypot(px - (ax + t * dx), py - (ay + t * dy))
        best = min(best, d)
    return best


def circle_ring(radius_km: float, n_vertices: int = 16) -> list[list[float]]:
    """Lingkaran (elips lokal) konsentris dengan kawah sebagai pusat."""
    pts: list[list[float]] = []
    for i in range(n_vertices):
        az = math.radians(360.0 * i / n_vertices)  # azimuth dari utara, searah jarum jam
        x = radius_km * math.sin(az)
        y = -radius_km * math.cos(az)  # grid y positif = selatan
        pts.append(to_deg(x, y))
    pts.append(pts[0])  # tutup ring
    return pts


def ash_sector_ring(radius_km: float = 12.0, az_start: float = 275.0, az_end: float = 355.0, step: float = 10.0) -> list[list[float]]:
    """Kerucut sektor abu ke barat laut: apex di kawah, busur azimuth 275°–355°."""
    pts: list[list[float]] = [to_deg(0.0, 0.0)]  # apex = kawah
    az = az_start
    while az <= az_end + 1e-9:
        x = radius_km * math.sin(math.radians(az))
        y = -radius_km * math.cos(math.radians(az))
        pts.append(to_deg(x, y))
        az += step
    pts.append(pts[0])
    return pts


def compact(obj) -> str:
    """Compact JSON (tanpa spasi) — aturan §6.2."""
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False)


# ---------------------------------------------------------------------------
# Definisi jaringan jalan (grid km lokal: x timur, y selatan dari kawah)
# ---------------------------------------------------------------------------
NODES_KM: list[tuple[str, str, float, float]] = [
    # id,          nama,               x,     y
    ("n01", "Posko Desa (user default)", 0.000, 8.404),
    ("n02", "Perempatan Timur", 2.095, 8.404),
    ("n03", "Balai Desa Aman A", 4.200, 8.404),
    ("n04", "Persimpangan GOR", 4.200, 7.900),
    ("n05", "GOR Kecamatan Timur", 6.030, 6.145),
    ("n06", "Persimpangan Barat", -1.543, 8.404),
    ("n07", "Lapangan Desa Barat", -2.977, 7.681),
    ("n08", "Menara Selatan", 0.000, 10.196),
    ("n09", "Simpang Kali Selatan", -0.882, 10.196),
    ("n10", "Kampung Selatan", -1.543, 10.766),
]

# (id, nama, from, to, isBridge)
EDGES: list[tuple[str, str, str, str, bool]] = [
    ("e01", "Jl. Raya Timur", "n01", "n02", False),
    ("e02", "Jl. Balai Aman", "n02", "n03", False),
    ("e03", "Jl. Raya GOR", "n02", "n04", False),
    ("e04", "Jl. GOR Kecamatan Timur", "n04", "n05", False),
    ("e05", "Jl. Barat", "n01", "n06", False),
    ("e06", "Jl. Lapangan Barat", "n06", "n07", False),
    ("e07", "Jl. Selatan", "n01", "n08", False),
    # ID segmen persis mockup: chip "Jembatan Kali Selatan Tertutup" / blocked_segments
    ("jembatan-kali-selatan", "Jembatan Kali Selatan", "n08", "n09", True),
    ("e09", "Jl. Kampung Selatan", "n09", "n10", False),
    # Jalur NON-KONVENSIONAL (permintaan 10 Des): setapak — dipakai A* fase-2
    # HANYA bila jalan resmi ('jalan') tak terjangkau (difilter fase-1, jadi
    # angka mockup R1/R2/R3 tidak berubah).
    ("setapak-bukit-barat", "Setapak Bukit Barat", "n08", "n07", False),
]

# Props tambahan per edge (bukan bagian tuple inti): klasifikasi jalan + medan.
EDGE_EXTRA: dict[str, dict[str, str]] = {
    "setapak-bukit-barat": {"road_class": "jalur", "terrain_risk": "curam"},
}

# Rute A* yang di-assert (edge ids berurutan dari n01):
ROUTE_CHECKS: list[tuple[str, list[str], float, int]] = [
    ("R1", ["e01", "e02"], 4.2, 12),        # -> Balai Desa Aman A
    ("R2", ["e01", "e03", "e04"], 6.8, 19), # -> GOR Kecamatan Timur
    ("R3", ["e05", "e06"], 3.1, 9),         # -> Lapangan Desa Barat
]

# Alur lahar utama: berhulu kawah -> tenggara (azimuth ≈133°)
LAHAR_MAIN_KM: list[tuple[float, float]] = [
    (0.0, 0.0), (1.0, 0.9), (2.5, 2.4), (4.5, 4.2), (6.5, 6.0), (8.5, 7.5), (9.5, 9.0),
]
# Kali Selatan: tributari di sisi barat (bukan koridor lahar aktif);
# jembatan-nya (segmen "jembatan-kali-selatan") yang dilaporkan terblokir.
KALI_SELATAN_KM: list[tuple[float, float]] = [
    (-0.47, 3.63), (-0.882, 6.230), (-0.882, 10.196), (-0.882, 11.900),
]
LAHAR_BUFFER_KM = 0.3

SHELTERS: list[dict] = [
    {
        "id": "shelter-balai-aman-a", "name": "Balai Desa Aman A", "type": "balai",
        "km": (4.200, 8.404), "elevation_m": 620, "capacity": 250, "status": "AMAN",
        "inLaharCorridor": False, "inAshSector": False,
        "facilities": ["Medis Dasar", "Air Bersih", "Akses Truk"],
        "catatan": "Luar KRB I-III; bebas koridor lahar.",
    },
    {
        "id": "shelter-gor-timur", "name": "GOR Kecamatan Timur", "type": "gor",
        "km": (6.030, 6.145), "elevation_m": 540, "capacity": 800, "status": "AMAN",
        "inLaharCorridor": False, "inAshSector": False,
        "facilities": ["Dapur Umum", "Ambulans Siaga"],
        "catatan": "Kapasitas besar; luar koridor lahar.",
    },
    {
        "id": "shelter-lapangan-barat", "name": "Lapangan Desa Barat", "type": "lapangan",
        "km": (-2.977, 7.681), "elevation_m": 480, "capacity": 150, "status": "PAPARAN_ABU",
        "inLaharCorridor": False, "inAshSector": True,
        "facilities": ["Jalan Kaki"],
        "catatan": "Terdampak arah angin barat laut saat ini; dialihkan otomatis oleh mesin routing OSSYWAY.",
    },
]

# Registry 10 HazardType (§D12): 4 ber-geometri aktif + 6 status-only.
HAZARD_LAYERS: list[dict] = [
    {"type": "aktivitas", "label": "Aktivitas Kawah", "active": True, "severity": "high",
     "linked_from": None, "affects_routing": False, "has_geometry": False, "status": "mvp",
     "note": "Derived dari VolcanoStatus.level (Level III SIAGA)."},
    {"type": "krb", "label": "Zona KRB I–III", "active": True, "severity": "moderate",
     "linked_from": "aktivitas", "affects_routing": True, "has_geometry": True,
     "geometry_file": "krb.geojson", "status": "mvp",
     "note": "Poligon konsentris radius 2/3/4 km dari kawah."},
    {"type": "abu", "label": "Sektor Abu", "active": True, "severity": "moderate",
     "linked_from": "aktivitas", "affects_routing": True, "has_geometry": True,
     "geometry_file": "ash_sector.geojson", "status": "mvp",
     "note": "Sektor barat laut (azimuth 275°–355°, radius 12 km)."},
    {"type": "asap", "label": "Asap / Visibilitas", "active": True, "severity": "low",
     "linked_from": "abu", "affects_routing": True, "has_geometry": False, "status": "mvp",
     "note": "Severity derived dari abu; penalti rute di sektor."},
    {"type": "lahar", "label": "Koridor Lahar", "active": True, "severity": "moderate",
     "linked_from": "abu", "affects_routing": True, "has_geometry": True,
     "geometry_file": "lahar_corridors.geojson", "status": "mvp",
     "note": "Alur sungai berhulu kawah; severity dari hujan hulu 18.5 mm/jam."},
    {"type": "blokir", "label": "Segmen Terblokir", "active": True, "severity": "low",
     "linked_from": "lahar", "affects_routing": True, "has_geometry": True,
     "geometry_kind": "segment_ids", "status": "mvp",
     "note": "ID segmen/jembatan (penandaan user ∪ laporan warga confirmed); default mockup: jembatan-kali-selatan.",
     "default_segments": ["jembatan-kali-selatan"]},
    {"type": "awan_panas", "label": "Awan Panas", "active": False, "severity": "low",
     "linked_from": "aktivitas", "affects_routing": False, "has_geometry": False, "status": "pengembangan",
     "note": "Status + sudut sektor dari kawah (tanpa poligon)."},
    {"type": "guguran", "label": "Guguran Material", "active": False, "severity": "low",
     "linked_from": "aktivitas", "affects_routing": False, "has_geometry": False, "status": "pengembangan",
     "note": "Status + sektor hulu (tanpa poligon)."},
    {"type": "lava", "label": "Aliran Lava", "active": False, "severity": "low",
     "linked_from": "aktivitas", "affects_routing": False, "has_geometry": False, "status": "pengembangan",
     "note": "Status (+ line pengembangan)."},
    {"type": "kebakaran", "label": "Kebakaran", "active": False, "severity": "low",
     "linked_from": "abu", "affects_routing": False, "has_geometry": False, "status": "pengembangan",
     "note": "Dampak domino abu pada atap."},
]


# ---------------------------------------------------------------------------
# Pembangun file GeoJSON
# ---------------------------------------------------------------------------
def build_volcano_geojson() -> dict:
    summit = [round5(ORIGIN_LNG), round5(ORIGIN_LAT)]
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": summit},
                "properties": {
                    "id": "volcano-summit", "name": "Gunung Studi Kasus",
                    "elev_m": 2380, "status_level": 3, "status_label": "LEVEL III (SIAGA)",
                    "thermal_anomaly_count": 2,
                    "data_source": SOURCE_VOLCANIC, "updated_at": DATA_UPDATED_AT,
                },
            },
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": to_deg(0.24, 0.42)},
                "properties": {
                    "id": "firms-001", "type": "thermal_anomaly",
                    "name": "Anomali Termal 1 (barat daya kawah)",
                    "confidence": 0.87, "data_source": SOURCE_FIRMS,
                    "updated_at": DATA_UPDATED_AT,
                },
            },
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": to_deg(-0.32, -0.34)},
                "properties": {
                    "id": "firms-002", "type": "thermal_anomaly",
                    "name": "Anomali Termal 2 (utara kawah)",
                    "confidence": 0.64, "data_source": SOURCE_FIRMS,
                    "updated_at": DATA_UPDATED_AT,
                },
            },
        ],
    }


def build_krb_geojson() -> dict:
    features = []
    for level, radius_km in (("I", 2.0), ("II", 3.0), ("III", 4.0)):
        features.append({
            "type": "Feature",
            "geometry": {"type": "Polygon", "coordinates": [circle_ring(radius_km)]},
            "properties": {
                "id": f"krb-{level.lower()}", "name": f"KRB {level}", "level": level,
                "radius_km": radius_km, "data_source": SOURCE_VOLCANIC,
                "updated_at": DATA_UPDATED_AT,
            },
        })
    return {"type": "FeatureCollection", "features": features}


def build_lahar_geojson() -> dict:
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "LineString",
                             "coordinates": [to_deg(x, y) for x, y in LAHAR_MAIN_KM]},
                "properties": {
                    "id": "koridor-lahar-utama", "name": "Aliran Lahar Utama (berhulu kawah, ke tenggara)",
                    "lahar_active": True, "buffer_km": LAHAR_BUFFER_KM,
                    "severity": "moderate", "rain_mm_h": 18.5,
                    "data_source": SOURCE_VOLCANIC, "updated_at": DATA_UPDATED_AT,
                },
            },
            {
                "type": "Feature",
                "geometry": {"type": "LineString",
                             "coordinates": [to_deg(x, y) for x, y in KALI_SELATAN_KM]},
                "properties": {
                    "id": "kali-selatan", "name": "Kali Selatan (tributari, sisi barat)",
                    "lahar_active": False, "buffer_km": 0.1,
                    "note": "Bukan koridor lahar aktif; segmen 'jembatan-kali-selatan' dilaporkan terblokir (mockup).",
                    "data_source": SOURCE_VOLCANIC, "updated_at": DATA_UPDATED_AT,
                },
            },
        ],
    }


def build_ash_geojson() -> dict:
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "geometry": {"type": "Polygon", "coordinates": [ash_sector_ring()]},
                "properties": {
                    "id": "ash-sector-nw", "name": "Sektor Sebaran Abu (Barat Laut)",
                    "azimuth_start_deg": 275, "azimuth_end_deg": 355,
                    "radius_km": 12.0, "wind_direction_deg": 300, "severity": "moderate",
                    "data_source": SOURCE_VOLCANIC, "updated_at": DATA_UPDATED_AT,
                },
            },
        ],
    }


def build_roads_geojson() -> dict:
    node_km = {nid: (x, y) for nid, _, x, y in NODES_KM}
    node_deg = {nid: to_deg(x, y) for nid, _, x, y in NODES_KM}

    features: list[dict] = []
    for nid, name, x, y in NODES_KM:
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": node_deg[nid]},
            "properties": {
                "id": nid, "name": name, "kind": "node",
                "data_source": SOURCE_ROADS, "updated_at": ROADS_UPDATED_AT,
            },
        })
    for eid, name, src, dst, is_bridge in EDGES:
        line = [node_deg[src], node_deg[dst]]
        length_m = int(round(haversine_m(tuple(line[0]), tuple(line[1]))))
        features.append({
            "type": "Feature",
            "geometry": {"type": "LineString", "coordinates": line},
            "properties": {
                "id": eid, "name": name, "from": src, "to": dst,
                "isBridge": is_bridge, "lengthM": length_m, "kind": "edge",
                **EDGE_EXTRA.get(eid, {}),
                "data_source": SOURCE_ROADS, "updated_at": ROADS_UPDATED_AT,
            },
        })
    # Catatan: edge.lengthM (Haversine dari koordinat tersimpan) adalah nilai
    # otoritatif untuk mesin routing — jangan hitung ulang jarak di runtime.
    return {"type": "FeatureCollection", "features": features}


def build_shelters_geojson() -> dict:
    features = []
    for s in SHELTERS:
        x, y = s["km"]
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": to_deg(x, y)},
            "properties": {
                "id": s["id"], "name": s["name"], "type": s["type"],
                "elevation_m": s["elevation_m"], "capacity": s["capacity"],
                "status": s["status"],
                "inLaharCorridor": s["inLaharCorridor"], "inAshSector": s["inAshSector"],
                "facilities": s["facilities"], "catatan": s["catatan"],
                "data_source": SOURCE_VOLCANIC, "updated_at": DATA_UPDATED_AT,
            },
        })
    return {"type": "FeatureCollection", "features": features}


def build_hazard_layers_json() -> dict:
    return {
        "description": "Registry layer ancaman multi-hazard (§D12). 4 hazard ber-geometri aktif (krb, abu, lahar, blokir); 6 status-only (jalur pengembangan).",
        "volcano": "Gunung Studi Kasus",
        "updated_at": DATA_UPDATED_AT,
        "source": SOURCE_VOLCANIC,
        "disclaimer": "Bukan kanal peringatan resmi PVMBG",
        "layers": HAZARD_LAYERS,
    }


# ---------------------------------------------------------------------------
# Manifest + ukuran
# ---------------------------------------------------------------------------
def file_size_kb(path: Path) -> float:
    return round(path.stat().st_size / 1024, 1)


def build_manifest(file_entries: list[tuple[str, Path, str, str]], generated_at: str) -> dict:
    sizes: dict[str, float] = {}
    checksums: dict[str, str] = {}
    files: list[dict] = []
    for name, path, source, updated_at in file_entries:
        raw = path.read_bytes()
        sizes[name] = file_size_kb(path)
        checksums[name] = "sha256:" + hashlib.sha256(raw).hexdigest()
        files.append({
            "name": name,
            "bytes": len(raw),
            "kb": sizes[name],
            "checksum": checksums[name],
            "updated_at": updated_at,
            "source": source,
        })
    total_kb = round(sum(sizes.values()), 1)
    if total_kb > SIZE_LIMIT_KB:
        raise SystemExit(f"[build_mock_dataset] GAGAL: total GeoJSON {total_kb} KB > {SIZE_LIMIT_KB} KB (§D9)")
    return {
        "generated_at": generated_at,
        "updated_at": DATA_UPDATED_AT,
        "reference": {"name": "Gunung Studi Kasus", "coords": [112.95300, -7.94200]},
        "coordinate_precision_decimals": 5,
        "size_limit_kb": SIZE_LIMIT_KB,
        "total_kb": total_kb,
        "files": files,
        "sizes": sizes,
        "checksums": checksums,
        "source": "MAGMA Indonesia, PVMBG / sumber terbuka (NASA FIRMS & EONET, Open-Meteo, OpenStreetMap) — nilai sintetis konsisten mockup §6.3",
        "attribution": "MAGMA Indonesia, PVMBG",
        "disclaimer": "Bukan kanal peringatan resmi PVMBG",
    }


# ---------------------------------------------------------------------------
# Assert konsistensi angka mockup (§6.3)
# ---------------------------------------------------------------------------
def assert_mockup_consistency(roads_fc: dict, edge_ids: dict[str, dict]) -> None:
    lengths = {eid: edge_ids[eid]["lengthM"] for eid in edge_ids}

    def dist_m_km() -> float:
        return haversine_m((ORIGIN_LNG, ORIGIN_LAT), (ORIGIN_LNG, ORIGIN_LAT - 8.404 / KM_PER_DEG_LAT)) / 1000

    d_user_summit = dist_m_km()
    if not (8.35 <= d_user_summit <= 8.45):
        raise SystemExit(f"[assert] user->puncak = {d_user_summit:.3f} km, harus 8.4 km")

    for label, edge_seq, km_expect, eta_expect in ROUTE_CHECKS:
        total = sum(lengths[e] for e in edge_seq)
        km = total / 1000
        eta = round(total / SPEED_MOTOR_M_PER_MIN)  # Python round = half-to-even; nilai di sini bukan persis .5
        lo, hi = round(km_expect - 0.05, 2), round(km_expect + 0.05, 2)
        if not (lo <= km <= hi):
            raise SystemExit(f"[assert] {label} = {km:.2f} km di luar [{lo}, {hi}] (mockup {km_expect} km)")
        if eta != eta_expect:
            raise SystemExit(f"[assert] ETA {label} = {eta} mnt, mockup {eta_expect} mnt")

    # Shelter AMAN harus di luar buffer koridor lahar (supaya R1/R2 bebas sungai lahar)
    lahar_km = LAHAR_MAIN_KM
    for s in SHELTERS:
        if s["status"] == "AMAN":
            d = dist_to_polyline_km(s["km"], lahar_km)
            if d <= LAHAR_BUFFER_KM + 0.05:
                raise SystemExit(f"[assert] {s['name']} hanya {d:.2f} km dari koridor lahar (harus > {LAHAR_BUFFER_KM + 0.05})")
    # Balai jauh dari koridor
    d_balai = dist_to_polyline_km(SHELTERS[0]["km"], lahar_km)
    if d_balai < 1.0:
        raise SystemExit(f"[assert] Balai Desa Aman A terlalu dekat koridor lahar: {d_balai:.2f} km")

    print(f"[assert OK] user->puncak {d_user_summit:.2f} km; "
          + "; ".join(f"{lab} {sum(lengths[e] for e in seq)/1000:.1f} km / {round(sum(lengths[e] for e in seq)/SPEED_MOTOR_M_PER_MIN)} mnt"
                      for lab, seq, _, _ in ROUTE_CHECKS))


# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------
def main() -> None:
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    DATA_DIR.mkdir(parents=True, exist_ok=True)

    volcano_fc = build_volcano_geojson()
    krb_fc = build_krb_geojson()
    lahar_fc = build_lahar_geojson()
    ash_fc = build_ash_geojson()
    roads_fc = build_roads_geojson()
    shelters_fc = build_shelters_geojson()
    hazard_layers = build_hazard_layers_json()

    # Ambil lengthM edge utk assert (edge.properties.lengthM)
    edge_ids = {f["properties"]["id"]: f["properties"] for f in roads_fc["features"] if f["properties"].get("kind") == "edge"}
    assert_mockup_consistency(roads_fc, edge_ids)

    files: list[tuple[str, dict, Path, str, str]] = [
        ("volcano.geojson", volcano_fc, DATA_DIR / "volcano.geojson", SOURCE_VOLCANIC, DATA_UPDATED_AT),
        ("krb.geojson", krb_fc, DATA_DIR / "krb.geojson", SOURCE_VOLCANIC, DATA_UPDATED_AT),
        ("lahar_corridors.geojson", lahar_fc, DATA_DIR / "lahar_corridors.geojson", SOURCE_VOLCANIC, DATA_UPDATED_AT),
        ("ash_sector.geojson", ash_fc, DATA_DIR / "ash_sector.geojson", SOURCE_VOLCANIC, DATA_UPDATED_AT),
        ("roads.geojson", roads_fc, DATA_DIR / "roads.geojson", SOURCE_ROADS, ROADS_UPDATED_AT),
        ("shelters.geojson", shelters_fc, DATA_DIR / "shelters.geojson", SOURCE_VOLCANIC, DATA_UPDATED_AT),
        ("hazard_layers.json", hazard_layers, DATA_DIR / "hazard_layers.json", SOURCE_VOLCANIC, DATA_UPDATED_AT),
    ]

    written: list[tuple[str, Path, str, str]] = []
    for name, obj, path, source, updated_at in files:
        path.write_text(compact(obj) + "\n", encoding="utf-8")
        written.append((name, path, source, updated_at))
        print(f"[write] {path.relative_to(REPO_ROOT)} ({file_size_kb(path)} KB)")

    manifest = build_manifest(written, generated_at)
    manifest_path = DATA_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[write] {manifest_path.relative_to(REPO_ROOT)} — total data {manifest['total_kb']} KB (limit {SIZE_LIMIT_KB} KB)")
    print("[build_mock_dataset] selesai. Dataset sintetis konsisten mockup §6.3.")


if __name__ == "__main__":
    main()
