import type { ReactNode } from 'react'
import { cn } from './cn'

/**
 * Panel — blueprint §4.3. Kontainer panel surface (radius 14, border, shadow gelap)
 * dengan `title`, `subtitle`, dan `actions` (kanan atas).
 */
export interface PanelProps {
  title?: string
  subtitle?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}

export default function Panel({ title, subtitle, actions, children, className }: PanelProps) {
  const hasHeader = Boolean(title || subtitle || actions)
  return (
    <section className={cn('panel flex flex-col gap-4 p-4', className)}>
      {hasHeader && (
        /* Mobile (<sm): judul + actions menumpuk VERTIKAL agar teks tidak
           terecupet/bergantung di badge kecil (permintaan 12 Des). Desktop
           (≥sm): kembali baris — judul kiri, actions kanan. */
        <div className="flex flex-col gap-2 border-b border-line pb-3 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            {title && <h2 className="text-base font-semibold leading-6">{title}</h2>}
            {subtitle && <p className="text-caption text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}
