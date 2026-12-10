# OSSYWAY — Spesifikasi Teknis & Arsitektur Sistem

> **Tagline:** *Corridor & Evacuation Wayfinder for Volcanic Hazards*  
> **Visi:** Mengubah data aktivitas gunung api, citra satelit, topografi, dan kondisi lapangan menjadi keputusan rute evakuasi aman yang cepat, ringan, dan dapat dipahami orang awam melalui peta interaktif dan asisten AI berbasis konteks nyata.

---

## 1. Ringkasan Eksekutif & Tujuan Utama

**OSSYWAY** adalah aplikasi web *open-source* dan 100% *serverless* (tanpa biaya sewa VPS/server fisik) yang dirancang untuk membantu warga lereng gunung api, relawan lokal, dan pengguna jalan dalam situasi darurat vulkanik (erupsi, hujan abu, maupun ancaman banjir lahar dingin).

### Masalah yang Diselesaikan
1. **Kesenjangan Data Teknis vs. Keputusan Cepat:** Peta Kawasan Rawan Bencana (KRB) atau laporan aktivitas gunung api sulit diterjemahkan secara langsung oleh masyarakat awam menjadi rute perjalanan aman saat panik.
2. **Variabel Lapangan yang Tidak Terdeteksi Satelit:** Data penginderaan jauh tidak langsung mengetahui kondisi spesifik pengguna (jumlah anggota keluarga, lansia/difabel, ketersediaan kendaraan, atau jembatan yang baru saja putus/tertimbun abu).
3. **Keterbatasan Infrastruktur & Koneksi:** Aplikasi harus tetap dapat berjalan *online* secara gratis melalui infrastruktur *edge/serverless* serta ramah terhadap koneksi seluler yang lambat di wilayah terdampak bencana.

---

## 2. Arsitektur Data (Data Utama vs. Data Pendukung)

### A. Data Utama (Core Volcanic & Hazard Data)
Berfungsi sebagai pemicu status risiko dan pembentuk poligon koridor bahaya:
- **Status Aktivitas & Titik Kawah Gunung Api:** Sumber terbuka resmi (seperti feed/API terbuka **MAGMA Indonesia / PVMBG** atau **Smithsonian GVP** untuk metadata dasar).
- **Anomali Termal & Sebaran Abu Satelit:** **NASA FIRMS** (titik panas/termal) dan **NASA EONET** (kejadian alam & jejak abu/erupsi).
- **Zona Bahaya / KRB (Kawasan Rawan Bencana):** Lapisan poligon KRB I, II, dan III yang dikonversi ke format **GeoJSON** ringan.

### B. Data Pendukung Kritis (Contextual & Operational Data)
Berfungsi menghitung koridor fisik dan menentukan rute alternatif yang realistis:
- **Jaringan Jalan & Titik Kumpul (OpenStreetMap / Overpass API):** Akses jalan raya, jalan desa, jembatan, posko pengungsian, puskesmas, dan balai desa.
- **Aliran Sungai & Elevasi / DEM (OpenTopography / SRTM / Copernicus DEM):** Mengidentifikasi lembah sungai yang berhulu di puncak gunung sebagai koridor potensi aliran lahar hujan.
- **Data Cuaca & Arah Angin (Open-Meteo API / BMKG Terbuka):**
  - *Curah hujan di zona hulu:* Pemicu indikator kewaspadaan lahar dingin ketika hujan lebat turun di atas endapan material vulkanik.
  - *Arah & kecepatan angin:* Memproyeksikan sektor sebaran abu vulkanik secara dinamis.

---

## 3. Arsitektur Sistem 100% Gratis & Serverless

Seluruh sistem dirancang agar berjalan tanpa menyewa server 24 jam dengan memisahkan proses pengambilan/pengolahan data (*batch ingest*) dari permintaan pengguna (*user request*):

```text
[Sumber Data Terbuka: NASA FIRMS/EONET, Open-Meteo, OSM, GeoJSON KRB]
                                │
                 (Cron Terjadwal tiap 1-3 Jam)
                                ▼
               [GitHub Actions Data Pipeline]
             - Pembersihan & penyederhanaan geometri
             - Kalkulasi skor risiko koridor lahar & arah abu
                                │
             ┌──────────────────┴──────────────────┐
             ▼                                     ▼
[Cloudflare R2 / GitHub Raw CDN]      [Supabase (PostgreSQL + PostGIS)]
 (File GeoJSON / PMTiles Statis)        (Metadata titik kumpul & status terkini)
             │                                     │
             └──────────────────┬──────────────────┘
                                ▼
              [Frontend SPA: React + Vite + MapLibre GL]
                  (Di-host di Cloudflare Pages)
                                │
                    (Permintaan AI Chat Box)
                                ▼
              [Cloudflare Workers (Edge API Proxy)]
             - Menggabungkan lokasi & konteks peta user
             - Menghitung ulang rute jika ada jalan blokir
             - Meneruskan ke LLM Free Tier (Gemini / Groq)
```

