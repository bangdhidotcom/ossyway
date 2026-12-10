import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cn } from './cn'

/**
 * Chip — blueprint §4.3. Toggle dipakai Quick Chips (§3.2):
 * tone blue (terpilih standar), red (terpilih-peringatan), neutral.
 * Default mockup §hal2: `[✓] Ada Lansia / Anak / Difabel` (biru),
 * `[✓] Jembatan Kali Selatan Tertutup` (merah).
 *
 * Kontras (permintaan 10 Des): sebelumnya border `#232E42` vs latar probe
 * ≈1,28:1 (nyaris tak terlihat) dan teks muted. Kini:
 *   - belum dipilih = permukaan naik (`bg-surface/80`) + hairline `ink/30`
 *     (≈2,7:1) + teks `ink/90` → kontrol terbaca sebagai tombol,
 *   - dipilih = isi aksen penuh (`bg-signal/40` / `bg-critical/30`) + border
 *     terang (sky/critical) + ikon centang senada + teks ink tebal →
 *     status ON jelas sekali lihat.
 */
export type ChipTone = 'blue' | 'red' | 'neutral'

export interface ChipProps {
  children: ReactNode
  selected?: boolean
  /** Tone dipakai saat `selected`; default blue. */
  tone?: ChipTone
  onToggle?: () => void
  disabled?: boolean
  className?: string
}

const selectedClasses: Record<ChipTone, string> = {
  blue: 'border-sky bg-signal/40 font-semibold text-ink',
  red: 'border-critical bg-critical/30 font-semibold text-ink',
  neutral: 'border-ink/70 bg-ink/15 font-semibold text-ink',
}

const checkClasses: Record<ChipTone, string> = {
  blue: 'text-sky',
  red: 'text-critical',
  neutral: 'text-ink',
}

const idleClass =
  'border-ink/30 bg-surface/80 text-ink/90 hover:border-sky/70 hover:bg-surface hover:text-ink'

export default function Chip({
  children,
  selected = false,
  tone = 'blue',
  onToggle,
  disabled,
  className,
}: ChipProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={selected}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-caption font-medium transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-sky focus-visible:ring-offset-2 focus-visible:ring-offset-obsidian',
        'disabled:cursor-not-allowed disabled:opacity-50',
        selected ? selectedClasses[tone] : idleClass,
        className,
      )}
    >
      {selected && (
        <Check aria-hidden size={12} className={cn('shrink-0', checkClasses[tone])} />
      )}
      {children}
    </button>
  )
}
