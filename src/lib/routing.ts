// ============================================================================
// OSSYWAY — src/lib/routing.ts
// Mesin routing deterministik (BLUEPRINT §5.3): A* pada graph jalan statis
// (public/data/roads.geojson) + Turf.js.
//
// Aturan keras (§5.3):
//  - TIDAK ADA panggilan network di modul ini — semua geometri diproses lokal
//    (offline/low-bandwidth, §D3), rerunning saat `blocked_segments` atau
//    `hazardLayers` aktif berubah (pasif, O(graph), <50 ms).
//  - `blocked_segments` = penandaan user ∪ laporan warga status `confirmed`
//    (HARD-BLOCK, edge dibuang dari graph); laporan `unverified` → penalti
//    skor lokal (BUKAN hard-block) (§D11).
//  - Snapping user & laporan warga ke segmen memakai `turf.nearestPointOnLine`.
//  - `safetyScore` = gabungan kondisi multi-hazard: koridor lahar ∪ sektor abu
//    ∪ segmen blokir ∪ asap/visibilitas (§D12).
//
// Asumsi dependensi lane lain: `@turf/turf` (sudah dijadwalkan di §8.2
// Hari 1 — jangan install di lane ini).
// ============================================================================
import * as turf from '@turf/turf';
import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson';
import type {
  FieldReport,
  GraphEdge,
  GraphNode,
  HazardLayer,
  HazardType,
  RoadGraph,
  RouteOption,
  RouteStep,
  Shelter,
} from './types';

export type LngLat = [number, number]; // [lng, lat]

// Kecepatan dasar per moda, m/menit (§5.3). Angka mockup §6.3: motor 4,2 km →
// 12 mnt dan 6,8 km → 19 mnt ⇒ kecepatan efektif studi kasus 350 m/mnt
// (≈21 km/jam, jalan pedesaan + kondisi darurat). `jalan_kaki` ≈ 4,8 km/jam.
export const SPEED_M_PER_MIN: Record<string, number> = {
  motor: 350,
  kendaraan: 400,
  jalan_kaki: 80,
};

/** Buffer koridor lahar default (km) bila properties.buffer_km tidak ada. */
export const LAHAR_BUFFER_KM_DEFAULT = 0.3;

/** Radius "dekat user" untuk rule STATUS_LOKASI blokir (fallbackRules §5.5). */
export const NEAR_USER_KM = 2.0;

// ---------------------------------------------------------------------------
// Tipe output internal (superset RouteOption — field ekstra untuk
// fallbackRules.ts & peta; tetap satisfies `RouteOption[]`).
// ---------------------------------------------------------------------------
export interface RouteOptionDetailed extends RouteOption {
  /** Edge ID yang dilalui path A* (urutan). */
  edgeIds: string[];
  /** Rute didetour karena hard-block (§5.3 `blockedDetour`). */
  detouredByBlock: boolean;
  /** Layer asap aktif ATAU rute menembus sektor abu (§5.3 `lowVisibility`). */
  lowVisibility: boolean;
  /** Rute melewati segmen hasil snap laporan warga `unverified` (§D11). */
  inUnverifiedReportSegment: boolean;
  /** Rute memakai jalur non-konvensional (fase-2: jalan resmi tak terjangkau) — permintaan 10 Des. */
  offRoad: boolean;
}

export interface SnappedReport {
  report: FieldReport;
  segmentId: string;
  distanceM: number;
}

export interface RouteBlockResolution {
  /** user ∪ laporan `confirmed` → buang dari graph (hard-block). */
  hardBlocked: string[];
  /** laporan `unverified` → penalti skor lokal. */
  penalized: string[];
  /** Laporan setelah snapping `segment_id` (dedup per segmen). */
  snappedReports: SnappedReport[];
}

export interface ComputeRoutesParams {
  userLocation: LngLat;
  shelters: Shelter[];
  roadGraph: RoadGraph;
  hazardLayers: HazardLayer[];
  /** Segmen yang ditandai tertutup user (tombol "! Tandai Jalan / Jembatan Tertutup"). */
  userBlockedEdges: string[];
  /** Laporan warga §D11 dari state store. */
  fieldReports: FieldReport[];
  /** Untuk kecepatan ETA (transport: motor/kendaraan/jalan_kaki). */
  fieldConstraints?: {
    group_size: number;
    vulnerable_members: string[];
    transport: string;
    blocked_segments: string[];
  };
}

