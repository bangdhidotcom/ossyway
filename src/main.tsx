import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/theme.css'
import App from './App'
import { loadRoadGraph } from './lib/roadGraphLoader'

/**
 * Boot OSSYWAY (Fase LIVE 10 Des 2026): jaringan jalan nyata (OSM ±1,7 MB)
 * di-fetch SEBELUM React mount — konsumen (routing/peta/store) tetap menerima
 * `RoadGraph` non-null tanpa null-check. Selama menunggu, `index.html`
 * menampilkan splash statis di dalam #root (diganti saat React render).
 */
async function boot() {
  const root = document.getElementById('root')!
  let graph
  try {
    graph = await loadRoadGraph()
  } catch (err) {
    // Jaringan peta gagal dimuat = aplikasi tak bisa berfungsi — tampilkan
    // layar kegagalan bermerek (bukan layar kosong) lalu hentikan boot.
    root.innerHTML =
      '<div style="min-height:100dvh;display:flex;flex-direction:column;' +
      'align-items:center;justify-content:center;gap:12px;background:#0B0F17;' +
      'color:#94A3B8;font-family:Inter,system-ui,sans-serif;text-align:center;padding:24px">' +
      '<strong style="color:#F8FAFC;font-size:18px">OSSYWAY</strong>' +
      '<p style="max-width:420px;font-size:14px">Jaringan jalan gagal dimuat ' +
      `(${err instanceof Error ? err.message : 'tidak diketahui'}). ` +
      'Periksa koneksi lalu muat ulang halaman.</p></div>'
    console.error('[ossyway] boot gagal:', err)
    return
  }

  createRoot(root).render(
    <StrictMode>
      <App initialRoadGraph={graph} />
    </StrictMode>,
  )
}

void boot()
