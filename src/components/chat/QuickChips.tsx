import { cn } from '../common/cn'
import Chip from '../common/Chip'

/**
 * QuickChips — blueprint §3.2: quick chips kondisi lapangan (default mockup:
 * dua chip tercentang). Label PERSIS §3.2; dibangun di atas primitive
 * `Chip` §4.3 (tone blue = dipilih standar, red = dipilih peringatan).
 * State penuh (`chipsSelected` + ringkasan rombongan) = Lane C.
 */
export interface QuickChipsProps {
  items: string[]
  selected: string[]
  onToggle: (item: string) => void
  /** Item yang tampil dengan tone peringatan (merah, §4.3). */
  warning?: string[]
  className?: string
}

export default function QuickChips({ items, selected, onToggle, warning = [], className }: QuickChipsProps) {
  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {items.map((item) => (
        <Chip
          key={item}
          selected={selected.includes(item)}
          tone={warning.includes(item) ? 'red' : 'blue'}
          onToggle={() => onToggle(item)}
        >
          {item}
        </Chip>
      ))}
    </div>
  )
}

export const DEFAULT_QUICK_CHIPS = [
  'Ada Lansia / Anak / Difabel',
  'Tanpa Kendaraan (Jalan Kaki)',
  'Jembatan Kali Selatan Tertutup',
  'Hujan Abu Tebal / Gelap',
] as const

/** Default mockup §hal2 (§3.2 langkah 3): dua chip tercentang — kontrak di `lib/probe.ts`. */
export { DEFAULT_SELECTED_CHIPS } from '../../lib/probe'

export const WARNING_CHIPS = ['Jembatan Kali Selatan Tertutup'] as const
