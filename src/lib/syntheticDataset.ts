// ============================================================================
// OSSYWAY — src/lib/syntheticDataset.ts
// Dataset studi kasus sintetis (BLUEPRINT §D8, §6.3 — angka PERSIS mockup).
//
// Dua peran:
//  1. Fallback inline saat GeoJSON di public/data gagal dimuat (§3.1
//     "Error GeoJSON: fallback ke syntheticDataset.ts inline").
//  2. Sumber mock `magmaClient.ts` (§5.6.1): Worker tanpa kredensial / error
//     mengembalikan data ini dengan mode:'mock'.
//
// Nilai harus selalu konsisten dengan generator `scripts/pipeline/
// build_mock_dataset.py` (sumber kebenaran dataset public/data).
// ============================================================================
import type { Feature } from 'geojson';
import type { HazardLayer, RoadGraph, Shelter, TelemetryLog, VolcanoStatus } from './types';

/** Koordinat kawah / puncak Gunung Studi Kasus (§6.3: -7.942 / 112.953). */
export const SUMMIT_COORDS: [number, number] = [112.953, -7.942];

/** Lokasi user default: 8.4 km dari puncak (luar sektor abu, dekat alur sungai selatan). */
export const DEFAULT_USER_LOCATION: [number, number] = [112.953, -8.01749];
export const USER_DISTANCE_TO_SUMMIT_KM = 8.4;

/** Label "Data Pukul …" otoritatif studi kasus (mockup §hal2/§hal4: 11:00 WIB). */
export const MOCK_DATA_AS_OF = '11:00 WIB';

export const SYNTHETIC_VOLCANO_STATUS: VolcanoStatus = {
  name: 'Gunung Studi Kasus',
  code: 'GSK-01',
  level: 3,
  levelLabel: 'LEVEL III (SIAGA)',
  updated_at: '2026-12-08T10:00:00Z',
  source: 'MAGMA Indonesia, PVMBG',
  summary:
    'Aktivitas kawah meningkat; hujan hulu 18,5 mm/jam. Potensi lahar di alur tenggara dan sebaran abu sektor barat laut. Warga diimbau menjauhi bantaran sungai.',
};

/** Cuaca hulu default (mockup §6.3: hujan 18.5 mm/jam; angin dari barat laut 300°, 8 m/s). */
export const SYNTHETIC_WEATHER = {
  summit_rain_mm_h: 18.5,
  wind_direction_deg: 300,
  wind_speed_ms: 8,
};

// ---------------------------------------------------------------------------
// Hazard layers (§D12) — geometry inline: MultiPolygon KRB (urutan poligon
// = level I, II, III; lihat properties), Polygon sektor abu, LineString
// koridor lahar utama (kali-selatan TIDAK termasuk: lahar_active=false,
// penanganannya lewat layer 'blokir' / segmen terblokir).
// ---------------------------------------------------------------------------
const KRB_RINGS: [number, number][][] = [
  [
    [112.953, -7.92403], [112.95994, -7.9254], [112.96583, -7.9293], [112.96976, -7.93512],
    [112.97114, -7.942], [112.96976, -7.94888], [112.96583, -7.9547], [112.95994, -7.9586],
    [112.953, -7.95997], [112.94606, -7.9586], [112.94017, -7.9547], [112.93624, -7.94888],
    [112.93486, -7.942], [112.93624, -7.93512], [112.94017, -7.9293], [112.94606, -7.9254],
    [112.953, -7.92403],
  ],
  [
    [112.953, -7.91505], [112.96341, -7.9171], [112.97224, -7.92294], [112.97814, -7.93169],
    [112.98021, -7.942], [112.97814, -7.95231], [112.97224, -7.96106], [112.96341, -7.9669],
    [112.953, -7.96895], [112.94259, -7.9669], [112.93376, -7.96106], [112.92786, -7.95231],
    [112.92579, -7.942], [112.92786, -7.93169], [112.93376, -7.92294], [112.94259, -7.9171],
    [112.953, -7.91505],
  ],
  [
    [112.953, -7.90607], [112.96689, -7.9088], [112.97866, -7.91659], [112.98652, -7.92825],
    [112.98928, -7.942], [112.98652, -7.95575], [112.97866, -7.96741], [112.96689, -7.9752],
    [112.953, -7.97793], [112.93911, -7.9752], [112.92734, -7.96741], [112.91948, -7.95575],
    [112.91672, -7.942], [112.91948, -7.92825], [112.92734, -7.91659], [112.93911, -7.9088],
    [112.953, -7.90607],
  ],
];

const ASH_SECTOR_RING: [number, number][] = [
  [112.953, -7.942], [112.84456, -7.9326], [112.84786, -7.9141], [112.85435, -7.89644],
  [112.86383, -7.88017], [112.87603, -7.86578], [112.89056, -7.8537], [112.907, -7.8443],
  [112.92483, -7.83788], [112.94351, -7.83461], [112.953, -7.942],
];

