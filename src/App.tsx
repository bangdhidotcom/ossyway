import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { routes } from './routes'
import { HazardStoreProvider } from './state/hazardStore'
import type { RoadGraph } from './lib/types'

/**
 * OSSYWAY root — SPA 100% serverless (Cloudflare Pages, §D5).
 * BrowserRouter + `public/_redirects` (`/* /index.html 200`) membuat
 * deep-link 4 layar (§3) aman tanpa 404.
 * `HazardStoreProvider` membungkus seluruh router: satu store bersama
 * `useHazardStore` (§3.1) untuk peta, asisten, direktori, dan telemetri.
 * `initialRoadGraph` = jaringan jalan nyata (OSM) hasil boot main.tsx.
 */
const router = createBrowserRouter(routes)

export default function App({ initialRoadGraph }: { initialRoadGraph: RoadGraph }) {
  return (
    <HazardStoreProvider initialRoadGraph={initialRoadGraph}>
      <RouterProvider router={router} />
    </HazardStoreProvider>
  )
}
