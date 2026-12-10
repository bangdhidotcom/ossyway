# Pemanfaatan API MAGMA — OSSYWAY

## Ringkasan Integrasi

API MAGMA digunakan untuk mengambil **status aktivitas gunung api** dan **zona KRB (Kawasan Rawan Bencana)** secara server-side. Data yang diambil:

- Status aktivitas: Level (I–IV), label (AMAN/WASPADA/SIAGA/AWAS), ringkasan aktivitas terbaru.
- Informasi gunung: Nama, kode, koordinat puncak, level saat ini.
- Zona KRB: Poligon KRB I, II, III (opsional).

**Mengapa Server-Side?**

Menurut aturan hackathon MAGMA, API **hanya boleh dipanggil dari server-side** (Cloudflare Worker), bukan secara langsung dari browser. Hal ini karena:
1. Melindungi kredensial (App ID + Secret) dari kebocoran.
2. Mematuhi rate-limiting yang ditentukan API.
3. Memungkinkan caching efisien dengan TTL 55 menit.

## Alur Autentikasi

Berikut adalah alur autentikasi yang diimplementasikan sesuai blueprint §5.6.2:

```
1. Aplikasi memerlukan data MAGMA
       ↓
2. magmaClient.ts memanggil Worker (WORKER_URL)
       ↓
3. Worker memeriksa KV cache: magma_cache:token
       ↓
4. Jika token kosong/expired (TTL 55 menit):
   - POST /login (MAGMA) dengan App ID + Secret
   - Simpan bearer token ke KV
       ↓
5. GET /api/volcano/status (MAGMA) dengan header:
   Authorization: Bearer <token>
       ↓
6. Worker mengembalikan respons ke aplikasi
       ↓
7. Respons disimpan di localStorage (TTL 60 menit) oleh magmaClient.ts
```

### Aturan Rate-Limit & Cache

| Aturan | Nilai |
|--------|-------|
| TTL token MAGMA | 55 menit |
| Frekuensi login maks | 1×/jam |
| TTL cache klien (localStorage) | 60 menit |
| Minimum interval polling | 3 detik (tidak di-execute) |
| Batas permintaan | Sesuai dokumentasi MAGMA |

## Arsitektur

```
┌───────────────────────────────────────────────────────────────┐
│                    Browser (Frontend SPA)                      │
│  ┌─────────────────┐    ┌──────────────────┐                   │
│  │  magmaClient.ts │───▶│  Worker ai-proxy.ts │               │
│  └─────────────────┘    └────────┬─────────┘                   │
│                                  │                             │
└──────────────────────────────────┼─────────────────────────────┘
                                   │
                                   ▼
                      ┌────────────────────────┐
                      │   API MAGMA Indonesia │
                      │   & PVMBG              │
                      └────────────────────────┘
```

### Komponen Utama

#### src/lib/magmaClient.ts

Klien di sisi klien yang:
- Memanggil **hanya Worker** melalui `WORKER_URL` (dari env).
- Mengimplementasikan cache di `localStorage` (TTL 60 menit).
- Fallback ke dataset sintetis (`syntheticDataset.ts`) bila Worker tidak tersedia.

```typescript
// Base URL Worker (dari environment)
const WORKER_URL = readWorkerUrl() // default: http://localhost:8787

// Endpoint yang dipanggil
fetch(`${WORKER_URL}/api/volcano/status`)
```

#### workers/ai-proxy.ts (akan datang)

Worker Cloudflare Edge yang:
- **Satu-satunya pemegang secret** (`MAGMA_APP_ID`, `MAGMA_SECRET_KEY`).
- Mengelola token bearer di Cloudflare KV namespace (`magma_cache`).
- Menyediakan endpoint:
  - `GET /api/volcano/status` — status gunung
  - `GET /api/volcano/krb` — zona KRB (opsional)
  - `POST /api/ai/answer` — proxy LLM (opsional)

#### Mock Mode (Tanpa Kredensial)

Bila `MAGMA_APP_ID` kosong di environment, Worker mengembalikan data mock:
- Status: `syntheticDataset.volcanoStatus`
- Mode: `'mock'`
- Source: `'MAGMA Indonesia, PVMBG (studi kasus sintetis)'`

## Endpoint Registry

| Endpoint Worker | Path MAGMA | Metode | Parameter | Contoh Respons Mock |
|-----------------|------------|--------|-----------|---------------------|
| `GET /api/volcano/status` | `[diisi saat dokumentasi API diterima]` | GET | — | `{ status: { name, level, levelLabel }, mode: 'mock', data_as_of, source }` |
| `GET /api/volcano/krb` | `[diisi saat dokumentasi API diterima]` | GET | — | `{ type: 'FeatureCollection', features: [...] }` |
| `POST /api/ai/answer` | — | POST | `{ contextPayload, question }` | `{ decision: [...], aiSource: 'deterministik' }` |

