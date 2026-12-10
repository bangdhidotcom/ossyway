import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { routes } from './routes'
import { HazardStoreProvider } from './state/hazardStore'

/**
 * OSSYWAY root — SPA 100% serverless (Cloudflare Pages, §D5).
 * BrowserRouter + `public/_redirects` (`/* /index.html 200`) membuat
 * deep-link 4 layar (§3) aman tanpa 404.
 * `HazardStoreProvider` membungkus seluruh router: satu store bersama
 * `useHazardStore` (§3.1) untuk peta, asisten, direktori, dan telemetri.
 */
const router = createBrowserRouter(routes)

export default function App() {
  return (
    <HazardStoreProvider>
      <RouterProvider router={router} />
    </HazardStoreProvider>
  )
}
