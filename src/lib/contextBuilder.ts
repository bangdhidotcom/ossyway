// ============================================================================
// OSSYWAY — src/lib/contextBuilder.ts
// Modul konteks AI (BLUEPRINT §5.4): menyusun `ContextPayload` yang dikirim
// ke Worker (LLM opsional). Bentuk output = contoh JSON otoritatif §5.4.
//
// Aturan §5.4:
//  - Selalu sertakan `telemetry.data_as_of` (jam WIB).
//  - `candidate_routes` = hasil routing.ts top-3 (id R1/R2/R3).
//  - `field_reports` WAJIB masuk payload (§D11) — boleh [].
//  - `hazard_chain` WAJIB masuk payload (§D12) — layer aktif per jenis.
//  - Validasi sebelum kirim: shape-check (guard function, tanpa zod).
//    Field tak dikenal DITOLAK (aturan keamanan §7).
// ============================================================================
import type { ContextPayload, FieldReport, HazardLayer, HazardType, RouteOption, Severity, VolcanoStatus } from './types';
import { MOCK_DATA_AS_OF, SYNTHETIC_WEATHER } from './syntheticDataset';
import type { LngLat } from './routing';

export interface ContextBuilderInput {
  volcanoStatus: VolcanoStatus;
  userLocation: LngLat; // [lng, lat]
  distanceToSummitKm: number;
  inLaharCorridor: boolean;
  inAshSector: boolean;
  /** Default = cuaca sintetis mockup (18.5 mm/jam, angin 300°, 8 m/s). */
  weather?: Partial<ContextPayload['weather']>;
  /** Hasil `routing.computeRouteOptions` (top-3 R1/R2/R3). */
  routeOptions: RouteOption[];
  fieldConstraints?: ContextPayload['field_constraints'];
  /** §D11 — boleh []. */
  fieldReports: FieldReport[];
  /** §D12 — layer ancaman dari state (HazardType §6.1). */
  hazardLayers: HazardLayer[];
  /** Label "11:00 WIB". Default = MOCK_DATA_AS_OF. */
  dataAsOf?: string;
}

/** Constraint default studi kasus (mockup §hal2: 5 orang, 1 lansia, 1 motor, jembatan selatan tertutup). */
export const DEFAULT_FIELD_CONSTRAINTS: ContextPayload['field_constraints'] = {
  group_size: 5,
  vulnerable_members: ['lansia'],
  transport: 'motor',
  blocked_segments: ['jembatan-kali-selatan'],
};

/** Contoh JSON otoritatif §5.4 (bentuk + angka persis mockup; untuk uji & dokumentasi). */
export const CONTEXT_PAYLOAD_EXAMPLE: ContextPayload = {
  volcano: {
    name: 'Gunung Studi Kasus',
    status_level: 3,
    status_label: 'LEVEL III (SIAGA)',
    updated_at: '2026-12-08T10:00:00Z',
    source: 'MAGMA Indonesia, PVMBG',
  },
  user_location: {
    lat: -7.942,
    lng: 112.953,
    distance_to_summit_km: 8.4,
    in_lahar_corridor: false,
    in_ash_sector: false,
  },
  weather: {
    summit_rain_mm_h: 18.5,
    wind_direction_deg: 300,
    wind_speed_ms: 8,
    ash_sector_affected: true,
  },
  candidate_routes: [
    { id: 'R1', target: 'Balai Desa Aman A', distance_km: 4.2, eta_min: 12, crosses_river: false },
    { id: 'R2', target: 'GOR Kecamatan Timur', distance_km: 6.8, eta_min: 19, crosses_river: false },
  ],
  field_constraints: {
    group_size: 5,
    vulnerable_members: ['lansia'],
    transport: 'motor',
    blocked_segments: ['jembatan-kali-selatan'],
  },
  field_reports: [
    {
      id: 'fr-0001',
      type: 'jembatan_terendam',
      text: 'jembatan Kali Selatan terendam, tidak bisa dilintas',
      coords: [112.951, -7.946],
      reported_at: '2026-12-08T09:42:00+07:00',
      data_as_of: '09:42 WIB',
      status: 'unverified',
      segment_id: 'jembatan-kali-selatan',
    },
  ],
  hazard_chain: [
    { type: 'aktivitas', active: true, severity: 'high' },
    { type: 'krb', active: true, severity: 'moderate', linked_from: 'aktivitas' },
    { type: 'abu', active: true, severity: 'moderate', linked_from: 'aktivitas' },
    { type: 'asap', active: true, severity: 'low', linked_from: 'abu' },
    { type: 'lahar', active: true, severity: 'moderate', linked_from: 'abu' },
    { type: 'blokir', active: true, severity: 'low', linked_from: 'lahar' },
    { type: 'awan_panas', active: false, severity: 'low' },
    { type: 'guguran', active: false, severity: 'low' },
    { type: 'lava', active: false, severity: 'low' },
    { type: 'kebakaran', active: false, severity: 'low' },
  ],
  telemetry: { data_as_of: '11:00 WIB' },
};

