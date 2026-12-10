import { Outlet, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import Header from './Header'
import StatusBar from './StatusBar'
import FallbackBanner from './FallbackBanner'
import Attribution from './Attribution'

/**
 * AppShell — blueprint §3.0. Layout responsif: Header di atas,
 * konten + panel samping di tengah (Outlet), StatusBar + atribusi bawah.
 * Mobile-first: konten 1 kolom; desktop: panel samping (keputusan per layar, §3).
 */
export default function AppShell() {
  const { pathname } = useLocation()

  useEffect(() => {
    // Scroll container = <main> (viewport tetap, AppShell h-dvh) — fallback
    // ke window bila main tidak ditemukan.
    document.querySelector('main')?.scrollTo(0, 0)
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    // h-dvh + overflow-hidden: viewport TETAP (header/bottom bar tidak ikut
    // scroll) → halaman Peta (Home) pas layar di segala ukuran (permintaan
    // 10 Des); konten yang lebih tinggi (mis. tabel Data) scroll di dalam main.
    <div className="flex h-dvh flex-col overflow-hidden bg-obsidian text-ink">
      <Header />
      <FallbackBanner />
      {/* px-4 lg:px-6: gutter horizontal seragam (konten tidak menempel ke
          tepi layar); Header/StatusBar memakai gutter yang sama → sejajar. */}
      <main className="mx-auto flex w-full max-w-page flex-1 flex-col overflow-y-auto px-4 lg:px-6">
        <Outlet />
      </main>
      <StatusBar />
      <Attribution />
    </div>
  )
}
