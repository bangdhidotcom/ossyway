import { useEffect, useState } from 'react'
import { useHazardStore } from '../../state/hazardStore'

/**
 * StatusBar — blueprint §3.0: timestamp sinkron + ukuran GeoJSON + status pipeline.
 * Sumber data: `public/data/manifest.json` (Lane D, §6.2) + status MAGMA live
 * dari store (Fase 1, 11 Des 2026). Tanpa manifest → label jujur §6.3 (§D1).
 */
export interface StatusBarProps {
  /** Dipaksa dari luar (mis. dari store Lane A/C); default = hasil fetch manifest. */
  dataAsOf?: string
  geojsonKb?: number
  pipelineStatus?: string
}

const MANIFEST_URL = '/data/manifest.json'
// Label jujur Fase LIVE: dataset = pratinjau statis sampai integrasi MAGMA (§D1)
const MOCK_DATA_AS_OF = '11:00 WIB'
const MOCK_PIPELINE = 'Pratinjau statis'

interface ManifestShape {
  updated_at?: string
  total_kb?: number
}

function formatWib(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const wib = new Date(d.getTime() + (7 * 60 + d.getTimezoneOffset()) * 60_000)
  const hh = String(wib.getHours()).padStart(2, '0')
  const mm = String(wib.getMinutes()).padStart(2, '0')
  return `${hh}:${mm} WIB`
}

export default function StatusBar({
  dataAsOf,
  geojsonKb,
  pipelineStatus,
}: StatusBarProps) {
  const store = useHazardStore()
  const [manifest, setManifest] = useState<ManifestShape | null>(null)
  const [manifestMissing, setManifestMissing] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(MANIFEST_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ManifestShape | null) => {
        if (cancelled) return
        if (data) setManifest(data)
        else setManifestMissing(true)
      })
      .catch(() => {
        if (!cancelled) setManifestMissing(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Label "Diperbarui" = KESEGARAN DATA, bukan jam pipeline beku:
  //  - live  → `dataAsOf` dari Worker (mis. "11 Desember 2026") + jam ambil
  //            terakhir (`statusFetchedAt`) supaya terlihat kapan benar-benar
  //            diambil dari MAGMA;
  //  - mock  → jam PERMINTAAN DATA TERAKHIR (`statusFetchedAt`, mengikuti
  //            setiap kali app memanggil Worker — permintaan 13 Des: angka
  //            jangan menempel di 17:00 WIB manifest yang statis). Manifest
  //            hanya jadi cadangan bila belum ada permintaan sama sekali.
  //            Suffix "data cadangan" = jujur bahwa isinya bukan hasil sinkron
  //            terbaru (FallbackBanner menjelaskan detailnya).
  const magmaLive = store.volcanoMode === 'live'
  const fetchedAt = store.statusFetchedAt ? formatWib(new Date(store.statusFetchedAt).toISOString()) : ''
  const timestamp = dataAsOf
    ? dataAsOf
    : magmaLive
      ? store.dataAsOf + (fetchedAt ? ` · diambil ${fetchedAt}` : '')
      : fetchedAt
        ? `${fetchedAt} · data cadangan`
        : manifest?.updated_at
          ? formatWib(manifest.updated_at)
          : MOCK_DATA_AS_OF
  const sizeLabel =
    geojsonKb != null
      ? `${geojsonKb} KB`
      : manifest?.total_kb != null
        ? `${manifest.total_kb} KB`
        : manifestMissing
          ? '< 350 KB'
          : 'memuat…'
  const manifestSyncedAt = manifest?.updated_at ? formatWib(manifest.updated_at) : ''
  // Fase LIVE (11 Des): pipeline menampilkan status MAGMA live bila Worker
  // berhasil mengambil data; mode mock → jam sinkron/permintaan TERAKHIR
  // (bukan `manifest.updated_at` yang membeku di 17:00 WIB, laporan 13 Des);
  // manifest hanya fallback bila belum ada permintaan sama sekali.
  const pipeline =
    pipelineStatus ??
    (magmaLive
      ? `MAGMA live · per ${store.dataAsOf}`
      : fetchedAt
        ? `Sinkron ${fetchedAt}`
        : manifestSyncedAt
          ? `Sinkron ${manifestSyncedAt}`
          : MOCK_PIPELINE)

  return (
    <footer
      aria-label="Status data"
      className="sticky bottom-0 z-40 border-t border-line bg-surface shadow-dark"
    >
      <div className="mx-auto flex w-full max-w-page flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 font-mono text-caption text-muted lg:px-6">
        <span>
          <span className="text-ink">Diperbarui {timestamp}</span>
        </span>
        <span>
          GeoJSON: <span className="text-ink">{sizeLabel}</span>
        </span>
        <span>
          Pipeline: <span className="text-ink">{pipeline}</span>
        </span>
      </div>
    </footer>
  )
}
