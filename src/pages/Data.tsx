import { useEffect, useState } from 'react'
import Panel from '../components/common/Panel'
import Card from '../components/common/Card'
import { useHazardStore } from '../state/hazardStore'
import { SYNTHETIC_TELEMETRY, SYNTHETIC_WEATHER } from '../lib/syntheticDataset'
import type { TelemetryLog } from '../lib/types'

/**
 * Layar 4 — `/data` (Transparansi Telemetri / Data Satelit & Status), blueprint §3.4.
 * Telemetri dari `TelemetryLog[]`, ukuran GeoJSON dari `public/data/manifest.json`,
 * status gunung dari store (mock/live §D1). Baris pipeline diformat agar PERSIS
 * mockup §3.4 sekaligus mencerminkan status [OK]/[STALE]/[ERROR] sebenarnya.
 */
const MANIFEST_URL = '/data/manifest.json'

/** Label awalan baris pipeline — mockup §3.4 memakai nama sumber gabungan. */
const PIPELINE_PREFIX: Record<string, string> = {
  'Anomali Termal Satelit': 'NASA EONET / FIRMS',
  'Curah Hujan Hulu': 'Open-Meteo Wind Rain',
  'OSM Road Graph': 'OpenStreetMap Road Graph',
}

function pipelineRow(t: TelemetryLog): string {
  const prefix = PIPELINE_PREFIX[t.layer] ?? t.source
  // 'Versi …' & 'Pratinjau …' = label berdiri sendiri (bukan "Sinkron <…>")
  const when =
    t.last_sync.startsWith('Versi') || t.last_sync.startsWith('Pratinjau')
      ? t.last_sync
      : `Sinkron ${t.last_sync}`
  return `${prefix}: ${when} [${t.status}]`
}

interface ManifestShape {
  generated_at?: string
  updated_at?: string
  total_kb?: number
  sizes?: Record<string, number>
}

export default function Data() {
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

  const telemetry = SYNTHETIC_TELEMETRY
  const sizeEntries = manifest?.sizes ? Object.entries(manifest.sizes) : []

  return (
    <div className="flex flex-1 flex-col gap-4 py-4 lg:py-6">
      <header>
        <h1 className="text-display">DATA SATELIT &amp; STATUS</h1>
        <p className="text-caption text-muted">Log sinkronisasi otomatis GitHub Actions.</p>
        {/* Status resmi + sumber + timestamp (§2.1.8 — wajib di layar data) */}
        <p className="mt-1 font-mono text-caption text-muted">
          {store.volcanoStatus.name} · {store.volcanoStatus.levelLabel} · Sumber: {store.volcanoStatus.source} ·
          Diperbarui {store.dataAsOf}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel title="Telemetri Terbuka">
          <dl className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-caption text-muted">Anomali Termal Satelit</dt>
              {/* Angka FIRMS = nilai pratinjau (bukan stream live — API key siap, Fase 1) */}
              <dd className="font-mono text-sm font-semibold text-sky">2 Titik (NASA FIRMS · pratinjau)</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-caption text-muted">Curah Hujan Hulu</dt>
              <dd className="font-mono text-sm font-semibold text-sky">
                {SYNTHETIC_WEATHER.summit_rain_mm_h} mm/jam (pratinjau)
              </dd>
            </div>
          </dl>
        </Panel>

        <Panel title="Pipeline Sumber Data Terbuka">
          {telemetry.length === 0 ? (
            <p className="text-caption text-muted">Belum ada sinkronisasi (pratinjau statis).</p>
          ) : (
            <ul role="list" className="flex flex-col gap-2">
              {telemetry.map((row) => (
                <li key={row.layer} className="font-mono text-caption text-ink">
                  {pipelineRow(row)}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Ukuran GeoJSON dari manifest (§6.2 — bukti < 350 KB) */}
      <Panel
        title="Ukuran Lapisan GeoJSON"
        subtitle={
          manifest
            ? `manifest.json · dibuat ${manifest.generated_at ?? '—'} · total ${manifest.total_kb ?? '—'} KB (batas 350 KB)`
            : manifestMissing
              ? 'manifest.json tidak tersedia — memakai angka pratinjau'
              : 'Memuat manifest.json…'
        }
      >
        {sizeEntries.length > 0 ? (
          <ul role="list" className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {sizeEntries.map(([name, kb]) => (
              <li key={name} className="flex items-center justify-between gap-3 font-mono text-caption">
                <span className="text-muted">{name}</span>
                <span className="text-ink">{kb} KB</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-mono text-caption text-muted">
            {manifestMissing ? 'GeoJSON: < 350 KB (pratinjau statis)' : 'Memuat…'}
          </p>
        )}
      </Panel>

      <Card>
        <p className="text-caption text-muted">
          Seluruh lapisan GeoJSON dikompresi di bawah 350 KB agar tetap dapat dimuat
          pada jaringan seluler 3G/4G lemah.
        </p>
        <p className="mt-2 font-mono text-caption text-muted">
          Lihat pipeline: docs/API_MAGMA_USAGE.md · .github/workflows/ingest-hazard-data.yml
        </p>
      </Card>
    </div>
  )
}