// ---------------------------------------------------------------------------
// Graph
// ---------------------------------------------------------------------------

/** Bangun `RoadGraph` dari `roads.geojson` (node = Point, edge = LineString). */
export function buildRoadGraph(fc: FeatureCollection): RoadGraph {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  for (const f of fc.features) {
    const p = (f.properties ?? {}) as Record<string, unknown>;
    if (p.kind === 'node' && f.geometry?.type === 'Point') {
      const [lng, lat] = f.geometry.coordinates;
      nodes.push({
        id: String(p.id),
        lng,
        lat,
        ...(typeof p.name === 'string' ? { name: p.name } : {}),
      });
    } else if (p.kind === 'edge' && f.geometry?.type === 'LineString') {
      const coords = f.geometry.coordinates as [number, number][];
      const lengthM =
        typeof p.lengthM === 'number'
          ? p.lengthM
          : Math.round(turf.length(turf.lineString(coords), { units: 'kilometers' }) * 1000);
      const roadClass = p.road_class === 'jalur' ? 'jalur' : 'jalan';
      const terrainRisk =
        p.terrain_risk === 'curam' || p.terrain_risk === 'jurang' ? p.terrain_risk : 'normal';
      edges.push({
        id: String(p.id),
        from: String(p.from),
        to: String(p.to),
        name: typeof p.name === 'string' ? p.name : String(p.id),
        isBridge: Boolean(p.isBridge),
        lengthM,
        road_class: roadClass,
        terrain_risk: terrainRisk,
        // Geometri asli disimpan bila >2 titik (2 titik = cukup dari/to).
        ...(coords.length > 2 ? { coords } : {}),
      });
    }
  }
  return { nodes, edges };
}

function nodeCoord(g: RoadGraph, id: string): LngLat {
  const n = g.nodes.find((x) => x.id === id);
  return n ? [n.lng, n.lat] : [0, 0];
}

function edgeLine(g: RoadGraph, edge: GraphEdge): Feature<LineString> {
  return turf.lineString([nodeCoord(g, edge.from), nodeCoord(g, edge.to)]);
}

function edgeLengthM(g: RoadGraph, edgeId: string): number {
  const e = g.edges.find((x) => x.id === edgeId);
  return e ? e.lengthM : 0;
}

/**
 * Snap titik ke graph (§5.3): `turf.nearestPointOnLine` pada tiap edge,
 * pilih edge terdekat, lalu snap ke node ujung yang lebih dekat.
 * Catatan API: turf v6 mengembalikan FeatureCollection<Point>, v7
 * Feature<Point> tunggal — keduanya ditangani di sini.
 */
/**
 * Komponen terbesar graph ("jaringan utama"), di-cache per instance graph.
 * Lokasi user di luar area OSM bisa menyentuh edge pulau kecil terisolasi
 * (fragmentasi OSM) → snap ke situ membuat A* gagal total dan SEMUA rute
 * jadi dummy 0 km / "blocked" (temuan 13 Des: pin di Malang, komponen
 * n0391 hanya 7 node terputus). Snap wajib mendarat di jaringan utama.
 */
const giantCache = new WeakMap<RoadGraph, Set<string>>();
function giantComponent(graph: RoadGraph): Set<string> {
  const cached = giantCache.get(graph);
  if (cached) return cached;
  const adj = new Map<string, string[]>();
  for (const e of graph.edges) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    if (!adj.has(e.to)) adj.set(e.to, []);
    adj.get(e.from)!.push(e.to);
    adj.get(e.to)!.push(e.from);
  }
  const seen = new Set<string>();
  let best = new Set<string>();
  for (const n0 of graph.nodes.map((n) => n.id)) {
    if (seen.has(n0)) continue;
    const comp = new Set<string>([n0]);
    const q = [n0];
    seen.add(n0);
    while (q.length) {
      const n = q.shift()!;
      for (const m of adj.get(n) ?? []) {
        if (!comp.has(m)) {
          comp.add(m);
          seen.add(m);
          q.push(m);
        }
      }
    }
    if (comp.size > best.size) best = comp;
  }
  if (best.size === 0) for (const n of graph.nodes) best.add(n.id);
  giantCache.set(graph, best);
  return best;
}

