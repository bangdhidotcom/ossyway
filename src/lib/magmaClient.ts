// ============================================================================
// OSSYWAY — src/lib/magmaClient.ts
// Klien API MAGMA (BLUEPRINT §5.6.1). Aturan keras kompetisi: API MAGMA
// HANYA server-side — browser TIDAK PERNAH memanggil MAGMA langsung dan
// tidak memegang secret. Klien ini memanggil Worker `ai-proxy.ts` saja
// (`WORKER_URL`), yang memegang bearer token + cache + rate-limit.
//
// Alur (mock-first §D1):
//   cache segar (localStorage, TTL 60 mnt) → Worker (live/mock) →
//   cache stale → dataset sintetis (mode:'mock', FallbackBanner).
// ============================================================================
import type { VolcanoStatus } from './types';
import { SYNTHETIC_VOLCANO_STATUS, MOCK_DATA_AS_OF } from './syntheticDataset';

/**
 * Base URL Worker (env `VITE_WORKER_URL`; default dev lokal).
 * `import.meta.env` dibaca defensif agar modul tetap aman di luar Vite
 * (mis. unit test Node).
 */
function readWorkerUrl(): string {
  try {
    const env = (import.meta as { env?: Record<string, string | undefined> }).env;
    const url = env?.VITE_WORKER_URL ?? 'http://localhost:8787';
    return url.replace(/\/+$/, '');
  } catch {
    return 'http://localhost:8787';
  }
}

const WORKER_URL = readWorkerUrl();

/** Base URL Worker `ai-proxy` (§5.6.1) — dipakai klien ini & alur chat AI. */
export function getWorkerBaseUrl(): string {
  return WORKER_URL;
}

/** Bentuk respons Worker `/api/volcano/status` (§5.6.2). */
export interface VolcanoStatusResponse {
  status: VolcanoStatus;
  mode: 'mock' | 'live';
  data_as_of: string;
  source: string;
}

export interface VolcanoStatusResult extends VolcanoStatusResponse {
  /** true = memakai cache stale / dataset sintetis (tampilkan FallbackBanner). */
  fallback: boolean;
  fromCache: boolean;
}

const CACHE_KEY = 'ossyway:magma:volcano-status';
const CACHE_TTL_MS = 60 * 60 * 1000; // 60 menit — aturan "cache wajib" (§D2)
const REQUEST_TIMEOUT_MS = 10_000;

interface CacheEnvelope {
  data: VolcanoStatusResponse;
  cachedAt: number;
}

function readCache(): CacheEnvelope | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope;
    if (!parsed?.data?.status) return null;
    return parsed;
  } catch {
    // localStorage tak tersedia (SSR/tes) atau korup → abaikan.
    return null;
  }
}

function writeCache(data: VolcanoStatusResponse): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify({ data, cachedAt: Date.now() } satisfies CacheEnvelope));
  } catch {
    // Kuota/privasi mode: cache tidak wajib untuk fungsi aplikasi.
  }
}

function isFresh(env: CacheEnvelope): boolean {
  return Date.now() - env.cachedAt < CACHE_TTL_MS;
}