### Rincian Stack Teknologi (Gratis & Open Source)
- **Frontend:** React + TypeScript + Vite + Tailwind CSS
- **Peta Interaktif:** MapLibre GL JS (mendukung vektor ringan & mode gelap kustom tanpa kunci API berbayar)
- **Routing Engine:** OSRM publik / graf jalan ringan berbasis Turf.js & `ngraph.path` untuk *rerouting* cepat saat segmen jalan diblokir
- **Database Spasial:** Supabase (Free Tier — PostgreSQL + PostGIS)
- **Backend / AI Proxy:** Cloudflare Workers (Free Tier)
- **Data Pipeline Otomatis:** GitHub Actions (`schedule: cron`) menggunakan Python (`geopandas`, `shapely`, `requests`)
- **Hosting Frontend:** Cloudflare Pages (Free Tier)

---

## 4. Fitur Inti & Spesifikasi AI Chat Box Lapangan

### A. Peta Koridor Risiko Dinamis
1. **Koridor Lahar Dingin:** Menyoroti alur sungai berhulu di kawah beserta radius penyangga (*buffer*) bantaran sungai ketika curah hujan hulu melewati ambang batas.
2. **Sektor Sebaran Abu:** Proyeksi kerucut/sektor arah angin dari puncak gunung berdasarkan data angin terbaru.
3. **Navigasi Titik Kumpul Terdekat:** Menghitung 2–3 opsi rute menuju titik aman terdekat yang tidak memotong zona bahaya aktif.

### B. Asisten Keputusan Darurat (AI Chat Box Interaktif)
AI dirancang **bukan sebagai chatbot bebas**, melainkan sebagai *Context-Grounded Decision Assistant* untuk mengurangi bias dan halusinasi:

1. **Injeksi Konteks Spasial Otomatis (JSON Payload):**
   Setiap pesan pengguna otomatis menyertakan data terstruktur di belakang layar:
   ```json
   {
     "volcano": { "name": "Gunung Studi Kasus", "status_level": 3, "updated_at": "2026-12-08T10:00:00Z" },
     "user_location": { "lat": -7.942, "lng": 112.953, "distance_to_summit_km": 8.4, "in_lahar_corridor": false },
     "weather": { "summit_rain_mm_h": 18.5, "wind_direction_deg": 245, "ash_sector_affected": false },
     "candidate_routes": [
       { "id": "R1", "target": "Balai Desa Aman A", "distance_km": 4.2, "eta_min": 12, "crosses_river": false },
       { "id": "R2", "target": "Posko Utama B", "distance_km": 6.8, "eta_min": 19, "crosses_river": true }
     ],
     "field_constraints": {
       "group_size": 5,
       "vulnerable_members": ["lansia"],
       "transport": "motor",
       "blocked_segments": ["Jembatan Kali X"]
     }
   }
   ```
2. **Input Cepat Kondisi Nyata (Quick Chips):**
   Tombol interaksi cepat di atas kotak chat untuk warga awam:
   - `Ada lansia / anak / difabel`
   - `Tanpa kendaraan (jalan kaki)`
   - `Jembatan / jalan tertutup`
   - `Hujan abu tebal / jarak pandang pendek`
3. **Aturan Guardrail & Anti-Halusinasi:**
   - AI **dilarang** mengarang nama jalan, jembatan, atau lokasi posko di luar daftar `candidate_routes` dan data terverifikasi.
   - Jika pengguna melaporkan hambatan jalan baru, sistem menjalankan *deterministic rerouting* terlebih dahulu sebelum AI menyusun panduan langkah demi langkah.
   - Format jawaban wajib ringkas dan terstruktur (maksimal 4 poin: *Status Lokasi*, *Rute Pilihan*, *Penyesuaian Kondisi Kelompok*, dan *Hal yang Harus Dihindari*).
4. **Offline / Low-Bandwidth Fallback:**
   Jika kuota LLM habis atau koneksi terputus, UI otomatis beralih ke kartu panduan deterministik berbasis aturan (*rule-based engine*) tanpa memerlukan respons AI.

