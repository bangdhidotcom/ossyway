/**
 * probe — kontrak "umpan balik terarah" (probe) antara Worker AI (§5.6.2)
 * dan UI chat `/assistant` (permintaan user 10 Des 2026; tetap kompatibel
 * blueprint §3.2 langkah 3–6 & §D11).
 *
 * Alur: user kirim pesan → AI membalas DENGAN PROBE (daftar pertanyaan
 * berpilihan) → web merender pilihan + detail opsional → user mengirim
 * SEMUA jawaban dalam SATU request (satu konteks, satu tombol kirim) →
 * AI menjawab panduan. Probe juga menjadi:
 *   - `field_constraints` live (kondisi rombongan) → kotak deterministik
 *     di kiri ikut diperbarui dengan data terbaru yang diperoleh (§D4);
 *   - `field_reports` (field "lapangan") → layer "Laporan Warga" (§D11).
 *
 * File ini diimpor BERSAMA oleh klien dan Worker (murni data/logika,
 * tanpa DOM) → satu sumber kebenaran kontrak.
 */

export interface ProbeField {
  /** id huruf kecil/underscore — dipakai pemetaan jawaban (rombongan/lapangan/prioritas). */
  id: string
  label: string
  options: string[]
  /** true = boleh pilih lebih dari satu. */
  multi: boolean
  /** true = wajib dipilih minimal satu (UI menandai, submit tetap terbuka). */
  required: boolean
  /** Opsi dengan tone peringatan merah (§4.3). */
  warning?: string[]
}

export interface ProbeSpec {
  intro: string
  fields: ProbeField[]
}

export interface ProbeAnswers {
  /** fieldId → daftar opsi terpilih. */
  values: Record<string, string[]>
  /** Detail bebas opsional (maks 140 huruf, §D11). */
  detail: string
}

/** Chip kondisi rombongan §3.2 — label PERSIS mockup. */
export const PROBE_GROUP_OPTIONS = [
  'Ada Lansia / Anak / Difabel',
  'Tanpa Kendaraan (Jalan Kaki)',
  'Jembatan Kali Selatan Tertutup',
  'Hujan Abu Tebal / Gelap',
] as const

/** Chip laporan lapangan §D11 — label PERSIS (dulu FieldReportForm). */
export const FIELD_REPORT_CHIPS = [
  'Jembatan Terendam',
  'Jalan Longsor / Tertutup Material',
  'Abu Tebal · Jarak Pandang <10 M',
  'Listrik & Sinyal Padam',
  'Lainnya',
] as const

/** Opsi prioritas (single-choice) — memandu penekanan panduan. */
export const PROBE_PRIORITIES = [
  'Sesegera mungkin keluar dari zona bahaya',
  'Utamakan keselamatan lansia / anak / difabel',
  'Hindari alur sungai & jembatan',
] as const

/** Opsi peringatan pada field rombongan (tone merah §4.3). */
const GROUP_WARNING = ['Jembatan Kali Selatan Tertutup'] as const

/** Default mockup §3.2 langkah 3: dua chip tercentang (juga state awal chat). */
export const DEFAULT_SELECTED_CHIPS = [
  'Ada Lansia / Anak / Difabel',
  'Jembatan Kali Selatan Tertutup',
] as const

/**
 * Probe deterministik — dipakai sebagai fallback offline / tanpa key LLM
 * (§D4 deterministik-first) dan sebagai default saat respons LLM tidak
 * valid. Label chip identik dengan mockup §3.2 agar angka mockup tetap.
 */
export const LOCAL_PROBE: ProbeSpec = {
  intro:
    'Untuk memandu Anda dengan lebih akurat, saya butuh detail umpan balik dari kondisi lapangan Anda. Pilih sesuai kondisi nyata, isi detail opsional bila ada, lalu kirim — semua jawaban saya terima dalam satu kali kirim.',
  fields: [
    {
      id: 'rombongan',
      label: 'Kondisi rombongan',
      options: [...PROBE_GROUP_OPTIONS],
      multi: true,
      required: false,
      warning: [...GROUP_WARNING],
    },
    {
      id: 'lapangan',
      label: 'Kondisi jalan & lingkungan (lapangan)',
      options: [...FIELD_REPORT_CHIPS],
      multi: true,
      required: false,
    },
    {
      id: 'prioritas',
      label: 'Prioritas utama',
      options: [...PROBE_PRIORITIES],
      multi: false,
      required: false,
    },
  ],
}

function cleanStr(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim().slice(0, max)
  return s ? s : null
}

/**
 * Normalisasi probe hasil LLM → `ProbeSpec` valid, atau null bila tidak
 * layak pakai (struktur aneh, opsi kosong, dsb.) — pemanggil lalu memakai
 * `LOCAL_PROBE`.
 */
export function normalizeProbe(raw: unknown): ProbeSpec | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const intro = cleanStr(o.intro, 400)
  if (!intro || !Array.isArray(o.fields) || o.fields.length === 0 || o.fields.length > 4) return null

  const fields: ProbeField[] = []
  const ids = new Set<string>()
  for (const f of o.fields) {
    if (!f || typeof f !== 'object') return null
    const fo = f as Record<string, unknown>
    const id = cleanStr(fo.id, 40)
    const label = cleanStr(fo.label, 80)
    if (!id || !label || !/^[a-z0-9_]+$/.test(id) || ids.has(id)) return null
    if (!Array.isArray(fo.options) || fo.options.length < 2 || fo.options.length > 6) return null
    const options: string[] = []
    for (const opt of fo.options) {
      const s = cleanStr(opt, 60)
      if (s && !options.includes(s)) options.push(s)
    }
    if (options.length < 2) return null
    const warning = Array.isArray(fo.warning)
      ? fo.warning.map((w) => String(w)).filter((w) => options.includes(w))
      : undefined
    fields.push({
      id,
      label,
      options,
      multi: fo.multi === true,
      required: fo.required === true,
      ...(warning && warning.length ? { warning } : {}),
    })
    ids.add(id)
  }
  return { intro, fields }
}

/** Ubah jawaban probe → satu blok teks (pesan user + konteks AI). */
export function describeAnswers(spec: ProbeSpec, ans: ProbeAnswers): string {
  const lines: string[] = []
  for (const field of spec.fields) {
    const picked = ans.values[field.id] ?? []
    if (picked.length) lines.push(`${field.label}: ${picked.join(', ')}`)
  }
  if (ans.detail.trim()) lines.push(`Detail lapangan: ${ans.detail.trim()}`)
  return lines.length ? lines.join('\n') : 'Tanpa tambahan — lanjut dengan data yang ada.'
}

/**
 * Jawaban field "lapangan" → input `field_reports` §D11 (satu laporan per
 * chip; teks bebas menyertai chip pertama). Null bila tidak ada chip
 * laporan dipilih (detail biasa hanya masuk konteks AI, bukan marker peta).
 */
export function answersToReports(
  ans: ProbeAnswers,
): { chip: string; text: string }[] {
  const chips = ans.values.lapangan ?? []
  return chips.map((chip, i) => ({ chip, text: i === 0 ? ans.detail.trim() : '' }))
}
