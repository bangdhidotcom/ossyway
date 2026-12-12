import { Radio, TriangleAlert } from 'lucide-react'
import { useHazardStore } from '../../state/hazardStore'

/**
 * FallbackBanner — blueprint §3.0: banner status data (§D1, §7.4).
 * Kopy jujur Fase LIVE (11 Des 2026), mengikuti `volcanoMode` dari store:
 *  - live : status gunung & laporan aktivitas = MAGMA langsung (PVMBG);
 *           hujan/angin = Open-Meteo live; titik panas = FIRMS live;
 *           KRB & sebaran abu = peta statis; jalan & titik kumpul = OSM riil.
 *  - mock : MAGMA tak terjangkau → cadangan statis (peringatan amber).
 */
export default function FallbackBanner() {
  const { volcanoMode, dataAsOf } = useHazardStore()

  if (volcanoMode === 'live') {
    return (
      <div role="note" className="w-full border-b border-sky/40 bg-sky/10">
        <div className="mx-auto flex w-full max-w-page items-center gap-2 px-4 py-1.5 lg:px-6">
          <Radio aria-hidden size={14} className="shrink-0 text-sky" />
          <p className="text-caption text-ink">
            <span className="font-semibold text-sky">Status Langsung MAGMA</span>
            <span className="text-muted">
              {' '}
              — Status gunung &amp; laporan aktivitas live dari MAGMA Indonesia (PVMBG), per{' '}
              {dataAsOf}
              {/* Teks panjang hanya ≥sm: di layar kecil banner memakan tinggi
                  kepala halaman dan menekan peta (permintaan 12 Des #1). */}
              <span className="hidden sm:inline">
                ; curah hujan Open-Meteo &amp; titik panas FIRMS live; KRB &amp; sebaran abu =
                peta statis; jalan &amp; titik kumpul = OpenStreetMap riil. Bukan kanal peringatan
                resmi PVMBG.
              </span>
              <span className="sm:hidden"> · bukan kanal resmi PVMBG.</span>
            </span>
          </p>
        </div>
      </div>
    )
  }

  return (
    <div role="note" className="w-full border-b border-amber/40 bg-amber/10">
      <div className="mx-auto flex w-full max-w-page items-center gap-2 px-4 py-1.5 lg:px-6">
        <TriangleAlert aria-hidden size={14} className="shrink-0 text-amber" />
        <p className="text-caption text-ink">
          <span className="font-semibold text-amber">Data Bahaya Cadangan</span>
          <span className="text-muted">
            {' '}
            — Status MAGMA tidak terjangkau, menampilkan cadangan statis (Level III SIAGA,
            per 11:00 WIB); jaringan jalan &amp; titik kumpul = data riil OpenStreetMap. Mode
            Fallback Siaga: panduan tetap tampil otomatis bila koneksi terputus.
          </span>
        </p>
      </div>
    </div>
  )
}
