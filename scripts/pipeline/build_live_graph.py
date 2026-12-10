#!/usr/bin/env python3
"""build_live_graph.py — bangun RoadGraph (nodes+edges) dari data OSM mentah.

Bagian Fase LIVE OSSYWAY (10 Des 2026): menggantikan SYNTHETIC_ROAD_GRAPH
buatan dengan jaringan jalan nyata dari Overpass (lihat fetch_osm.py).

Kontrak output (src/lib/types.ts):
    GraphNode { id, lng, lat, name? }
    GraphEdge { id, from, to, name, isBridge, lengthM, road_class?, terrain_risk?, coords? }

Keputusan desain:
  - Simpul = koordinat yang dipakai >=2 ways ATAU vertex pertama/terakhir way
    (persimpangan jalan).
  - road_class 'jalan' = jalan terbangun untuk manusia (fase-1 A*),
    'jalur' = non-konvensional (setapak/track — fase-2 saja).
  - terrain_risk tidak tersedia di OSM → biarkan undefined (= 'normal').
  - Geometri disederhanakan (Douglas-Peucker ~8 m) agar ukuran bundle wajar.
  - Radius <= 16.5 km dari puncak (-7.942, 112.953) — sisa bbox dibuang.

Output:
    public/data/road_graph.json          (arsip/pipeline)
    src/lib/generated/roadGraph.ts       (AUTO-GENERATED — jangan edit manual)

Pemakaian: python scripts/pipeline/build_live_graph.py
"""

from __future__ import annotations

import json
import math
import pathlib
import sys
from collections import defaultdict

HERE = pathlib.Path(__file__).resolve().parent
RAW = HERE / "osm_roads_raw.json"
OUT_JSON = HERE.parents[1] / "public" / "data" / "road_graph.json"
OUT_TS = HERE.parents[1] / "src" / "lib" / "generated" / "roadGraph.ts"

PEAK = (-7.942, 112.953)  # lat, lon — puncak studi kasus (blueprint §D8)
RADIUS_M = 16_500
SIMPLIFY_TOL_M = 8.0

# kelas highway → road_class (permintaan 10 Des: fase-1 hanya jalan manusia)
JALAN = {
    "motorway", "motorway_link", "trunk", "trunk_link",
    "primary", "primary_link", "secondary", "secondary_link",
    "tertiary", "tertiary_link", "unclassified", "residential",
    "living_street", "service", "busway", "road",
}
JALUR = {
    "track", "path", "footway", "pedestrian", "steps",
    "bridleway", "corridor", "cycleway", "bridleway",
}
SKIP = {
    "proposed", "construction", "abandoned", "planned", "demolished",
    "raceway", "escape", "elevator", "escalator", "bus_guideway",
    "results", "crossing",
}

M_PER_DEG_LAT = 111_320.0


