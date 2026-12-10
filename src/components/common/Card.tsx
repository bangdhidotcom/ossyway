import type { ReactNode } from 'react'
import { cn } from './cn'

/**
 * Card + Badge — blueprint §4.3.
 * Card: surface + border + radius 10, props `title`, `badge`, `children`.
 * Badge: sub-komponen Card, format `[STATUS · X KM]`; tone:
 *  AMAN → Sky, PAPARAN_ABU → Amber, TERDAMPAK → Critical Red (§4.3).
 */

export type BadgeStatus = 'AMAN' | 'PAPARAN_ABU' | 'TERDAMPAK' | 'PENUH'

export interface BadgeProps {
  status: BadgeStatus
  detail?: string
  className?: string
}

const badgeTone: Record<BadgeStatus, string> = {
  AMAN: 'border-sky/60 bg-sky/10 text-sky',
  PAPARAN_ABU: 'border-amber/60 bg-amber/10 text-amber',
  TERDAMPAK: 'border-critical/60 bg-critical/10 text-critical',
  PENUH: 'border-line bg-surface text-muted',
}

export function CardBadge({ status, detail, className }: BadgeProps) {
  const label = detail ? `${status} · ${detail}` : status
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 font-mono font-semibold tracking-wide',
        badgeTone[status],
        className,
      )}
    >
      [{label}]
    </span>
  )
}

export interface CardProps {
  title?: string
  badge?: BadgeProps
  children: ReactNode
  className?: string
  /** `as` untuk render elemen selain div (mis. <li>) saat dipakai dalam daftar. */
  as?: 'div' | 'li'
}

export default function Card({ title, badge, children, className, as: Tag = 'div' }: CardProps) {
  return (
    <Tag className={cn('card flex flex-col gap-3 p-4', className)}>
      {(title || badge) && (
        <div className="flex items-start justify-between gap-3">
          {title && <h3 className="text-base font-semibold leading-6">{title}</h3>}
          {badge && <CardBadge status={badge.status} detail={badge.detail} />}
        </div>
      )}
      {children}
    </Tag>
  )
}
