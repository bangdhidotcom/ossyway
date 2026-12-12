import { useEffect, useState } from 'react'
import Panel from '../components/common/Panel'
import Card from '../components/common/Card'
import DownloadApp from '../components/common/DownloadApp'
import { useHazardStore } from '../state/hazardStore'
import { SYNTHETIC_TELEMETRY, SYNTHETIC_WEATHER } from '../lib/syntheticDataset'
import { getWeather, getFirmsHotspots, getHazardLocation } from '../lib/magmaClient'
import { sourceLabel } from '../lib/location'
import type { WeatherLive, FirmsLive, HazardLocationResponse } from '../lib/magmaClient'
import type { TelemetryLog } from '../lib/types'

/**
 * Layar 4 — `/data` (Transparansi Telemetri / Data Satelit & Status), blueprint §3.4.
 * Telemetri dari `TelemetryLog[]`, ukuran GeoJSON dari `public/data/manifest.json`,
 * status gunung dari store (mock/live §D1). Baris pipeline diformat agar PERSIS
 * mockup §3.4 sekaligus mencerminkan status [OK]/[STALE]/[ERROR] sebenarnya.
 * Fase 1 LIVE (11 Des 2026): curah hujan (Open-Meteo), titik panas (NASA FIRMS)
 * dan zona bahaya (MAGMA Geohazard) diambil lewat Worker — bila tak terjangkau,
 * baris jujur jatuh ke label pratinjau (bukan angka karangan).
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
  // 'Versi …', 'Pratinjau …' & 'Live …' = label berdiri sendiri (bukan "Sinkron <…>")
  const when =
    t.last_sync.startsWith('Versi') ||
    t.last_sync.startsWith('Pratinjau') ||
    t.last_sync.startsWith('Live')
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
  const [activeLng, activeLat] = store.userLocation
  const [manifest, setManifest] = useState<ManifestShape | null>(null)
  const [manifestMissing, setManifestMissing] = useState(false)
  const [weather, setWeather] = useState<WeatherLive | null>(null)
  const [firms, setFirms] = useState<FirmsLive | null>(null)
  const [hazardLoc, setHazardLoc] = useState<HazardLocationResponse | null>(null)
  const [locLoaded, setLocLoaded] = useState(false)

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

  // Data live: cuaca + titik panas FIRMS + zona bahaya di LOKASI AKTIF —
  // semuanya lewat Worker (server-side), ikut saat lokasi berubah.
  // Gagal → null (label jujur).
  useEffect(() => {
    let cancelled = false
    Promise.all([
      getWeather(activeLat, activeLng),
      getFirmsHotspots(activeLat, activeLng),
      getHazardLocation(activeLat, activeLng),
    ]).then(([w, f, h]) => {
      if (cancelled) return
      if (w) setWeather(w)
      if (f) setFirms(f)
      if (h) setHazardLoc(h)
      setLocLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [activeLat, activeLng])

  // Pipeline: baris FIRMS & hujan naik ke [OK] live bila data terbaru diterima.
  const telemetry = SYNTHETIC_TELEMETRY.map((t) => {
    if (t.layer === 'Anomali Termal Satelit' && firms) {
      return {
        ...t,
        last_sync: `Live ${firms.window_days} hari terakhir (VIIRS SNPP NRT)`,
        status: 'OK' as const,
      }
    }
    if (t.layer === 'Curah Hujan Hulu' && weather) {
      return {
        ...t,
        last_sync: `Live ${weather.observed_at.slice(11, 16)} WIB ${weather.observed_at.slice(0, 10)} (Open-Meteo)`,
        status: 'OK' as const,
      }
    }
    return t
  })
  const sizeEntries = manifest?.sizes ? Object.entries(manifest.sizes) : []

  const volcano = hazardLoc?.data?.volcano
  const quakeKelas = hazardLoc?.data?.earthquake?.kelas?.replace('Kawasan Rawan Bencana ', '')
  const gerak = hazardLoc?.data?.ground_movement?.unsur
  const wilayah = [hazardLoc?.data?.provinsi, hazardLoc?.data?.kab_kota].filter(Boolean).join('/')
  // Zona per lokasi aktif — tampilkan APA ADANYA yang tersedia (MAGMA
  // geohazard mengembalikan gunung + gerak tanah + gempa per koordinat).
  const zoneLabel = volcano
    ? `${volcano.namobj ?? '?'} · Gempa ${quakeKelas ?? '—'} · Gerak Tanah ${gerak ?? '—'}`
    : locLoaded
      ? wilayah
        ? `Di luar kawasan gunung berapi · ${wilayah} · Gempa ${quakeKelas ?? '—'} · Gerak Tanah ${gerak ?? '—'}`
        : 'Tidak tersedia'
      : 'Memuat…'

  return (
    <div className="flex flex-1 flex-col gap-4 py-4 lg:py-6">
      <header>
        <h1 className="text-display">DATA SATELIT &amp; STATUS</h1>
        <p className="text-caption text-muted">Log sinkronisasi otomatis GitHub Actions.</p>
        {/* Status resmi + sumber + timestamp (§2.1.8 — wajib di layar data) */}
        <p className="mt-1 font-mono text-caption text-muted">
          {store.activeArea.id === 'bromo'
            ? `${store.volcanoStatus.name} · ${store.volcanoStatus.levelLabel} · Sumber: ${store.volcanoStatus.source} · Diperbarui ${store.dataAsOf}`
            : (() => {
                const d = store.directory.find(
                  (x) =>
                    x.name.toLowerCase().replace(/^gunung\s+/, '') ===
                    store.activeArea.name.replace('Gunung ', '').toLowerCase(),
                )
                return d
                  ? `${d.name} · ${d.levelLabel}${d.since ? ` · sejak ${d.since}` : ''} · Sumber: MAGMA Indonesia, PVMBG`
                  : `${store.activeArea.name} · status belum terpantau OSSYWAY — pengembangan lanjutan`
              })()}
        </p>
        {/* Lokasi aktif yang menggerakkan seluruh data di halaman ini */}
        <p className="mt-1 font-mono text-caption text-sky">
          Lokasi aktif: {activeLat.toFixed(4)}, {activeLng.toFixed(4)} · sumber{' '}
          {sourceLabel(store.locationSource)}
          {store.locationLabel ? ` · ${store.locationLabel}` : ''}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel title="Telemetri Terbuka">
          <dl className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-caption text-muted">Anomali Termal Satelit</dt>
              {/* Live = hitungan FIRMS dari Worker; gagal = label pratinjau jujur */}
              <dd className="font-mono text-sm font-semibold text-sky">
                {firms
                  ? `${firms.hotspot_count} Titik (NASA FIRMS · live ${firms.window_days} hari)`
                  : '2 Titik (NASA FIRMS · pratinjau)'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-caption text-muted">Curah Hujan Hulu</dt>
              <dd className="font-mono text-sm font-semibold text-sky">
                {weather
                  ? `${weather.rain_mm_h} mm/jam · angin ${weather.wind_speed_kmh} km/jam (Open-Meteo · live)`
                  : `${SYNTHETIC_WEATHER.summit_rain_mm_h} mm/jam (pratinjau)`}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-caption text-muted">Zona Bahaya Lokasi</dt>
              <dd className="font-mono text-sm font-semibold text-sky">{zoneLabel}</dd>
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

      {/* Unduh aplikasi Android — permintaan 12 Des 2026 */}
      <DownloadApp />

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
