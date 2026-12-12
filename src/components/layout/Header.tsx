import { NavLink } from 'react-router-dom'
import { cn } from '../common/cn'
import Logo from './Logo'
import DownloadApp from '../common/DownloadApp'
import { useHazardStore } from '../../state/hazardStore'

/**
 * Header — blueprint §3.0 & §3.1:
 * garis atas kuning 2px (§4.4.6, di atas area logo, bukan dalam SVG)
 * + Logo kiri + "OSSYWAY" + pill status kanan.
 * Nilai pill diambil live dari `useHazardStore` (status MAGMA mock/live §5.6);
 * default props = angka mockup konsisten §6.3 (Level III SIAGA, hujan 18.5 mm/jam,
 * display rounding → "18 mm/jam").
 */
export interface HeaderProps {
  /** Label status volcano, mis. "LEVEL III (SIAGA)". Override dari store. */
  volcanoStatusLabel?: string
  /** Hujan hulu asli (mm/jam); display pakai truncation (§3.1: 18.5 → 18). */
  summitRainMmPerH?: number
}

const NAV = [
  { to: '/', label: 'Peta', end: true },
  { to: '/assistant', label: 'Asisten AI', end: false },
  { to: '/shelters', label: 'Titik Aman', end: false },
  { to: '/data', label: 'Data', end: false },
] as const

export default function Header({ volcanoStatusLabel, summitRainMmPerH }: HeaderProps = {}) {
  const store = useHazardStore()
  // Status pill ikut area aktif: Bromo = status VAR Worker; area lain = level
  // direktori live MAGMA (bila ada), selain itu label jujur.
  const areaDir =
    store.activeArea.id === 'bromo'
      ? undefined
      : store.directory.find(
          (d) =>
            d.name.toLowerCase().replace(/^gunung\s+/, '') ===
            store.activeArea.name.replace('Gunung ', '').toLowerCase(),
        )
  const statusLabel =
    volcanoStatusLabel ??
    (store.activeArea.id === 'bromo'
      ? store.volcanoStatus.levelLabel
      : areaDir?.levelLabel ?? 'BELUM TERPANTAU')
  // Hujan mengikuti lokasi aktif (live bila tersedia) — fallback ke sintetis.
  const rainMmPerH = summitRainMmPerH ?? store.liveWeather?.rain_mm_h ?? store.weather.summit_rain_mm_h
  const rainDisplay = Math.trunc(rainMmPerH)
  return (
    <header className="sticky top-0 z-50 border-b border-line bg-surface shadow-dark">
      {/* §4.4.6 — garis atas banner kuning 2px di atas area logo */}
      <div className="h-0.5 w-full bg-hazard" aria-hidden />
      <div className="mx-auto flex w-full max-w-page flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 lg:px-6">
        <div className="flex items-center gap-3">
          <Logo size={40} />
          <span className="text-lg font-bold tracking-wide text-ink">OSSYWAY</span>
        </div>

        {/* Tab di tengah (permintaan 12 Des: di HP rata kiri kurang enak
            dilihat). overflow-x-auto tetap jaring pengaman bila tab melebar
            di layar sangat sempit (<320px). */}
        <nav aria-label="Navigasi utama" className="order-3 -mx-1 flex w-full justify-center gap-1 overflow-x-auto md:order-none md:mx-0 md:w-auto md:flex-1">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'whitespace-nowrap rounded-card px-3 py-1.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-signal/20 text-sky'
                    : 'text-muted hover:bg-surface hover:text-ink',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Kanan: tombol unduh APK (≥sm — di mobile tersedia di panel Home &
            halaman Data) + pill status kuning §3.1 */}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <div className="hidden sm:block">
            <DownloadApp compact />
          </div>
          <span
            role="status"
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-hazard px-3 py-1 font-mono text-caption font-bold text-obsidian"
          >
            <span aria-hidden>●</span>
            {statusLabel} · Hujan Hulu: {rainDisplay} mm/jam
          </span>
        </div>
      </div>
    </header>
  )
}
