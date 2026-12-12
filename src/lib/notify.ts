// ============================================================================
// OSSYWAY — src/lib/notify.ts
// Notifikasi LOKAL tanpa kredensial push (keputusan 12 Des 2026): Web
// Notification API di web + @capacitor/local-notifications di APK. Pemicu =
// deteksi perubahan data (status gunung NAIK level / laporan VAR baru) saat
// fetch. Push penuh (FCM/Expo/VAPID) = klaim pengembangan lanjutan.
// ============================================================================
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';

const LAST_LEVEL_KEY = 'ossyway.notif.lastLevel';
const LAST_VAR_KEY = 'ossyway.notif.lastVar';

/** Baca level terakhir yang pernah dilihat (null = belum pernah). */
export function readLastLevel(): number | null {
  try {
    const raw = window.localStorage.getItem(LAST_LEVEL_KEY);
    if (!raw) return null;
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** Simpan level terakhir yang pernah dilihat. */
export function writeLastLevel(level: number): void {
  try {
    window.localStorage.setItem(LAST_LEVEL_KEY, String(level));
  } catch {
    /* abaikan */
  }
}

/** Minta izin notifikasi (web: Notification API; APK: plugin Capacitor). */
export async function ensurePermission(): Promise<boolean> {
  try {
    if (Capacitor.isNativePlatform()) {
      const perm = await LocalNotifications.requestPermissions();
      return perm.display === 'granted';
    }
    if (typeof Notification === 'undefined') return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    const res = await Notification.requestPermission();
    return res === 'granted';
  } catch {
    return false;
  }
}

/** Apakah izin notifikasi sudah diberikan? */
export function hasPermission(): boolean {
  try {
    if (Capacitor.isNativePlatform()) return true; // izin diminta saat schedule
    return typeof Notification !== 'undefined' && Notification.permission === 'granted';
  } catch {
    return false;
  }
}

/**
 * Tampilkan notifikasi lokal. Tidak me-throw — bila izin ditolak / plugin
 * tak tersedia, panggilan diabaikan (fitur opsional).
 */
export async function notifyHazard(title: string, body: string): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await LocalNotifications.schedule({
        notifications: [
          {
            title,
            body,
            id: Math.floor(Math.random() * 100000),
            sound: 'default',
            // Ikon = ikon aplikasi OSSYWAY (mipmap bawaan) — Android memakai
            // small-icon bawaan bila tidak dispesifikkan.
          },
        ],
      });
      return;
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/favicon.svg', tag: 'ossyway-hazard' });
    }
  } catch {
    /* notifikasi opsional — jangan pernah mengganggu UI */
  }
}

/**
 * Evaluasi perubahan status: bila level NAIK dari yang terakhir terlihat,
 * kirim notifikasi & catat level baru. Return true bila notifikasi dikirim.
 */
export async function notifyIfLevelRose(
  level: number,
  levelLabel: string,
  volcanoName: string,
): Promise<boolean> {
  const last = readLastLevel();
  writeLastLevel(level);
  if (last === null || level <= last) return false; // pertama kali / tak naik → diam
  const granted = await ensurePermission();
  if (!granted) return false;
  await notifyHazard(
    `⚠ ${volcanoName} NAIK ke ${levelLabel}`,
    'Segera pantau status & rute evakuasi di OSSYWAY. Sumber: MAGMA Indonesia, PVMBG.',
  );
  return true;
}

/**
 * Evaluasi laporan VAR baru: bila narasi laporan BERUBAH dari yang terakhir
 * terlihat (dan bukan pertama kali), kirim notifikasi singkat. Return true
 * bila notifikasi dikirim.
 */
export async function notifyIfVarChanged(summary: string, volcanoName: string): Promise<boolean> {
  const text = summary.trim();
  if (!text) return false;
  let last: string | null = null;
  try {
    last = window.localStorage.getItem(LAST_VAR_KEY);
  } catch {
    return false;
  }
  try {
    window.localStorage.setItem(LAST_VAR_KEY, text);
  } catch {
    /* abaikan */
  }
  if (last === null || last === text) return false; // pertama kali / sama → diam
  const granted = await ensurePermission();
  if (!granted) return false;
  await notifyHazard(
    `Laporan baru: ${volcanoName}`,
    text.length > 180 ? `${text.slice(0, 177)}…` : text,
  );
  return true;
}
