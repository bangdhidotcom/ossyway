// ============================================================================
// OSSYWAY — src/lib/types.ts
// Skema data inti BLUEPRINT §6.1 (disalin persis; komentar penjelas ditambahkan).
//
// Asumsi dependensi lane lain (paket install di package.json):
//   - @types/geojson  (untuk `import type { Feature, Geometry } from 'geojson'`)
//   - typescript strict
// ============================================================================
import type { Feature, Geometry } from 'geojson';

// I AMAN, II WASPADA, III SIAGA, IV AWAS
export type VolcLevel = 1 | 2 | 3 | 4;
export interface VolcanoStatus {
  name: string;
  code: string;
  level: VolcLevel;
  levelLabel: string; // "LEVEL III (SIAGA)"
  updated_at: string; // ISO
  source: string; // "MAGMA Indonesia, PVMBG"
  summary: string;
}

export type Severity = 'low' | 'moderate' | 'high' | 'critical';

// Layer legacy (v1.0) — dipertahankan agar tidak merusak state yang sudah ada.
export interface CorridorLayer {
  id: string;
  type: 'lahar' | 'ash' | 'krb';
  name: string;
  severity: Severity;
  active: boolean;
  geometry: Feature<Geometry>; // GeoJSON (dari public/data)
  data_source: string;
  updated_at: string;
}

// v1.1 §D12 — model ancaman multi-hazard (set layer berjenjang, §1.2)
export type HazardType =
  | 'aktivitas'
  | 'krb'
  | 'abu'
  | 'awan_panas'
  | 'guguran'
  | 'lava'
  | 'lahar'
  | 'blokir'
  | 'asap'
  | 'kebakaran';

export interface HazardLayer {
  type: HazardType;
  active: boolean;
  severity: Severity;
  linked_from?: HazardType; // pemicu — rantai bahaya (§1.2)
  affects_routing?: boolean; // dibaca routing.ts (§5.3)
  // Opsional: hanya hazard ber-geometri (MVP: krb, abu, lahar, blokir; §D12).
  // Layer multi-geometri (3 poligon KRB, 2 alur lahar) memakai
  // Feature<MultiPolygon> / Feature<MultiLineString>; layer segmen blokir
  // memakai properties (segment id), tanpa geometri peta.
  geometry?: Feature<Geometry>;
}

// v1.1 §D11 — laporan lapangan warga (anekdotal, default unverified, tanpa auth/DB)
export interface FieldReport {
  id: string;
  type: 'jembatan_terendam' | 'jalan_longsor' | 'abu_tebal' | 'listrik_sinyal_padam' | 'lainnya'; // quick chips §1.3
  text: string; // teks bebas singkat, ≤140 huruf
  coords: [number, number]; // [lng, lat]
  reported_at: string; // ISO
  data_as_of: string; // WIB — freshness per laporan (untuk konteks AI, §5.4)
  status: 'unverified' | 'confirmed'; // default 'unverified' → penalti skor; 'confirmed' → hard-block (§5.3)
  segment_id?: string; // snapped via turf.nearestPointOnLine → GraphEdge.id (§5.3)
}

export interface Shelter {
  id: string;
  name: string;
  type: 'balai' | 'gor' | 'lapangan' | 'puskesmas' | 'posko' | 'sekolah' | 'desa';
  coords: [number, number]; // [lng, lat]
  elevation_m: number;
  capacity: number; // 800 dsb.
  status: 'AMAN' | 'PAPARAN_ABU' | 'TERDAMPAK' | 'PENUH';
  inLaharCorridor: boolean;
  inAshSector: boolean;
  facilities: string[];
  // dihitung routing.ts:
  distanceFromUserKm?: number;
  etaMin?: number;
}