export function snapPointToGraph(
  p: LngLat,
  roadGraph: RoadGraph,
): { node: GraphNode; edge: GraphEdge; pointOnEdge: LngLat; distanceM: number } | null {
  if (roadGraph.edges.length === 0) return null;
  const giant = giantComponent(roadGraph);
  const pt = turf.point(p);
  let best: { node: GraphNode; edge: GraphEdge; pointOnEdge: LngLat; distanceM: number } | null = null;
  for (const edge of roadGraph.edges) {
    // Hanya jaringan utama — pulau terputus tak bisa dihubungkan ke shelter.
    if (!giant.has(edge.from) || !giant.has(edge.to)) continue;
    const line = edgeLine(roadGraph, edge);
    const res = turf.nearestPointOnLine(line, pt, { units: 'meters' }) as unknown as
      | Feature<Point>
      | FeatureCollection<Point>;
    const f = (res.type === 'FeatureCollection' ? res.features[0] : res) as Feature<Point> | undefined;
    if (!f) continue;
    const props = (f.properties ?? {}) as Record<string, unknown>;
    const distM =
      typeof props.distanceMeters === 'number'
        ? props.distanceMeters
        : typeof props.dist === 'number'
          ? props.dist
          : Number.POSITIVE_INFINITY;
    if (!best || distM < best.distanceM) {
      // Snap ke ujung edge yang lebih dekat ke titik.
      const ptCoord = f.geometry.coordinates as LngLat;
      const dFrom = turf.distance(ptCoord, nodeCoord(roadGraph, edge.from), { units: 'meters' });
      const dTo = turf.distance(ptCoord, nodeCoord(roadGraph, edge.to), { units: 'meters' });
      const node = roadGraph.nodes.find((n) => n.id === (dFrom <= dTo ? edge.from : edge.to))!;
      best = { node, edge, pointOnEdge: ptCoord, distanceM: distM };
    }
  }
  return best;
}

/**
 * Snap laporan warga tanpa `segment_id` ke edge terdekat (§5.3, §D11).
 * Mengembalikan salinan laporan (dedup per segmen) — input tidak dimutasi.
 */
export function snapReportsToSegments(reports: FieldReport[], roadGraph: RoadGraph): FieldReport[] {
  const seen = new Set<string>();
  const out: FieldReport[] = [];
  for (const r of reports) {
    if (r.segment_id) {
      out.push(r);
      continue;
    }
    const snap = snapPointToGraph(r.coords, roadGraph);
    if (snap && !seen.has(snap.edge.id)) {
      seen.add(snap.edge.id);
      out.push({ ...r, segment_id: snap.edge.id });
    } else {
      out.push(r);
    }
  }
  return out;
}

/** Resolusi segmen blokir (§5.3): hard-block vs penalti skor (§D11). */
export function resolveBlockedSegments(
  userBlockedEdges: string[],
  reports: FieldReport[],
  roadGraph: RoadGraph,
): RouteBlockResolution {
  const snappedReports = snapReportsToSegments(reports, roadGraph);
  const hard = new Set<string>(userBlockedEdges);
  const penalized = new Set<string>();
  const withSegment: SnappedReport[] = [];
  for (const r of snappedReports) {
    if (!r.segment_id) continue;
    const snap = snapPointToGraph(r.coords, roadGraph);
    withSegment.push({ report: r, segmentId: r.segment_id, distanceM: snap?.distanceM ?? 0 });
    if (r.status === 'confirmed') hard.add(r.segment_id);
    else penalized.add(r.segment_id);
  }
  return { hardBlocked: [...hard], penalized: [...penalized], snappedReports: withSegment };
}

// ---------------------------------------------------------------------------
// A*
// ---------------------------------------------------------------------------
export interface AStarPath {
  nodes: string[];
  edges: string[];
  distanceM: number;
}

export interface AStarOptions {
  /** Filter edge: hanya edge yang lolos dipakai (mis. fase-1 = road_class 'jalan'). */
  edgeFilter?: (edge: GraphEdge) => boolean;
  /** Fungsi biaya per edge (default `edge.lengthM`) — penalti medan (§5.3 + permintaan 10 Des). */
  edgeCost?: (edge: GraphEdge) => number;
}

