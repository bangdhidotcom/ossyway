/**
 * OSSYWAY — Tailwind config, blueprint §4.1 & §4.2.
 * Semua warna aksen = 10 token terlock `src/styles/theme.css` (mapping ke CSS var,
 * sehingga satu sumber kebenaran). Netral boleh slate (default Tailwind).
 */
import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // rgb(var(--x-rgb) / <alpha-value>) → modifier alpha (/15, /40, /90 …)
        // ikut ter-generate; hex asli tetap tersedia di theme.css untuk
        // keperluan inline style / MapLibre. (Perbaikan 10 Des: sebelumnya
        // var() polos membuat semua kelas /alpha tidak pernah muncul di CSS.)
        obsidian: 'rgb(var(--obsidian-base-rgb) / <alpha-value>)',
        surface: 'rgb(var(--obsidian-surface-rgb) / <alpha-value>)',
        line: 'rgb(var(--obsidian-border-rgb) / <alpha-value>)',
        signal: 'rgb(var(--signal-blue-rgb) / <alpha-value>)',
        sky: 'rgb(var(--sky-blue-rgb) / <alpha-value>)',
        hazard: 'rgb(var(--hazard-yellow-rgb) / <alpha-value>)',
        amber: 'rgb(var(--amber-alert-rgb) / <alpha-value>)',
        critical: 'rgb(var(--critical-red-rgb) / <alpha-value>)',
        ink: 'rgb(var(--text-primary-rgb) / <alpha-value>)',
        muted: 'rgb(var(--text-secondary-rgb) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', '"Cascadia Code"', '"JetBrains Mono"', 'Consolas', 'monospace'],
      },
      borderRadius: {
        card: '10px',
        panel: '14px',
      },
      boxShadow: {
        dark: '0 8px 24px rgba(0,0,0,0.45)',
      },
      width: {
        panel: '400px',
      },
      maxWidth: {
        // 96rem = 1536px: konten memanfaatkan lebar laptop (1366/1440 penuh
        // minus gutter), tetap ada sisi longgar di layar sangat lebar (≥1920)
        // agar tidak "mepet" (permintaan user 10 Des).
        page: '96rem',
      },
    },
  },
  plugins: [],
} satisfies Config
