# Pemanfaatan API MAGMA — OSSYWAY

> **Status: LIVE sejak 11 Desember 2026** — seluruh endpoint di bawah terpetakan dari
> dokumentasi resmi **"MAGMA - OPEN API v2 (Public)"** (Postman Documenter, PVMBG):
> <https://documenter.getpostman.com/view/8106830/2sBY4Mu1rW>
> Tautan dokumentasi diterima dari panitia bersama kredensial (lihat `.env`).

## Ringkasan Integrasi

OSSYWAY mengambil empat sumber data live, **semuanya server-side** (Cloudflare Worker
`ossyway-ai-proxy`); browser tidak pernah menyentuh API MAGMA maupun kunci apa pun:

| # | Data | Sumber | Endpoint Worker |
|---|------|--------|-----------------|
| 1 | Status aktivitas gunung (level I–IV) + laporan aktivitas harian (VAR) | MAGMA v2 | `GET /api/volcano/status`, `GET /api/volcano/summary` |
| 2 | Zona bahaya per koordinat (vulkanik, gerakan tanah, gempa, tsunami) | MAGMA Geohazard (tanpa token) | `GET /api/volcano/location?lat&lng` |
| 3 | Curah hujan & angin di **lokasi aktif** | Open-Meteo (tanpa kunci) | `GET /api/weather?lat&lng` |
| 4 | Jumlah titik panas (anomali termal) di sekitar lokasi aktif | NASA FIRMS VIIRS SNPP NRT | `GET /api/firms?lat&lng` |
| 5 | **Direktori gunung live** — seluruh gunung api + level (12 Des) | MAGMA v2 | `GET /api/volcano/directory` |
| 6 | Lokasi pengguna dari IP (web; APK memakai GPS) | Cloudflare `request.cf` | `GET /api/geoip` |

Yang **bukan** diambil dari API (tetap jujur ditampilkan sebagai peta statis):
poligon KRB & sebaran abu — dokumentasi MAGMA v2 tidak menyediakan poligon KRB
(endpoints `map-layer/layers` mengembalikan `layers: []`), jadi `GET /api/volcano/krb`
hanya menandai bahwa klien memakai `public/data/krb.geojson`.

## Alur Autentikasi (sesuai dokumentasi resmi)

```
1. Aplikasi butuh status gunung
       ↓
2. magmaClient.ts → GET WORKER_URL/api/volcano/status  (server-side only)
       ↓
3. Worker cek KV: magma:data:status (cache data 10 menit) → bila ada, selesai
       ↓
4. Worker cek KV: magma:token (bearer). Kosong →
   POST https://vsi.esdm.go.id/data/api/login/stakeholder
        ?app_id={UUID}&secret_key={JWT}        ← kredensial di QUERY param
   → { token, type: "Bearer", days_remaining, expired_at }
   → token disimpan di KV, TTL = expired_at − 10 menit (dibatasi maks 24 jam)
   Kegagalan → jeda 10 menit (magma:login:fail) agar kuota 10 gagal/jam tak habis
       ↓
5. GET {base}/api/v2/volcano/list  (Authorization: Bearer <token>)
   → cari gunung target (MAGMA_VOLCANO=Bromo: ga_code, ga_status, since)
   GET {base}/api/v2/volcano/var/BRO?page=1  → laporan terakhir (visual + seisme)
       ↓
6. Worker kembalikan { status, mode: 'live', data_as_of, source }
       ↓
7. magmaClient menyimpannya ke localStorage (TTL 60 menit)
```

### Aturan Rate-Limit & Cache

| Aturan | Nilai implementasi | Sumber aturan |
|--------|--------------------|---------------|
| Login sukses maks | 1×/jam per kredensial (token di-cache ≤24 jam → praktis ≤1×/hari) | dokumentasi resmi |
| Login gagal maks | 10×/jam — ditahan otomatis 10 menit setelah 1 gagal (`magma:login:fail`) | dokumentasi resmi (429 + `Retry-After`) |
| TTL token | s.d. `expired_at` − 10 menit, maks 24 jam | dokumentasi resmi |
| Cache data status di KV | 10 menit (`magma:data:status`) | aturan "cache wajib" |
| Cache lokasi/cuaca di KV | 10 menit per koordinat (dibulatkan 0.1°) | hemat kuota |
| Cache FIRMS di KV | 30 menit | FIRMS NRT ~3×/hari |
| Cache klien (localStorage) | 60 menit | §D2 |
| Polling | Tidak ada polling di kode; semua fetch on-demand | aturan ≥3 detik |

## Arsitektur