/**
 * A* deterministik (§5.3): bobot = edge.lengthM (atau `edgeCost`), heuristik =
 * jarak Haversine (turf.distance) ke node tujuan. Graph kecil → open-list scan
 * linear; tie-break leksikografis id node agar hasil stabil.
 * `opts.edgeFilter` memungkinkan pemisahan fase jalan-manusia vs jalur
 * non-konvensional (permintaan 10 Des: jalan dulu, non-konvensional hanya
 * bila jalan resmi tak terjangkau).
 */
export function aStar(
  roadGraph: RoadGraph,
  startId: string,
  goalId: string,
  blocked: ReadonlySet<string>,
  opts?: AStarOptions,
): AStarPath | null {
  if (startId === goalId) return { nodes: [startId], edges: [], distanceM: 0 };
  const nodeById = new Map(roadGraph.nodes.map((n) => [n.id, n]));
  const goal = nodeById.get(goalId);
  if (!nodeById.has(startId) || !goal) return null;

  const adj = new Map<string, Array<{ edge: GraphEdge; other: string }>>();
  for (const e of roadGraph.edges) {
    if (blocked.has(e.id)) continue; // hard-block: edge dibuang dari graph (§5.3)
    if (opts?.edgeFilter && !opts.edgeFilter(e)) continue; // fase: hanya kelas tertentu
    adj.set(e.from, [...(adj.get(e.from) ?? []), { edge: e, other: e.to }]);
    adj.set(e.to, [...(adj.get(e.to) ?? []), { edge: e, other: e.from }]);
  }

  const goalCoord: LngLat = [goal.lng, goal.lat];
  const heuristic = (id: string) => {
    const n = nodeById.get(id)!;
    return turf.distance([n.lng, n.lat], goalCoord, { units: 'kilometers' }) * 1000;
  };

  const gScore = new Map<string, number>([[startId, 0]]);
  const open: string[] = [startId];
  const closed = new Set<string>();
  const cameFrom = new Map<string, { edge: GraphEdge; from: string }>();

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      const fi = gScore.get(open[i])! + heuristic(open[i]);
      const fb = gScore.get(open[bestIdx])! + heuristic(open[bestIdx]);
      if (fi < fb || (fi === fb && open[i] < open[bestIdx])) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    if (cur === goalId) break;
    if (closed.has(cur)) continue;
    closed.add(cur);
    for (const { edge, other } of adj.get(cur) ?? []) {
      if (closed.has(other)) continue;
      const cost = opts?.edgeCost ? opts.edgeCost(edge) : edge.lengthM;
      const cand = gScore.get(cur)! + cost;
      if (cand < (gScore.get(other) ?? Number.POSITIVE_INFINITY)) {
        gScore.set(other, cand);
        cameFrom.set(other, { edge, from: cur });
        if (!open.includes(other)) open.push(other);
      }
    }
  }

  if (!cameFrom.has(goalId)) return null; // tak terjangkau (terpencil oleh blok)
  const nodes: string[] = [goalId];
  const edges: string[] = [];
  let c = goalId;
  while (c !== startId) {
    const pf = cameFrom.get(c);
    if (!pf) return null;
    edges.unshift(pf.edge.id);
    nodes.unshift(pf.from);
    c = pf.from;
  }
  const distanceM = edges.reduce((sum, id) => sum + edgeLengthM(roadGraph, id), 0);
  return { nodes, edges, distanceM };
}

// ---------------------------------------------------------------------------
// Geometri hazard (layer aktif yang dibaca routing, §5.3/§D12)
// ---------------------------------------------------------------------------

/** Pecah geometri layer (Feature tunggal / Multi / FeatureCollection) jadi daftar feature. */
function layerFeatures(layer: HazardLayer): Feature[] {
  if (!layer.geometry) return [];
  const g = layer.geometry as unknown as Feature | FeatureCollection;
  if (g.type === 'FeatureCollection') return [...g.features];
  return [g as Feature];
}

function activeLayerFeatures(hazardLayers: HazardLayer[], type: HazardType): Feature[] {
  const out: Feature[] = [];
  for (const l of hazardLayers) {
    if (l.type !== type || !l.active) continue;
    for (const f of layerFeatures(l)) {
      // Alur lahar non-aktif (mis. tributari) di-skip lewat properties.
      if (type === 'lahar' && (f.properties as Record<string, unknown> | null)?.lahar_active === false) continue;
      out.push(f);
    }
  }
  return out;
}

