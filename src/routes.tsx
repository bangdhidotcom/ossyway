import { Suspense, lazy } from 'react'
import type { RouteObject } from 'react-router-dom'
import { Navigate } from 'react-router-dom'
import AppShell from './components/layout/AppShell'
import LoadingMark from './components/common/LoadingMark'

/**
 * 4 rute OSSYWAY (§3 / §D10): `/`, `/assistant`, `/shelters`, `/data`.
 * BrowserRouter + `public/_redirects` (`/* /index.html 200`) agar deep-link
 * aman di Cloudflare Pages (§D5).
 *
 * Halaman di-lazy per rute (code-split) + fallback `LoadingMark` bermerek
 * (permintaan 10 Des): pindah halaman/tab selalu menampilkan indikator
 * spesifik "memuat halaman" — user tidak mengangg menunggu bundle.
 */
const Home = lazy(() => import('./pages/Home'))
const Assistant = lazy(() => import('./pages/Assistant'))
const Shelters = lazy(() => import('./pages/Shelters'))
const Data = lazy(() => import('./pages/Data'))

function PageLoading() {
  return (
    <div className="flex min-h-[60vh] flex-1 items-center justify-center">
      <LoadingMark size="md" label="Memuat halaman…" />
    </div>
  )
}

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<PageLoading />}>
            <Home />
          </Suspense>
        ),
      },
      {
        path: 'assistant',
        element: (
          <Suspense fallback={<PageLoading />}>
            <Assistant />
          </Suspense>
        ),
      },
      {
        path: 'shelters',
        element: (
          <Suspense fallback={<PageLoading />}>
            <Shelters />
          </Suspense>
        ),
      },
      {
        path: 'data',
        element: (
          <Suspense fallback={<PageLoading />}>
            <Data />
          </Suspense>
        ),
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]
