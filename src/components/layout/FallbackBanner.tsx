import { TriangleAlert } from 'lucide-react'

/**
 * FallbackBanner — blueprint §3.0: banner status data (§D1, §7.4). Tampil ketika
 * client tidak membawa key LLM/MAGMA. Kopy jujur Fase LIVE (10 Des 2026):
 * bahaya = pratinjau statis (MAGMA menyusul), jalan & titik kumpul = OSM riil.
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
          <span className="font-semibold text-amber">Data Bahaya Pratinjau</span>
          <span className="text-muted"> — KRB, lahar, abu &amp; status gunung masih statis
          (integrasi langsung MAGMA API menyusul); jaringan jalan &amp; titik kumpul = data riil
          OpenStreetMap. Mode Fallback Siaga: panduan tetap tampil otomatis bila koneksi terputus.</span>
        </p>
      </div>
    </div>
  )
}