/** Respons mock dari dataset sintetis (BLUEPRINT §5.6.1, mock §5.6.2). */
export function syntheticVolcanoResponse(): VolcanoStatusResponse {
  return {
    status: SYNTHETIC_VOLCANO_STATUS,
    mode: 'mock',
    data_as_of: MOCK_DATA_AS_OF,
    source: SYNTHETIC_VOLCANO_STATUS.source,
  };
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ambil status gunung (`GET ${WORKER_URL}/api/volcano/status`).
 * Urutan sumber: cache segar → Worker → cache stale → sintetis (mock).
 * Tidak pernah me-throw: mode demo 100% offline (§2.3).
 */
export async function getVolcanoStatus(): Promise<VolcanoStatusResult> {
  const cached = readCache();
  if (cached && isFresh(cached)) {
    return { ...cached.data, fallback: false, fromCache: true };
  }

  try {
    const res = await fetchWithTimeout(`${WORKER_URL}/api/volcano/status`, REQUEST_TIMEOUT_MS);
    if (!res.ok) throw new Error(`worker status ${res.status}`);
    const body = (await res.json()) as VolcanoStatusResponse;
    if (!body?.status?.name || (body.mode !== 'mock' && body.mode !== 'live')) {
      throw new Error('bentuk respons worker tidak valid');
    }
    writeCache(body);
    return { ...body, fallback: false, fromCache: false };
  } catch {
    // Error/Worker down: hormati "cache wajib" dulu, baru dataset sintetis.
    if (cached) return { ...cached.data, fallback: true, fromCache: true };
    return { ...syntheticVolcanoResponse(), fallback: true, fromCache: false };
  }
}

/** Hapus cache status (setelah update manual / uji). */
export function clearVolcanoStatusCache(): void {
  try {
    window.localStorage.removeItem(CACHE_KEY);
  } catch {
    // aman di lingkungan tanpa localStorage
  }
}

// ============================================================================
// Direktori gunung live (12 Des 2026 — tugas multi-gunung): daftar level
// seluruh gunung api dari `GET /api/volcano/directory` (Worker → MAGMA v2).
// ============================================================================

export interface VolcanoDirectoryEntry {
  code: string;
  name: string;
  level: 1 | 2 | 3 | 4;
  levelLabel: string;
  since: string;
}

export interface VolcanoDirectoryResult {
  mode: 'live' | 'mock';
  entries: VolcanoDirectoryEntry[];
  fromCache: boolean;
}

const DIR_CACHE_KEY = 'ossyway.volcano.directory';
const DIR_TTL_MS = 10 * 60 * 1000;

/**
 * Ambil direktori gunung live. Cache lokal 10 menit (sama dengan TTL Worker);
 * gagal → daftar kosong (konsumen menampilkan "pengembangan lanjutan").
 */
export async function getVolcanoDirectory(): Promise<VolcanoDirectoryResult> {
  try {
    const raw = window.localStorage.getItem(DIR_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { at: number; entries: VolcanoDirectoryEntry[] };
      if (Array.isArray(parsed.entries) && Date.now() - parsed.at < DIR_TTL_MS) {
        return { mode: 'live', entries: parsed.entries, fromCache: true };
      }
    }
  } catch {
    /* cache rusak → lanjut fetch */
  }

  try {
    const res = await fetchWithTimeout(`${WORKER_URL}/api/volcano/directory`, REQUEST_TIMEOUT_MS);
    if (!res.ok) throw new Error(`worker directory ${res.status}`);
    const body = (await res.json()) as { mode?: string; entries?: VolcanoDirectoryEntry[] };
    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (body.mode === 'live' && entries.length > 0) {
      try {
        window.localStorage.setItem(DIR_CACHE_KEY, JSON.stringify({ at: Date.now(), entries }));
      } catch {
        /* kuota — bukan penghalang */
      }
      return { mode: 'live', entries, fromCache: false };
    }
    return { mode: body.mode === 'live' ? 'live' : 'mock', entries, fromCache: false };
  } catch {
    return { mode: 'mock', entries: [], fromCache: false };
  }
}

// ============================================================================
// Fase 1 LIVE (11 Des 2026) — data tambahan lewat Worker (server-side saja):
// curah hujan Open-Meteo, zona bahaya MAGMA per koordinat, titik panas FIRMS.
// Semua tidak pernah me-throw: bila tak terjangkau → null (klien tampil jujur).
// ============================================================================

/** Respons `GET /api/weather` (Worker → Open-Meteo, default puncak Bromo; ber-`lat&lng` bila lokasi aktif dikirim). */
export interface WeatherLive {
  mode: 'live';
  rain_mm_h: number;
  wind_speed_kmh: number;
  wind_direction_deg: number;
  observed_at: string;
  source: string;
}

/** Isi `data` respons `GET /api/volcano/location` (MAGMA Geohazard). */
export interface HazardLocationData {
  provinsi?: string;
  kab_kota?: string;
  volcano?: { namobj?: string; remark?: string; indga?: number };
  ground_movement?: { unsur?: string };
  earthquake?: { kelas?: string };
  tsunami?: unknown;
}

export interface HazardLocationResponse {
  success: boolean;
  mode: string;
  data?: HazardLocationData;
  source?: string;
}

/** Respons `GET /api/firms` (Worker → NASA FIRMS VIIRS SNPP NRT). */
export interface FirmsLive {
  mode: 'live';
  hotspot_count: number;
  window_days: number;
  source: string;
}

async function fetchWorkerJson<T>(path: string, timeoutMs = 8000): Promise<T | null> {
  try {
    const res = await fetchWithTimeout(`${WORKER_URL}${path}`, timeoutMs);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Cuaca live di koordinat tertentu. null = Worker/tak terjangkau → label jujur. */
export function getWeather(lat?: number, lng?: number): Promise<WeatherLive | null> {
  return fetchWorkerJson<WeatherLive>(`/api/weather${coordQuery(lat, lng)}`);
}

/** Zona bahaya per koordinat (MAGMA Geohazard Location Awareness). */
export function getHazardLocation(lat: number, lng: number): Promise<HazardLocationResponse | null> {
  return fetchWorkerJson<HazardLocationResponse>(`/api/volcano/location?lat=${lat}&lng=${lng}`);
}

/** Jumlah titik panas FIRMS 3 hari di sekitar lokasi (opsional lat/lng). */
export function getFirmsHotspots(lat?: number, lng?: number): Promise<FirmsLive | null> {
  return fetchWorkerJson<FirmsLive>(`/api/firms${coordQuery(lat, lng)}`);
}

/** Bentuk respons `GET /api/geoip` (lokasi klien dari IP, via request.cf). */
export interface GeoIpResult {
  success: boolean;
  lat?: number;
  lng?: number;
  city?: string;
  region?: string;
  country?: string;
  source: string;
}

/** Lokasi klien dari IP (web) — tanpa kredensial, server-side. */
export function getGeoIp(): Promise<GeoIpResult | null> {
  return fetchWorkerJson<GeoIpResult>('/api/geoip');
}

/** String query `?lat=&lng=` bila keduanya valid, selain itu kosong. */
function coordQuery(lat?: number, lng?: number): string {
  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
    return `?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}`;
  }
  return '';
}