---

## 5. Sistem Desain & Identitas Visual (Obsidian, Biru, Kuning)

Antarmuka menggunakan tema gelap kontras tinggi agar nyaman dibaca pada malam hari, saat hujan abu, maupun di layar perangkat seluler.

### Palet Warna Utama
| Token Warna | Kode Hex | Penggunaan dalam UI & Peta |
| :--- | :--- | :--- |
| **Obsidian Base** | `#0B0F17` | Latar belakang utama aplikasi & kanvas gelap |
| **Obsidian Surface** | `#131A26` | Panel kartu, container chat box, dan header |
| **Obsidian Border** | `#232E42` | Garis pemisah tipis antar elemen |
| **Signal Blue** | `#2563EB` | Elemen interaktif primer, badge data satelit, jalur evakuasi terverifikasi |
| **Sky Data Blue** | `#38BDF8` | Garis kontur topografi, indikator cuaca/angin, sorotan data spasial |
| **Hazard Yellow** | `#FACC15` | Tombol aksi darurat utama, penanda posisi pengguna, peringatan waspada |
| **Amber Alert** | `#F59E0B` | Zona koridor lahar & sektor paparan abu tingkat sedang |
| **Critical Red** | `#EF4444` | Zona bahaya tinggi / segmen jalan terblokir (aksen fungsional terbatas) |
| **Text Primary** | `#F8FAFC` | Teks utama kontras tinggi |
| **Text Secondary** | `#94A3B8` | Metadata, timestamp data, dan label sekunder |

### Identitas Logo (OSSYWAY)
- **Konsep:** *Ridge & Wayfinder Monogram* — Huruf **O** geometris berwarna **Signal Blue** dan **Sky Data Blue** yang membelah siluet puncak gunung dengan garis jalur melengkung keluar berwarna **Hazard Yellow** di atas latar **Obsidian Base**.

---

## 6. Struktur Direktori Proyek (Target Scaffold)

```text
ossyway/
├── .github/
│   └── workflows/
│       └── ingest-hazard-data.yml   # Cron job ambil & proses data spasial gratis
├── docs/
│   └── SPEC_OSSYWAY.md              # Dokumen spesifikasi ini
├── scripts/
│   └── pipeline/
│       ├── fetch_hazards.py         # Ambil data NASA FIRMS/EONET & cuaca Open-Meteo
│       └── build_corridors.py       # Generate GeoJSON koridor lahar & sektor abu
├── public/
│   └── data/                        # Fallback data GeoJSON lokal untuk studi kasus awal
├── src/
│   ├── components/
│   │   ├── map/                     # Komponen peta MapLibre GL & layer koridor
│   │   ├── chat/                    # AI Chat Box, Quick Chips, & kartu keputusan
│   │   └── layout/                  # Header, status bar timestamp, & fallback banner
│   ├── lib/
│   │   ├── routing.ts               # Logika perhitungan rute & blokir segmen jalan
│   │   ├── contextBuilder.ts        # Penyusun JSON konteks spasial untuk AI
│   │   └── fallbackRules.ts         # Panduan darurat deterministik tanpa AI
│   ├── styles/
│   │   └── theme.css                # Definisi token warna Obsidian, Biru, Kuning
│   ├── App.tsx
│   └── main.tsx
├── workers/
│   └── ai-proxy.ts                  # Cloudflare Worker untuk orkestrasi prompt AI
├── package.json
└── README.md
```

---

## 7. Roadmap Implementasi MVP (Bertahap)

1. **Fase 1 — Fondasi UI & Peta Koridor Statis:** Setup proyek React + Vite + Tailwind dengan tema warna Obsidian, Biru, dan Kuning; tampilkan peta MapLibre GL dengan 1 gunung api studi kasus, poligon KRB, alur sungai lahar, dan titik kumpul.
2. **Fase 2 — Mesin Routing & Blokir Hambatan:** Implementasi pemilihan titik lokasi pengguna, pencarian titik kumpul terdekat, dan fitur tandai jalan/jembatan tertutup.
3. **Fase 3 — AI Chat Box Berbasis Konteks:** Integrasi Cloudflare Worker + API LLM gratis dengan *system prompt* ketat dan *Quick Chips* kondisi lapangan.
4. **Fase 4 — Otomasi Data Terbuka:** Konfigurasi GitHub Actions terjadwal untuk memperbarui data cuaca/angin dan anomali satelit secara berkala tanpa server mandiri.