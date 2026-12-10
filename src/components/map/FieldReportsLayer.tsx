import { useMemo } from 'react'
import type { LngLatLike } from 'maplibre-gl'

/**
 * FieldReportsLayer — stub fondasi, §3.0 & §D11 (isi marker interaktif: Lane A).
 * Layer "Laporan Warga": marker + tooltip `jenis · jam WIB · status verifikasi`.
 * Bentuk data mengikuti `FieldReport` §6.1 (id, type, coords, reported_at, status).
 * Baris "Laporan Warga: <n> (<status>)" hanya tampil bila ada laporan (§3.1 v1.1) —
 * tanpa laporan, komponen tidak merender apa pun (empty state §3.1).
 */
export type ReportStatus = 'unverified' | 'confirmed'

export interface ReportMarker {
  id: string
  type: string
  coords: [number, number]
  reported_at: string
  status: ReportStatus
}

export interface FieldReportsLayerProps {
  reports: ReportMarker[]
}

function formatWib(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const wib = new Date(d.getTime() + (7 * 60 + d.getTimezoneOffset()) * 60_000)
  const hh = String(wib.getHours()).padStart(2, '0')
  const mm = String(wib.getMinutes()).padStart(2, '0')
  return `${hh}:${mm} WIB`
}

export default function FieldReportsLayer({ reports }: FieldReportsLayerProps) {
  const rows = useMemo(
    () =>
      reports.map((r) => ({
        report: r,
        title: `${r.type} · ${formatWib(r.reported_at)} · ${
          r.status === 'confirmed' ? 'terkonfirmasi' : 'belum diverifikasi'
        }`,
      })),
    [reports],
  )

  // Empty state §3.1: tanpa laporan → tidak ada marker/baris.
  if (reports.length === 0) return null

  // §3.1 v1.1: baris "Laporan Warga" menempel DI BAWAH legenda (bukan panel
  // terpisah) — di mobile legend jadi 1 baris scroll agar keduanya tidak
  // menutupi peta.
  return (
    <div
      role="list"
      aria-label="Laporan Warga"
      // Kontras tinggi (permintaan 10 Des): latar SOLID + border amber terang
      // agar menonjol di atas basemap OSM yang terang.
      className="pointer-events-auto w-full max-w-[260px] overflow-hidden rounded-card border border-amber/60 bg-surface shadow-dark"
    >
      <p className="border-b border-line px-3 py-1.5 text-caption font-semibold text-hazard">
        Laporan Warga: {reports.length} ({rows[0]?.report.status === 'confirmed' ? 'terkonfirmasi' : 'belum diverifikasi'})
      </p>
      <ul role="list" className="max-h-40 overflow-y-auto">
        {rows.map(({ report, title }) => (
          <li key={report.id} role="listitem" className="px-3 py-1.5 text-caption text-ink">
            {title}
          </li>
        ))}
      </ul>
    </div>
  )
}

// Tipe kanvas untuk integrasi Lane A (marker MapLibre).
export type ReportLngLat = LngLatLike
