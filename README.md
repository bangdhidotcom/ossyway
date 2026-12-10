# OSSYWAY — Peta Evakuusi Vulkanik Multi-Ancaman

**OSSYWAY** adalah aplikasi web *open-source* dan 100% *serverless* untuk **evakuusi bencana vulkanik multi-ancaman**. Aplikasi ini menerjemahkan data teknis gunung api (status MAGMA/PVMBG, rantai ancaman multi-hazard, citra satelit, topografi, jaringan jalan) dan laporan kondisi nyata langsung dari pengguna menjadi keputusan rute evakuusi aman yang cepat, ringan, dan dapat dipahami warga awam — lewat peta interaktif + asisten AI berbasis konteks nyata.

## Masalah yang Diselesaikan

1. **Kesenjangan Data Teknis vs. Keputusan Cepat**: Peta KRB atau laporan aktivitas gunung api sulit diterjemahkan secara langsung oleh masyarakat awam menjadi rute perjalanan aman saat panik.
2. **Variabel Lapangan yang Tidak Terdeteksi Satelit**: Data penginderaan jauh tidak langsung mengetahui kondisi spesifik pengguna (jumlah anggota keluarga, lansia/difabel, ketersediaan kendaraan, atau jembatan yang baru saja putus/tertimbun abu).
3. **Keterbatasan Infrastruktur & Koneksi**: Aplikasi harus tetap dapat berjalan *online* secara gratis melalui infrastruktur *edge/serverless* serta ramah terhadap koneksi seluler yang lambat di wilayah terdampak bencana.

## Fitur Utama & Cara Kerja

| Layar | Deskripsi |
|-------|-----------|
| `/` | **Peta Koridor Utama**: Menampilkan lapisan multi-hazard (KRB I-III, sektor abu, koridor lahar, segmen blokir), rute aman, titik user, dan laporan warga. |
| `/assistant` | **AI Asisten Keputusan**: 4-poin deterministik (Status Lokasi, Rute Pilihan, Penyesuaian, Wajib Dihindari) + kartu "Panduan Terverifikasi". |
| `/shelters` | **Direktori Titik Aman**: Daftar titik kumpul terdekat dengan filter jarak, akses ambulans, status zona aman. |
| `/data` | **Transparansi Telemetri**: Log sinkronisasi data open (FIRMS, Open-Meteo, OSM) + ukuran GeoJSON. |

### Peta Koridor Multi-Hazard
- **KRB I-III**: Poligon konsentris radius 2/3/4 km dari puncak.
- **Sektor Abu**: Kerucut sebaran abu (barat laut, azimuth 275°–355°, radius 12 km).
- **Koridor Lahar**: Alur sungai berhulu kawah ke tenggara dengan buffer 0.3 km.
- **Segmen Terblokir**: Identitas terdeteksi dari laporan warga atau penandaan pengguna.
- **Routing Deterministik**: Reroute instan saat segmen diblokir; menggunakan algoritma A* berbasis Turf.js di browser (offline).

### AI Asisten 4-Poin + Fallback Offline
- **Deterministik-First**: 4 poin selalu dihasilkan `fallbackRules.ts` (anti-halusinasi).
- **LLM Enhancer Opsional**: Gemini/Groq hanya menulis ulang/menambah catatan, tidak mengubah fakta.
- **Fallback Mode**: Bila koneksi terputus atau kuota habis, panduan tetap tampil otomatis.

### Laporan Warga
- Pengguna melaporkan kondisi nyata melalui **Quick Chips** (`Jembatan Terendam`, `Jalan Longsor`, `Abu Tebal`, `Listrik & Sinyal Padam`, `Lainnya`) + teks bebas singkat (≤140 huruf).
- Laporan bersifat **anekdotal** dengan disclaimer; **TIDAK** menggantikan data resmi MAGMA/PVMBG.

## Pemanfaatan API MAGMA

API MAGMA digunakan untuk mengambil status aktivitas gunung api dan zona KRB secara **server-side** melalui Cloudflare Worker. Integrasi meliputi:

