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
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="flex min-h-dvh flex-col bg-obsidian text-ink">
      <Header />
      <FallbackBanner />
      {/* px-4 lg:px-6: gutter horizontal seragam (konten tidak menempel ke
          tepi layar); Header/StatusBar memakai gutter yang sama → sejajar. */}
      <main className="mx-auto flex w-full max-w-page flex-1 flex-col px-4 lg:px-6">
        <Outlet />
      </main>
      <StatusBar />
      <Attribution />
    </div>
  )
}