/** Buffer (km) tiap alur lahar aktif; default `LAHAR_BUFFER_KM_DEFAULT`. */
function laharBufferKm(f: Feature): number {
  const b = (f.properties as Record<string, unknown> | null)?.buffer_km;
  return typeof b === 'number' && b > 0 ? b : LAHAR_BUFFER_KM_DEFAULT;
}

function activeLaharLines(hazardLayers: HazardLayer[]): Feature<LineString>[] {
  return activeLayerFeatures(hazardLayers, 'lahar')
    .filter((f) => f.geometry?.type === 'LineString')
    .map((f) => f as Feature<LineString>);
}

function activeAshPolygons(hazardLayers: HazardLayer[]): Feature<Polygon>[] {
  const out: Feature<Polygon>[] = [];
  for (const f of activeLayerFeatures(hazardLayers, 'abu')) {
    if (f.geometry?.type === 'Polygon') out.push(f as Feature<Polygon>);
    else if (f.geometry?.type === 'MultiPolygon') {
      (f.geometry.coordinates as [number[][][]]).forEach((ring, i) =>
        out.push({
          type: 'Feature',
          properties: { ...(f.properties as object | undefined), multi_index: i },
          geometry: { type: 'Polygon', coordinates: ring },
        }),
      );
    }
  }
  return out;
}

/** KRB II saja (untuk penalti `-10·inKRBII`); konvensi dataset: MultiPolygon
 *  dengan properties.krb_levels, atau Polygon/FeatureCollection dgn properties.level. */
function activeKrbIIPolygons(hazardLayers: HazardLayer[]): Feature<Polygon>[] {
  const out: Feature<Polygon>[] = [];
  for (const f of activeLayerFeatures(hazardLayers, 'krb')) {
    const props = (f.properties ?? {}) as Record<string, unknown>;
    if (f.geometry?.type === 'MultiPolygon') {
      const levels = (props.krb_levels as string[] | undefined) ?? ['I', 'II', 'III'];
      const idx = levels.indexOf('II');
      if (idx >= 0)
        out.push({
          type: 'Feature',
          properties: props,
          geometry: { type: 'Polygon', coordinates: (f.geometry.coordinates as [number[][][]])[idx] },
        });
    } else if (f.geometry?.type === 'Polygon' && (props.level === 'II' || String(props.name ?? '').includes('II'))) {
      out.push(f as Feature<Polygon>);
    }
  }
  return out;
}

function pointInPolys(p: LngLat, polys: Feature<Polygon>[]): boolean {
  if (polys.length === 0) return false;
  return polys.some((poly) => turf.booleanPointInPolygon(turf.point(p), poly));
}

/** Rute (node path) memotong poligon — aproksimasi deterministik titik path. */
function pathHitsPolys(roadGraph: RoadGraph, path: AStarPath, polys: Feature<Polygon>[]): boolean {
  if (polys.length === 0) return false;
  return path.nodes.some((id) => pointInPolys(nodeCoord(roadGraph, id), polys));
}

// ---------------------------------------------------------------------------
// Query pendukung (dipakai store/UI + contextBuilder)
// ---------------------------------------------------------------------------

/** Apakah titik ada dalam buffer koridor lahar aktif (§5.3). */
export function isInLaharCorridor(p: LngLat, hazardLayers: HazardLayer[]): boolean {
  const lines = activeLaharLines(hazardLayers);
  if (lines.length === 0) return false;
  const pt = turf.point(p);
  return lines.some((line) => {
    const buf = turf.buffer(line, laharBufferKm(line), { units: 'kilometers' });
    return buf !== undefined && turf.booleanPointInPolygon(pt, buf);
  });
}

/** Zona KRB (I–III) yang memuat titik; level paling dalam yang memuat. */
export function krbLevelForPoint(p: LngLat, hazardLayers: HazardLayer[]): 'I' | 'II' | 'III' | null {
  const pt = turf.point(p);
  for (const f of activeLayerFeatures(hazardLayers, 'krb')) {
    const props = (f.properties ?? {}) as Record<string, unknown>;
    if (f.geometry?.type === 'MultiPolygon') {
      const levels = (props.krb_levels as string[] | undefined) ?? ['I', 'II', 'III'];
      const coords = f.geometry.coordinates as [number[][][]];
      for (let i = 0; i < levels.length; i++) {
        if (levels[i] !== 'I' && levels[i] !== 'II' && levels[i] !== 'III') continue;
        const poly: Feature<Polygon> = {
          type: 'Feature',
          properties: props,
          geometry: { type: 'Polygon', coordinates: coords[i] },
        };
        if (turf.booleanPointInPolygon(pt, poly)) return levels[i] as 'I' | 'II' | 'III';
      }
    } else if (f.geometry?.type === 'Polygon') {
      const level = (props.level ?? String(props.name ?? '').replace('KRB ', '')) as string;
      if ((level === 'I' || level === 'II' || level === 'III') && turf.booleanPointInPolygon(pt, f as Feature<Polygon>))
        return level as 'I' | 'II' | 'III';
    }
  }
  return null;
}