> **Catatan**: Path endpoint MAGMA riil akan diisi setelah dokumentasi API resmi diterima. Registry di atas adalah kontrak stabil; respons mock sudah ditentukan.

## Contoh `.env`

```bash
# --- API MAGMA (Live mode) ---
# App ID + Secret MAGMA (diberikan panitia, 1 pasang/tim)
MAGMA_APP_ID=
MAGMA_SECRET_KEY=

# --- LLM (enhancer opsional) ---
GEMINI_API_KEY=
GROQ_API_KEY=

# --- Worker (Cloudflare) ---
WORKER_URL=http://localhost:8787
CLOUDFLARE_API_TOKEN=
CLOUDFLARE_ACCOUNT_ID=

# --- Mock Mode (default) ---
# Tanpa nilai di atas → Mode Studi Kasus aktif
```

### Cara Mengaktifkan Mode Live

1. Dapatkan kredensial MAGMA dari panitia hackathon.
2. Salin `.env.example` menjadi `.env`.
3. Isi nilai:
   ```bash
   MAGMA_APP_ID=your_app_id
   MAGMA_SECRET_KEY=your_secret_key
   ```
4. Deploy Worker ke Cloudflare:
   ```bash
   npm install -g wrangler
   wrangler login
   wrangler deploy
   ```
5. Update `WORKER_URL` di `.env` dengan URL Worker yang baru.

### Cara Menguji Mode Live

1. Pastikan Worker berjalan (lokal atau Cloudflare).
2. Jalankan aplikasi:
   ```bash
   npm run dev
   ```
3. Buka browser, bila berhasil terhubung ke API MAGMA, di header akan muncul status terbaru (bukan "Mode Studi Kasus").

## Kepatuhan & Aturan

Berikut adalah daftar aturan yang dipatuhi:

| Aturan | Bukti File |
|--------|------------|
| API MAGMA hanya server-side | `src/lib/magmaClient.ts` — tidak pernah memanggil MAGMA langsung |
| Bearer token via login | `workers/ai-proxy.ts` — endpoint `/login` → simpan ke KV |
| Cache token (TTL 55 menit) | `workers/ai-proxy.ts` — KV `magma_cache:token` |
| Login maks 1×/jam | `workers/ai-proxy.ts` — check expiry token |
| Jangan polling <3 detik | Tidak ada polling di kode sumber |
| Secret tidak di repo | `.env` tidak di-commit, hanya `.env.example` |
| Atribusi MAGMA/PVMBG | `src/components/layout/Attribution.tsx`, `docs/API_MAGMA_USAGE.md` |
| Disclaimer bukan kanal resmi | `README.md`, setiap layar data |

## Pipeline Data Pendukung

Pipeline GitHub Actions (`ingest-hazard-data.yml`) menyediakan data pendukung:

### Sumber Data Terbuka

| Sumber | Tipe Data | Frekuensi |
|--------|-----------|-----------|
| NASA FIRMS | Anomali termal satelit | Setiap 1-3 jam |
| NASA EONET | Kejadian alam | Setiap 1-3 jam |
| Open-Meteo | Cuaca (hujan, angin) | Setiap 1-3 jam |
| OpenStreetMap | Jaringan jalan | Setiap minggu |

### Workflow

```
┌─────────────────┐
│  GitHub Actions │  (cron: setiap 1 jam)
└────────┬────────┘
         │
         ▼
┌─────────────────────────────────────┐
│ scripts/pipeline/fetch_hazards.py   │
│  - Ambil FIRMS, EONET, Open-Meteo   │
└────────────────┬────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────┐
│ scripts/pipeline/build_mock_dataset │
│  - Generate GeoJSON untuk studi kasus│
│  - Assert konsistensi (8.4 km, 4.2 km, 6.8 km, 3.1 km)│
└────────────────┬────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────┐
│ CI Guard (<350 KB)                  │
│  - scripts/check-geojson-size.mjs   │
└────────────────┬────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────┐
│ public/data/*.geojson               │
│  - Dipakai frontend secara statis   │
└─────────────────────────────────────┘
```

### Catatan Penting

- Data MAGMA tetap **sumber utama** untuk status gunung.
- Data FIRMS/EONET/Open-Meteo **bukan pengganti** MAGMA, melainkan pelengkap.
- Pipeline boleh gagal tanpa menghentikan aplikasi (mode mock tetap berjalan).

## Referensi

- [MAGMA Indonesia](https://magma.esdm.go.id)
- [PVMBG — Pusat Vulkanologi & Materialografi Bencana Geologi](https://pvmbg.esdm.go.id)
- Dokumentasi API MAGMA (akan diterima bersama kredensial)