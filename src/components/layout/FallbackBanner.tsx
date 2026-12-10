import { TriangleAlert } from 'lucide-react'

/**
 * FallbackBanner — blueprint §3.0: banner "Mode Fallback Siaga / Mode Studi Kasus"
 * saat tanpa LLM/API (§D1, §7.4). Tampil ketika client tidak membawa key LLM/MAGMA
 * (mock-first): aplikasi tetap 100% berfungsi dengan data sintetis.
 */
export default function FallbackBanner() {
  const env = import.meta.env
  const hasLlm = Boolean(env.VITE_GEMINI_API_KEY || env.VITE_GROQ_API_KEY)
  const hasMagma = Boolean(env.VITE_MAGMA_APP_ID)
  if (hasLlm || hasMagma) return null

  return (
    <div
      role="note"
      className="w-full border-b border-amber/40 bg-amber/10"
    >
      <div className="mx-auto flex w-full max-w-page items-center gap-2 px-4 py-1.5 lg:px-6">
        <TriangleAlert aria-hidden size={14} className="shrink-0 text-amber" />
        <p className="text-caption text-ink">
          <span className="font-semibold text-amber">Mode Studi Kasus</span>
          <span className="text-muted"> — data sintetis, bukan live. Mode Fallback Siaga:
          jika koneksi terputus, panduan tetap tampil otomatis.</span>
        </p>
      </div>
    </div>
  )
}
