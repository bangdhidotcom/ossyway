/**
 * roadGraphLoader — muat jaringan jalan nyata (OSM, Fase LIVE 10 Des 2026)
 * dari `public/data/road_graph.json`.
 *
 * Kenapa fetch, bukan import statis: graph hasil Overpass ±1,7 MB — kalau
 * di-import ke bundle, chunk utama ikut membengkak (guard index <350 kB).
 * Sebagai file data, graph di-cache oleh browser/CDN dan hanya diunduh
 * SEKALI saat boot (main.tsx menunggu graph sebelum render React, sehingga
 * seluruh konsumen (routing, peta, store) tetap menerima `RoadGraph`
 * non-null — tanpa null-check di mana pun).
 *
 * File auto-generated: `python scripts/pipeline/build_live_graph.py`.
 * Sumber: OpenStreetMap contributors (ODbL).
 */
import type { RoadGraph, Shelter } from './types'

const GRAPH_URL = '/data/road_graph.json'

let pending: Promise<RoadGraph> | null = null

/** Validasi minimal — file korup/hilang jangan sampai merusak runtime. */
function validate(raw: unknown): RoadGraph {
  const g = raw as RoadGraph
  if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.edges) || g.nodes.length === 0) {
    throw new Error('road_graph.json tidak valid (nodes/edges kosong)')
  }
  return g
}

/** Muat graph (promise di-cache — aman dipanggil berulang kali). */
export function loadRoadGraph(): Promise<RoadGraph> {
  pending ??= fetch(GRAPH_URL)
    .then((r) => {
      if (!r.ok) throw new Error(`graph HTTP ${r.status}`)
      return r.json()
    })
    .then(validate)
    .catch((err) => {
      pending = null // izinkan retry pada boot berikutnya
      throw err
    })
  return pending
}

/** Muat graph area tertentu (multi-gunung, 12 Des) — tanpa cache global. */
export function loadGraphFromUrl(url: string): Promise<RoadGraph> {
  return fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`graph HTTP ${r.status}`)
      return r.json()
    })
    .then(validate)
}

/** Muat titik kumpul area tertentu (`shelters_<id>.json`). */
export function loadSheltersFromUrl(url: string): Promise<Shelter[]> {
  return fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`shelter HTTP ${r.status}`)
      return r.json()
    })
    .then((raw) => (Array.isArray(raw) ? (raw as Shelter[]) : []))
}
