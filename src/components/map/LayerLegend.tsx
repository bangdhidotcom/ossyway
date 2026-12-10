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
        // Desktop: wrap; layar sempit (≤639px): 1 baris + scroll horizontal
        // agar overlay tidak menutupi separuh kanvas peta.
        // Kontras tinggi (permintaan 10 Des): latar SOLID gelap + border biru
        // + teks utama terang — tetap terbaca di atas basemap OSM yang terang.
        'pointer-events-auto flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-card border border-signal/50 bg-surface px-3 py-2 font-mono text-caption font-medium text-ink shadow-dark max-sm:flex-nowrap max-sm:overflow-x-auto',
        className,
      )}
    >
      <span className="text-ink">Layer Aktif:</span>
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
          <span key={layer.id} className="inline-flex items-center gap-1.5">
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
