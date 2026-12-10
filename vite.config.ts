import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // MapLibre + Turf memang besar; dinaikkan limit agar build bersih.
    // Chunk library sudah di-split (di atas) sehingga tak memblokir UI.
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      output: {
        // Arahkan library berat (peta + geo) ke chunk terpisah agar
        // chunk awal UI ringan; dimuat paralel, tak memblokir render pertama.
        manualChunks: {
          maplibre: ['maplibre-gl'],
          turf: ['@turf/turf'],
        },
      },
    },
  },
})
