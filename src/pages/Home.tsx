import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bot, TriangleAlert } from 'lucide-react'
import Panel from '../components/common/Panel'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import { cn } from '../components/common/cn'
import Attribution from '../components/layout/Attribution'
import HazardMap from '../components/map/HazardMap'
import LayerLegend from '../components/map/LayerLegend'
import FieldReportsLayer from '../components/map/FieldReportsLayer'
import { REPORT_TYPE_LABEL } from '../components/map/layers'
import { useHazardStore } from '../state/hazardStore'
import { krbLevelForPoint, type RouteOptionDetailed } from '../lib/routing'

/**
 * Layar 1 — `/` (Peta Koridor Utama / Live Hazard & Route Map), blueprint §3.1.
 * Seluruh konten dinamis dari `useHazardStore`: opsi titik kumpul = hasil
 * routing deterministik §5.3 (R1/R2), badge jarak dihitung live, legenda
 * mengontrol layer peta, mode tandai memblokir segmen → reroute.
 * Label & urutan elemen PERSIS mockup §3.1.
 */
function shelterNote(o: RouteOptionDetailed, capacity: number): string {
  // Urutan per §3.1: prioritas bahaya dulu, lalu kapasitas (mockup R2),
  // selebihnya "Bebas sungai lahar" (mockup R1). Rute fase-2 (jalur
  // non-konvensional, permintaan 10 Des) DITAMBAHKAN sebagai suffix agar
  // tetap terlihat walau sudah ada catatan bahaya lain.
  const base = o.crosses_river
    ? 'Melewati alur lahar — hindari'
    : o.inAshSector
      ? 'Terpapar abu saat ini'
      : capacity >= 500
        ? 'Kapasitas besar'
        : 'Bebas sungai lahar'
  return o.offRoad ? `${base} · jalur non-konvensional (medan curam)` : base
}