- Endpoint `GET /api/volcano/status` — status aktivitas + level (I-IV)
- Endpoint `GET /api/volcano/krb` — zona KRB I-III (opsional)
- Alur autentikasi: App ID + Secret → login → bearer token (cache 55 menit)

Untuk detail lengkap, lihat [docs/API_MAGMA_USAGE.md](docs/API_MAGMA_USAGE.md).

### Data Pendukung Terbuka
- **NASA FIRMS**: Anomali termal satelit (2 titik dalam studi kasus)
- **NASA EONET**: Kejadian alam & jejak abu/erupsi
- **Open-Meteo**: Data cuaca hulu & arah angin
- **OpenStreetMap**: Jaringan jalan & titik kumpul

**Atribusi wajib**: Sumber: MAGMA Indonesia, PVMBG — bukan kanal peringatan resmi PVMBG.

## Teknologi

| Komponen | Versi |
|----------|-------|
| React | 18.3.1 |
| TypeScript | 5.9.0 |
| Vite | 7.1.0 |
| Tailwind CSS | 3.4.17 |
| MapLibre GL | 5.0.0 |
| @turf/turf | 7.2.0 |
| lucide-react | 0.544.0 |
| React Router DOM | 7.9.0 |
| Cloudflare Pages (Hosting) | — |
| Cloudflare Workers (API Proxy) | — |
| GitHub Actions (Pipeline) | — |

## Instalasi & Penggunaan

### Persyaratan
- Node.js ≥ 18
- npm ≥ 9

### Langkah Instalasi

```bash
# 1. Clone repository (ganti dengan URL saat repo dibuat)
# git clone <tautan-repo>

# 2. Masuk ke direktori proyek
cd ossyway

# 3. Install dependencies
npm install

# 4. Salin file .env.example menjadi .env
cp .env.example .env
# Isi nilai di .env sesuai petunjuk (kosongkan untuk mode mock/studi kasus)

# 5. Jalankan development server
npm run dev
```

### Worker AI Proxy (opsional, untuk badge sumber AI live)

Tanpa Worker, asisten tetap jalan penuh (mode mock + panduan deterministik) — hanya
console browser menampilkan 2× `ERR_CONNECTION_REFUSED localhost:8787` karena
`VITE_WORKER_URL` menunjuk ke Worker yang belum dijalankan. Untuk menghilangkannya
dan menguji jalur AI penuh:

```bash
# Terminal terpisah (butuh wrangler, terpasang otomatis via npm install)
npm run worker:dev   # → http://localhost:8787

# Uji cepat
curl http://localhost:8787/api/volcano/status
```

Tanpa `GEMINI_API_KEY`/`GROQ_API_KEY` di env Worker, endpoint `/api/ai/answer`
mengembalikan `aiSource: "deterministik"` — UI identik dengan mode mock.

### Build untuk Produksi

```bash
# Build
npm run build

# Preview hasil build secara lokal
npm run preview
```

### Mode Mock/Studi Kasus (Tanpa Kredensial)
Aplikasi berfungsi 100% tanpa kredensial MAGMA atau LLM. Dataset sintetis ("Studi Kasus") siap pakai:
- Status gunung: Level III SIAGA
- Hujan hulu: 18.5 mm/jam
- Koordinat gunung: -7.942°S, 112.953°E
- Total data GeoJSON: < 350 KB

## Struktur Proyek

