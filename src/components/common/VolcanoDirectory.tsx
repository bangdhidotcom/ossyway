// ============================================================================
// OSSYWAY — src/components/common/VolcanoDirectory.tsx
// Direktori gunung LIVE (12 Des 2026 — tugas multi-gunung): daftar level
// seluruh gunung api dari Worker `/api/volcano/directory` (MAGMA v2
// `/api/volcano/list`, endpoint terdokumentasi). Gunung yang punya graph
// OSM di OSSYWAY bisa dipilih; sisanya ditandai "pengembangan lanjutan"
// (jujur — belum ada jaringan jalur evakuasi).
// ============================================================================
import { Mountain } from 'lucide-react'
import { AREAS } from '../../lib/areas'
import { useHazardStore } from '../../state/hazardStore'
import { cn } from './cn'

const LEVEL_BADGE: Record<number, string> = {
  1: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-400',
  2: 'border-sky/50 bg-sky/10 text-sky',
  3: 'border-amber-500/50 bg-amber-500/10 text-amber-400',
  4: 'border-red-500/50 bg-red-500/10 text-red-400',
}

/** Nama area (tanpa awalan "Gunung ") cocok dengan nama direktori? */
function areaIdForName(name: string): string | null {
  const clean = name.toLowerCase().replace(/^gunung\s+/, '').trim()
  const hit = AREAS.find((a) => a.name.replace('Gunung ', '').toLowerCase() === clean)
  return hit ? hit.id : null
}

interface Props {
  activeAreaId: string
  onPick: (areaId: string) => void
}

export default function VolcanoDirectory({ activeAreaId, onPick }: Props) {
  const { directory } = useHazardStore()
  const entries = directory.length > 0 ? directory : null
  const mode: 'live' | 'mock' = entries ? 'live' : 'mock'

  // Belum termuat / gagal → panel kecil jujur (bukan blok kosong).
  if (entries === null) {
    return (
      <div className="flex flex-col gap-1.5">
        <h3 className="flex items-center gap-1.5 text-caption font-semibold tracking-wide text-muted">
          <Mountain size={13} aria-hidden /> DIREKTORI GUNUNG
        </h3>
        <p className="rounded-card border border-line bg-obsidian px-3 py-2 text-caption text-muted">
          Direktori MAGMA belum terjangkau — daftar gunung lain = pengembangan lanjutan.
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-caption font-semibold tracking-wide text-muted">
          <Mountain size={13} aria-hidden /> DIREKTORI GUNUNG
        </h3>
        <span className="font-mono text-caption text-muted">
          {entries.length} terpantau · {mode === 'live' ? 'live MAGMA' : 'cadangan'}
        </span>
      </div>
      <ul
        role="list"
        className="flex max-h-44 flex-col gap-1.5 overflow-y-auto pr-0.5"
        aria-label="Daftar gunung api beserta level status"
      >
        {entries.map((e) => {
          const areaId = areaIdForName(e.name)
          const isArea = areaId !== null
          return (
            <li key={`${e.code || e.name}-${e.level}`}>
              <button
                type="button"
                disabled={!isArea}
                onClick={() => areaId && onPick(areaId)}
                aria-pressed={isArea ? areaId === activeAreaId : undefined}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-card border px-2.5 py-1.5 text-left transition-colors',
                  isArea
                    ? 'border-line bg-obsidian hover:border-sky/40'
                    : 'border-line/60 bg-obsidian/50 cursor-default',
                )}
              >
                <span
                  title={e.name}
                  className={cn(
                    'truncate text-caption',
                    isArea ? 'text-ink' : 'text-muted',
                  )}
                >
                  {e.name}
                </span>
                <span
                  className="flex shrink-0 items-center gap-1.5"
                  title={!isArea ? 'Belum ada jaringan jalur evakuasi — pengembangan lanjutan' : undefined}
                >
                  {!isArea && (
                    /* Label panjang hanya ≥sm; di mobile nama gunung
                       tidak boleh terdesak jadi 60px (badge tetap ada). */
                    <span className="hidden font-mono text-[10px] text-muted sm:inline">
                      pengembangan lanjutan
                    </span>
                  )}
                  <span
                    className={cn(
                      'rounded-full border px-1.5 py-px font-mono text-[10px] font-semibold',
                      LEVEL_BADGE[e.level] ?? LEVEL_BADGE[1],
                    )}
                    title={e.levelLabel}
                  >
                    L{e.level}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="font-mono text-caption text-muted">
        Sumber: MAGMA Indonesia, PVMBG · bukan kanal peringatan resmi PVMBG
      </p>
    </div>
  )
}
