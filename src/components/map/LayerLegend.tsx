import { HAZARD_LAYERS, type MapLayerConfig } from './layers'
import { cn } from '../common/cn'

/**
 * LayerLegend — blueprint §3.0 & §3.1: legenda layer aktif di peta,
 * label PERSIS: `Layer Aktif: Koridor Lahar | Sektor Abu | Rute Aman | Titik Anda`.
 * Interaktif: menekan item menambah/menghilangkan layer dari peta (state
 * `activeLayers` di `useHazardStore`) — item non-aktif tetap terlihat
 * (redup) agar bisa diaktifkan kembali.
 */
export interface LayerLegendProps {
  /** ID layer aktif (default: semua §3.1 mockup). */
  active?: string[]
  /** Callback toggle layer — terhubung ke `activeLayers` store. */
  onToggleLayer?: (id: string) => void
  className?: string
}

export default function LayerLegend({ active, onToggleLayer, className }: LayerLegendProps) {
  const activeIds = active ?? HAZARD_LAYERS.map((l) => l.id)
  const items: MapLayerConfig[] = HAZARD_LAYERS

  return (
    <div
      className={cn(
        // Satu BARIS + scroll horizontal di SEMUA lebar (permintaan 12 Des:
        // overlay legenda jangan menutupi kanvas peta — sebelumnya wrap jadi
        // 7 baris / 137px). Kontras tinggi: latar SOLID gelap + border biru.
        'pointer-events-auto flex w-full max-w-[min(100%,32rem)] flex-nowrap items-center gap-x-2 gap-y-1 overflow-x-auto rounded-card border border-signal/50 bg-surface px-3 py-2 font-mono text-caption font-medium text-ink shadow-dark [scrollbar-width:thin]',
        className,
      )}
    >
      <span className="shrink-0 text-ink">Layer Aktif:</span>
      {items.map((layer, i) => {
        const isActive = activeIds.includes(layer.id)
        const content = (
          <>
            <span
              aria-hidden
              className="inline-block h-0.5 w-4"
              style={{ background: isActive ? layer.colorVar : 'var(--obsidian-border)' }}
            />
            {layer.label}
          </>
        )
        return (
          <span key={layer.id} className="inline-flex shrink-0 items-center gap-1.5">
            {i > 0 && <span aria-hidden> | </span>}
            {onToggleLayer ? (
              <button
                type="button"
                aria-pressed={isActive}
                onClick={() => onToggleLayer(layer.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 transition-opacity hover:text-sky',
                  isActive ? 'text-ink' : 'text-muted opacity-70',
                )}
              >
                {content}
              </button>
            ) : (
              <span className={cn('inline-flex items-center gap-1.5', isActive ? 'text-ink' : 'opacity-50')}>
                {content}
              </span>
            )}
          </span>
        )
      })}
    </div>
  )
}