export interface GraphNode {
  id: string;
  lng: number;
  lat: number;
  /** Nama simpul dari dataset ("Perempatan Timur") — untuk tooltip peta. */
  name?: string;
}
export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  name: string;
  isBridge: boolean;
  lengthM: number;
  /** Klasifikasi jalan (permintaan 10 Des — prioritas jalan manusia):
   *  'jalan' = jalan/terbangun untuk manusia (default); 'jalur' = non-konvensional
   *  (setapak/medan) — hanya dipakai A* fase-2 bila fase-1 'jalan' tak terjangkau. */
  road_class?: 'jalan' | 'jalur';
  /** Risiko medan per segmen: normal (default) | curam | jurang (penalti bobot A*). */
  terrain_risk?: 'normal' | 'curam' | 'jurang';
  /** Geometri asli edge (bila ada >2 titik — peta & rute mengikuti lekuk jalan). */
  coords?: [number, number][];
}
export interface RoadGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface RouteStep {
  instruction: string;
  distance_m: number;
  coords: [number, number][];
}
export interface RouteOption {
  id: string; // R1, R2
  targetShelterId: string;
  targetName: string;
  distance_km: number;
  eta_min: number;
  crosses_river: boolean;
  crossesLaharCorridor: boolean;
  inAshSector: boolean;
  blocked: boolean;
  steps: RouteStep[];
  lineCoords: [number, number][]; // [lng,lat][] utk peta
  safetyScore: number; // 0..100
}

export interface ContextPayload {
  volcano: {
    name: string;
    status_level: number;
    status_label: string;
    updated_at: string;
    source: string;
  };
  user_location: {
    lat: number;
    lng: number;
    distance_to_summit_km: number;
    in_lahar_corridor: boolean;
    in_ash_sector: boolean;
  };
  weather: {
    summit_rain_mm_h: number;
    wind_direction_deg: number;
    wind_speed_ms: number;
    ash_sector_affected: boolean;
  };
  candidate_routes: Array<{
    id: string;
    target: string;
    distance_km: number;
    eta_min: number;
    crosses_river: boolean;
  }>;
  field_constraints: {
    group_size: number;
    vulnerable_members: string[];
    transport: string;
    blocked_segments: string[];
  };
  telemetry: {
    data_as_of: string;
  };
  // v1.1 §D11 & §D12 — field baru, jangan hapus field di atas:
  field_reports: FieldReport[]; // laporan warga (id, jenis, teks, koordinat, timestamp, data_as_of, status) — boleh []
  hazard_chain: HazardLayer[]; // status aktif per jenis bahaya (HazardType, §1.2)
}

export interface DecisionCardData {
  title: string; // "PANDUAN TERVERIFIKASI"
  dataAsOf: string; // "Data Pukul 11:00 WIB"
  points: [string, string, string, string]; // [Status Lokasi, Rute Pilihan, Penyesuaian, Wajib Dihindari]
  /** Label eksplisit per poin (diisi buildDecisionCard) — UI tidak menebak dari string (QA V1). */
  pointLabels?: [string, string, string, string];
  /** Target zoom peta per poin (index sejajar `points`) — tombol "Lihat di peta" (permintaan 10 Des). */
  pointTargets?: [MapFocus | null, MapFocus | null, MapFocus | null, MapFocus | null];
  aiSource: 'gemini' | 'groq' | 'deterministik' | 'fallback';
}

/** Target fokus peta — dipakai tombol per poin DecisionCard & param `?focus=`. */
export interface MapFocus {
  center: [number, number]; // [lng, lat]
  zoom: number;
  label?: string;
  /**
   * Bila ada, peta MEMBUKUKAN (fitBounds) kotak ini alih-alih flyTo `center`
   * - dipakai agar rute panjang + posisi terbaru user terlihat sekaligus
   * (permintaan 12 Des: "zoom pas" untuk rute pilihan & tujuan).
   * Format: [barat-laut, tenggara] = [lng,lat] [lng,lat].
   */
  bounds?: [[number, number], [number, number]];
  /**
   * Tujuan rute (koordinat shelter) — bila diisi, tombol "Lihat di peta"
   * ikut mengaktifkan garis fokus kuning posisi→tujuan (mekanisme sama
   * dengan halaman Titik Aman — permintaan user 13 Des: poin 2 kartu AI
   * harus menunjuk titik tujuan, bukan pusat bbox yang bisa di hutan).
   */
  to?: [number, number];
  shelterId?: string;
}

export interface TelemetryLog {
  layer: string;
  source: string;
  last_sync: string; // "42 mnt lalu"
  status: 'OK' | 'STALE' | 'ERROR';
  updatedAt: string;
  geojsonSizeKb?: number;
}
