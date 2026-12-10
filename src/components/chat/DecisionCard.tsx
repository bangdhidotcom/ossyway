import { ShieldCheck } from 'lucide-react'
import { cn } from '../common/cn'

/**
 * DecisionCard — blueprint §3.2 & §7.3: kartu "PANDUAN TERVERIFIKASI".
 * Merender 4 poin (Status Lokasi, Rute Pilihan, Penyesuaian, Wajib Dihindari)
 * + timestamp `Data Pukul <WIB>` + badge sumber AI + footer atribusi.
 * Isi 4-poin deterministik = `fallbackRules.ts` (Lane C); di sini kartu
 * menerima data yang sudah terbentuk + state loading (skeleton, §3.2).
 */
export interface DecisionCardData {
  title: string
  dataAsOf: string
  points: [string, string, string, string]
  /**
   * Label eksplisit per poin (diisi `fallbackRules.buildDecisionCard`).
   * Kehadirannya membuat UI tidak perlu menebak label dari string poin
   * (temuan QA V1). Path LLM tanpa field ini → UI memakai label default
   * + parsing label generik bila poin berawalan "Label: ".
   */
  pointLabels?: [string, string, string, string]
  aiSource: 'gemini' | 'groq' | 'deterministik' | 'fallback'
}

export interface DecisionCardProps {
  data: DecisionCardData
  loading?: boolean
  /** Catatan tambahan di dalam kartu (mis. keterangan mode deterministik). */
  note?: string
  className?: string
}

const POINT_LABELS = ['Status Lokasi', 'Rute Pilihan', 'Penyesuaian Lansia', 'Wajib Dihindari'] as const

/**
 * Pisahkan "Label: isi" dari sebuah poin.
 * Utamakan `data.pointLabels` (eksplisit, dari `fallbackRules`); heuristic di
 * sini hanya cadangan untuk output LLM yang bisa memakai label dinamis
 * ("Penyesuaian Difabel: …"). Poin tanpa pola label → null (pakai default).
 */
function splitPointLabel(point: string, explicit?: string): { head: string; body: string } | null {
  if (explicit && point.startsWith(`${explicit}: `)) {
    return { head: explicit, body: point.slice(explicit.length + 2) }
  }
  const idx = point.indexOf(': ')
  if (idx <= 0 || idx > 40) return null
  const head = point.slice(0, idx)
  // Tolak kepala yang terlihat seperti kalimat (bukan label).
  if (/[.!?]$/.test(head)) return null
  return { head, body: point.slice(idx + 2) }
}

export default function DecisionCard({ data, loading = false, note, className }: DecisionCardProps) {
  return (
    <article
      aria-label={data.title}
      className={cn(
        'card flex flex-col gap-3 p-4',
        loading && 'opacity-70',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-2 text-base font-semibold">
          <ShieldCheck aria-hidden size={18} className="shrink-0 text-sky" />
          {data.title}
        </h3>
        <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-caption text-muted">
          {data.aiSource === 'gemini' || data.aiSource === 'groq'
            ? `AI ${data.aiSource === 'gemini' ? 'Gemini' : 'Groq'}`
            : data.aiSource === 'fallback'
              ? 'Mode Fallback'
              : 'Deterministik'}
        </span>
      </div>

      <p className="font-mono text-caption text-muted">({data.dataAsOf})</p>

      {loading ? (
        <div className="flex flex-col gap-3" role="status" aria-label="Menyusun panduan">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <span className="h-4 w-6 animate-pulse rounded bg-surface" />
              <span className="h-4 flex-1 animate-pulse rounded bg-surface" />
            </div>
          ))}
          <p className="text-caption text-muted">Menyusun panduan…</p>
        </div>
      ) : (
        <ol className="flex flex-col gap-2">
          {data.points.map((point, i) => {
            // Label eksplisit dari fallbackRules dipakai lebih dulu; tanpa itu,
            // parse generik (output LLM bisa berlabel dinamis) — tanpa label ganda.
            const pre = splitPointLabel(point, data.pointLabels?.[i])
            const fallbackLabel = data.pointLabels?.[i] ?? POINT_LABELS[i]
            return (
              <li key={fallbackLabel} className="flex gap-2 text-sm leading-5">
                <span className="shrink-0 font-mono text-caption font-bold text-sky">{i + 1}.</span>
                <span>
                  {pre ? (
                    <>
                      <span className="font-medium text-ink">{pre.head}: </span>
                      <span className="text-muted">{pre.body}</span>
                    </>
                  ) : (
                    <>
                      <span className="font-medium text-ink">{fallbackLabel}: </span>
                      <span className="text-muted">{point}</span>
                    </>
                  )}
                </span>
              </li>
            )
          })}
        </ol>
      )}

      {note && <p className="text-caption text-muted">{note}</p>}

      <p className="border-t border-line pt-2 font-mono text-caption text-muted">
        Sumber: MAGMA Indonesia, PVMBG — bukan kanal peringatan resmi.
      </p>
    </article>
  )
}
