import { Download } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { cn } from './cn'

/**
 * DownloadApp — tombol unduh APK OSSYWAY (permintaan 12 Des 2026).
 * File di-serve same-origin dari `/apk/ossyway.apk` → klik = langsung unduh
 * (atribut `download`). Kalimat wajib: "Untuk pengalaman offline yang lebih
 * baik, gunakan aplikasi Android."
 *
 * Di dalam APK (platform native) komponen TIDAK dirender: pengguna sudah
 * memakai aplikasinya, dan file APK tidak ikut ter-bundle ke aset Android.
 */
export interface DownloadAppProps {
  /** true = hanya tombol (tanpa kalimat) — dipakai di header/ruang sempit. */
  compact?: boolean
  className?: string
}

export default function DownloadApp({ compact = false, className }: DownloadAppProps) {
  if (Capacitor.isNativePlatform()) return null
  return (
    <div
      className={cn(
        'rounded-card border border-signal/50 bg-signal/10 p-3',
        compact && 'p-0 border-0 bg-transparent',
        className,
      )}
    >
      {!compact && (
        <p className="text-caption text-muted">
          Untuk pengalaman offline yang lebih baik, gunakan aplikasi Android.
        </p>
      )}
      <a
        href="/apk/ossyway.apk"
        download="OSSYWAY.apk"
        className={cn(
          'inline-flex w-full items-center justify-center gap-2 rounded-card bg-signal px-4 py-2.5 text-sm font-medium text-white transition-colors',
          'hover:bg-signal/90 active:bg-signal/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky focus-visible:ring-offset-2 focus-visible:ring-offset-obsidian',
          compact && 'w-auto px-3 py-1.5 text-caption',
        )}
      >
        <Download size={compact ? 14 : 16} aria-hidden className="shrink-0" />
        Unduh Aplikasi Android {compact ? '' : '(APK · 5,07 MB)'}
      </a>
    </div>
  )
}