export default function Home() {
  const navigate = useNavigate()
  const store = useHazardStore()
  const markingActive = store.markingActive

  // Tab dalam kotak ringkasan (permintaan 10 Des): tinggi kotak = tinggi peta,
  // semua info tetap termuat tanpa scroll — pindah bagian lewat tab.
  const [tab, setTab] = useState<'lokasi' | 'kumpul' | 'sumber'>('lokasi')

  const zoneText = [
    store.userHits.includes('krb')
      ? `dalam KRB ${krbLevelForPoint(store.userLocation, store.hazardLayers) ?? ''}`.trim()
      : 'luar KRB',
    store.userHits.includes('abu') ? 'dalam sektor abu' : 'luar sektor abu',
    store.userHits.includes('lahar') ? 'dalam koridor lahar' : 'luar koridor lahar',
  ].join(' · ')

  // §3.1 daftar: 3 opsi teratas (mockup §3.1: R1 Balai 4,2/12 · R2 GOR 6,8/19
  // · R3 Lapangan 3,1/9 — ketiganya harus tampil).
  const topOptions = store.routeOptions.slice(0, 3)

  const reportMarkers = store.fieldReports.map((r) => ({
    id: r.id,
    type: REPORT_TYPE_LABEL[r.type] ?? r.type,
    coords: r.coords,
    reported_at: r.reported_at,
    status: r.status,
  }))

  function toggleMarking() {
    store.setMarkingActive(!markingActive)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* Kanvas peta — layer KRB/abu/lahar/rute/blokir/laporan (§3.1).
          absolute inset-0: h-full murni tidak resolve terhadap parent flex
          (height ikut content → 0/2px di mobile); inset-0 memaksa tinggi
          = tinggi wrapper flex. min-h max(320px,60vh): peta mobile cukup
          tinggi agar overlay legenda tidak menutupi separuh kanvas. */}
      <div className="relative min-h-[max(320px,60vh)] flex-1 lg:min-h-[320px]">
        <div className="absolute inset-0">
          <HazardMap className="h-full w-full" />
        </div>
        <div className="absolute bottom-3 right-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-col items-end gap-2">
          {/* Urutan §3.1: legenda dulu, baris laporan di bawahnya */}
          <LayerLegend active={store.activeLayers} onToggleLayer={store.toggleLayer} />
          <FieldReportsLayer reports={reportMarkers} />
        </div>
      </div>

      {/* Panel samping: desktop 400px SEJAJAR tinggi peta (stretch + tab di
          dalam kotak → tanpa scroll, permintaan 10 Des); mobile di bawah peta */}
      <aside className="flex w-full min-h-0 flex-col border-t border-line bg-obsidian p-4 lg:w-[400px] lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-t-0">
        <Panel
          title="RINGKASAN LOKASI ANDA"
          actions={
            <span className="rounded-full border border-signal/50 bg-signal/15 px-2.5 py-0.5 font-mono text-caption font-semibold text-sky">
              {store.distanceToSummitKm} km dari puncak
            </span>
          }
          className="min-h-0 flex-1"
        >
          {/* Tab bar — segmented control di dalam kotak */}
          <div
            role="tablist"
            aria-label="Bagian ringkasan lokasi"
            className="flex gap-1 rounded-card border border-line bg-obsidian p-1"
          >
            {(
              [
                ['lokasi', 'Lokasi'],
                ['kumpul', 'Titik Kumpul'],
                ['sumber', 'Sumber'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`ringkasan-tab-${id}`}
                aria-selected={tab === id}
                aria-controls={`ringkasan-panel-${id}`}
                onClick={() => setTab(id)}
                className={cn(
                  'flex-1 rounded-[7px] px-2 py-1.5 text-caption font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky',
                  tab === id
                    ? 'bg-signal text-white'
                    : 'text-muted hover:bg-surface hover:text-ink',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Tab 1 — Lokasi: status + aksi (default) */}
          <div
            role="tabpanel"
            id="ringkasan-panel-lokasi"
            aria-labelledby="ringkasan-tab-lokasi"
            hidden={tab !== 'lokasi'}
            className="flex flex-col gap-4"
          >
            {/* §3.1 — kotak status biru */}
            <div className="flex flex-col gap-1.5">
              <p
                role="status"
                className="rounded-card border border-signal/60 bg-signal/15 px-4 py-3 text-sm font-semibold text-sky"
              >
                Status: WASPADA LINTASAN
              </p>
              <p className="font-mono text-caption text-muted">
                Posisi Anda: {store.distanceToSummitKm} km dari puncak · {zoneText}
              </p>
            </div>

            {/* §3.1 — tombol aksi */}
            <div className="flex flex-col gap-2">
              <Button variant="emergency" iconLeft={Bot} onClick={() => navigate('/assistant')}>
                Tanya AI Asisten Lapangan
              </Button>
              <Button
                variant="danger"
                iconLeft={TriangleAlert}
                aria-pressed={markingActive}
                onClick={toggleMarking}
              >
                ! Tandai Jalan / Jembatan Tertutup
              </Button>
              <p className="text-caption text-muted">
                {markingActive
                  ? 'Mode tandai aktif — klik segmen jalan/jembatan di peta (klik lagi untuk melepas blokir).'
                  : 'Klik area peta untuk memindah titik Anda; rute dihitung ulang otomatis.'}
              </p>
            </div>
          </div>

          {/* Tab 2 — Titik Kumpul ( hasil routing §5.3 ) */}
          <div
            role="tabpanel"
            id="ringkasan-panel-kumpul"
            aria-labelledby="ringkasan-tab-kumpul"
            hidden={tab !== 'kumpul'}
            className="flex flex-col gap-3"
          >
            <section aria-label="Opsi titik kumpul terdekat" className="flex flex-col gap-3">
              <h3 className="text-caption font-semibold tracking-wide text-muted">
                OPSI TITIK KUMPUL TERDEKAT
              </h3>
              {topOptions.length === 0 ? (
                <p className="rounded-card border border-dashed border-line p-3 text-caption text-muted">
                  Semua jalur tertutup — tetap di tempat aman, pantau petugas setempat.
                </p>
              ) : (
                <ul role="list" className="flex flex-col gap-3">
                  {topOptions.map((option, i) => {
                    const shelter = store.shelters.find((s) => s.id === option.targetShelterId)
                    const selected = store.selectedShelterId === option.targetShelterId
                    return (
                      <Card
                        key={option.targetShelterId}
                        as="li"
                        className={selected ? 'border-signal/70' : undefined}
                      >
                        <button
                          type="button"
                          onClick={() => store.selectShelter(selected ? null : option.targetShelterId)}
                          className="flex flex-col gap-1 text-left"
                        >
                          <span className="flex items-baseline gap-2">
                            <span className="font-mono text-caption font-bold text-sky">{i + 1}.</span>
                            <span className="text-sm font-medium text-ink">
                              {option.targetName}{' '}
                              <span className="text-muted">
                                · {option.distance_km} km · {option.eta_min} mnt
                              </span>
                            </span>
                          </span>
                          <span className="text-caption text-muted">
                            {shelterNote(option, shelter?.capacity ?? 0)}
                            {option.detouredByBlock ? ' · dialihkan akibat blokir' : ''}
                          </span>
                        </button>
                      </Card>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* Tab 3 — Sumber & disclaimer */}
          <div
            role="tabpanel"
            id="ringkasan-panel-sumber"
            aria-labelledby="ringkasan-tab-sumber"
            hidden={tab !== 'sumber'}
            className="flex flex-col gap-3"
          >
            {/* Atribusi wajib §3.1 + disclaimer laporan §3.1 v1.1 */}
            <Attribution diperbarui={store.dataAsOf} />
            <p className="font-mono text-caption text-muted">
              Laporan warga = anekdot lapangan — bukan data resmi PVMBG.
            </p>
          </div>
        </Panel>
      </aside>
    </div>
  )
}