```
ossyway/
├── src/
│   ├── App.tsx              # Entry point (BrowserRouter)
│   ├── main.tsx             # Bootstrap React
│   ├── routes.tsx           # Konfigurasi 4 rute (/, /assistant, /shelters, /data)
│   ├── styles/
│   │   └── theme.css        # Token warna (10 hex) & tipografi
│   ├── lib/
│   │   ├── magmaClient.ts   # Klien API MAGMA (Server-side via Worker)
│   │   ├── routing.ts       # Mesin routing A* deterministik
│   │   ├── contextBuilder.ts # Konstruksi konteks AI
│   │   ├── fallbackRules.ts  # Aturan 4-poin deterministik
│   │   ├── probe.ts          # Kontrak umpan AI (probe) + fallback lokal
│   │   └── syntheticDataset.ts # Dataset studi kasus mock
│   ├── components/
│   │   ├── layout/          # Header, Footer, AppShell, Logo, Attribution
│   │   ├── map/             # HazardMap, LayerLegend, FieldReportsLayer
│   │   ├── chat/            # ChatThread, ChatProbe, QuickChips, DecisionCard
│   │   └── common/          # Button, Card, Chip, Panel
│   └── pages/               # Home, Assistant, Shelters, Data
├── public/
│   └── data/                # GeoJSON statis (volcano, KRB, lahar, abu, roads, shelters)
├── workers/                 # Cloudflare Worker (ai-proxy.ts)
├── scripts/pipeline/        # Python scripts untuk ingest data
├── .github/workflows/       # GitHub Actions pipeline
└── docs/
    └── API_MAGMA_USAGE.md   # Dokumentasi API MAGMA
```

## Daftar Komponen & Lisensi

### Dependencies (package.json)

| Nama Paket | Versi | Sumber | Lisensi |
|------------|-------|--------|---------|
| React | 18.3.1 | npm | MIT |
| React DOM | 18.3.1 | npm | MIT |
| React Router DOM | 7.9.0 | npm | MIT |
| Vite | 7.1.0 | npm | MIT |
| @vitejs/plugin-react | 5.0.0 | npm | MIT |
| TypeScript | 5.9.0 | npm | MIT |
| Tailwind CSS | 3.4.17 | npm | MIT |
| autoprefixer | 10.4.20 | npm | MIT |
| postcss | 8.5.0 | npm | MIT |
| @turf/turf | 7.2.0 | npm | MIT (lihat paket) |
| lucide-react | 0.544.0 | npm | MIT |
| maplibre-gl | 5.0.0 | npm | MIT (lihat paket) |
| @types/geojson | 7946.0.16 | npm | MIT |
| @types/react | 18.3.12 | npm | MIT |
| @types/react-dom | 18.3.12 | npm | MIT |

### Python Dependencies (scripts/pipeline/requirements.txt)

| Nama Paket | Versi | Sumber | Lisensi |
|------------|-------|--------|---------|
| requests | >=2.31,<3.0 | PyPI | Apache-2.0 |
| shapely | >=2.0 | PyPI | BSD-3-Clause |
| geopandas | >=0.14 | PyPI | BSD-3-Clause |

## Tautan Repository

[Tautan repo — diisi saat publik]

## Disclaimer

> **OSSYWAY bukan kanal peringatan resmi PVMBG**. Data resmi tersedia di [magma.esdm.go.id](https://magma.esdm.go.id). Semua data vulkanik ditampilkan untuk tujuan panduan evakuusi saja. Gunakanlah dengan mendengankan petunjuk petugas gempa/volcanology setempat.

## Catatan Penggunaan AI

Asisten AI OSSYWAY memakai **LLM gratis via Worker** dengan guardrail yang ketat:
- Keputusan inti (4-poin) **deterministik** berdasarkan aturan `fallbackRules.ts`.
- LLM hanya *menulis ulang/menambah catatan*, tidak mengubah fakta.
- Jika koneksi terputus atau kuota habis, sistem beralih ke mode *fallback* otomatis.
- Semua kredensial LLM hidup **di environment Cloudflare Worker**, tidak di client atau repository.

---

## Mengembangkan / Kontribusi

1. Fork repository
2. Buat branch feature (`git checkout -b feature/nama-fitur`)
3. Terapkan perubahan
4. Buat Pull Request

Mohon baca [BLUEPRINT_OSSYWAY.md](docs/BLUEPRINT_OSSYWAY.md) untuk pedoman pengembangan lebih lanjut.