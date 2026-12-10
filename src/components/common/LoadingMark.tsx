import { cn } from './cn'

/**
 * LoadingMark — indikator loading bermerek OSSYWAY (permintaan 10 Des).
 * Logo wordmark + bar progress yang berjalan, dengan 3 ukuran agar pas
 * untuk overlay halaman (lg), panel/chat (md), dan inline kecil (sm).
 * Murni CSS (animasi di theme.css `@keyframes ossyway-scan`) — tanpa GIF
 * agar tetap ringan dan offline-friendly.
 */
export interface LoadingMarkProps {
  /** Ukuran visual. `lg` = overlay penuh, `md` = panel, `sm` = inline. */
  size?: 'lg' | 'md' | 'sm'
  /** Teks spesifik proses yang ditunggu (mis. "Memuat peta…"). */
  label?: string
  className?: string
}

const SIZE: Record<string, { mark: string; text: string; bar: string; gap: string }> = {
  lg: { mark: 'text-3xl', text: 'text-body-sm', bar: 'h-1 w-56', gap: 'gap-3' },
  md: { mark: 'text-xl', text: 'text-caption', bar: 'h-0.5 w-40', gap: 'gap-2.5' },
  sm: { mark: 'text-sm', text: 'text-micro', bar: 'h-0.5 w-24', gap: 'gap-1.5' },
}

export default function LoadingMark({ size = 'md', label = 'Memuat…', className }: LoadingMarkProps) {
  const s = SIZE[size] ?? SIZE.md
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={cn('flex flex-col items-center justify-center', s.gap, className)}
    >
      <span className={cn('select-none font-display font-black tracking-tight text-ink', s.mark)}>
        OSSY<span className="text-signal">WAY</span>
        <span className="ml-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-hazard align-super" />
      </span>
      <span className={cn('font-mono text-muted', s.text)}>{label}</span>
      <span className={cn('relative overflow-hidden rounded-full bg-line', s.bar)} aria-hidden>
        <span className="ossyway-scan absolute inset-y-0 left-0 w-1/3 rounded-full bg-signal" />
      </span>
    </div>
  )
}
