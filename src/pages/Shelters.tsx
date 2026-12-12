import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Card, { type BadgeStatus } from '../components/common/Card'
import Panel from '../components/common/Panel'
import Chip from '../components/common/Chip'
import Button from '../components/common/Button'
import { useHazardStore } from '../state/hazardStore'
import { compassDirection } from '../lib/routing'
import type { Shelter } from '../lib/types'

/**
 * Layar 3 — `/shelters` (Direktori Titik Aman), blueprint §3.3.
 * Data live dari `useHazardStore` (shelter dianotasi jarak/ETA oleh routing
 * §5.3); filter jarak / akses ambulans / status zona bekerja langsung.
 * Kartu & baris teks mengikuti mockup §3.3.
 */
type MaxJarak = 'semua' | '3' | '5' | '10'
type ZonaFilter = 'semua' | Shelter['status']

const JARAK_OPTIONS: { value: MaxJarak; label: string }[] = [
  { value: 'semua', label: 'Semua' },
  { value: '3', label: '≤ 3 km' },
  { value: '5', label: '≤ 5 km' },
  { value: '10', label: '≤ 10 km' },
]

const ZONA_OPTIONS: { value: ZonaFilter; label: string }[] = [
  { value: 'semua', label: 'Semua' },
  { value: 'AMAN', label: 'Aman' },
  { value: 'PAPARAN_ABU', label: 'Paparan Abu' },
]

/** Baris kartu §3.3 (mockup: kapasitas besar ditonjolkan, selain itu status zona). */
function shelterLines(shelter: Shelter, windDeg: number): string[] {
  if (shelter.status !== 'AMAN') {
    return [
      `Catatan: Terdampak arah angin ${compassDirection(windDeg)} saat ini`,
      'Dialihkan otomatis oleh mesin routing OSSYWAY',
    ]
  }
  const line1 =
    shelter.capacity >= 500
      ? `Elevasi: ${shelter.elevation_m} mdpl · Kapasitas ±${shelter.capacity} jiwa`
      : `Elevasi: ${shelter.elevation_m} mdpl · ${
          shelter.inLaharCorridor
            ? 'Dalam koridor lahar'
            : shelter.inAshSector
              ? 'Dalam sektor abu'
              : 'Luar KRB I-III'
        }`
  return [line1, `Fasilitas: ${shelter.facilities.join(', ')}`]
}

export default function Shelters() {
  const store = useHazardStore()
  const navigate = useNavigate()
  const [maxJarak, setMaxJarak] = useState<MaxJarak>('semua')
  const [ambulansOnly, setAmbulansOnly] = useState(false)
  const [zona, setZona] = useState<ZonaFilter>('semua')

  const filtered = store.shelters.filter((shelter) => {
    if (maxJarak !== 'semua' && (shelter.distanceFromUserKm ?? Number.POSITIVE_INFINITY) > Number(maxJarak)) {
      return false
    }
    if (ambulansOnly && !shelter.facilities.some((f) => /ambulans/i.test(f))) return false
    if (zona !== 'semua' && shelter.status !== zona) return false
    return true
  })

  function showOnMap(id: string) {
    const shelter = store.shelters.find((s) => s.id === id)
    store.selectShelter(id)
    // Garis fokus "posisi terbaru → titik kumpul" (permintaan 12 Des #7):
    // peta membungkus garis ini (fitBounds) lalu tombol Reset muncul.
    if (shelter) {
      store.setMapFocus({
        to: shelter.coords,
        label: `Posisi Anda → ${shelter.name}`,
        shelterId: shelter.id,
      })
    }
    navigate('/')
  }

  return (
    <div className="flex flex-1 flex-col gap-4 py-4 lg:py-6">
      <header>
        <h1 className="text-display">DIREKTORI TITIK AMAN</h1>
        <p className="text-caption text-muted">Filter jarak, akses ambulans, dan status zona aman.</p>
      </header>

      {/* Baris filter (§3.3 — interaktif) */}
      <Panel>
        <div className="flex flex-col gap-3 font-mono text-caption text-muted">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-ink">Maks Jarak:</span>
            {JARAK_OPTIONS.map((opt) => (
              <Chip key={opt.value} selected={maxJarak === opt.value} onToggle={() => setMaxJarak(opt.value)}>
                {opt.label}
              </Chip>
            ))}
            <span className="ml-3 text-ink">Akses Ambulans:</span>
            <Chip selected={ambulansOnly} onToggle={() => setAmbulansOnly((v) => !v)}>
              {ambulansOnly ? 'Wajib ada' : 'Semua'}
            </Chip>
            <span className="ml-3 text-ink">Status Zona:</span>
            {ZONA_OPTIONS.map((opt) => (
              <Chip key={opt.value} selected={zona === opt.value} onToggle={() => setZona(opt.value)}>
                {opt.label}
              </Chip>
            ))}
          </div>
        </div>
      </Panel>

      {filtered.length === 0 ? (
        <p className="rounded-card border border-dashed border-line p-6 text-center text-caption text-muted">
          Tidak ada titik aman dalam kriteria, longgarkan filter.
        </p>
      ) : (
        <ul role="list" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((shelter) => {
            const badge: { status: BadgeStatus; detail?: string } = {
              status: shelter.status as BadgeStatus,
              // Badge `[AMAN · X KM]` §3.3 — jarak rute live dari routing.
              detail: shelter.status === 'AMAN' && shelter.distanceFromUserKm != null
                ? `${shelter.distanceFromUserKm} KM`
                : undefined,
            }
            return (
              <Card key={shelter.id} as="li" title={shelter.name} badge={badge}>
                {shelterLines(shelter, store.liveWeather?.wind_direction_deg ?? store.weather.wind_direction_deg).map((line) => (
                  <p key={line} className="text-caption text-muted">
                    {line}
                  </p>
                ))}
                {/* mt-auto: blok ETA + tombol menempel di dasar kartu →
                    tombol sejajar lintas kartu walau tinggi konten berbeda
                    (permintaan user 10 Des). */}
                <div className="mt-auto flex flex-col gap-2 pt-1">
                  <span className="font-mono text-caption text-muted">
                    {shelter.etaMin != null ? `ETA ${shelter.etaMin} mnt dari posisi Anda` : '—'}
                  </span>
                  <Button variant="ghost" size="sm" onClick={() => showOnMap(shelter.id)}>
                    Tampilkan di peta
                  </Button>
                </div>
              </Card>
            )
          })}
        </ul>
      )}
    </div>
  )
}
