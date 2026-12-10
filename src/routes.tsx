import type { RouteObject } from 'react-router-dom'
import { Navigate } from 'react-router-dom'
import AppShell from './components/layout/AppShell'
import Home from './pages/Home'
import Assistant from './pages/Assistant'
import Shelters from './pages/Shelters'
import Data from './pages/Data'

/**
 * 4 rute OSSYWAY (§3 / §D10): `/`, `/assistant`, `/shelters`, `/data`.
 * BrowserRouter + `public/_redirects` (`/* /index.html 200`) agar deep-link
 * aman di Cloudflare Pages (§D5).
 */
export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Home /> },
      { path: 'assistant', element: <Assistant /> },
      { path: 'shelters', element: <Shelters /> },
      { path: 'data', element: <Data /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]
