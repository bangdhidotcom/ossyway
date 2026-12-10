import type { CapacitorConfig } from '@capacitor/cli';

/**
 * OSSYWAY — konfigurasi Capacitor (APK Android, permintaan 11 Des 2026).
 *
 * Keputusan desain:
 *  - `webDir: 'dist'` → SELURUH SPA + `road_graph.json` (1,7 MB) di-bundle ke
 *    dalam APK → peta/routing/fallback siaga jalan PENUH TANPA INTERNET
 *    (aturan "Mode Fallback Siaga" §D1). Hanya API AI/MAGMA yang butuh jaringan.
 *  - `appId` domain terbalik milik repo (github.com/bangdhidotcom/ossyway).
 *  - Debug APK cukup untuk demo; release memakai keystore lokal (di-gitignore).
 */
const config: CapacitorConfig = {
  appId: 'app.ossyway.wayfinder',
  appName: 'OSSYWAY',
  webDir: 'dist',
};

export default config;
