// ============================================================================
// OSSYWAY — src/lib/areas.ts
// Registry area gunung bervektor jalan (tugas "perbanyak jalur" 12 Des 2026).
// Tiap area punya graph OSM sendiri (`road_graph_<id>.json`) + titik kumpul
// (`shelters_<id>.json`). Lokasi aktif menentukan area terdekat → jaringan
// jalan & rute ikut berpindah. Area tanpa graph = "pengembangan lanjutan".
// ============================================================================
import * as turf from '@turf/turf';

export interface VolcanoArea {
  id: string;
  name: string;
  /** Koordinat puncak [lng, lat]. */
  peak: [number, number];
  graphFile: string;
  shelterFile: string;
  radiusKm: number;
  province: string;
}

/** Area yang graph-nya sudah tersedia (Fase jalur, 12 Des 2026). */
export const AREAS: VolcanoArea[] = [
  {
    id: 'bromo',
    name: 'Gunung Bromo',
    peak: [112.953, -7.942],
    graphFile: '/data/road_graph.json',
    shelterFile: '', // kosong → pakai LIVE_SHELTERS (bundled)
    radiusKm: 16.5,
    province: 'Jawa Timur',
  },
  {
    id: 'merapi',
    name: 'Gunung Merapi',
    peak: [110.4467, -7.5407],
    graphFile: '/data/road_graph_merapi.json',
    shelterFile: '/data/shelters_merapi.json',
    radiusKm: 13,
    province: 'Jawa Tengah',
  },
  {
    id: 'semeru',
    name: 'Gunung Semeru',
    peak: [112.922, -8.108],
    graphFile: '/data/road_graph_semeru.json',
    shelterFile: '/data/shelters_semeru.json',
    radiusKm: 13,
    province: 'Jawa Timur',
  },
  {
    id: 'sinabung',
    name: 'Gunung Sinabung',
    peak: [98.392, 3.17],
    graphFile: '/data/road_graph_sinabung.json',
    shelterFile: '/data/shelters_sinabung.json',
    radiusKm: 13,
    province: 'Sumatra Utara',
  },
];

/** Cari area terdekat yang mencakup `coords` (dalam radius). null = di luar semua area. */
export function findAreaForLocation(coords: [number, number]): VolcanoArea | null {
  let best: VolcanoArea | null = null;
  let bestD = Infinity;
  for (const a of AREAS) {
    const d = turf.distance(coords, a.peak, { units: 'kilometers' });
    if (d <= a.radiusKm && d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

/** Area berdasar id (default = Bromo). */
export function areaById(id: string): VolcanoArea {
  return AREAS.find((a) => a.id === id) ?? AREAS[0];
}
