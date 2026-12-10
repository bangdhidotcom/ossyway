import { NavLink } from 'react-router-dom'
import { cn } from '../common/cn'
import Logo from './Logo'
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
  const statusLabel = volcanoStatusLabel ?? store.volcanoStatus.levelLabel
  const rainMmPerH = summitRainMmPerH ?? store.weather.summit_rain_mm_h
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

        <nav aria-label="Navigasi utama" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto md:order-none md:mx-0 md:w-auto md:flex-1">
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

        {/* §3.1 — pill status kuning di kanan header */}
        <span
          role="status"
          className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-full bg-hazard px-3 py-1 font-mono text-caption font-bold text-obsidian"
        >
          <span aria-hidden>●</span>
          {statusLabel} · Hujan Hulu: {rainDisplay} mm/jam
        </span>
      </div>
    </header>
  )
}
