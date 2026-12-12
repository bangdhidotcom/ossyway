#!/usr/bin/env python3
"""build_live_graph_multi.py — bangun road_graph_<area>.json untuk area tambahan.

Tugas "perbanyak jalur" (12 Des 2026): logika IDENTIK dengan build_live_graph.py
(Bromo) tetapi diparameterisasi per area (puncak + radius) sehingga Merapi,
Semeru, dan Sinabung mendapat jaringan jalan OSM sendiri.

Output: public/data/road_graph_<area>.json
Pemakaian: python scripts/pipeline/build_live_graph_multi.py
"""

from __future__ import annotations

import json
import math
import pathlib
import sys
from collections import defaultdict

HERE = pathlib.Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / "public" / "data"

# area -> (raw file, peak lat, peak lon, radius m)
AREAS: dict[str, tuple[str, float, float, int]] = {
    "merapi": ("osm_roads_raw_merapi.json", -7.5407, 110.4467, 13_000),
    "semeru": ("osm_roads_raw_semeru.json", -8.108, 112.922, 13_000),
    "sinabung": ("osm_roads_raw_sinabung.json", 3.17, 98.392, 13_000),
}

SIMPLIFY_TOL_M = 8.0
M_PER_DEG_LAT = 111_320.0

JALAN = {
    "motorway", "motorway_link", "trunk", "trunk_link",
    "primary", "primary_link", "secondary", "secondary_link",
    "tertiary", "tertiary_link", "unclassified", "residential",
    "living_street", "service", "busway", "road",
}
JALUR = {
    "track", "path", "footway", "pedestrian", "steps",
    "bridleway", "corridor", "cycleway",
}
SKIP = {
    "proposed", "construction", "abandoned", "planned", "demolished",
    "raceway", "escape", "elevator", "escalator", "bus_guideway",
    "results", "crossing",
}


def haversine(a, b) -> float:
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * 6_371_000 * math.asin(math.sqrt(h))


def simplify(points, tol_m, peak):
    if len(points) <= 2:
        return points
    lat0 = sum(p[0] for p in points) / len(points)
    m_per_deg_lon = M_PER_DEG_LAT * math.cos(math.radians(lat0))

    def pt_m(p):
        return ((p[0] - peak[0]) * M_PER_DEG_LAT, (p[1] - peak[1]) * m_per_deg_lon)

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


def round_key(p):
    return (round(p[0], 6), round(p[1], 6))


def build(raw_name: str, peak, radius: int, out_path: pathlib.Path) -> None:
    raw_path = HERE / raw_name
    if not raw_path.exists():
        print(f"SKIP {raw_name} (belum ada) -> jalankan fetch_osm_multi.py", flush=True)
        return
    raw = json.loads(raw_path.read_text(encoding="utf-8"))

    def dist_peak(lat, lon):
        return haversine((lat, lon), peak)

    ways = []
    for el in raw.get("elements", []):
        if el.get("type") != "way":
            continue
        tags = el.get("tags") or {}
        hw = tags.get("highway")
        if not hw or hw in SKIP:
            continue
        if hw in JALAN:
            rc = "jalan"
        elif hw in JALUR:
            rc = "jalur"
        else:
            continue
        geom = el.get("geometry") or []
        if len(geom) < 2:
            continue
        pts = [(g["lat"], g["lon"]) for g in geom]
        if all(dist_peak(lat, lon) > radius for lat, lon in pts):
            continue
        ways.append({"tags": tags, "pts": pts, "road_class": rc})

    if not ways:
        print(f"SKIP {raw_name}: tidak ada way lolos filter", flush=True)
        return

    use_count = defaultdict(int)
    for w in ways:
        for key in {round_key(p) for p in w["pts"]}:
            use_count[key] += 1

    node_at = {}
    node_name = {}

    def ensure_node(key, name_hint=None):
        if key not in node_at:
            node_at[key] = f"n{len(node_at) + 1:04d}"
            if name_hint and key not in node_name:
                node_name[key] = name_hint

    edges_raw = []
    for w in ways:
        pts = w["pts"]
        keys = [round_key(p) for p in pts]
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
            if all(dist_peak(lat, lon) > radius for lat, lon in seg_pts):
                continue
            length_m = sum(haversine(p, q) for p, q in zip(seg_pts, seg_pts[1:]))
            if length_m < 1:
                continue
            from_key, to_key = seg_keys[0], seg_keys[-1]
            if from_key == to_key:
                continue
            edges_raw.append({
                "from_key": from_key, "to_key": to_key, "name": name,
                "isBridge": bridge, "road_class": w["road_class"],
                "length_m": round(length_m), "pts": seg_pts,
            })
            ensure_node(from_key)
            ensure_node(to_key)

    for w in ways:
        nm = w["tags"].get("name")
        if not nm:
            continue
        for p in (w["pts"][0], w["pts"][-1]):
            k = round_key(p)
            if k in node_at and k not in node_name:
                node_name[k] = nm

    keys_sorted = sorted(node_at.keys())
    node_id = {k: f"n{i + 1:04d}" for i, k in enumerate(keys_sorted)}
    nodes = [
        {"id": node_id[k], "lng": round(k[1], 6), "lat": round(k[0], 6),
         **({"name": node_name[k]} if k in node_name else {})}
        for k in keys_sorted
    ]

    edges_sorted = sorted(edges_raw, key=lambda e: (node_id[e["from_key"]], node_id[e["to_key"]], e["name"]))
    edges = []
    for i, e in enumerate(edges_sorted):
        simp = simplify(e["pts"], SIMPLIFY_TOL_M, peak)
        if len(simp) < 2:
            simp = e["pts"][:2]
        edges.append({
            "id": f"e{i + 1:04d}", "from": node_id[e["from_key"]], "to": node_id[e["to_key"]],
            "name": e["name"], "isBridge": e["isBridge"], "lengthM": e["length_m"],
            "road_class": e["road_class"],
            "coords": [[round(lon, 6), round(lat, 6)] for lat, lon in simp],
        })

    graph = {"nodes": nodes, "edges": edges}
    total_km = sum(e["lengthM"] for e in edges) / 1000
    n_jalan = sum(1 for e in edges if e["road_class"] == "jalan")
    n_bridge = sum(1 for e in edges if e["isBridge"])
    PUBLIC.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(graph, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(
        f"{out_path.name}: {len(nodes)} nodes / {len(edges)} edges "
        f"(jalan={n_jalan}, bridge={n_bridge}) / {total_km:,.1f} km / "
        f"{out_path.stat().st_size / 1024:,.0f} KB",
        flush=True,
    )


def main() -> None:
    for area, (raw, lat, lon, radius) in AREAS.items():
        build(raw, (lat, lon), radius, PUBLIC / f"road_graph_{area}.json")
    print("SELESAI", flush=True)


if __name__ == "__main__":
    main()
