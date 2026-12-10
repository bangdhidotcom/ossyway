import type { ButtonHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from './cn'

/**
 * Button — blueprint §4.3.
 * variant: primary (Signal Blue) / emergency (Hazard Yellow, aksi darurat utama)
 *          / ghost (bingkai netral) / danger (outline critical red, aksen terbatas).
 * size: sm / md / lg. `iconLeft` = ikon Lucide opsional di kiri label.
 */
export type ButtonVariant = 'primary' | 'emergency' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  iconLeft?: LucideIcon
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-signal text-white hover:bg-signal/90 active:bg-signal/80 border border-transparent',
  emergency:
    'bg-hazard text-obsidian hover:bg-hazard/90 active:bg-hazard/80 font-semibold border border-transparent',
  ghost:
    'bg-transparent text-ink hover:bg-surface border border-line',
  danger:
    'bg-transparent text-critical hover:bg-critical/10 border border-critical',
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-caption gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-5 text-base gap-2',
}

const iconSize: Record<ButtonSize, number> = {
  sm: 14,
  md: 16,
  lg: 20,
}

export default function Button({
  variant = 'primary',
  size = 'md',
  iconLeft: Icon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex w-full items-center justify-center rounded-card font-medium transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-sky focus-visible:ring-offset-2 focus-visible:ring-offset-obsidian',
        'disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...rest}
    >
      {Icon && (
        <Icon
          data-slot="button-icon"
          aria-hidden
          size={iconSize[size]}
          className="shrink-0"
        />
      )}
      {children}
    </button>
  )
}
