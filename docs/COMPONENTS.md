# Daftar Komponen & Lisensi — OSSYWAY

Seluruh tumpukan teknologi OSSYWAY adalah perangkat lunak **open-source**.
Daftar di bawah dihasilkan langsung dari `package.json` + `node_modules`
(`node -e` membaca field `license` tiap paket), 11 Des 2026.

## Dependensi langsung (production)

| Komponen | Versi | Lisensi |
|---|---|---|
| react | 18.3.1 | MIT |
| react-dom | 18.3.1 | MIT |
| react-router-dom | 7.18.7 | MIT |
| maplibre-gl | 5.24.1 | BSD-3-Clause |
| @turf/turf | 7.5.1 | MIT |
| lucide-react | 0.544.0 | ISC |
| @capacitor/core | 9.1.1 | MIT |
| @capacitor/android | 9.1.1 | MIT |
| @capacitor/geolocation | 9.0.0 | MIT |
| @capacitor/local-notifications | 9.0.0 | MIT |

## Dependensi pengembangan / build

| Komponen | Versi | Lisensi |
|---|---|---|
| typescript | 5.9.3 | Apache-2.0 |
| vite | 7.3.8 | MIT |
| @vitejs/plugin-react | 5.2.0 | MIT |
| tailwindcss | 3.4.19 | MIT |
| postcss | 8.5.34 | MIT |
| autoprefixer | 10.7.1 | MIT |
| wrangler | 4.172.1 | MIT OR Apache-2.0 |
| @capacitor/cli | 9.1.1 | MIT |
| @types/react | 18.3.32 | MIT |
| @types/react-dom | 18.3.7 | MIT |
| @types/geojson | 7946.0.16 | MIT |

> Dependensi transitif (±300 paket) terkunci di `package-lock.json` — seluruhnya
> berlisensi MIT/ISC/BSD/Apache-2.0/MPL (khas ekosistem npm; `npm audit` = 0 vuln).

## Layanan & data eksternal

| Sumber | Dipakai untuk | Lisensi / Ketentuan | Atribusi |
|---|---|---|---|
| MAGMA Indonesia (PVMBG) | Status aktivitas gunung & KRB (integrasi server-side) | API resmi hackathon — **bukan kanal peringatan resmi PVMBG** | Ditampilkan di tiap layar data |
| OpenStreetMap contributors | Jaringan jalan (Overpass API) + titik kumpul | **ODbL 1.0** | `© OpenStreetMap contributors` di peta & docs |
| Open-Meteo | Elevasi titik kumpul (Elevation API) + cuaca lokasi aktif (Forecast API) | CC BY 4.0 (terbuka, tanpa kunci) | Dicatat di pipeline & docs |
| NASA FIRMS | Anomali termal satelit (opsional) | Akses terbuka dengan API key gratis | Ditampilkan di halaman Data |
| MapLibre GL JS (basemap OSM) | Render peta | Tiles: `© OpenStreetMap contributors` | Attribution bawaan peta |

## Sistem build & deploy

| Komponen | Versi | Lisensi |
|---|---|---|
| Cloudflare Pages (hosting HTTPS) | — | Layanan komersial (tier gratis) |
| Cloudflare Workers (AI proxy) | — | Layanan komersial (tier gratis) |
| Cloudflare KV (cache token/data) | — | Layanan komersial (tier gratis) |
| Gradle / Android SDK (build APK) | wrapper 8.x / API 36 | Apache-2.0 / Android SDK License |

## Pipeline data (Python)

Script di `scripts/pipeline/` (Python 3 stdlib saja — `urllib`, `json`,
`math`) tanpa dependensi pihak ketiga; berjalan lokal maupun di GitHub Actions.