const HAZARD_TYPES: HazardType[] = ['aktivitas', 'krb', 'abu', 'awan_panas', 'guguran', 'lava', 'lahar', 'blokir', 'asap', 'kebakaran'];
const SEVERITIES: Severity[] = ['low', 'moderate', 'high', 'critical'];
const REPORT_TYPES = ['jembatan_terendam', 'jalan_longsor', 'abu_tebal', 'listrik_sinyal_padam', 'lainnya'] as const;
const REPORT_MAX_LEN = 140;

/** ISO → "HH:mm WIB" (UTC+7). Dipakai untuk `data_as_of` laporan warga. */
export function toWibTimeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return MOCK_DATA_AS_OF;
  const wibMs = d.getTime() + 7 * 60 * 60 * 1000; // proyeksikan ke UTC+7
  const wib = new Date(wibMs);
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm} WIB`;
}

/** Susun `ContextPayload` dari state store + hasil routing (§5.4). */
export function buildContextPayload(input: ContextBuilderInput): ContextPayload {
  const {
    volcanoStatus,
    userLocation,
    distanceToSummitKm,
    inLaharCorridor,
    inAshSector,
    weather,
    routeOptions,
    fieldConstraints,
    fieldReports,
    hazardLayers,
    dataAsOf,
  } = input;

  // `field_reports`: key WAJIB ada (§D11) — isikan data_as_of bila belum ada.
  const reports: FieldReport[] = (fieldReports ?? []).map((r) =>
    r.data_as_of ? r : { ...r, data_as_of: toWibTimeLabel(r.reported_at) },
  );

  // `hazard_chain` (§D12): layer ancaman dari state; status-only tetap terdaftar.
  const hazardChain: HazardLayer[] = (hazardLayers ?? []).map((l) => ({ ...l }));

  const ashActive = hazardChain.some((l) => l.type === 'abu' && l.active);

  return {
    volcano: {
      name: volcanoStatus.name,
      status_level: volcanoStatus.level,
      status_label: volcanoStatus.levelLabel,
      updated_at: volcanoStatus.updated_at,
      source: volcanoStatus.source, // selalu "MAGMA Indonesia, PVMBG"
    },
    user_location: {
      lat: userLocation[1],
      lng: userLocation[0],
      distance_to_summit_km: Math.round(distanceToSummitKm * 10) / 10,
      in_lahar_corridor: inLaharCorridor,
      in_ash_sector: inAshSector,
    },
    weather: {
      summit_rain_mm_h: weather?.summit_rain_mm_h ?? SYNTHETIC_WEATHER.summit_rain_mm_h,
      wind_direction_deg: weather?.wind_direction_deg ?? SYNTHETIC_WEATHER.wind_direction_deg,
      wind_speed_ms: weather?.wind_speed_ms ?? SYNTHETIC_WEATHER.wind_speed_ms,
      // "terdampak" = sektor abu aktif (§5.4 contoh JSON: true saat layer abu aktif).
      ash_sector_affected: weather?.ash_sector_affected ?? ashActive,
    },
    candidate_routes: (routeOptions as RouteOption[]).slice(0, 3).map((o) => ({
      id: o.id, // R1/R2/R3 dari routing.ts
      target: o.targetName, // hanya nama dari data — anti-halusinasi
      distance_km: o.distance_km,
      eta_min: o.eta_min,
      crosses_river: o.crosses_river,
    })),
    field_constraints: fieldConstraints ?? DEFAULT_FIELD_CONSTRAINTS,
    field_reports: reports,
    hazard_chain: hazardChain,
    telemetry: { data_as_of: dataAsOf ?? MOCK_DATA_AS_OF },
  };
}

// ---------------------------------------------------------------------------
// Validasi shape (guard function — tanpa zod, sesuai instruksi lane).
// Aturan keamanan §7: field tak dikenal DITOLAK.
// ---------------------------------------------------------------------------
export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

const KNOWN_TOP_LEVEL = [
  'volcano',
  'user_location',
  'weather',
  'candidate_routes',
  'field_constraints',
  'telemetry',
  'field_reports',
  'hazard_chain',
] as const;

function isStr(v: unknown): v is string {
  return typeof v === 'string';
}
function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
function isBool(v: unknown): v is boolean {
  return typeof v === 'boolean';
}
function isArr(v: unknown): v is unknown[] {
  return Array.isArray(v);
}

export function validateContextPayload(payload: unknown): ValidationResult {
  const errors: string[] = [];
  if (typeof payload !== 'object' || payload === null) return { ok: false, errors: ['payload bukan object'] };
  const p = payload as Record<string, unknown>;

  // Tolak field tak dikenal di level atas (aturan keamanan §7).
  for (const key of Object.keys(p)) {
    if (!KNOWN_TOP_LEVEL.includes(key as (typeof KNOWN_TOP_LEVEL)[number])) errors.push(`field tak dikenal: ${key}`);
  }

  // volcano
  const v = p.volcano as Record<string, unknown> | undefined;
  if (!isStr(v?.name)) errors.push('volcano.name wajib string');
  if (!isNum(v?.status_level)) errors.push('volcano.status_level wajib number');
  if (!isStr(v?.status_label)) errors.push('volcano.status_label wajib string');
  if (!isStr(v?.updated_at)) errors.push('volcano.updated_at wajib string');
  if (!isStr(v?.source)) errors.push('volcano.source wajib string');

  // user_location
  const u = p.user_location as Record<string, unknown> | undefined;
  if (!isNum(u?.lat) || !isNum(u?.lng)) errors.push('user_location.lat/lng wajib number');
  if (!isNum(u?.distance_to_summit_km)) errors.push('user_location.distance_to_summit_km wajib number');
  if (!isBool(u?.in_lahar_corridor) || !isBool(u?.in_ash_sector)) errors.push('user_location: flag lahar/abu wajib boolean');

  // weather
  const w = p.weather as Record<string, unknown> | undefined;
  if (!isNum(w?.summit_rain_mm_h) || !isNum(w?.wind_direction_deg) || !isNum(w?.wind_speed_ms))
    errors.push('weather: hujan/angin wajib number');
  if (!isBool(w?.ash_sector_affected)) errors.push('weather.ash_sector_affected wajib boolean');

  // candidate_routes
  if (!isArr(p.candidate_routes)) errors.push('candidate_routes wajib array');
  else
    for (const r of p.candidate_routes as Record<string, unknown>[]) {
      if (!isStr(r.id) || !isStr(r.target) || !isNum(r.distance_km) || !isNum(r.eta_min) || !isBool(r.crosses_river))
        errors.push(`candidate_routes item tak valid (id "${String(r.id)}")`);
    }

  // field_constraints
  const fc = p.field_constraints as Record<string, unknown> | undefined;
  if (!isNum(fc?.group_size) || !isArr(fc?.vulnerable_members) || !isStr(fc?.transport) || !isArr(fc?.blocked_segments))
    errors.push('field_constraints shape salah');

  // telemetry
  if (!isStr((p.telemetry as Record<string, unknown> | undefined)?.data_as_of)) errors.push('telemetry.data_as_of wajib string');

  // field_reports (§D11)
  if (!isArr(p.field_reports)) errors.push('field_reports wajib array (boleh kosong)');
  else
    for (const r of p.field_reports as Record<string, unknown>[]) {
      if (!isStr(r.id) || !(REPORT_TYPES as readonly string[]).includes(r.type as string))
        errors.push(`field_reports[${String(r.id)}].type tidak valid`);
      if (!isStr(r.text) || r.text.length > REPORT_MAX_LEN) errors.push(`field_reports[${String(r.id)}].text > ${REPORT_MAX_LEN} huruf`);
      if (!isArr(r.coords) || (r.coords as unknown[]).length !== 2) errors.push(`field_reports[${String(r.id)}].coords harus [lng,lat]`);
      if (!isStr(r.reported_at)) errors.push(`field_reports[${String(r.id)}].reported_at wajib ISO string`);
      if (r.status !== 'unverified' && r.status !== 'confirmed') errors.push(`field_reports[${String(r.id)}].status tidak valid`);
      if (r.segment_id !== undefined && !isStr(r.segment_id)) errors.push(`field_reports[${String(r.id)}].segment_id harus string`);
    }

  // hazard_chain (§D12)
  if (!isArr(p.hazard_chain)) errors.push('hazard_chain wajib array');
  else
    for (const h of p.hazard_chain as Record<string, unknown>[]) {
      if (!(HAZARD_TYPES as string[]).includes(h.type as string)) errors.push(`hazard_chain.type tidak dikenal: ${String(h.type)}`);
      if (!isBool(h.active)) errors.push(`hazard_chain[${String(h.type)}].active wajib boolean`);
      if (!(SEVERITIES as string[]).includes(h.severity as string)) errors.push(`hazard_chain[${String(h.type)}].severity tidak valid`);
      if (h.linked_from !== undefined && !(HAZARD_TYPES as string[]).includes(h.linked_from as string))
        errors.push(`hazard_chain[${String(h.type)}].linked_from tidak dikenal`);
    }

  return { ok: errors.length === 0, errors };
}

/**
 * Susun + validasi dalam satu langkah (dipakai sebelum kirim ke Worker).
 * Melempar `Error` berisi daftar masalah bila shape tidak valid.
 */
export function buildAndValidate(input: ContextBuilderInput): ContextPayload {
  const payload = buildContextPayload(input);
  const check = validateContextPayload(payload);
  if (!check.ok) throw new Error(`ContextPayload tidak valid: ${check.errors.join('; ')}`);
  return payload;
}