```
┌───────────────────────────────────────────────────────────────┐
│                    Browser (Frontend SPA)                      │
│  ┌─────────────────┐    ┌──────────────────┐                   │
│  │  magmaClient.ts │───▶│  Worker ai-proxy.ts │               │
│  └─────────────────┘    └────────┬─────────┘                   │
│                                  │                             │
└──────────────────────────────────┼─────────────────────────────┘
                                   │  Bearer token (KV) + cache
                                   ▼
        ┌──────────────────────────────────────────────┐
        │  vsi.esdm.go.id/data  (MAGMA OPEN API v2)    │
        │  + api.open-meteo.com + firms.modaps.nasa.gov│
        └──────────────────────────────────────────────┘
```

### Komponen Utama

#### `src/lib/magmaClient.ts`
- Memanggil **hanya Worker** (`WORKER_URL`), tidak pernah MAGMA langsung.
- Cache `localStorage` TTL 60 menit; gagal → cache stale → dataset sintetis (mode `mock`).
- Fase 1 (11 Des): `getWeather(lat,lng)`, `getHazardLocation(lat,lng)`, `getFirmsHotspots(lat,lng)`.
- 12 Des: `getGeoIp()` (lokasi web), `getVolcanoDirectory()` (direktori 69 gunung, cache 10 menit).

#### `workers/ai-proxy.ts`
- Satu-satunya pemegang secret (`MAGMA_APP_ID`, `MAGMA_SECRET_KEY`, `NASA_FIRMS_API_KEY`,
  kunci LLM) — semua via `wrangler secret put`, tidak pernah di repo.
- Token & cache di KV namespace `magma_cache`.
- Login gagal/429 → backoff; 401 → re-login maks 1×; semua error → mode `mock`
  (UI tidak pernah mati).

## Endpoint Registry (live per 11 Des 2026)

| Endpoint Worker | Upstream MAGMA / sumber | Auth | Catatan |
|-----------------|-------------------------|------|---------|
| `GET /api/volcano/status` | `GET /api/v2/volcano/list` + `GET /api/v2/volcano/var/:code` | Bearer | `ga_status` 1–4 → `level`; `since`/`tanggal` → `data_as_of`; VAR → `summary` |
| `GET /api/volcano/summary` | idem (cache sama) | Bearer | narasi VAR saja |
| `GET /api/volcano/krb` | — (tidak ada endpoint poligon KRB di dokumentasi) | — | menandai klien memakai `public/data/krb.geojson` |
| `GET /api/volcano/location` | `GET /api/public/geohazard/my-location?lat&lng` | tanpa token | point-in-polygon zona bahaya |
| `GET /api/volcano/directory` | `GET /api/v2/volcano/list` | Bearer | **direktori seluruh gunung** (12 Des): `ga_nama_gapi`, `ga_status` → `level`, `since` → `since`; cache KV 10 menit; tanpa kredensial → `mode:'mock'` + daftar kosong |
| `GET /api/weather?lat&lng` | `GET api.open-meteo.com/v1/forecast` | tanpa kunci | **mengikuti lokasi aktif** (default puncak Bromo −7.942, 112.95); cache KV per koordinat (dibulatkan 0.01°) |
| `GET /api/firms?lat&lng` | `GET firms.modaps.eosdis.nasa.gov/api/area/csv/...` | MAP_KEY (secret) | bbox ±1,25°/±1,5° dari lokasi aktif, 3 hari; cache KV per 0.1° |
| `GET /api/geoip` | `request.cf` (Cloudflare) | — | lokasi dari IP klien (lat/lng/kota) — **tanpa kredensial**; tanpa `cf` → `success:false` |
| `POST /api/ai/probe` | LLM (Gemini → Groq → deterministik) | — | umpan terarah /assistant |
| `POST /api/ai/answer` | LLM (Gemini → Groq → deterministik) | — | 4 poin panduan |
| `GET /` | — | — | self-info daftar endpoint |

Login: `POST /api/login/stakeholder?app_id&secret_key` (query param, tanpa body).

## Log Uji Live — 11 Desember 2026

| Waktu (WIB) | Uji | Hasil |
|-------------|-----|-------|
| ~07:34 | Login langsung (diagnosis) | HTTP 200 — `token`, `days_remaining: 2`, `expired_at: 2026-12-13 00:00:00` |
| 07:49 | `GET /api/volcano/status` (Worker) | `mode:"live"` — **Bromo · LEVEL II (WASPADA)** · laporan VAR 10 Des 2026 (visual + seisme) |
| ~07:52 | `GET /api/weather` | `mode:"live"` — 0.03 mm/jam, angin 2.2 km/jam (Open-Meteo) |
| ~07:52 | `GET /api/volcano/location?lat=-7.94&lng=112.95` | `success:true` — JAWA TIMUR/PASURUAN · zona **BROMO** · KRB Gempabumi Menengah · Gerak Tanah Menengah |
| ~07:57 | `GET /api/firms` | `mode:"live"` — 0 titik panas (3 hari, VIIRS SNPP NRT) |
| 12 Des | `GET /api/volcano/directory` | `mode:"live"` — **69 gunung api** (Merapi/Semeru L3 SIAGA, Bromo/Sinabung L2 WASPADA) |
| 12 Des | `GET /api/geoip` | `success:true` — Surabaya, East Java (IP klien) → lokasi aktif web |
| 12 Des | `GET /api/weather?lat=-7.25&lng=112.75` | `mode:"live"` — 0,23 mm/jam, angin 12,8 km/jam (mengikuti lokasi aktif) |