const LAHAR_MAIN_LINE: [number, number][] = [
  [112.953, -7.942], [112.96207, -7.95008], [112.97568, -7.96356], [112.99382, -7.97973],
  [113.01196, -7.9959], [113.0301, -8.00937], [113.03918, -8.02285],
];

export const SYNTHETIC_HAZARD_LAYERS: HazardLayer[] = [
  { type: 'aktivitas', active: true, severity: 'high' },
  {
    type: 'krb',
    active: true,
    severity: 'moderate',
    linked_from: 'aktivitas',
    affects_routing: true,
    geometry: {
      type: 'Feature',
      properties: { id: 'krb-i-ii-iii', krb_levels: ['I', 'II', 'III'], krb_radius_km: [2, 3, 4] },
      geometry: { type: 'MultiPolygon', coordinates: KRB_RINGS.map((ring) => [ring]) },
    } as unknown as Feature,
  },
  {
    type: 'abu',
    active: true,
    severity: 'moderate',
    linked_from: 'aktivitas',
    affects_routing: true,
    geometry: {
      type: 'Feature',
      properties: { id: 'ash-sector-nw', name: 'Sektor Sebaran Abu (Barat Laut)', severity: 'moderate' },
      geometry: { type: 'Polygon', coordinates: [ASH_SECTOR_RING] },
    } as unknown as Feature,
  },
  { type: 'asap', active: true, severity: 'low', linked_from: 'abu', affects_routing: true },
  {
    type: 'lahar',
    active: true,
    severity: 'moderate',
    linked_from: 'abu',
    affects_routing: true,
    geometry: {
      type: 'Feature',
      properties: { id: 'koridor-lahar-utama', buffer_km: 0.3, severity: 'moderate' },
      geometry: { type: 'LineString', coordinates: LAHAR_MAIN_LINE },
    } as unknown as Feature,
  },
  // Segmen blokir dibaca dari state (penandaan user ∪ laporan warga confirmed);
  // default studi kasus: jembatan Kali Selatan (§5.4 contoh JSON).
  { type: 'blokir', active: true, severity: 'low', linked_from: 'lahar', affects_routing: true },
  { type: 'awan_panas', active: false, severity: 'low', linked_from: 'aktivitas' },
  { type: 'guguran', active: false, severity: 'low', linked_from: 'aktivitas' },
  { type: 'lava', active: false, severity: 'low', linked_from: 'aktivitas' },
  { type: 'kebakaran', active: false, severity: 'low', linked_from: 'abu' },
];

// ---------------------------------------------------------------------------
// Titik kumpul LIVE (Fase 0.5, 10 Des 2026) — PENGGANTI shelter sintetis.
// nama+koordinat = OpenStreetMap (ODbL), elevasi = Open-Meteo Elevation API,
// jarak = Haversine ke puncak. capacity/facilities = PERKIRAAN karakteristik
// tipe (bukan data resmi BPBD) — ditandai "±" di UI.
// Dihasilkan: python scripts/pipeline/build_live_shelters.py
// ---------------------------------------------------------------------------
export const LIVE_SHELTERS: Shelter[] = [
  {
    id: 'tk-01',
    name: 'SMP Satu Atap',
    type: 'sekolah',
    coords: [112.910406, -7.981489],
    elevation_m: 2104,
    capacity: 250,
    status: 'AMAN',
    inLaharCorridor: false,
    inAshSector: false,
    facilities: ['Halaman Terbuka'],
  },
  {
    id: 'tk-02',
    name: 'SDN Argosari 01',
    type: 'sekolah',
    coords: [113.019244, -7.976083],
    elevation_m: 1949,
    capacity: 250,
    status: 'AMAN',
    inLaharCorridor: false,
    inAshSector: false,
    facilities: ['Halaman Terbuka'],
  },
  {
    id: 'tk-03',
    name: 'SDN Argosari 02',
    type: 'sekolah',
    coords: [113.018805, -7.987305],
    elevation_m: 1764,
    capacity: 250,
    status: 'AMAN',
    inLaharCorridor: false,
    inAshSector: false,
    facilities: ['Halaman Terbuka'],
  },
  {
    id: 'tk-04',
    name: 'Ngadirejo',
    type: 'desa',
    coords: [113.001888, -7.930082],
    elevation_m: 1717,
    capacity: 500,
    status: 'AMAN',
    inLaharCorridor: false,
    inAshSector: false,
    facilities: ['Lapangan Desa'],
  },
  {
    id: 'tk-05',
    name: 'Wonokerto',
    type: 'desa',
    coords: [113.000172, -7.922499],
    elevation_m: 1726,
    capacity: 500,
    status: 'AMAN',
    inLaharCorridor: false,
    inAshSector: false,
    facilities: ['Lapangan Desa'],
  },
  {
    id: 'tk-06',
    name: 'Cemorotigo',
    type: 'desa',
    coords: [113.008076, -7.933158],
    elevation_m: 1584,
    capacity: 500,
    status: 'AMAN',
    inLaharCorridor: false,
    inAshSector: false,
    facilities: ['Lapangan Desa'],
  },
];

