/**
 * Konfigurasi layer peta (stub fondasi — isi lengkap: Lane A, §3.1 / §8.2 Hari 2).
 * Label legenda PERSIS mockup §hal3 (§3.1):
 * `Layer Aktif: Koridor Lahar | Sektor Abu | Rute Aman | Titik Anda`.
 */
export interface MapLayerConfig {
  id: string
  label: string
  /** Warna token §4.1 (CSS var) untuk garis legenda. */
  colorVar: string
  dashed?: boolean
}

export const HAZARD_LAYERS: MapLayerConfig[] = [
  { id: 'lahar', label: 'Koridor Lahar', colorVar: 'var(--amber-alert)' },
  { id: 'ash', label: 'Sektor Abu', colorVar: 'var(--amber-alert)', dashed: true },
  { id: 'route', label: 'Rute Aman', colorVar: 'var(--signal-blue)' },
  { id: 'user', label: 'Titik Anda', colorVar: 'var(--hazard-yellow)' },
]

/** `FieldReport.type` §6.1 → label tampil (tooltip marker + baris daftar §3.1). */
export const REPORT_TYPE_LABEL: Record<string, string> = {
  jembatan_terendam: 'Jembatan terendam',
  jalan_longsor: 'Jalan longsor / tertutup material',
  abu_tebal: 'Abu tebal · jarak pandang <10 m',
  listrik_sinyal_padam: 'Listrik & sinyal padam',
  lainnya: 'Kondisi lainnya',
}
