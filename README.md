# OSSYWAY — Peta Evakuasi Vulkanik Multi-Ancaman

**OSSYWAY** adalah aplikasi web *open-source* dan 100% *serverless* untuk **evakuusi bencana vulkanik multi-ancaman**. Aplikasi ini menerjemahkan data teknis gunung api (status MAGMA/PVMBG, rantai ancaman multi-hazard, citra satelit, topografi, jaringan jalan) dan laporan kondisi nyata langsung dari pengguna menjadi keputusan rute evakuusi aman yang cepat, ringan, dan dapat dipahami warga awam — lewat peta interaktif + asisten AI berbasis konteks nyata.

## Unduh Aplikasi Android

> **Untuk pengalaman offline yang lebih baik, gunakan aplikasi Android.**

| Sumber | Tautan |
|--------|--------|
| **GitHub Release** — klik, langsung unduh | [**OSSYWAY.apk** (5,07 MB)](https://github.com/bangdhidotcom/ossyway/releases/latest/download/ossyway.apk) |
| **Web** — tombol "Unduh Aplikasi Android" di kanan atas & halaman Data | [ossyway.pages.dev](https://ossyway.pages.dev) |
| Berkas langsung di repo | [`public/apk/ossyway.apk`](public/apk/ossyway.apk) |

APK terbungkus **Capacitor 9** (peta, routing, dan Fallback Siaga jalan penuh
tanpa internet). Instal: buka file `.apk` → izinkan "sumber tidak dikenal".

## Berkas Dokumentasi (Pilih Akses)

> Untuk panitia/juri: kedua kolom berisi **isi yang sama** — pilih saja akses yang paling mudah.

| Berkas | GitHub Release (repo) | Google Drive |
|--------|----------------------|--------------|
| 🎥 **Video demo** (MP4, 1080p, ~3 menit) | [ossyway-demo.mp4](https://github.com/bangdhidotcom/ossyway/releases/latest/download/ossyway-demo.mp4) | [Folder Drive "ossyway"](https://drive.google.com/drive/folders/1qVWlTTI-lBcaYzBPvaiD5kzaWQy7NkPY?usp=sharing) ↳ |
| 📄 **Dokumentasi PDF** (19 halaman, warna) | [OSSYWAY-Dokumentasi.pdf](https://github.com/bangdhidotcom/ossyway/releases/latest/download/OSSYWAY-Dokumentasi.pdf) | ↳ folder yang sama |
| 📦 **APK Android** (5,07 MB) | [ossyway.apk](https://github.com/bangdhidotcom/ossyway/releases/latest/download/ossyway.apk) | ↳ folder yang sama |

- **GitHub Release** → klik tautan, langsung terunduh (tanpa login).
- **Google Drive** → satu folder berisi ketiga berkas di atas (unduh per file atau "Download semua").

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

### Multi-Gunung (12 Des 2026)
- **4 area graph OSM**: Bromo, Merapi, Semeru, Sinabung — masing-masing punya
  `road_graph_<area>.json` + `shelters_<area>.json` hasil pipeline Overpass yang sama
  (lazy-load, hanya diunduh saat area dipilih).
- **Deteksi otomatis**: lokasi aktif dalam radius area → jaringan jalan, titik kumpul,
  dan rute ikut berpindah (peta terbang ke puncak area).
- **Direktori gunung LIVE**: `GET /api/volcano/directory` menampilkan 69 gunung api
  beserta level dari MAGMA v2; yang punya graph bisa dipilih, sisanya ditandai jujur
  "pengembangan lanjutan".

### Lokasi Aktif (12 Des 2026)
- **APK**: GPS (`@capacitor/geolocation`, izin `ACCESS_FINE_LOCATION`).
- **Web**: IP via Worker `/api/geoip` (`request.cf`, tanpa kredensial).
- **Pin manual**: klik peta — zona bahaya, cuaca, FIRMS, dan rute langsung ikut lokasi.
- **Riwayat lokasi** (localStorage, 20 entri) untuk posko menavigasi pelapor terjebak;
  perbarui berkala tiap 5 menit untuk sumber IP/GPS.

### Peringatan Lokal (12 Des 2026)
- Notifikasi **tanpa kredensial push**: Web Notification API + `@capacitor/local-notifications`.
- Pemicu = deteksi perubahan data saat fetch: **level gunung NAIK** / **laporan VAR berubah**.
- Push penuh (FCM/Expo/VAPID) = klaim pengembangan lanjutan.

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

API MAGMA digunakan untuk mengambil status aktivitas gunung api, zona KRB, dan **direktori seluruh gunung** secara **server-side** melalui Cloudflare Worker. Integrasi meliputi:

- Endpoint `GET /api/volcano/status` — status aktivitas + level (I-IV)
- Endpoint `GET /api/volcano/summary` — laporan aktivitas harian (VAR)
- Endpoint `GET /api/volcano/krb` — zona KRB I-III (opsional)
- Endpoint `GET /api/volcano/location?lat&lng` — zona bahaya per koordinat (Geohazard)
- Endpoint `GET /api/volcano/directory` — **direktori 69 gunung api + level** (cache KV 10 menit)
- Endpoint `GET /api/geoip` — lokasi pengguna dari IP (web; APK memakai GPS)
- Endpoint `GET /api/weather?lat&lng` & `GET /api/firms?lat&lng` — cuaca & titik panas ikut lokasi aktif
- Alur autentikasi: App ID + Secret → login → bearer token (cache 55 menit; login ≤1×/jam sukses, ≤10×/jam gagal)

Untuk detail lengkap, lihat [docs/API_MAGMA_USAGE.md](docs/API_MAGMA_USAGE.md).

### Data Pendukung Terbuka
- **NASA FIRMS**: Anomali termal satelit (live 3 hari, VIIRS SNPP NRT — ikut lokasi aktif)
- **NASA EONET**: Kejadian alam & jejak abu/erupsi
- **Open-Meteo**: Data cuaca hulu & arah angin (live, ikut lokasi aktif)
- **OpenStreetMap**: Jaringan jalan & titik kumpul (4 area: Bromo, Merapi, Semeru, Sinabung)

**Atribusi wajib**: Sumber: MAGMA Indonesia, PVMBG — bukan kanal peringatan resmi PVMBG.

## Teknologi

Daftar lengkap dengan versi & lisensi (termasuk Capacitor/Android): **[docs/COMPONENTS.md](docs/COMPONENTS.md)**.

Inti tumpukan: React 18 · TypeScript 5.9 · Vite 7 · Tailwind CSS 3.4 · MapLibre GL 5 · Turf.js 7 · React Router 7 · Cloudflare Pages + Workers + KV · Capacitor 9 (APK) · Pipeline Python stdlib.

## Instalasi & Penggunaan

### Persyaratan
- Node.js ≥ 18
- npm ≥ 9

### Langkah Instalasi

```bash
# 1. Clone repository
git clone https://github.com/bangdhidotcom/ossyway.git
cd ossyway

# 2. Install dependencies
npm install

# 3. Salin file .env.example menjadi .env (opsional — semua field bisa dikosongkan)
cp .env.example .env

# 4. Jalankan development server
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
npm run build     # guard ukuran data + tsc + vite build → dist/
npm run preview   # preview hasil build secara lokal
```

Deploy produksi: **`git push` ke `main` → Cloudflare Pages membangun & menayangkan otomatis** (`https://ossyway.pages.dev`, HTTPS bawaan). Worker AI: `npm run worker:deploy`.

### Build APK Android

Aplikasi dibungkus **Capacitor 9** menjadi APK Android asli — seluruh SPA +
`road_graph.json` ikut terbundle, sehingga **peta, routing, dan Fallback Siaga
berjalan penuh tanpa internet** (hanya AI/MAGMA yang butuh jaringan).

```bash
npm run build          # hasilkan dist/
npx cap sync android   # salin dist/ ke aset Android
cd android
.\gradlew.bat assembleDebug     # → app/build/outputs/apk/debug/app-debug.apk
.\gradlew.bat assembleRelease   # → app/build/outputs/apk/release/app-release.apk (ditandatangani keystore lokal)
```

Syarat: JDK 17 + Android SDK (platform & build-tools). Keystore release
dihasilkan lokal dan **di-gitignore** (tak pernah masuk repo).

## Data: LIVE + Kopy Jujur (Fase LIVE, 10–11 Des 2026)

OSSYWAY memakai **satu mode dengan kopy jujur** (tanpa mode ganda):

| Data | Sumber | Status |
|------|--------|--------|
| Jaringan jalan (5.995 simpul · 6.751 edge · 1.672 km) | OpenStreetMap via Overpass API | **Riil** — di-fetch sekali saat boot, jalan offline |
| 6 titik kumpul (nama, koordinat, elevasi) | OpenStreetMap + Open-Meteo Elevation | **Riil** — sekolah & desa nyata kawasan Tengger |
| Status gunung + laporan aktivitas harian (VAR) | MAGMA Indonesia/PVMBG via Worker (server-side) | **Live** — cache KV 10 menit, login ≤1×/jam |
| Zona bahaya per koordinat (vulkanik, gempa, gerak tanah, tsunami) | MAGMA Geohazard via Worker | **Live** |
| Anomali termal FIRMS, curah hujan & angin hulu | NASA FIRMS VIIRS SNPP NRT + Open-Meteo via Worker | **Live** |
| KRB, koridor lahar, sektor abu | Peta statis `public/data/*.geojson` | Statis jujur — API MAGMA v2 tidak menyediakan poligon KRB |

Banner **"Status Langsung MAGMA"** (atau **"Data Bahaya Cadangan"** bila MAGMA tak terjangkau) di setiap layar menjelaskan status ini secara jujur; saat koneksi terputus, **Fallback Siaga** menampilkan panduan 4-poin otomatis. Aplikasi tetap 100% berfungsi tanpa kredensial (jatuh ke mode cadangan statis).

Dataset GeoJSON statis tetap dijaga **< 350 KB** (guard `npm run check:data`); `road_graph.json` (graph OSM ±1,7 MB) dipantau guard terpisah 2.560 KB, dan graph area tambahan (`road_graph_<area>.json`, lazy-load) guard 6.144 KB/file + 12.288 KB total.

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
│   │   ├── areas.ts         # Registry 4 area gunung (graph per area)
│   │   ├── location.ts      # Lokasi aktif: GPS/IP/pin + riwayat (localStorage)
│   │   ├── notify.ts        # Peringatan lokal (Notification API / Capacitor)
│   │   ├── contextBuilder.ts # Konstruksi konteks AI
│   │   ├── fallbackRules.ts  # Aturan 4-poin deterministik
│   │   ├── probe.ts          # Kontrak umpan AI (probe) + fallback lokal
│   │   └── syntheticDataset.ts # Dataset studi kasus mock
│   ├── components/
│   │   ├── layout/          # Header, Footer, AppShell, Logo, Attribution
│   │   ├── map/             # HazardMap, LayerLegend, FieldReportsLayer
│   │   ├── chat/            # ChatThread, ChatProbe, QuickChips, DecisionCard
│   │   └── common/          # Button, Card, Chip, Panel, DownloadApp, VolcanoDirectory
│   └── pages/               # Home, Assistant, Shelters, Data
├── public/
│   ├── apk/ossyway.apk      # APK Android (diunduh dari situs & GitHub Release)
│   └── data/                # GeoJSON statis + road_graph[_<area>].json (graph OSM)
├── workers/                 # Cloudflare Worker (ai-proxy.ts)
├── android/                 # Proyek Android (Capacitor) untuk APK
├── capacitor.config.ts      # Konfigurasi APK (appId, webDir=dist)
├── scripts/pipeline/        # Python: fetch OSM/shelter/POI + build graph
├── .github/workflows/       # GitHub Actions pipeline
└── docs/
    ├── API_MAGMA_USAGE.md   # Dokumentasi pemanfaatan API MAGMA
    └── COMPONENTS.md        # Daftar komponen, versi & lisensi
```

## Daftar Komponen & Lisensi

Seluruh dependensi (19 paket langsung, ±300 transitif) berlisensi
open-source (MIT / ISC / BSD-3-Clause / Apache-2.0) — daftar versi-lengkap:
**[docs/COMPONENTS.md](docs/COMPONENTS.md)**.

Pipeline Python (`scripts/pipeline/`) memakai **stdlib saja** (`urllib`,
`json`, `math`) — tanpa dependensi pihak ketiga.

## Tautan Repository

- **Kode**: https://github.com/bangdhidotcom/ossyway
- **Live**: https://ossyway.pages.dev
- **Worker AI**: https://ossyway-ai-proxy.jumpdotcom.workers.dev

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

---

## Deskripsi Singkat Aplikasi

**OSSYWAY — Corridor & Evacuation Way** adalah aplikasi web & Android *open-source* untuk **evakuasi bencana vulkanik multi-ancaman** (abu, lahar, gempa, segmen jalan terblokir). Aplikasi menerjemahkan data teknis gunung api — status MAGMA/PVMBG, peta bahaya KRB, anomali panas satelit NASA, cuaca, dan jaringan jalan OpenStreetMap — langsung menjadi **keputusan rute evakuasi aman** yang mudah dipahami warga awam. Dalam ±10 detik, pengguna memilih area (Bromo, Merapi, Semeru, Sinabung), aplikasi memetakan lokasi pada zona bahaya, menghitung rute A* di perangkat (tetap jalan tanpa internet), lalu menampilkan kartu keputusan 4 poin — **status lokasi, rute pilihan, penyesuaian, dan yang wajib dihindari** — plus asisten AI berbasis konteks data nyata. Dibangun *serverless* (Cloudflare Pages + Worker), tanpa akun, tanpa pelacakan, dan mematuhi aturan kompetisi MAGMA 2026 (Worker server-side, cache KV, pembatasan rate, atribusi sumber).