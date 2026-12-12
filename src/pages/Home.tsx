import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellOff, Bot, Crosshair, Globe, History, TriangleAlert } from 'lucide-react'
import Panel from '../components/common/Panel'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import DownloadApp from '../components/common/DownloadApp'
import VolcanoDirectory from '../components/common/VolcanoDirectory'
import { AREAS } from '../lib/areas'
import { cn } from '../components/common/cn'
import Attribution from '../components/layout/Attribution'
import HazardMap from '../components/map/HazardMap'
import LayerLegend from '../components/map/LayerLegend'
import FieldReportsLayer from '../components/map/FieldReportsLayer'
import { REPORT_TYPE_LABEL } from '../components/map/layers'
import { useHazardStore } from '../state/hazardStore'
import { sourceLabel } from '../lib/location'
import { ensurePermission, hasPermission, notifyHazard } from '../lib/notify'
import { krbLevelForPoint, type RouteOptionDetailed } from '../lib/routing'

/** Label "x mnt/jam/hari lalu" untuk riwayat lokasi. */
function timeAgo(ts: number): string {
  const m = Math.floor(Math.max(0, Date.now() - ts) / 60000)
  if (m < 1) return 'baru saja'
  if (m < 60) return `${m} mnt lalu`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} jam lalu`
  return `${Math.floor(h / 24)} hari lalu`
}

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

  // Peringatan lokal (tugas 4): status izin notifikasi di perangkat ini.
  const [alertOn, setAlertOn] = useState<boolean>(() => hasPermission())
  async function enableAlerts() {
    const ok = await ensurePermission()
    setAlertOn(ok)
    if (ok) {
      await notifyHazard(
        'Peringatan OSSYWAY aktif',
        'Anda akan diberi tahu saat status gunung naik level. Sumber: MAGMA Indonesia, PVMBG.',
      )
    }
  }

  // Status tampil per area aktif: Bromo = status VAR lengkap dari Worker;
  // area lain = level dari direktori live MAGMA (bila ada), selain itu jujur.
  const areaDir = store.directory.find(
    (d) =>
      d.name.toLowerCase().replace(/^gunung\s+/, '') ===
      store.activeArea.name.replace('Gunung ', '').toLowerCase(),
  )
  const statusLine =
    store.activeArea.id === 'bromo'
      ? 'Status: WASPADA LINTASAN'
      : areaDir
        ? `Status: ${areaDir.levelLabel}${areaDir.since ? ` · sejak ${areaDir.since}` : ''}`
        : `Status ${store.activeArea.name}: belum terpantau OSSYWAY — pengembangan lanjutan`

  const zoneText =
    store.activeArea.id === 'bromo'
      ? [
          store.userHits.includes('krb')
            ? `dalam KRB ${krbLevelForPoint(store.userLocation, store.hazardLayers) ?? ''}`.trim()
            : 'luar KRB',
          store.userHits.includes('abu') ? 'dalam sektor abu' : 'luar sektor abu',
          store.userHits.includes('lahar') ? 'dalam koridor lahar' : 'luar koridor lahar',
        ].join(' · ')
      : `zona bahaya kawasan ${store.activeArea.name} — pengembangan lanjutan (cek zona live di tab Data)`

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
    <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row">
      {/* Kanvas peta — layer KRB/abu/lahar/rute/blokir/laporan (§3.1).
          absolute inset-0: h-full murni tidak resolve terhadap parent flex
          (height ikut content → 0/2px di mobile); inset-0 memaksa tinggi
          = tinggi wrapper flex.
          MOBILE (permintaan 12 Des #1): tinggi peta DIBATASI ~44vh (min 240px)
          supaya panel ringkasan di bawahnya ikut terlihat dan halaman bisa
          di-scroll dari area konten — sebelumnya peta menempel ke header/footer
          sehingga geser justru menggeser kanvas peta.
          DESKTOP: peta mengisi tinggi tersedia (lg:min-h-[320px]). */}
      <div className="relative h-[44vh] min-h-[240px] lg:h-auto lg:min-h-[320px] lg:flex-1">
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
            <span className="inline-flex items-center rounded-full border border-signal/50 bg-signal/15 px-3 py-1 font-mono text-[13px] font-semibold leading-5 text-sky">
              {store.distanceToSummitKm} km dari puncak
            </span>
          }
          className="lg:min-h-0 lg:flex-1 lg:overflow-hidden"
        >
          {/* Tab bar — segmented control di dalam kotak */}
          <div
            role="tablist"
            aria-label="Bagian ringkasan lokasi"
            className="flex shrink-0 gap-1 rounded-card border border-line bg-obsidian p-1"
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
            className="flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:pr-0.5"
          >
            {/* Kontrol lokasi aktif (12 Des): sumber + GPS/IP + riwayat */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption font-semibold tracking-wide text-muted">
                  LOKASI AKTIF
                </span>
                <span className="rounded-full border border-sky/40 bg-sky/10 px-2.5 py-0.5 font-mono text-caption font-semibold text-sky">
                  {sourceLabel(store.locationSource)}
                  {store.locationLabel ? ` · ${store.locationLabel}` : ''}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="ghost" size="sm" iconLeft={Crosshair} onClick={() => void store.useGps(true)}>
                  GPS
                </Button>
                <Button variant="ghost" size="sm" iconLeft={Globe} onClick={() => void store.useIp(true)}>
                  IP
                </Button>
              </div>
              <p className="text-caption text-muted">
                Klik peta untuk menaruh <span className="text-ink">pin manual</span> — zona bahaya,
                cuaca, dan rute langsung ikut lokasi itu.
              </p>
            </div>

            {/* Peringatan lokal (tugas 4, tanpa kredensial): izin notifikasi */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption font-semibold tracking-wide text-muted">
                  PERINGATAN LOKAL
                </span>
                <button
                  type="button"
                  onClick={() => void enableAlerts()}
                  aria-pressed={alertOn}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-caption font-semibold transition-colors',
                    alertOn
                      ? 'border-sky/50 bg-sky/10 text-sky'
                      : 'border-line bg-obsidian text-muted hover:border-sky/40 hover:text-ink',
                  )}
                >
                  {alertOn ? <Bell size={13} aria-hidden /> : <BellOff size={13} aria-hidden />}
                  {alertOn ? 'AKTIF' : 'AKTIFKAN'}
                </button>
              </div>
              <p className="text-caption text-muted">
                Notifikasi saat status gunung <span className="text-ink">NAIK level</span> atau ada
                laporan baru — dikirim dari perangkat Anda (tanpa server push).
              </p>
            </div>

            {/* Pemilih area gunung (multi-jalur, 12 Des) + direktori live */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption font-semibold tracking-wide text-muted">
                  AREA JALUR EVAKUASI
                </span>
                {store.areaLoading && (
                  <span className="font-mono text-caption text-sky">memuat…</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {AREAS.map((a) => {
                  const active = a.id === store.activeArea.id
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => store.setArea(a.id)}
                      aria-pressed={active}
                      className={cn(
                        'flex items-center justify-between gap-1.5 rounded-card border px-2.5 py-1.5 text-left text-caption transition-colors',
                        active
                          ? 'border-sky/60 bg-sky/10 font-semibold text-sky'
                          : 'border-line bg-obsidian text-muted hover:border-sky/30 hover:text-ink',
                      )}
                    >
                      <span className="truncate">{a.name.replace('Gunung ', '')}</span>
                      <span className="shrink-0 font-mono text-[10px] opacity-70">
                        {a.province.split(' ')[0]}
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="text-caption text-muted">
                Jaringan jalan OSM + titik kumpul ikut berganti saat area berganti. Gunung lain =
                <span className="text-ink"> pengembangan lanjutan</span>.
              </p>
            </div>

            {/* Direktori gunung live (MAGMA v2 /api/volcano/list) */}
            <VolcanoDirectory activeAreaId={store.activeArea.id} onPick={store.setArea} />

            {/* Riwayat lokasi — untuk posko menavigasi pelapor terjebak */}
            {store.locationHistory.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-caption font-semibold tracking-wide text-muted">
                    <History size={13} aria-hidden /> RIWAYAT LOKASI
                  </h3>
                  <button
                    type="button"
                    onClick={store.clearLocationHistory}
                    className="text-caption text-muted underline-offset-2 hover:text-ink hover:underline"
                  >
                    Bersihkan
                  </button>
                </div>
                <ul role="list" className="flex flex-col gap-1.5">
                  {store.locationHistory.slice(0, 5).map((h) => (
                    <li key={h.at}>
                      <button
                        type="button"
                        onClick={() => store.setUserLocation(h.coords, h.source, h.label ?? undefined, true)}
                        className="flex w-full items-center justify-between gap-2 rounded-card border border-line bg-obsidian px-2.5 py-1.5 text-left transition-colors hover:border-sky/40"
                      >
                        <span className="truncate font-mono text-caption text-ink">
                          {h.coords[1].toFixed(4)}, {h.coords[0].toFixed(4)}
                        </span>
                        <span className="shrink-0 text-caption text-muted">
                          {sourceLabel(h.source)} · {timeAgo(h.at)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* §3.1 — kotak status biru */}
            <div className="flex flex-col gap-1.5">
              <p
                role="status"
                className="rounded-card border border-signal/60 bg-signal/15 px-4 py-3 text-sm font-semibold text-sky"
              >
                {statusLine}
              </p>
              <p className="font-mono text-caption text-muted">
                Posisi Anda: {store.distanceToSummitKm} km dari puncak · {zoneText}
              </p>
              {store.distanceToSummitKm > store.activeArea.radiusKm && (
                <p className="font-mono text-caption text-amber-400">
                  ⚠ Lokasi Anda di luar jaringan {store.activeArea.name} — rute dihitung dari titik
                  jaringan terdekat. Taruh pin di kawasan gunung untuk rute akurat.
                </p>
              )}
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

            {/* Unduh APK — tampil di mobile (header menyembunyikan tombol <sm) */}
            <DownloadApp />
          </div>

          {/* Tab 2 — Titik Kumpul ( hasil routing §5.3 ) */}
          <div
            role="tabpanel"
            id="ringkasan-panel-kumpul"
            aria-labelledby="ringkasan-tab-kumpul"
            hidden={tab !== 'kumpul'}
            className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:pr-0.5"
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
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain pr-0.5"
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