Catatan implementasi (temuan 11 Des, sudah diperbaiki):
- Cloudflare KV `expirationTtl` minimum **60 detik** — TTL lock login 10 detik dulu
  melempar `400` sehingga semua request jatuh ke mode mock.
- `wrangler kv key put/get` menulis ke penyimpanan **lokal** secara default — wajib
  `--remote` untuk menyentuh KV produksi.
- `vsi.esdm.go.id` sesekali membalas `520`/reset pada permintaan pertama dari egress
  Cloudflare — transien; retry berikutnya normal (backoff 60 detik menangani ini).

## Kepatuhan & Aturan

| Aturan | Bukti |
|--------|-------|
| API MAGMA hanya server-side | `src/lib/magmaClient.ts` hanya memanggil `WORKER_URL` |
| Hanya endpoint terdokumentasi (Bagian 5) | Registry di atas 100% dari Postman resmi; endpoint KRB tak-terdokumentasi dihapus 11 Des |
| Login ≤1×/jam, gagal ≤10×/jam | `loginMagma()` + KV `magma:token` (TTL ≤24 jam) + `magma:login:fail` (jeda 10 menit) |
| Cache wajib | KV 10/30 menit + localStorage 60 menit |
| Tidak ada polling <3 detik | Tidak ada `setInterval` fetch di kode |
| Secret tidak di repo | `wrangler secret put` (4 secret) + `.env` di-gitignore |
| Atribusi | `src/components/layout/Attribution.tsx` + banner live + docs ini |
| Disclaimer bukan kanal resmi PVMBG | Banner, guardrail AI, README |

## Contoh `.env`

```bash
# --- API MAGMA (Live) — kredensial dari panitia; token = query param login ---
MAGMA_APP_ID=
MAGMA_SECRET_KEY=

# --- LLM (enhancer opsional) ---
GEMINI_API_KEY=
GROQ_API_KEY=

# --- NASA FIRMS (MAP_KEY, dipakai Worker /api/firms) ---
NASA_FIRMS_API_KEY=

# --- Worker (Cloudflare) ---
WORKER_URL=https://ossyway-ai-proxy.jumpdotcom.workers.dev
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_ACCOUNT_ID=
```

### Cara menguji live

```powershell
# status live (memakai token KV; login otomatis bila kosong)
Invoke-WebRequest https://ossyway-ai-proxy.jumpdotcom.workers.dev/api/volcano/status
```

Bila kredensial kedaluwarsa, Worker otomatis jatuh ke `mode:'mock'` dan banner aplikasi
menampilkan **"Data Bahaya Cadangan"** (kopy jujur) — aplikasi tidak pernah gagal muat.

## Pipeline Data Pendukung

Pipeline GitHub Actions (`ingest-hazard-data.yml`) menyediakan data pendukung:

| Sumber | Tipe Data | Frekuensi |
|--------|-----------|-----------|
| NASA FIRMS | Anomali termal satelit | via Worker `/api/firms` (30 menit) |
| Open-Meteo | Cuaca (hujan, angin) | via Worker `/api/weather` (10 menit) |
| OpenStreetMap | Jaringan jalan | Overpass (mingguan / manual) |

- Data MAGMA tetap **sumber utama** untuk status gunung & zona bahaya.
- CI guard ukuran (`scripts/check-geojson-size.mjs`) tetap berjalan di `npm run build`.
- Pipeline boleh gagal tanpa menghentikan aplikasi (mode mock tetap berjalan).

## Referensi

- [MAGMA Indonesia (VSI ESDM)](https://vsi.esdm.go.id) — base URL API `https://vsi.esdm.go.id/data`
- [Dokumentasi API resmi — Postman "MAGMA - OPEN API v2 (Public)"](https://documenter.getpostman.com/view/8106830/2sBY4Mu1rW)
- [PVMBG — Pusat Vulkanologi & Materialografi Bencana Geologi](https://pvmbg.esdm.go.id)
- [Open-Meteo API](https://open-meteo.com/) · [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/)
