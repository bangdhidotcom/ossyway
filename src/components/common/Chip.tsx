import type { ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cn } from './cn'

/**
 * Chip — blueprint §4.3. Toggle dipakai Quick Chips (§3.2):
 * tone blue (terpilih standar), red (terpilih-peringatan), neutral.
 * Default mockup §hal2: `[✓] Ada Lansia / Anak / Difabel` (biru),
 * `[✓] Jembatan Kali Selatan Tertutup` (merah).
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
  blue: 'border-signal bg-signal/20 text-ink',
  red: 'border-critical/70 bg-critical/15 text-ink',
  neutral: 'border-line bg-surface text-ink',
}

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
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-caption font-medium transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-sky focus-visible:ring-offset-2 focus-visible:ring-offset-obsidian',
        'disabled:cursor-not-allowed disabled:opacity-50',
        selected ? selectedClasses[tone] : 'border-line bg-transparent text-muted hover:bg-surface hover:text-ink',
        className,
      )}
    >
      {selected && <Check aria-hidden size={12} className="shrink-0" />}
      {children}
    </button>
  )
}