/** Layer ancaman aktif ber-geometri yang memuat titik user (§3.1 `userHits`). */
export function userHazardHits(p: LngLat, hazardLayers: HazardLayer[]): HazardType[] {
  const hits: HazardType[] = [];
  if (pointInPolys(p, activeKrbIIPolygons(hazardLayers)) || krbLevelForPoint(p, hazardLayers)) hits.push('krb');
  if (pointInPolys(p, activeAshPolygons(hazardLayers))) hits.push('abu');
  if (isInLaharCorridor(p, hazardLayers)) hits.push('lahar');
  return hits;
}

/** Arah kompas 8 mata angin dari bearing (°) — dipakai teks "Jalur <Arah>". */
export function compassDirection(bearingDeg: number): string {
  const dirs = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'];
  const idx = Math.round(((bearingDeg % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

// ---------------------------------------------------------------------------
// Perhitungan opsi rute utama (§5.3)
// ---------------------------------------------------------------------------

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** Arah (derajat 0–359) dari titik `a` ke `b`. Kompatibel turf v6 (Feature .number) & v7 (number). */
export function bearingDegrees(a: LngLat, b: LngLat): number {
  const r = turf.bearing(turf.point(a), turf.point(b)) as unknown;
  if (typeof r === 'number') return r;
  const o = r as { number?: number };
  return typeof o?.number === 'number' ? o.number : 0;
}

function buildSteps(roadGraph: RoadGraph, path: AStarPath): RouteStep[] {
  const edgeById = new Map(roadGraph.edges.map((e) => [e.id, e]));
  const steps: RouteStep[] = [];
  let prevBearing: number | null = null;
  for (let i = 0; i < path.edges.length; i++) {
    const edge = edgeById.get(path.edges[i])!;
    const fc = nodeCoord(roadGraph, path.nodes[i]);
    const tc = nodeCoord(roadGraph, path.nodes[i + 1]);
    const bearingNow = (bearingDegrees(fc, tc) + 360) % 360;
    let instruction: string;
    if (i === 0) {
      instruction = `Berangkat melalui ${edge.name}`;
    } else if (prevBearing !== null) {
      let delta = bearingNow - prevBearing;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      const turn = Math.abs(delta) < 20 ? 'Lurus' : delta > 0 ? 'Belok kanan' : 'Belok kiri';
      instruction = `${turn} melalui ${edge.name}`;
    } else {
      instruction = `Lanjutkan melalui ${edge.name}`;
    }
    if (edge.isBridge) instruction += ' (jembatan)';
    steps.push({ instruction, distance_m: edge.lengthM, coords: [fc, tc] });
    prevBearing = bearingNow;
  }
  return steps;
}

function dedupeLine(coords: LngLat[]): LngLat[] {
  return coords.filter((c, i) => i === 0 || c[0] !== coords[i - 1][0] || c[1] !== coords[i - 1][1]);
}

/**
 * Hitung rute ke SEMUA shelter kandidat (tanpa filter top-3, tanpa id R#).
 * Dipakai untuk anotasi direktori titik aman — ETA/jarak rute harus tersedia
 * untuk tiap shelter, bukan hanya 3 teratas (Fase LIVE: 6 titik kumpul riil).
 * Urutan = urutan kandidat (jarak user→shelter asc, deterministik).
 */
export function computeAllRoutes(params: ComputeRoutesParams): RouteOptionDetailed[] {
  const { userLocation, shelters, roadGraph, hazardLayers, userBlockedEdges, fieldReports, fieldConstraints } = params;

  const { hardBlocked, penalized } = resolveBlockedSegments(userBlockedEdges, fieldReports, roadGraph);
  const hardSet = new Set(hardBlocked);
  const penalizedSet = new Set(penalized);

  const start = snapPointToGraph(userLocation, roadGraph);
  if (!start) return [];

  const laharLines = activeLaharLines(hazardLayers);
  const laharBuffers = laharLines
    .map((line) => turf.buffer(line, laharBufferKm(line), { units: 'kilometers' }))
    .filter((buf) => buf !== undefined);
  const ashPolys = activeAshPolygons(hazardLayers);
  const krbIIPolys = activeKrbIIPolygons(hazardLayers);
  const asapActive = hazardLayers.some((l) => l.type === 'asap' && l.active);

  const transport = fieldConstraints?.transport ?? 'motor';
  const speedMPerMin = SPEED_M_PER_MIN[transport] ?? SPEED_M_PER_MIN.motor;

  // Kandidat: SEMUA shelter (urut deterministik: jarak user→shelter asc).
  // Fase LIVE 10 Des: 6 titik kumpul riil — pembatasan 4 terdekat membuat
  // shelter di luar top-3 kehilangan ETA di direktori ("—"). A* per shelter
  // tetap murah (graph ±6,7 rb edge).
  const candidates = shelters
    .map((s) => ({ s, d: turf.distance(userLocation, s.coords, { units: 'kilometers' }) }))
    .sort((a, b) => a.d - b.d || a.s.id.localeCompare(b.s.id));

  const options: RouteOptionDetailed[] = [];
  for (const { s } of candidates) {
    const goal = snapPointToGraph(s.coords, roadGraph);
    if (!goal) continue;

    // FASE 1 — JALAN MANUSIA: hanya edge road_class 'jalan' (jalan resmi yang
    // terlihat di peta), dengan penalti medan (curam ×2.5, jurang ×8) —
    // permintaan 10 Des: selamatkan dari gunung, jangan arahkan ke jurang.
    const isHumanRoad = (e: GraphEdge) => (e.road_class ?? 'jalan') === 'jalan';
    const terrainCost = (e: GraphEdge) =>
      e.terrain_risk === 'jurang' ? e.lengthM * 8 : e.terrain_risk === 'curam' ? e.lengthM * 2.5 : e.lengthM;
    let path = aStar(roadGraph, start.node.id, goal.node.id, hardSet, {
      edgeFilter: isHumanRoad,
      edgeCost: terrainCost,
    });
    let offRoad = false;
    if (!path) {
      // FASE 2 — JALUR NON-KONVENSIONAL: hanya bila jalan resmi tak terjangkau.
      // Medan tetap disaring ketat (penalti terrainCost) — bukan jalan pintas.
      const loose = aStar(roadGraph, start.node.id, goal.node.id, hardSet, { edgeCost: terrainCost });
      if (loose) {
        path = loose;
        offRoad = loose.edges.some((id) => {
          const e = roadGraph.edges.find((x) => x.id === id);
          return !!e && (e.road_class ?? 'jalan') !== 'jalan';
        });
      }
    }
    if (!path) {
      options.push({
        id: '',
        targetShelterId: s.id,
        targetName: s.name,
        distance_km: 0,
        eta_min: 0,
        crosses_river: false,
        crossesLaharCorridor: false,
        inAshSector: false,
        blocked: true,
        steps: [],
        lineCoords: [],
        safetyScore: 0,
        edgeIds: [],
        detouredByBlock: false,
        lowVisibility: false,
        inUnverifiedReportSegment: false,
        offRoad: false,
      });
      continue;
    }

    // Detour akibat hard-block: bandingkan dengan A* tanpa blok (§5.3 blockedDetour).
    // Filter/biaya SAMA dengan fase-1 agar pembanding adil (setapak tidak
    // ikut memperpendeks hasil pembanding → false positive detour).
    const freePath = hardSet.size > 0
      ? aStar(roadGraph, start.node.id, goal.node.id, new Set(), { edgeFilter: isHumanRoad, edgeCost: terrainCost })
      : null;
    const detouredByBlock = !!freePath && freePath.distanceM < path.distanceM - 1;

    // Rute jadi LineString untuk deteksi potong lahar / tembus sektor abu.
    // Catatan: `aStar` mengembalikan 1 node bila start == goal (user sudah
    // berada di node shelter) — LineString butuh ≥2 posisi, jadi duplikatkan.
    const deduped = dedupeLine(path.nodes.map((id) => nodeCoord(roadGraph, id)));
    const lineCoords = deduped.length >= 2 ? deduped : [deduped[0] ?? nodeCoord(roadGraph, path.nodes[0]), deduped[0] ?? nodeCoord(roadGraph, path.nodes[0])];
    const routeLine = turf.lineString(lineCoords);
    const crossesLahar = laharBuffers.length > 0 && laharBuffers.some((buf) => turf.booleanIntersects(routeLine, buf));
    // Atribut dataset (data resmi) didahulukan; tes geometri sebagai fallback.
    const inAsh = s.inAshSector === true ? true : pointInPolys(s.coords, ashPolys);
    const routeInAsh = pathHitsPolys(roadGraph, path, ashPolys);
    const lowVisibility = asapActive || routeInAsh;
    const inUnverifiedReportSegment = path.edges.some((id) => penalizedSet.has(id));
    const inKRBII = pointInPolys(s.coords, krbIIPolys) || pathHitsPolys(roadGraph, path, krbIIPolys);

    const safetyScore = Math.max(
      0,
      Math.min(
        100,
        100 -
          40 * (crossesLahar ? 1 : 0) -
          25 * (inAsh ? 1 : 0) -
          20 * (detouredByBlock ? 1 : 0) -
          15 * (inUnverifiedReportSegment ? 1 : 0) -
          10 * (lowVisibility ? 1 : 0) -
          10 * (inKRBII ? 1 : 0),
      ),
    );

    options.push({
      id: '', // diisi R1/R2/R3 setelah pengurutan
      targetShelterId: s.id,
      targetName: s.name,
      distance_km: round1(path.distanceM / 1000),
      eta_min: Math.round(path.distanceM / speedMPerMin),
      crosses_river: crossesLahar, // "bebas sungai lahar" = !crossesLahar (mockup)
      crossesLaharCorridor: crossesLahar,
      inAshSector: inAsh,
      blocked: false,
      steps: buildSteps(roadGraph, path),
      lineCoords,
      safetyScore,
      edgeIds: [...path.edges],
      detouredByBlock,
      lowVisibility,
      inUnverifiedReportSegment,
      offRoad,
    });
  }

  return options;
}

/**
 * Pilih top-3 rute (R1/R2/R3) dari kumpulan opsi (§5.3).
 * Urutan: `safetyScore` desc, jarak asc, id asc (deterministik). Shelter yang
 * tak terjangkau (blocked) dikecualikan; objek di-assign `id` R1–R3 in-place.
 */
export function pickTopRoutes(all: RouteOptionDetailed[]): RouteOptionDetailed[] {
  const open = all
    .filter((o) => !o.blocked)
    .sort((a, b) => b.safetyScore - a.safetyScore || a.distance_km - b.distance_km || a.targetShelterId.localeCompare(b.targetShelterId));
  const top = open.slice(0, 3);
  top.forEach((o, i) => {
    o.id = `R${i + 1}`;
  });
  return top;
}

/**
 * Hitung opsi rute top-3 (R1/R2/R3) — kontrak lama untuk peta/Home/Asisten.
 * Kandidat = semua shelter, lalu `pickTopRoutes` memilih 3 terbaik (§5.3).
 */
export function computeRouteOptions(params: ComputeRoutesParams): RouteOptionDetailed[] {
  return pickTopRoutes(computeAllRoutes(params));
}

/**
 * Isi `distanceFromUserKm`/`etaMin` di Shelter dari hasil routing (jarak RUTE,
 * bukan garis lurus — label "4.2 km · 12 mnt" mockup = jarak A*).
 * Mengembalikan array baru (tanpa mutasi input).
 */
export function annotateSheltersFromRoutes(shelters: Shelter[], options: RouteOptionDetailed[]): Shelter[] {
  const bestByShelter = new Map<string, RouteOptionDetailed>();
  for (const o of options) {
    const cur = bestByShelter.get(o.targetShelterId);
    if (!cur || o.safetyScore > cur.safetyScore) bestByShelter.set(o.targetShelterId, o);
  }
  return shelters.map((s) => {
    const o = bestByShelter.get(s.id);
    // Rute gagal (blocked / 0 km) JANGAN dianotasikan sebagai "0 mnt" —
    // ETA dikosongkan supaya UI menampilkan "—" yang jujur (13 Des).
    return o && !o.blocked && o.distance_km > 0
      ? { ...s, distanceFromUserKm: o.distance_km, etaMin: o.eta_min }
      : { ...s };
  });
}