def haversine(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Jarak meter. a/b = (lat, lon)."""
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * 6_371_000 * math.asin(math.sqrt(h))


def dist_peak(lat: float, lon: float) -> float:
    return haversine((lat, lon), PEAK)


def simplify(points: list[tuple[float, float]], tol_m: float) -> list[tuple[float, float]]:
    """Douglas-Peucker sederhana (iteratif, toleransi meter)."""
    if len(points) <= 2:
        return points
    # skala lon pada lintang rata-rata
    lat0 = sum(p[0] for p in points) / len(points)
    m_per_deg_lon = M_PER_DEG_LAT * math.cos(math.radians(lat0))

    def pt_m(p: tuple[float, float]) -> tuple[float, float]:
        return ((p[0] - PEAK[0]) * M_PER_DEG_LAT, (p[1] - PEAK[1]) * m_per_deg_lon)

    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        ax, ay = pt_m(points[i])
        bx, by = pt_m(points[j])
        dx, dy = bx - ax, by - ay
        norm = math.hypot(dx, dy) or 1e-9
        max_d, max_k = -1.0, -1
        for k in range(i + 1, j):
            px, py = pt_m(points[k])
            d = abs(dy * px - dx * py + bx * ay - by * ax) / norm
            if d > max_d:
                max_d, max_k = d, k
        if max_d > tol_m:
            keep[max_k] = True
            stack.append((i, max_k))
            stack.append((max_k, j))
    return [p for p, k in zip(points, keep) if k]


def round_key(p: tuple[float, float]) -> tuple[float, float]:
    return (round(p[0], 6), round(p[1], 6))


def main() -> None:
    if not RAW.exists():
        sys.exit("osm_roads_raw.json belum ada — jalankan fetch_osm.py dulu")
    raw = json.loads(RAW.read_text(encoding="utf-8"))

    ways: list[dict] = []
    for el in raw.get("elements", []):
        if el.get("type") != "way":
            continue
        tags = el.get("tags") or {}
        hw = tags.get("highway")
        if not hw or hw in SKIP:
            continue
        if hw in JALAN:
            road_class = "jalan"
        elif hw in JALUR:
            road_class = "jalur"
        else:
            continue
        geom = el.get("geometry") or []
        if len(geom) < 2:
            continue
        pts = [(g["lat"], g["lon"]) for g in geom]
        if all(dist_peak(lat, lon) > RADIUS_M for lat, lon in pts):
            continue
        ways.append({"tags": tags, "pts": pts, "road_class": road_class})

    if not ways:
        sys.exit("tidak ada way lolos filter")

    # --- deteksi simpul: koordinat dipakai >=2 ways ATAU endpoint way ---------
    use_count: dict[tuple[float, float], int] = defaultdict(int)
    for w in ways:
        for key in {round_key(p) for p in w["pts"]}:
            use_count[key] += 1
    node_at: dict[tuple[float, float], str] = {}

    def ensure_node(key: tuple[float, float], name_hint: str | None = None) -> str:
        if key not in node_at:
            node_at[key] = f"n{len(node_at) + 1:04d}"
            if name_hint and key not in node_name:
                node_name[key] = name_hint
        return node_at[key]

    node_name: dict[tuple[float, float], str] = {}

    # --- pecah tiap way di simpul → edges -----------------------------------
    edges_raw: list[dict] = []
    for w in ways:
        pts = w["pts"]
        keys = [round_key(p) for p in pts]
        # indeks titik yang jadi simpul
        split_idx = [
            i for i, k in enumerate(keys)
            if i == 0 or i == len(keys) - 1 or use_count[k] >= 2
        ]
        if len(split_idx) < 2:
            split_idx = [0, len(keys) - 1]
        tags = w["tags"]
        name = tags.get("name") or ("Setapak" if w["road_class"] == "jalur" else "Jalan")
        bridge = tags.get("bridge") in {"yes", "movable", "aqueduct", "viaduct", "cover"}
        for a, b in zip(split_idx, split_idx[1:]):
            if a == b:
                continue
            seg_pts = pts[a : b + 1]
            seg_keys = keys[a : b + 1]
            if len(seg_pts) < 2:
                continue
            # lewati bila seluruh titik di luar radius
            if all(dist_peak(lat, lon) > RADIUS_M for lat, lon in seg_pts):
                continue
            length_m = sum(
                haversine(p, q) for p, q in zip(seg_pts, seg_pts[1:])
            )
            if length_m < 1:
                continue
            from_key, to_key = seg_keys[0], seg_keys[-1]
            if from_key == to_key:
                continue  # loop tertutup tanpa persimpangan lain — buang
            edges_raw.append({
                "from_key": from_key,
                "to_key": to_key,
                "name": name,
                "isBridge": bridge,
                "road_class": w["road_class"],
                "length_m": round(length_m),
                "pts": seg_pts,
                "hw": tags.get("highway", ""),
            })
            ensure_node(from_key)
            ensure_node(to_key)

    # --- nama simpul bila ada name way di persimpangan -----------------------
    for w in ways:
        tags_name = tags_name_of = (w["tags"].get("name"))
        if not tags_name:
            continue
        for p in (w["pts"][0], w["pts"][-1]):
            k = round_key(p)
            if k in node_at and k not in node_name:
                node_name[k] = tags_name

    # --- finalisasi node (deterministik: urut koordinat) ---------------------
    keys_sorted = sorted(node_at.keys())
    node_id = {k: f"n{i + 1:04d}" for i, k in enumerate(keys_sorted)}
    nodes = [
        {
            "id": node_id[k],
            "lng": round(k[1], 6),
            "lat": round(k[0], 6),
            **({"name": node_name[k]} if k in node_name else {}),
        }
        for k in keys_sorted
    ]

    # --- finalisasi edge (deterministik: urut dari/to/name) ------------------
    edges_sorted = sorted(
        edges_raw,
        key=lambda e: (node_id[e["from_key"]], node_id[e["to_key"]], e["name"]),
    )
    edges = []
    for i, e in enumerate(edges_sorted):
        simp = simplify(e["pts"], SIMPLIFY_TOL_M)
        if len(simp) < 2:
            simp = e["pts"][:2]
        edges.append({
            "id": f"e{i + 1:04d}",
            "from": node_id[e["from_key"]],
            "to": node_id[e["to_key"]],
            "name": e["name"],
            "isBridge": e["isBridge"],
            "lengthM": e["length_m"],
            "road_class": e["road_class"],
            "coords": [[round(lon, 6), round(lat, 6)] for lat, lon in simp],
        })

    graph = {"nodes": nodes, "edges": edges}
    total_km = sum(e["lengthM"] for e in edges) / 1000
    n_jalan = sum(1 for e in edges if e["road_class"] == "jalan")
    n_jalur = sum(1 for e in edges if e["road_class"] == "jalur")
    n_bridge = sum(1 for e in edges if e["isBridge"])

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(
        json.dumps(graph, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    OUT_TS.parent.mkdir(parents=True, exist_ok=True)
    ts = (
        "// AUTO-GENERATED oleh scripts/pipeline/build_live_graph.py — JANGAN edit manual.\n"
        "// Sumber: OpenStreetMap contributors (ODbL) via Overpass API, area puncak\n"
        "// -7.942/112.953 radius 16.5 km, dibangun 10 Des 2026.\n"
        "import type { RoadGraph } from '../types'\n\n"
        "export const ROAD_GRAPH: RoadGraph = "
        + json.dumps(graph, ensure_ascii=False, separators=(",", ":"))
        + "\n"
    )
    OUT_TS.write_text(ts, encoding="utf-8", newline="\n")

    print(f"nodes       : {len(nodes)}")
    print(f"edges       : {len(edges)} (jalan={n_jalan}, jalur={n_jalur}, bridge={n_bridge})")
    print(f"total panjang: {total_km:,.1f} km")
    print(f"road_graph.json: {OUT_JSON.stat().st_size / 1024:,.0f} KB")
    print(f"roadGraph.ts   : {OUT_TS.stat().st_size / 1024:,.0f} KB")


if __name__ == "__main__":
    main()
