// ============================================================================
// OSSYWAY — src/lib/location.ts
// Model "Lokasi Aktif" (permintaan 12 Des 2026): sumber GPS (APK), IP (web),
// dan pin manual (klik peta). Semua data (zona bahaya, cuaca, FIRMS, jarak ke
// puncak) mengikuti lokasi aktif. Mendukung cache + riwayat untuk posko.
// ============================================================================
import { Geolocation } from '@capacitor/geolocation';
import { getGeoIp } from './magmaClient';
import type { LngLat } from './routing';

/** Asal lokasi aktif. */
export type LocationSource = 'default' | 'gps' | 'ip' | 'pin';

/** Satu entri riwayat lokasi (untuk navigasi posko / pelapor terjebak). */
export interface LocationRecord {
  coords: LngLat;
  source: LocationSource;
  label: string | null;
  at: number;
}

/** Penyimpanan lokal (localStorage) lokasi aktif + riwayat. */
export interface SavedLocation {
  coords: LngLat;
  source: LocationSource;
  label: string | null;
  at: number;
  history: LocationRecord[];
}

export const LOCATION_STORAGE_KEY = 'ossyway.location.v1';
export const MAX_HISTORY = 20;

/** Label singkat per sumber (tampil di UI & riwayat). */
export function sourceLabel(source: LocationSource): string {
  switch (source) {
    case 'gps':
      return 'GPS';
    case 'ip':
      return 'IP';
    case 'pin':
      return 'Pin';
    default:
      return 'Default';
  }
}

/** Lokasi perangkat via GPS (plugin Capacitor — jalan di APK & browser). */
export async function fetchGpsLocation(): Promise<LngLat | null> {
  try {
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 12000,
    });
    const { longitude, latitude } = pos.coords;
    if (Number.isFinite(longitude) && Number.isFinite(latitude)) {
      return [longitude, latitude];
    }
    return null;
  } catch {
    return null; // ditolak / tidak tersedia → pemanggil memakai sumber lain
  }
}

/** Lokasi dari IP klien (server-side Worker `request.cf`, tanpa kredensial). */
export async function fetchIpLocation(): Promise<{ coords: LngLat; label: string } | null> {
  const res = await getGeoIp();
  if (!res?.success || typeof res.lat !== 'number' || typeof res.lng !== 'number') return null;
  const parts = [res.city, res.region, res.country].filter(Boolean);
  return {
    coords: [res.lng, res.lat],
    label: parts.length ? parts.join(', ') : 'lokasi IP',
  };
}

/** Muat lokasi tersimpan (aman dari JSON rusak). */
export function loadSavedLocation(): SavedLocation | null {
  try {
    const raw = window.localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedLocation>;
    if (!Array.isArray(parsed.coords) || parsed.coords.length !== 2) return null;
    const history = Array.isArray(parsed.history)
      ? parsed.history.filter(
          (h): h is LocationRecord =>
            Boolean(h) && Array.isArray(h.coords) && h.coords.length === 2 && typeof h.at === 'number',
        )
      : [];
    return {
      coords: [Number(parsed.coords[0]), Number(parsed.coords[1])] as LngLat,
      source: (parsed.source as LocationSource) ?? 'default',
      label: typeof parsed.label === 'string' ? parsed.label : null,
      at: typeof parsed.at === 'number' ? parsed.at : Date.now(),
      history,
    };
  } catch {
    return null;
  }
}

/** Simpan lokasi aktif + riwayat. */
export function saveLocation(rec: SavedLocation): void {
  try {
    window.localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(rec));
  } catch {
    /* kuota penuh/di-block — state tetap hidup di memori */
  }
}

/** Tambah ke riwayat (cap `MAX_HISTORY`, duplikat koordinat dikeluarkan dulu). */
export function pushHistory(history: LocationRecord[], rec: LocationRecord): LocationRecord[] {
  const near = (a: LngLat, b: LngLat) =>
    Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
  const filtered = history.filter((h) => !near(h.coords, rec.coords));
  return [rec, ...filtered].slice(0, MAX_HISTORY);
}