// ---------------------------------------------------------------------------
// Road graph (persis public/data/roads.geojson; edge.lengthM = Haversine
// dari koordinat tersimpan — nilai OTORITATIF untuk mesin routing).
// ---------------------------------------------------------------------------
export const SYNTHETIC_ROAD_GRAPH: RoadGraph = {
  nodes: [
    { id: 'n01', lng: 112.953, lat: -8.01749, name: 'Posko Desa' },
    { id: 'n02', lng: 112.972, lat: -8.01749, name: 'Perempatan Timur' },
    { id: 'n03', lng: 112.9911, lat: -8.01749, name: 'Balai Desa Aman A' },
    { id: 'n04', lng: 112.9911, lat: -8.01297, name: 'Persimpangan GOR' },
    { id: 'n05', lng: 113.0077, lat: -7.9972, name: 'GOR Kecamatan Timur' },
    { id: 'n06', lng: 112.939, lat: -8.01749, name: 'Persimpangan Barat' },
    { id: 'n07', lng: 112.926, lat: -8.011, name: 'Lapangan Desa Barat' },
    { id: 'n08', lng: 112.953, lat: -8.03359, name: 'Menara Selatan' },
    { id: 'n09', lng: 112.945, lat: -8.03359, name: 'Simpang Kali Selatan' },
    { id: 'n10', lng: 112.939, lat: -8.03871, name: 'Kampung Selatan' },
  ],
  edges: [
    { id: 'e01', from: 'n01', to: 'n02', name: 'Jl. Raya Timur', isBridge: false, lengthM: 2092 },
    { id: 'e02', from: 'n02', to: 'n03', name: 'Jl. Balai Aman', isBridge: false, lengthM: 2103 },
    { id: 'e03', from: 'n02', to: 'n04', name: 'Jl. Raya GOR', isBridge: false, lengthM: 2162 },
    { id: 'e04', from: 'n04', to: 'n05', name: 'Jl. GOR Kecamatan Timur', isBridge: false, lengthM: 2533 },
    { id: 'e05', from: 'n01', to: 'n06', name: 'Jl. Barat', isBridge: false, lengthM: 1542 },
    { id: 'e06', from: 'n06', to: 'n07', name: 'Jl. Lapangan Barat', isBridge: false, lengthM: 1603 },
    { id: 'e07', from: 'n01', to: 'n08', name: 'Jl. Selatan', isBridge: false, lengthM: 1790 },
    { id: 'jembatan-kali-selatan', from: 'n08', to: 'n09', name: 'Jembatan Kali Selatan', isBridge: true, lengthM: 881 },
    { id: 'e09', from: 'n09', to: 'n10', name: 'Jl. Kampung Selatan', isBridge: false, lengthM: 872 },
    // Jalur NON-KONVENSIONAL (permintaan 10 Des): setapak — hanya dipakai
    // A* fase-2 saat jalan resmi ('jalan') tak terjangkau; medan curam
    // (penalti ×2.5). Difilter fase-1 → angka mockup R1/R2/R3 tak berubah.
    {
      id: 'setapak-bukit-barat', from: 'n08', to: 'n07', name: 'Setapak Bukit Barat',
      isBridge: false, lengthM: 3892, road_class: 'jalur', terrain_risk: 'curam',
    },
  ],
};

// ---------------------------------------------------------------------------
// Laporan warga contoh (§D11 — bentuk sama dengan fr-0001 di §5.4,
// koordinat disnap ke titik tengah jembatan Kali Selatan di dataset ini).
// ---------------------------------------------------------------------------
export const SYNTHETIC_FIELD_REPORT_EXAMPLE = {
  id: 'fr-0001',
  type: 'jembatan_terendam' as const,
  text: 'jembatan Kali Selatan terendam, tidak bisa dilintas',
  coords: [112.949, -8.03359] as [number, number],
  reported_at: '2026-12-08T09:42:00+07:00',
  data_as_of: '09:42 WIB',
  status: 'unverified' as const,
  segment_id: 'jembatan-kali-selatan',
};

// ---------------------------------------------------------------------------
// Telemetri — status jujur Fase LIVE 10 Des 2026: OSM = riil (pipeline hari ini),
// FIRMS & hujan = pratinjau sampai integrasi API (§D1, Fase 1).
// ---------------------------------------------------------------------------
export const SYNTHETIC_TELEMETRY: TelemetryLog[] = [
  {
    layer: 'Anomali Termal Satelit',
    source: 'NASA FIRMS',
    last_sync: 'Pratinjau (API key siap, sinkron menyusul)',
    status: 'STALE',
    updatedAt: '2026-12-08T10:18:00Z',
  },
  {
    layer: 'Curah Hujan Hulu',
    source: 'Open-Meteo Wind Rain',
    last_sync: 'Pratinjau (integrasi Open-Meteo menyusul)',
    status: 'STALE',
    updatedAt: '2026-12-08T10:42:00Z',
  },
  {
    layer: 'OSM Road Graph',
    source: 'OpenStreetMap',
    last_sync: '10 Des 2026 (Overpass)',
    status: 'OK',
    updatedAt: '2026-12-10T09:25:00Z',
  },
];
