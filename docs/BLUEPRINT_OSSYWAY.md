# BLUEPRINT EKSEKUSI OSSYWAY
> **Multi-Hazard Volcanic Evacuation Wayfinder** — aplikasi evakuasi bencana vulkanik multi-ancaman
> Dokumen acuan tunggal tim implementasi — MAGMA API Hackathon 2026 (Geological Disaster Resilience)
> Versi: v1.2 · Bahasa: Indonesia
> Riwayat revisi: v1.1 — model ancaman multi-hazard + laporan lapangan pengguna (permintaan pemilik, 9 Des 2026) · + §8.4 checklist kredensial & akses otomasi · **v1.2 — 5 permintaan 12 Des 2026**: (1) multi-gunung (4 area graph OSM: Bromo/Merapi/Semeru/Sinabung + direktori live `/api/volcano/directory`), (2) UI mobile 375–412px, (3) lokasi aktif (GPS/IP/pin + riwayat, semua data ikut lokasi), (4) notifikasi lokal tanpa kredensial (level naik / VAR berubah), (5) unduh APK same-origin + GitHub Release. Area ≠ Bromo: poligon KRB sintetis disembunyikan (jujur), status dari direktori live.
> Tanggal acuan: 10–13 Des 2026 (masa dev) · Submit sebelum 14 Des 2026

---

## 0. Cara baca dokumen ini

- **§1–§2** = keputusan produk & batasan scope (baca dulu sebelum coding).
- **§3** = kontrak per layar (coder ikuti persis, jangan improvisasi label).
- **§4** = design system (token/logo, wajib pakai, jangan bikin warna baru).
- **§5–§6** = arsitektur & skema data (kontrak modul + types).
- **§7** = strategi AI (prompt siap pakai + fallback deterministik).
- **§8** = rencana 4 hari + checklist submit.
- **§9** = pengujian & keamanan.
- **§10** = risiko & mitigasi (wajib baca tiap hari sebelum kerja).

Prinsip dokumen: **setiap baris di sini adalah keputusan, bukan saran.** Jika ada konflik dengan PDF asli, dokumen ini yang menang karena sudah memverifikasi konteks deadline & aturan MAGMA. Jika ada yang tidak bisa dikerjakan, catat di `docs/OSSYWAY_OPEN_QUESTIONS.md` dan lanjut dengan pilihan yang sudah direkam di §1.

---

## 1. Visi & Prinsip Produk

OSSYWAY adalah aplikasi web **open-source & 100% serverless** untuk **evakuasi bencana vulkanik multi-ancaman**, yang menerjemahkan (a) data teknis gunung api — status MAGMA/PVMBG, rantai ancaman multi-hazard (erupsi/aktivitas kawah → sebaran abu → awan panas/guguran → aliran lava → endapan hulu + hujan hulu → lahar/banjir bandang → dampak domino: blokir jalan/jembatan, visibilitas/asap, kebakaran), zona KRB, citra satelit, cuaca, topografi, jaringan jalan — dan (b) **laporan kondisi nyata langsung dari pengguna (field feedback)** menjadi **keputusan rute evakuasi aman** yang cepat, ringan, dan bisa dipahami warga awam — lewat peta interaktif + asisten AI berbasis konteks nyata. Inti nilai: **menutup kesenjangan antara "data geospasial mentah" dan "tindakan keselamatan yang bisa dieksekusi orang panik dengan koneksi lemah."** *(v1.1: model ancaman bukan lagi "koridor lahar dingin" tunggal, melainkan set layer ancaman berjenjang multi-hazard — §D12/§1.2; konteks AI & peta kini sumbernya setara: data resmi/web + laporan lapangan warga — §D11/§1.3.)*

### 1.1 Keputusan Desain Terkunci (Design Decisions)

Setiap keputusan di bawah **sudah final**. Jangan buka ulang tanpa alasan baru yang tercatat.

| # | Keputusan | Pilihan | Alasan / Dipaksa oleh apa | Penolakan (alternatif) |
|---|-----------|---------|---------------------------|------------------------|
| D1 | **Mode default = MOCK / Studi Kasus** | Aplikasi **100% berfungsi tanpa kredensial MAGMA**, data sintetis konsisten mockup. Kredensial nyata = tinggal isi `.env`. | Kredensial MAGMA **belum ada** saat 10 Des. Harus bisa demo & submit sebelum 14 Des. Aturan §7 lampiran mewajibkan `.env.example` & API server-side. | Menunggu kredensial (risiko: tidak bisa demo → hilang 25% dampak + 20% integrasi). |
| D2 | **Arsitektur API MAGMA** | Abstraksi `magmaClient.ts` + Worker `ai-proxy.ts`: alur login→bearer→cache, mock/live sama bentuknya. | Aturan: API **hanya server-side**, bearer via login, login maks **1x/jam**, cache wajib, secret key **dilarang di client/repo**. Ini langsung menjawab 20% "integrasi API MAGMA" + keamanan 7%. | Panggil API langsung dari browser (pelanggaran aturan, diskualifikasi). |
| D3 | **Routing engine = deterministik, lokal** | A*/Dijkstra pada graph jalan statis + Turf.js. Reroute saat segmen diblokir — blokir = penandaan user **∪ laporan warga (§D11)** — **tanpa server**; reaktif terhadap gabungan kondisi multi-hazard (§D12). | Wajib bisa jalan offline/low-bandwidth (spesifikasi §1.3 + §4.4). Aturan: "sistem menjalankan deterministic rerouting **sebelum** AI". | OSRM publik + ngraph (beban eksternal, tidak terkontrol, gagal saat demo). |
| D4 | **AI = Deterministik-First, LLM-Enhanced** | 4 poin jawaban **selalu** dihasilkan `fallbackRules.ts`. LLM (Gemini/Groq) hanya *menulis ulang/menambah catatan* dalam 4 poin yang sama. | Anti-halusinasi (spesifikasi §4.3) + kredensial LLM gratis bisa habis. Menjamin jawaban aman 100% waktu, konsisten, dapat diaudit juri. | LLM-only (halusinasi nama jalan, gagal saat kuota habis → kehilangan fitur inti). |
| D5 | **Hosting = Cloudflare Pages + HashRouter** | URL bersih via `public/_redirects`, SPA satu build statis. | Gratis, HTTPS bawaan (aturan keamanan), tanpa VPS (spesifikasi "100% serverless"). | Vite default tanpa rewrite (404 saat deep-link). |
| D6 | **Database Supabase/PostGIS = DIKESAMPingkan (defer)** | MVP pakai **GeoJSON statis + state in-browser** + Cloudflare KV (cache token/respons Worker). Supabase didokumentasikan sebagai jalur "keberlanjutan", **tidak** dipaksa di MVP. | 4 hari terlalu singkat untuk setup+demo DB nyata tanpa risiko. "Keberlanjutan 15%" tetap dipenuhi lewat **dokumentasi arsitektur + pipeline** (§8). | Memaksakan DB live (membakar waktu, rawan gagal demo). |
| D7 | **Logo = SVG "Obsidian Node & Vector" (Opsi 3)** | Heksagon Signal Blue di atas Obsidian Surface, simpul awal Sky (kiri-bawah), garis vektor zigzag, simpul tujuan Kuning (kanan-atas). | Dipaksa oleh mockup §hal1 (logo resmi Opsi 3) + filosofi §hal1. Geometri level-path ada di §4.4 agar coder bisa buat persis. | Ikon lucide generik (hilang identitas, tidak sesuai spesifikasi). |
| D8 | **Dataset = 1 gunung api sintetis, angka = mockup** | Gunung "Studi Kasus" di koordinat -7.942/112.953 area (merujuk konteks spec), angka KRB/lahar/ash/shelter + severity layer ancaman multi-hazard (§D12) **persis** mockup (§hal3–4). | Tanpa GeoJSON asli → wajib sintetis. Angka WAJIB konsisten mockup agar demo & juri selaras: Balai A 4.2km/12mnt, GOR Timur 6.8km/19mnt, user 8.4km, hujan 18.5mm/jam, Level III SIAGA. | Angka acak (inconsistent → terlihat "ngarang", merusak akurasi §8 lampiran). |
| D9 | **Geometri GeoJSON < 350 KB** | Total `public/data/*.geojson` **< 350 KB**, simplify + round + compact JSON + CI size-check. | Dipaksa mockup §hal4: "dikompresi di bawah 350 KB agar muat di 3G/4G lemah". | File besar (gagal di jaringan lemah → klaim spesifikasi batal). |
| D10 | **Struktur 4 layar = sesuai mockup** | `/` peta, `/assistant` AI, `/shelters` direktori, `/data` telemetri. | Mockup §hal3–4 eksplisit 4 tampilan terintegrasi. Ini tulang punggung "dampak 25%" (lengkap & koheren). | Menambah layar ke-5 (melebihi scope 4 hari). |
| D11 | **Laporan lapangan pengguna = sumber konteks setara data web/satelit** | Pengguna melaporkan kondisi nyata (mis. "jembatan terendam", "jalan longsor", "abu tebal jarak pandang 10 m", "listrik padam") lewat **quick chips + teks bebas singkat** di `/assistant` (§3.2). Alur: laporan → `field_reports` di state (in-browser, tanpa DB §D6) → `ContextPayload.field_reports` → **rerouting deterministik** bila berupa blokir segmen → layer **"Laporan Warga"** di peta (marker + timestamp + status verifikasi sederhana) → **wajib** masuk konteks AI. Tanpa auth: identitas = `anonim + timestamp + koordinat`; sifat = **anekdotal** (disclaimer), **TIDAK** menggantikan data resmi MAGMA (kepatuhan §8 lampiran: data resmi tetap sumber utama). | Data web/satelit tidak melihat kondisi mikro di lapangan (bendungan terendam, jalan putus, jarak pandang); laporan warga menutup celah itu → konteks AI lengkap ("data resmi + kondisi nyata"). Pembeda inovasi 20% (§2.3). Tanpa auth/DB agar muat 4 hari. | Laporan server-side + auth + verifikasi moderator (scope & §D6), atau jadikan laporan pengganti data resmi (pelanggaran §8 lampiran — MAGMA harus tetap sumber utama). |
| D12 | **Model ancaman = multi-hazard, layer set berjenjang (bukan "koridor lahar" tunggal)** | Rantai bahaya vulkanik diwakili **set layer ancaman** (`HazardType` enum §6.1: `aktivitas, krb, abu, awan_panas, guguran, lava, lahar, blokir, asap, kebakaran`), masing-masing punya `active/severity/linked_from` dan **geometri opsional**. MVP: hazard ber-geometri = KRB, sektor abu, koridor lahar, segmen blokir; hazard lainnya (awan panas, guguran, lava, kebakaran) = **status/sektor saja** (didaftarkan eksplisit sebagai jalur pengembangan). Routing reaktif terhadap **gabungan kondisi** (koridor air + sektor abu + segmen blokir + asap/visibilitas). **Tidak menambah layar**: perubahan ada di model data & layer, tetap 1 studi kasus & 4 layar. | Realita erupsi = rantai domino, bukan satu koridor lahar; model layer set membuat satu arsitektur yang sama bisa menampung bahaya baru tanpa ubah UI/routing. | Model "koridor lahar dingin" tunggal (terlalu sempit, tidak mewakili domino), atau satu layer/layar per jenis bahaya (meledak scope 4 hari). |

### 1.2 Model Rantai Bahaya Vulkanik (multi-hazard) — §D12

Realita erupsi = **rantai domino**. Model OSSYWAY (bukan "koridor lahar dingin" tunggal):

1. **Erupsi/aktivitas kawah** (`aktivitas`, dari status MAGMA/PVMBG) → memicu:
2. **Sebaran abu vulkanik** (`abu`, arah = angin, cone sektor) **+ awan panas** (`awan_panas`) **+ guguran material** (`guguran`) **+ aliran lava** (`lava`) →
3. **Endapan material di hulu** + **hujan di zona hulu** (data cuaca) →
4. **Lahar / banjir bandang** (`lahar`, koridor aliran di bantaran sungai) →
5. **Dampak domino**: jalan/jembatan terblokir/putus (`blokir`), visibilitas & kesehatan — hujan abu/asap (`asap`), kebakaran, kegelapan, gangguan penerbangan.

Representasi: **layer ancaman berjenjang** — `hazardLayers: HazardLayer[]` di state (§5.1/§6.1); tiap layer punya `type, active, severity, linked_from` (hazard pemicu), `affects_routing`, dan `geometry?` (opsional). **Routing reaktif terhadap gabungan kondisi**: koridor air + sektor abu + segmen blokir + asap/visibilitas (§5.3).

**MVP vs jalur pengembangan (didaftarkan eksplisit, §6.1):**

| Hazard | Representasi MVP | Status |
|--------|------------------|--------|
| `aktivitas` | status saja (derived `VolcanoStatus.level`) | ✅ MVP |
| `krb` | poligon konsentris KRB I–III | ✅ MVP |
| `abu` | poligon cone sektor (arah/kecepatan angin) | ✅ MVP |
| `asap` (visibilitas) | severity terkunci `abu` (penalti rute di sektor) | ✅ MVP |
| `lahar` | buffer alur sungai berhulu kawah; severity dari hujan hulu | ✅ MVP |
| `blokir` | ID segmen/jembatan (penandaan user ∪ laporan warga §D11) | ✅ MVP |
| `awan_panas` | status + sudut sektor dari kawah (tanpa poligon) | 🔶 pengembangan |
| `guguran` | status + sektor hulu (tanpa poligon) | 🔶 pengembangan |
| `lava` | status (+ line pengembangan) | 🔶 pengembangan |
| `kebakaran` | status (dampak domino abu pada atap) | 🔶 pengembangan |

Hazard 🔶 tetap terdaftar di enum & tabel status di layar `/data`; hanya **geometri/routing** yang baru aktif saat poligonnya tersedia. Ini membuat model data & layer stabil tanpa menambah layar.

### 1.3 Laporan Lapangan Pengguna (field feedback) — §D11

- **Mekanisme**: dari panel `/assistant`, pengguna melaporkan kondisi nyata lewat **quick chips** (`Jembatan Terendam`, `Jalan Longsor / Tertutup Material`, `Abu Tebal · Jarak Pandang <10 M`, `Listrik & Sinyal Padam`, `Lainnya`) + **teks bebas singkat (≤140 huruf)**.
- **Alur data**: laporan → `field_reports` (state in-browser, §6.1 — **tanpa auth/login, tanpa DB** §D6; identitas = `anonim + timestamp + koordinat`) → `ContextPayload.field_reports` → **rerouting deterministik** bila laporan memetakan ke segmen (snapping `turf.nearestPointOnLine` ke `segment_id`) → layer **"Laporan Warga"** di peta (marker + timestamp + status verifikasi sederhana: `belum diverifikasi / terkonfirmasi`) → dikirim ke AI sebagai **konteks wajib** (§7.2).
- **Sifat & batasan**: laporan = **bukti anekdotal** dengan disclaimer; **TIDAK** mengubah/menggantikan data resmi MAGMA/PVMBG (kepatuhan §8 lampiran: data resmi tetap sumber utama). `unverified` hanya memberi **penalti routing lokal** (bukan hard-block); `confirmed` = hard-block. Bobot laporan **terbaru lebih tinggi**, dan hanya untuk routing lokal — bukan untuk mengubah telemetri resmi.

---

## 2. Scope MVP vs Dikecualikan

> Deadline nyata: **4 hari** (10–13 Des). Submit **sebelum 14 Des**.
> Fokus nilai tertinggi dengan usaha minimum: **20% Integrasi MAGMA + 25% Dampak**, plus **Inovasi 20%** (yang datang gratis dari D1/D4) dan **Keberlanjutan 15%** (yang datang gratis dari dokumentasi pipeline/arsitektur).

### 2.1 IN (WAJIB, target selesai 13 Des)

1. **4 layar** mockup (§3): `/`, `/assistant`, `/shelters`, `/data` — semua berfungsi penuh dalam **mock mode**.
2. **Peta interaktif** MapLibre: KRB I–III konsentris, **set layer ancaman multi-hazard** (§D12): sektor abu (barat laut), koridor lahar (tenggara), segmen blokir, plus rute aman (biru), titik user (kuning), legenda + layer **"Laporan Warga"** (§D11).
3. **Mesin routing deterministik**: pilih lokasi user + shelter → 2–3 opsi rute (R1/R2) dengan jarak/ETA/safety score; **"Tandai Jalan/Jembatan Tertutup"** → reroute instan; reaktif terhadap **gabungan kondisi multi-hazard + laporan warga** (§D12: hazard aktif ber-geometri; §D11: laporan blokir → rerouting).
4. **AI Asisten 4-poin** (deterministik-first) + Quick Chips + kartu "Panduan Terverifikasi (Data Pukul …)" + banner "Mode Fallback Siaga".
5. **`magmaClient.ts` + Worker `ai-proxy.ts`**: alur bearer/cache/rate-limit + **mock/live** + endpoint registry (siap diisi saat kredensial tiba).
6. **`.env.example`** (placeholder, tanpa secret), **HTTPS** (bawaan Pages), **validasi input**, **npm audit** hasil lampiran.
7. **Dataset sintetis** `public/data/*.geojson` (<350KB) + `manifest.json` (ukuran, checksum, `updated_at`, sumber, atribusi).
8. **Atribusi wajib di setiap layar data vulkanik**: `Sumber: MAGMA Indonesia, PVMBG · Diperbarui <ts> · Bukan kanal peringatan resmi PVMBG`.
9. **Pipeline GitHub Actions** (`ingest-hazard-data.yml` + `scripts/pipeline/*.py`) — **kode ada & terdokumentasi**, jalan terjadwal (bahkan jika tak dieksekusi saat demo).
10. **Dokumentasi submit**: README + `docs/API_MAGMA_USAGE.md` + daftar komponen (nama/versi/sumber/lisensi) + **video demo** + hasil `npm audit`.
11. **UI Laporan Warga (§D11)**: quick chips + input teks bebas singkat di `/assistant` → `field_reports` di state → rerouting deterministik bila blokir → layer marker "Laporan Warga" di peta → konteks wajib AI. Anonim (tanpa auth), anekdotal + disclaimer.

### 2.2 OUT (DITANGGUHKAN / TIDAK DILAKUKAN di MVP)

| Fitur | Status | Alasan (deadline / penilaian) |
|-------|--------|-------------------------------|
| Supabase PostGIS live | **Defer** (didokumentasikan) | 4 hari tak cukup; "keberlanjutan" sudah lewat arsitektur (§D6). |
| R2/CDN GeoJSON live | **Defer** | Static `public/data` sudah cukup untuk demo. |
| Fetch live OSM/Overpass | **Defer** | Pakai road graph statis sintetis; live = risiko gagal demo. |
| NASA FIRMS/EONET/Open-Meteo live | **Defer** (pipeline siap) | Telemetri pakai nilai sintetis mockup (2 titik FIRMS, 18.5mm/jam); pipeline kode ada. |
| Akun/user, multi-pengguna realtime | **OUT** | Di luar tema, buang waktu. |
| Aplikasi native mobile | **OUT** | Web PWA-responsif sudah memenuhi "web/mobile/desktop". |
| i18n / multi-bahasa | **OUT** | Bahasa Indonesia saja. |
| Analisis/analitik lanjutan | **OUT** | Bukan inti. |
| Multi-gunung api | **Defer** | 1 studi kasus cukup; multi = jalur keberlanjutan. |
| Geometri poligon hazard jalur-pengembangan (`awan_panas`, `guguran`, `lava`, `kebakaran`) | **Defer** (§D12) | MVP = status/sektor saja (terdaftar di enum §6.1, tampil di `/data`); poligon = jalur pengembangan, tanpa ubah model. |
| Auth pelapor / alur verifikasi moderator / agregasi multi-pengguna | **OUT** (§D11) | MVP: laporan anonim + timestamp + koordinat + status `unverified` default; verifikasi & server-side = jalur pengembangan (bukan DB §D6). |

### 2.3 "Resep Menang" (minimum usaha, nilai maksimum)

- **25% Dampak** → demo end-to-end: user panik → lihat peta → tanya AI → dapat 4-poin aman + rute di peta + shelter + transparansi data. **Semua dalam mock mode, tanpa key.** Ini yang bikin juri langsung paham manfaat.
- **20% Integrasi MAGMA** → `magmaClient.ts` + Worker menunjukkan **pola benar** (server-side, bearer, cache, rate-limit, mock/live, atribusi). Ditulis rapi di `docs/API_MAGMA_USAGE.md`. **Juri menilai kualitas integrasi, bukan apakah live** — pola benar + dokumentasi jelas = poin penuh.
- **Inovasi 20%** (gratis dari desain) → (a) AI context-grounded **anti-halusinasi**, (b) deterministic reroute saat blok (termasuk blokir dari **laporan warga**), (c) 100% serverless, (d) transparansi telemetri, (e) **model multi-hazard berjenjang** (rantai domino erupsi→dampak, §D12), (f) **field feedback warga sebagai sumber konteks setara data resmi** (§D11).
- **Pembeda inovasi — laporan lapangan (§D11)**: setiap aplikasi peta bencana melihat dunia lewat **data resmi/satelit/web**; OSSYWAY menambahkan **kondisi nyata dari mata pengguna** ("jembatan terendam", "abu tebal jarak pandang 10 m") sebagai konteks AI & routing. **Data resmi + kondisi nyata = konteks lengkap** — itulah yang juri lihat sebagai inovasi 20%, dan tetap aman karena laporan bersifat anekdotal (disclaimer, tanpa auth, data resmi MAGMA tetap sumber utama).
- **Keberlanjutan 15%** (gratis dari dokumentasi) → pipeline GitHub Actions + arsitektur R2/Supabase + jalur multi-gunung.
- **Fungsionalitas 20% (aman 7%)** → `.env.example`, HTTPS, validasi, `npm audit`, tidak ada upload/admin, API server-side, cache.

---

## 3. Site Map & Spesifikasi per Layar

> 4 rute logis: `/`, `/assistant`, `/shelters`, `/data`. Implementasi: **BrowserRouter** + `public/_redirects` (`/* /index.html 200`) agar deep-link aman di Pages. (Alternatif HashRouter `#/…` jika rewrite bermasalah — pilih satu, default BrowserRouter.)
> **Mobile-first**: layout 1 kolom, panel bawah; **Desktop**: panel samping 360–420px.

### 3.0 Komponen bersama (dipakai lintas layar)

| Komponen | Path file | Tanggung jawab |
|----------|-----------|----------------|
| `AppShell` | `src/components/layout/AppShell.tsx` | Layout responsif: Header di atas, konten + panel samping. |
| `Header` | `src/components/layout/Header.tsx` | Logo kiri + "OSSYWAY" + pill status kanan. |
| `StatusBar` | `src/components/layout/StatusBar.tsx` | Timestamp sinkron + ukuran GeoJSON + status pipeline. |
| `FallbackBanner` | `src/components/layout/FallbackBanner.tsx` | Banner "Mode Fallback Siaga / Mode Studi Kasus" saat tanpa LLM/API. |
| `Logo` | `src/components/layout/Logo.tsx` | SVG Obsidian Node & Vector (§4.4). |
| `Button` / `Card` / `Chip` / `Panel` | `src/components/common/*.tsx` | Primitif UI reusable (§4.3). |
| `HazardMap` | `src/components/map/HazardMap.tsx` | Kanvas MapLibre + lapisan (§3.1). |
| `LayerLegend` | `src/components/map/LayerLegend.tsx` | Legenda layer aktif. |
| `FieldReportsLayer` | `src/components/map/FieldReportsLayer.tsx` | Layer "Laporan Warga" (§D11): marker + tooltip timestamp/status verifikasi. |
| `ChatProbe` | `src/components/chat/ChatProbe.tsx` | Render umpan AI (probe) jadi pilihan kondisi + detail opsional + satu tombol kirim (§D11 chips laporan pindah ke sini, redesain 10 Des). |

### 3.1 Layar 1 — ` /` (Peta Koridor Utama / Live Hazard & Route Map)

- **Tujuan**: warga **langsung** melihat posisi relatif terhadap **set layer ancaman multi-hazard** (§D12: KRB, sektor abu, koridor lahar, segmen blokir, laporan warga) & opsi evakuasi, tanpa halaman pengantar.
- **Komponen**:
  - `HazardMap` (`src/components/map/HazardMap.tsx`) + `layers.ts` (`src/components/map/layers.ts`).
  - `FieldReportsLayer` (`src/components/map/FieldReportsLayer.tsx`) — marker "Laporan Warga" (§D11).
  - Panel kanan `src/pages/Home.tsx` → sub-komponen: `LocationSummary` (kotak "Status: WASPADA LINTASAN"), tombol "Tanya AI Asisten Lapangan", tombol "! Tandai Jalan / Jembatan Tertutup", daftar `ShelterList` ("OPSI TITIK KUMPUL TERDEKAT").
  - `StatusBar`, `Header`, `FallbackBanner` (global).
- **State yang dipegang** (via `React` + context `useHazardStore`):
  - `userLocation` `[lng,lat]` + `distanceToSummitKm`, `userHits: HazardType[]` (layer ancaman aktif ber-geometri yang memuat titik user; `inAshSector` = derived `userHits.includes('abu')`).
  - `hazardLayers: HazardLayer[]` (set layer ancaman §D12: `aktivitas, krb, abu, lahar, blokir, asap` = MVP; `awan_panas, guguran, lava, kebakaran` = status/sektor, jalur pengembangan).
  - `fieldReports: FieldReport[]` (§D11; identitas `anonim + timestamp + koordinat`).
  - `shelters[]` (dari `public/data/shelters.geojson` + `routing.ts` menghitung `distanceKm/etaMin`).
  - `routeOptions[]` (R1, R2, …) dari `routing.ts` (2–3 opsi; skor = gabungan kondisi multi-hazard + blokir, §5.3).
  - `blockedSegments: string[]` (ID segmen/jembatan tertutup: **penandaan user ∪ laporan warga** status `confirmed`, §D11).
  - `volcanoStatus` (dari `magmaClient.ts`; mock → Level III SIAGA, hujan 18.5mm/jam).
  - `activeLayers: string[]` (toggle legenda UI).
- **Interaksi / urutan klik**:
  1. Masuk → peta auto-fit ke gunung; titik user kuning + lingkaran KRB + set layer ancaman aktif (sektor abu, koridor lahar) + marker laporan warga (bila ada) tampil.
  2. Panel: baca "Status: WASPADA LINTASAN".
  3. Klik opsi shelter → rute biru digambar di peta, highlight shelter tujuan.
  4. Klik "**! Tandai Jalan / Jembatan Tertutup**" → peta masuk mode klik segmen → pilih segmen → segmen jadi merah → `routing.ts` reroute → daftar opsi update.
  5. *(v1.1)* Klik marker **"Laporan Warga"** → tooltip: jenis + jam + status verifikasi; laporan `confirmed` pada segmen ikut memicu reroute (sama dengan langkah 4).
  6. Klik "**Tanya AI Asisten Lapangan**" → redirect `/assistant` membawa context (termasuk `field_reports` & `hazard_chain`).
- **Teks label PERSIS (dari mockup §hal3)**:
  - Header pill kuning: `LEVEL III (SIAGA) · Hujan Hulu: 18 mm/jam` (display rounding 18.5→18; data asli 18.5).
  - Panel judul: `RINGKASAN LOKASI ANDA`.
  - Kotak status (biru): `Status: WASPADA LINTASAN`.
  - Tombol (kuning): `Tanya AI Asisten Lapangan`.
  - Tombol (garis merah): `! Tandai Jalan / Jembatan Tertutup`.
  - Daftar: `OPSI TITIK KUMPUL TERDEKAT`
    - `1. Balai Desa Aman A · 4.2 km · 12 mnt · Bebas sungai lahar`
    - `2. GOR Kecamatan Timur · 6.8 km · 19 mnt · Kapasitas besar`
  - Legenda bawah: `Layer Aktif: Koridor Lahar | Sektor Abu | Rute Aman | Titik Anda`.
  - *(v1.1)* Baris tambahan di bawah legenda, **hanya tampil bila ada laporan** (label baru, gaya mockup): `Laporan Warga: <n> (<status, mis. "belum diverifikasi">)`; tooltip marker: `<Jenis> · <jam WIB> · <status>`.
  - Atribusi bawah peta (wajib): `Sumber: MAGMA Indonesia, PVMBG · Diperbarui <ts> · Bukan kanal peringatan resmi PVMBG`.
  - *(v1.1)* Di bawah atribusi, bila `fieldReports.length > 0`: `Laporan warga = anekdot lapangan — bukan data resmi PVMBG.`
- **Responsif**: mobile → panel jadi sheet bawah (drag up), peta atas; desktop → panel kanan sticky 400px.
- **Empty / Loading / Error**:
  - Loading: peta abu gelap + skeleton panel + "Memuat lapisan…".
  - Empty (tak ada user location): titik user belum dipilih → CTA "Klik peta untuk set lokasi Anda / Gunakan GPS".
  - Empty (tak ada laporan warga): baris & marker "Laporan Warga" tidak dirender (§D11).
  - Error (API/LLM): `FallbackBanner` "Mode Studi Kasus — data sintetis, bukan live" + tombol tetap berfungsi.
  - Error GeoJSON: fallback ke `syntheticDataset.ts` inline.

### 3.2 Layar 2 — ` /assistant` (AI Asisten Keputusan Lapangan / slide-over drawer)

- **Tujuan**: warga awam saat tak ada petugas → sistem **menyuntikkan** GPS+status+cuaca+rute ke belakang layar → panduan 4-poin konkret sesuai kondisi rombongan.
- **Komponen**:
  - `src/pages/Assistant.tsx`.
  - Kiri (380px): SATU `DecisionCard` deterministik — offline, diperbarui otomatis dengan data terbaru + umpan balik user (redesain 10 Des; panel `AssistantPanel` lama dihapus).
  - `QuickChips` (`src/components/chat/QuickChips.tsx`) — kini jadi isi field "rombongan" pada probe.
  - `ChatThread` (`src/components/chat/ChatThread.tsx`) — chat box biasa; pesan AI dapat membawa `probe`.
  - `ChatProbe` (`src/components/chat/ChatProbe.tsx`) — umpan AI dirender jadi pilihan + detail opsional + SATU tombol kirim (satu request, satu konteks).
  - `DecisionCard` (`src/components/chat/DecisionCard.tsx`) — kartu 4-poin "PANDUAN TERVERIFIKASI".
- **State yang dipegang** (context `useAssistantStore`):
  - `fieldConstraints`: `{ groupSize, vulnerableMembers[], transport, blockedSegments[] }`.
  - `chipsSelected: string[]`.
  - `contextPayload` (dari `contextBuilder.ts`, live per state `/`).
  - `messages[]` (user + asisten).
  - `decision: DecisionCardData` (4-poin dari `fallbackRules.ts`).
  - `aiMode: 'live' | 'fallback'` + `aiSource` (Gemini/Groq/Deterministik).
  - `dataAsOf` (timestamp "Data Pukul 11:00 WIB").
- **Interaksi / urutan klik**:
  1. Header: `OSSYWAY Field AI — Pemandu Evakuasi Berbasis Data Aktif`; kanan: `Konteks Terkini: GPS + Cuaca + 2 Rute Aman`.
  2. (Redesain 10 Des) User kirim pesan di chat kanan → AI membalas DENGAN UMPAN (probe `POST /api/ai/probe`) → pilihan kondisi + detail opsional dirender di chat → user kirim SEMUA jawaban dalam satu request (`POST /api/ai/answer`, satu konteks) → AI menjawab panduan; kotak deterministik kiri ikut diperbarui.
  3. Teks mockup default dipilih: `[✓] Ada Lansia / Anak / Difabel` (biru), `[✓] Jembatan Kali Selatan Tertutup` (merah muda).
  4. Ringkasan: `Jumlah Orang: 5 Orang · Moda: 1 Motor + Jalan`.
  5. Input chat: ketik/masukkan contoh `Kami 5 orang ada 1 nenek susah jalan, jembatan selatan terendam lahar. Harus lewat mana yang aman?` → tombol kuning `Kirim`.
  6. Tampil `DecisionCard`: `PANDUAN TERVERIFIKASI (Data Pukul 11:00 WIB)` dengan 4 poin.
  7. Jika tak ada LLM → banner `Mode Fallback Siaga: jika koneksi terputus, panduan tetap tampil otomatis`.
- **Teks label PERSIS (mockup §hal2)**:
  - Chips: `Ada Lansia / Anak / Difabel` · `Tanpa Kendaraan (Jalan Kaki)` · `Jembatan Kali Selatan Tertutup` · `Hujan Abu Tebal / Gelap`.
  - Subjudul panel: `Pilih kondisi nyata yang tidak terlihat oleh satelit:`.
  - Input placeholder: `Tulis situasi lapangan tambahan (misal: jalan licin, butuh ambulans)…`
  - **4 poin (verbatim mockup)**:
    1. `Status Lokasi: 8.4 km dari puncak (luar sektor abu, dekat alur sungai selatan).`
    2. `Rute Pilihan: jalur Timur ke Balai Desa Aman A (4.2 km), dialihkan menjauhi jembatan Kali Selatan.`
    3. `Penyesuaian Lansia: nenek dengan 1 pendamping naik motor ke Posko A (~12 menit), motor kembali menjemput 3 anggota lain.`
    4. `Wajib Dihindari: jangan menyeberangi bantaran sungai atau berteduh di bawah atap rapuh jika abu mulai turun.`
- **Responsif**: mobile → chat dulu, kotak deterministik di bawah; desktop → split: kiri kotak deterministik 380px, kanan chat.
- **Empty / Loading / Error**:
  - Empty: tak ada pesan → prompt awal menjelaskan alur (kirim sapaan → AI kirim umpan).
  - Loading: DecisionCard skeleton + spinner "Menyusun panduan…".
  - Error/LLM habis: `DecisionCard` tetap terisi dari `fallbackRules.ts` + banner fallback (UI identik, hanya label `Mode Fallback`).

### 3.3 Layar 3 — ` /shelters` (Direktori Titik Aman)

- **Tujuan**: relawan desa & publik memverifikasi ketersediaan posko; filter jarak/akses ambulans/status zona aman.
- **Komponen**: `src/pages/Shelters.tsx` + `ShelterCard` (sub di dalam) + `ShelterFilters`.
- **State yang dipegang**: `shelters[]` (terkaya: elevation, capacity, facilities, status, inLaharCorridor/inAshSector), `filters` (maksJarak, aksesAmbulans, statusZona), `userLocation` (untuk hitung jarak live).
- **Interaksi**: filter → daftar tersaring → klik shelter → highlight di peta mini / link ke `/`.
- **Teks label PERSIS (mockup §hal3-4)**:
  - Judul: `DIREKTORI TITIK AMAN`; sub: `Filter jarak, akses ambulans, dan status zona aman.`
  - Kartu 1: `Balai Desa Aman A` badge `[AMAN · 4.2 KM]` · `Elevasi: 620 mdpl · Luar KRB I-III` · `Fasilitas: Medis Dasar, Air Bersih, Akses Truk`.
  - Kartu 2: `GOR Kecamatan Timur` badge `[AMAN · 6.8 KM]` · `Elevasi: 540 mdpl · Kapasitas 800 jiwa` · `Fasilitas: Dapur Umum, Ambulans Siaga`.
  - Kartu 3: `Lapangan Desa Barat` badge `[PAPARAN ABU]` · `Catatan: Terdampak arah angin barat laut saat ini` · `Dialihkan otomatis oleh mesin routing OSSYWAY`.
- **Responsif**: mobile grid 1 kolom; desktop grid 2–3 kolom.
- **Empty / Loading / Error**: empty (filter tak ada hasil) → "Tidak ada titik aman dalam kriteria, longgarkan filter."; loading skeleton; error → data fallback sintetis.

### 3.4 Layar 4 — ` /data` (Transparansi Telemetri / Data Satelit & Status)

- **Tujuan**: publik memverifikasi sumber data terbuka + log sinkronisasi pipeline + ukuran GeoJSON.
- **Komponen**: `src/pages/Data.tsx` + `TelemetryTable` + `SyncLog`.
- **State yang dipegang**: `telemetryLog[]` (`TelemetryLog`), `geojsonSizes` (dari `manifest.json`), `volcanoStatus`.
- **Interaksi**: browse tabel telemetri; link "Lihat pipeline" → `docs/API_MAGMA_USAGE.md` / GitHub Actions.
- **Teks label PERSIS (mockup §hal4)**:
  - Judul: `DATA SATELIT & STATUS`; sub: `Log sinkronisasi otomatis GitHub Actions`.
  - `Anomali Termal Satelit` → `2 Titik (NASA FIRMS)`.
  - `Curah Hujan Hulu` → `18.5 mm/jam`.
  - `Pipeline Sumber Data Terbuka`:
    - `NASA EONET / FIRMS: Sinkron 42 mnt lalu [OK]`
    - `Open-Meteo Wind Rain: Sinkron 18 mnt lalu [OK]`
    - `OpenStreetMap Road Graph: Versi Mingguan [OK]`
  - Catatan: `Seluruh lapisan GeoJSON dikompresi di bawah 350 KB agar tetap dapat dimuat pada jaringan seluler 3G/4G lemah.`
- **Responsif**: tabel → kartu di mobile.
- **Empty / Loading / Error**: tak ada log → "Belum ada sinkronisasi (mode studi kasus)."; error → tampilkan [STALE]/[ERROR] sesuai `TelemetryLog.status`.

---

## 4. Design System

### 4.1 Token Warna (10 hex PERSIS — jangan diubah)

| Token | Hex | Aturan pemakaian |
|-------|-----|------------------|
| `--obsidian-base` | `#0B0F17` | Latar kanvas utama & map gelap. |
| `--obsidian-surface` | `#131A26` | Panel, kartu, chat box, header, bingkai logo. |
| `--obsidian-border` | `#232E42` | Garis pemisah tipis antar elemen. |
| `--signal-blue` | `#2563EB` | Tombol primer, badge satelit, jalur evakuasi terverifikasi, bingkai heksagon logo. |
| `--sky-blue` | `#38BDF8` | Kontur topografi, indikator cuaca/angin, vektor rute awal, garis vektor logo. |
| `--hazard-yellow` | `#FACC15` | Tombol aksi darurat utama, penanda posisi user, simpul tujuan logo, garis atas banner. |
| `--amber-alert` | `#F59E0B` | Koridor lahar & sektor abu tingkat sedang, simpul/vektor warning. |
| `--critical-red` | `#EF4444` | Zona bahaya tinggi / segmen terblokir (aksen terbatas, jangan dominan). |
| `--text-primary` | `#F8FAFC` | Teks utama (kontras tinggi). |
| `--text-secondary` | `#94A3B8` | Metadata, timestamp, label sekunder. |

Implementasi: `src/styles/theme.css` (CSS variables) + extend `tailwind.config` (`colors` mapping ke var). Aturan: **hanya** 10 token ini; warna lain dari palette Tailwind standar boleh untuk netral (slate) tapi aksen wajib dari 10 ini. Kontras teks: primary di atas base ≥ 12:1 (baca mudah malam/hujan abu).

### 4.2 Tipografi & Spacing

- **Font**: system stack `Inter, -apple-system, Segoe UI, Roboto, sans-serif` (tanpa download webfont — hemat bandwidth). 
- **Scale**: `display 28/36` (judul layar), `h1 20/28`, `h2 16/24`, `body 14/20`, `caption 12/16`, `mono 12/16` (timestamp/telemetri).
- **Weight**: 400 body, 500 label, 600 heading, 700 pill status.
- **Spacing (4px base)**: `2=8, 3=12, 4=16, 5=20, 6=24, 8=32, 12=48`. Kartu radius `10px`, panel radius `14px`. Shadow gelap: `0 8px 24px rgba(0,0,0,.45)`.
- **Dark theme**: default & satu-satunya (spesifikasi §5). Tidak ada light mode di MVP.

### 4.3 Komponen UI Reusable

| Komponen | Path | Variasi / Aturan |
|----------|------|------------------|
| `Button` | `src/components/common/Button.tsx` | `variant: primary(Signal) / emergency(Hazard) / ghost(border) / danger(red-outline)`; `size: sm/md/lg`; `iconLeft?: LucideIcon`; disabled state. |
| `Card` | `src/components/common/Card.tsx` | `surface` + `border` + radius 10; props `title, badge, children`. |
| `Chip` | `src/components/common/Chip.tsx` | toggle; `tone: blue(terpilih) / red(terpilih-peringatan) / neutral`; dipakai Quick Chips. |
| `Panel` | `src/components/common/Panel.tsx` | kontainer panel surface; `title, subtitle, actions`. |
| `Badge` | (sub `Card`) | `status: AMAN(green? pakai Sky) / PAPARAN_ABU(Amber) / TERDAMPAK(Red)`; format `[STATUS · X KM]`. |

### 4.4 Logo SVG — "Obsidian Node & Vector" (geometri path-level, Opsi 3)

> Agar coder bisa buat **persis**: bangun di `viewBox="0 0 96 96"`, latar `--obsidian-surface`.

1. **Bingkai heksagon** (jaringan spasial/stabilitas): hexagon regular 6 titik, stroke `--signal-blue` 3px, fill `none`. Pusat (48,48), radius 40. Titik (round): `P0(48,8) P1(82.6,28) P2(82.6,68) P3(48,88) P4(13.4,68) P5(13.4,28)` → `<polygon points="48,8 82.6,28 82.6,68 48,88 13.4,68 13.4,28" stroke="#2563EB" stroke-width="3" fill="none"/>`.
2. **Simpul awal (titik lokasi warga)**: lingkaran r=5 fill `--sky-blue` di kiri-bawah area peta, `cx=30 cy=62`.
3. **Garis vektor zigzag** (lintasan berbelok): polylines antar simpul awal→tujuan, stroke `--sky-blue` 2px, `fill none`, 3 segmen patah (representasi "menghindari koridor"): `30,62 → 44,50 → 56,40 → 66,26`.
4. **Simpul tujuan aman (posko)**: lingkaran r=6 fill `--hazard-yellow` di kanan-atas, `cx=66 cy=26` (orientasi akhir, visibilitas tertinggi).
5. **Siluet puncak (opsional, tipis)**: path gunung kecil stroke `--sky-blue` 1px opacity .5 di tengah, `M40 40 L48 30 L56 40`.
6. **Garis atas banner kuning** (dari mockup §hal1): di `Header` saja, `2px` `--hazard-yellow` di atas area logo (bukan di dalam SVG logo).

Hasil: `src/components/layout/Logo.tsx` (component, `size` prop) + `public/favicon.svg` (versi 32px, sama geometri disederhanakan: hexagon + simpul kuning). **Catatan**: jangan pakai logo resmi PVMBG/Badan Geologi/Kementerian ESDM (aturan §8 lampiran).

---

## 5. Arsitektur Teknis

### 5.1 Diagram Data Flow FINAL (mock-first, serverless)

```mermaid
flowchart TD
  subgraph Sources["Sumber (Mock / Live)"]
    SYN["syntheticDataset.ts (studi kasus)"]
    MGMT["MAGMA API (App ID+Secret)"]
  end
  subgraph Browser["Frontend SPA (Cloudflare Pages, HTTPS)"]
    STORE["useHazardStore / useAssistantStore"]
    ROUTING["routing.ts (A* + Turf, offline)"]
    CTX["contextBuilder.ts (ContextPayload)"]
    RULES["fallbackRules.ts (4-poin deterministik)"]
    UI["4 Layar (§3)"]
  end
  subgraph Worker["Cloudflare Worker ai-proxy.ts"]
    TOK["Token cache (KV, TTL 55m)"]
    CACHE["Respons cache + rate-limit"]
    LLM["LLM Gemini/Groq (free)"]
    MAPROXY["/api/volcano/* (MAGMA client)"]
  end
  SYN --> STORE
  MAPROXY -- bearer --> MGMT
  MGMT --> MAPROXY
  MAPROXY -->|mock saat tak ada key| SYN
  STORE --> ROUTING --> STORE
  STORE --> CTX --> RULES
  RULES --> UI
  STORE --> UI
  UI -- "Kirim (opsional LLM)" --> MAPROXY
  LLM --> MAPROXY
  MAPROXY -->|jika LLM ok| UI
  MAPROXY -->|LLM gagal/habis: turunkan| RULES
  UI -->|dataAsOf + atribusi PVMBG| UI
```

**Pola kunci**: 
- Data vulkanik: `magmaClient` (di Worker) → mock saat tak ada key, live saat ada. 
- Routing & 4-poin: **selalu** deterministik di browser (bisa offline). 
- LLM: **opsional** enhancer via Worker; bila gagal → urut degrade (§7.4).

### 5.2 Struktur Folder Lengkap (path nyata)

```
ossyway/
├── .github/workflows/ingest-hazard-data.yml      # cron pipeline (geopandas/shapely)
├── docs/
│   ├── SPEC_OSSYWAY.md                            # spesifikasi awal
│   ├── BLUEPRINT_OSSYWAY.md                       # dokumen ini
│   ├── API_MAGMA_USAGE.md                         # WAJIB submit: pemanfaatan API MAGMA
│   └── OSSYWAY_OPEN_QUESTIONS.md                  # catatan blocker
├── scripts/
│   ├── pipeline/
│   │   ├── fetch_hazards.py                       # (defer) ambil FIRMS/EONET/Open-Meteo
│   │   ├── build_corridors.py                     # (defer) build koridor lahar + sektor abu
│   │   └── build_mock_dataset.py                  # NEW: generate studi kasus konsisten mockup
│   └── check-geojson-size.mjs                     # CI guard: total <350KB
├── public/
│   ├── data/
│   │   ├── volcano-studi-kasus.geojson            # kawah, KRB I-III, alur lahar, sektor abu
│   │   ├── road-graph.geojson                     # node+edge jalan & jembatan (statis)
│   │   ├── shelters.geojson                       # titik kumpul (features)
│   │   └── manifest.json                          # ukuran/checksum/updated_at/sumber
│   ├── _redirects                                 # /* /index.html 200  (SPA)
│   └── favicon.svg
├── src/
│   ├── components/
│   │   ├── layout/{AppShell,Header,StatusBar,FallbackBanner,Logo}.tsx
│   │   ├── map/{HazardMap,layers,LayerLegend}.tsx
│   │   ├── chat/{ChatThread,ChatProbe,QuickChips,DecisionCard}.tsx
│   │   └── common/{Button,Card,Chip,Panel}.tsx
│   ├── lib/
│   │   ├── types.ts                               # semua types (§6)
│   │   ├── routing.ts
│   │   ├── contextBuilder.ts
│   │   ├── fallbackRules.ts
│   │   ├── magmaClient.ts
│   │   └── syntheticDataset.ts                    # fallback data studi kasus
│   ├── store/
│   │   ├── useHazardStore.ts
│   │   └── useAssistantStore.ts                   # (state sederhana, context+reducer)
│   ├── pages/{Home,Assistant,Shelters,Data}.tsx
│   ├── routes.tsx
│   ├── App.tsx
│   ├── main.tsx
│   └── styles/theme.css
├── workers/ai-proxy.ts                             # LLM proxy + /api/volcano/* + token cache
├── wrangler.jsonc                                  # konfigurasi Worker (KV namespace)
├── .env.example                                    # placeholder (tanpa secret)
├── package.json
├── index.html
└── README.md
```

### 5.3 Modul `routing.ts` (algoritma persis)

**Input**:
- `userLocation: [lng,lat]`
- `shelters: Shelter[]`
- `roadGraph: { nodes: GraphNode[]; edges: GraphEdge[] }` (dari `road-graph.geojson`; `GraphNode{ id, lng, lat }`, `GraphEdge{ id, from, to, name, isBridge, lengthM }`)
- `hazardLayers: HazardLayer[]` (set multi-hazard §D12 dari §6.1; layer ber-geometri yang dibaca: koridor `lahar`, sektor `abu`, segmen `blokir`, + severity `asap` untuk penalti asap/visibilitas)
- `userBlockedEdges: string[]` (ID edge yang ditandai tertutup user via tombol "! Tandai Jalan / Jembatan Tertutup")
- `fieldReports: FieldReport[]` (§D11, dari state store)

**Resolusi segmen blokir (D11 + D12)**:
- `blocked_segments` = `userBlockedEdges ∪ fieldReports(status === 'confirmed' && segment_id != null).segment_id` → **hard-block** (edge dibuang dari graph).
- `fieldReports(status === 'unverified')` → **bukan hard-block**: laporan di-snap ke segmen terdekat via `turf.nearestPointOnLine` (koordinat laporan → edge terdekat → `segment_id`) dan segmen/rute yang memuatnya mendapat **penalti skor lokal**.
- Snapping: tiap laporan tanpa `segment_id` (chip/teks bebas) → `turf.nearestPointOnLine(reportPoint, edge.line)` untuk tiap edge → ambil terdekat → simpan `segment_id` (dedup per segmen).

**Output**: `RouteOption[]` (2–3 teratas, terurut `safetyScore` desc, filter `!blocked`).

**Algoritma (deterministik, offline, A\*) — skor rute = gabungan kondisi multi-hazard (koridor lahar ∪ sektor abu ∪ segmen blokir ∪ asap/visibilitas, §D12)**:
1. **Peta graph** dari `roadGraph`. Buang edge yang `in blocked_segments` (hard-block: penandaan user ∪ laporan warga `confirmed`).
2. **Node terdekat user**: `turf.nearestPointOnLine` pada edge terdekat → snap ke `node.id`.
3. **Untuk tiap shelter** (urutan berdasarkan `turf.distance` user→shelter, ambil 4 kandidat):
   - Jalankan **A\*** dari node user → node shelter terdekat; bobot = `lengthM`, heuristik = `turf.distance`.
   - **Deteksi potong lahar**: `routeLine = turf.lineString(coords)`; `crossesLahar = turf.lineIntersect(routeLine, laharBuffer).features.length > 0` (koridor lahar dari `hazardLayers` type `lahar` yang `active`).
   - **Deteksi sektor abu**: `inAsh = turf.booleanPointInPolygon(shelterPoint, ashSectorFeature)` (layer `abu` aktif).
   - **Asap/visibilitas (§D12)**: layer `asap` aktif (severity derived dari `abu`) atau rute menembus sektor abu → `lowVisibility = true` (penalti rute).
    - **Laporan warga unverified (§D11)**: rute melewati segmen hasil snap `unverified` → `inUnverifiedReportSegment` (penalti skor, bukan hard-block).
    - `etaMin` = `distanceM / speedMPerMin` (motor 400 m/mnt jalan normal; +penalti lansia/jalan kaki: `speedFactor` dari `field_constraints`).
   - `safetyScore (0–100)` = `100 - 40·crossesLahar - 25·inAsh - 20·(blockedDetour) - 15·inUnverifiedReportSegment - 10·lowVisibility - 10·(inKRBII)` (bobot bisa disetel, tetap deterministik).
   - `steps[]` dari segmen A\* (instruksi "belok" + jarak, memakai `turf.bearing` + `edge.name`).
4. **Pilih 2–3 teratas** dengan `safetyScore` tertinggi yang `!blocked`; kembalikan.
5. **Reroute** = panggil ulang saat `blocked_segments` berubah (penandaan user ∪ laporan warga `confirmed`) atau layer `hazardLayers` aktif berubah (pasif, O(graph), <50ms).

**Turf yang dipakai**: `distance`, `bearing`, `lineString`, `lineIntersect`, `booleanPointInPolygon`, `buffer` (untuk lahar), `simplify` (build-time), `nearestPointOnLine` (snap user & snapping laporan warga ke segmen, §5.3). 
**Aturan**: jangan panggil network di `routing.ts`; semua local. Ini memenuhi "deterministic rerouting sebelum AI" (§4.3 spec) & offline.

### 5.4 Modul `contextBuilder.ts` (skema JSON konteks)

**Input**: state store (§3.1) + hasil `routing.ts` + `volcanoStatus` (mock/magma). 
**Output**: `ContextPayload` (§6) — **persis bentuk mockup §hal2 + contoh JSON spec §4.1**. 
Aturan: 
- Selalu sertakan `telemetry.data_as_of` (jam WIB).
- `candidate_routes` = hasil `routing.ts` top-3 (id R1/R2/R3).
- `field_constraints` dari Quick Chips (vulnerable, transport, blocked).
- `volcano.source` = `"MAGMA Indonesia, PVMBG"` + `updated_at`.
- **`field_reports` WAJIB masuk payload** (§D11): laporan warga terbaru — tiap laporan membawa `id`, jenis (`type`), teks singkat, koordinat, timestamp (`reported_at`), `data_as_of` per laporan (freshness laporan dalam WIB), dan status verifikasi (`unverified`/`confirmed`). Jika tidak ada laporan, kirim `[]` (key tetap ada).
- **`hazard_chain` WAJIB masuk payload** (§D12): `hazardLayers` dari state di-map ke `HazardLayer[]` = status aktif per jenis bahaya (enum `HazardType` §6.1) + `linked_from` rantai bahaya (§1.2) — termasuk hazard status-only (MVP: `aktif`/`severity` saja, tanpa geometri).
- **Validasi** sebelum kirim LLM: shape-check (zod) → tolak field tak dikenal (aturan keamanan §7).

**Contoh JSON `ContextPayload` (v1.1 — sinkron dengan contoh JSON spec §4.1; bentuk otoritatif di repo ini, angka sesuai §6.3):**

```json
{
  "volcano": { "name": "Gunung Studi Kasus", "status_level": 3, "status_label": "LEVEL III (SIAGA)", "updated_at": "2026-12-08T10:00:00Z", "source": "MAGMA Indonesia, PVMBG" },
  "user_location": { "lat": -7.942, "lng": 112.953, "distance_to_summit_km": 8.4, "in_lahar_corridor": false, "in_ash_sector": false },
  "weather": { "summit_rain_mm_h": 18.5, "wind_direction_deg": 300, "wind_speed_ms": 8, "ash_sector_affected": true },
  "candidate_routes": [
    { "id": "R1", "target": "Balai Desa Aman A", "distance_km": 4.2, "eta_min": 12, "crosses_river": false },
    { "id": "R2", "target": "GOR Kecamatan Timur", "distance_km": 6.8, "eta_min": 19, "crosses_river": false }
  ],
  "field_constraints": { "group_size": 5, "vulnerable_members": ["lansia"], "transport": "motor", "blocked_segments": ["jembatan-kali-selatan"] },
  "field_reports": [
    {
      "id": "fr-0001",
      "type": "jembatan_terendam",
      "text": "jembatan Kali Selatan terendam, tidak bisa dilintas",
      "coords": [112.951, -7.946],
      "reported_at": "2026-12-08T09:42:00+07:00",
      "data_as_of": "09:42 WIB",
      "status": "unverified",
      "segment_id": "jembatan-kali-selatan"
    }
  ],
  "hazard_chain": [
    { "type": "aktivitas",  "active": true,  "severity": "high" },
    { "type": "krb",        "active": true,  "severity": "moderate", "linked_from": "aktivitas" },
    { "type": "abu",        "active": true,  "severity": "moderate", "linked_from": "aktivitas" },
    { "type": "asap",       "active": true,  "severity": "low",      "linked_from": "abu" },
    { "type": "lahar",      "active": true,  "severity": "moderate", "linked_from": "abu" },
    { "type": "blokir",     "active": true,  "severity": "low",      "linked_from": "lahar" },
    { "type": "awan_panas", "active": false, "severity": "low" },
    { "type": "guguran",    "active": false, "severity": "low" },
    { "type": "lava",       "active": false, "severity": "low" },
    { "type": "kebakaran",  "active": false, "severity": "low" }
  ],
  "telemetry": { "data_as_of": "11:00 WIB" }
}
```

### 5.5 Modul `fallbackRules.ts` (daftar if–then konkret)

**Output**: `DecisionCardData` = 4 string (Status Lokasi, Rute Pilihan, Penyesuaian, Wajib Dihindari) + `dataAsOf` + `source: "Deterministik"` . 
**Eval per aspek (first-match, urut)**:

```
STATUS_LOKASI (multi-hazard, §D12 — baca `hazard_chain`, bukan hanya mengejar lahar):
  IF user.inLaharCorridor AND rain_hulu > 20mm/h   → "Dekat alur lahar & hujan hulu tinggi — JAUHI bantaran, evakuasi segera."
  ELSE IF user.inAshSector                          → "Dalam sektor abu (barat laut) — waspadai jarak pandang & atap rapuh."
  ELSE IF distance_to_summit < radius_KRB_I          → "Dalam KRB I — zona rawan tertinggi, siap evakuasi."
  ELSE IF KRB aktif pada `hazard_chain` memuat user (KRB II/III)  → "Dalam KRB <level> — zona rawan, siapkan evakuasi."
  ELSE IF layer `asap`/visibilitas aktif (abu tebal, jarak pandang <10 m) → "Hujan abu/asap tebal — visibilitas rendah, hindari aktivitas luar, waspadai atap rapuh."
  ELSE IF ada `blokir` aktif dekat user (layer blokir ∪ laporan warga `confirmed` pada segmen sekitar) → "Jalan/jembatan <segmen> terblokir di dekat Anda — siapkan rute alternatif."
  ELSE                                               → "Luar zona rawan — tetap siaga, siapkan dokumen & kebutuhan."

RUTE_PILIHAN:
  base = routeOptions[0] (safetyScore tertinggi, !blocked)
  IF base.crossesLahar                              → naik ke routeOptions[1] (jangan potong lahar)
  IF ada field_reports blokir pada rute terpilih (segmen dari routeOptions[0]) → dialihkan ke opsi berikutnya (R2) + sebut nama segmen:
    "Jalur <Arah> ke <Shelter.name> (<km> km, ~<eta> mnt), dialihkan menjauhi <nama segmen/jembatan> (laporan warga <status verifikasi>). (v1.1 §D11)"
  IF vulnerableMembers AND transport=='jalan_kaki'  → prioritaskan rute terpendek & tanpa jembatan
  → "Jalur <Arah> ke <Shelter.name> (<km> km, ~<eta> mnt), <penjelasan pengalihan dari segmen tertutup>."

PENYESUAIAN:
  IF vulnerable ('lansia'/'difabel')                → "<nenek> + 1 pendamping naik motor ke Posko A (~<eta>), motor jemput anggota lain."
  ELSE IF transport=='jalan_kaki' AND distance>3km  → "Bagi perjalanan, titipkan barang berat di titik tengah."
  IF blocked_segments>0                             → "Jangan kembali ke <segmen tertutup>."

WAJIB_DIHINDARI:
  ALWAYS → "Jangan menyeberangi bantaran sungai."
  IF ash_expected                                   → "Jangan berteduh di bawah atap rapuh saat abu turun."
  IF ada field_report terbaru (≤30 mnt) soal visibilitas/abu tebal (jarak pandang <10 m) →
    "Perhatikan jarak pandang (<m> m, laporan warga <status verifikasi> — bukan data resmi PVMBG): pakai masker/kacamata, ikuti kendaraan di depan."
  IF transport=='motor'                             → "Gunakan masker/kaca, jaga jarak saat hujan abu."
```

**Aturan**: setiap string **hanya** memakai nama dari `candidate_routes`/`shelters` (anti-halusinasi). Ini adalah **sumber kebenaran** — LLM hanya boleh menulis ulang/menambah catatan, tidak mengubah fakta 4-poin ini.

### 5.6 Modul `magmaClient.ts` + Worker `ai-proxy.ts`

#### 5.6.1 `magmaClient.ts` (client, memanggil **hanya Worker**, tak pernah MAGMA langsung)
- Endpoint base: `WORKER_URL` (dari env; default `http://localhost:8787` saat dev lokal).
- `getVolcanoStatus() → Promise<VolcanoStatus>`:
  - `fetch(${WORKER_URL}/api/volcano/status)` → Worker balikan `{ status, mode:'mock'|'live', data_as_of, source }`.
  - **Mock mode** (Worker tanpa key): balikan `syntheticDataset.volcanoStatus` + `mode:'mock'`.
  - **Live mode**: Worker pakai token MAGMA (§5.6.2) → balikan data MAGMA riil + `source:'MAGMA Indonesia, PVMBG'`.
  - Error: fallback ke `syntheticDataset` + `mode:'mock'` + set `FallbackBanner` "Mode Studi Kasus".
- **Cache**: simpan respons + `data_as_of` di `localStorage` (TTL 60 mnt) → hormati "cache wajib" & kurangi beban API.

#### 5.6.2 Worker `ai-proxy.ts` (edge, server-side — satu-satunya yang pegang secret)
Env (di Cloudflare, **bukan** di repo): `MAGMA_APP_ID`, `MAGMA_SECRET_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, KV `magma_cache`.

**Alur token MAGMA (rate-limit aware)**:
1. `GET /api/volcano/*` → cek KV `magma_cache:token`. 
2. Jika kosong/expired (**TTL 55 mnt**, <1 jam) → `POST login(MAGMA, {appId, secret})` → simpan bearer ke KV. 
3. **Hindari double login**: kunci per kredensial; jika 401 → re-login **maks sekali** lalu retry.
4. Panggil endpoint MAGMA data (dari registry, §5.6.4) pakai `Authorization: Bearer <token>` → simpan respons + `updated_at` ke KV (cache).
5. **Rate-limit**: honor batas per-mnt/per-hari (dari docs MAGMA); bila 429 → backoff, balikan cached/`mock`. **Jangan** polling <3 dtk.
6. Jika `MAGMA_APP_ID` kosong → **mock mode** (balikan `syntheticDataset` + `mode:'mock'`).

**Endpoint registry (`/api/volcano/*`)** — bentuk stabil, isi path riil diisi saat docs MAGMA diterima:

| Endpoint | Guna | Mock saat tak ada key |
|----------|------|------------------------|
| `GET /api/volcano/status` | Status aktivitas + level (I–IV) | Gunung Studi Kasus, Level III SIAGA, updated 2026-12-08T10:00:00Z |
| `GET /api/volcano/summary` | Narasi aktivitas terkini | narasi mockup |
| `GET /api/volcano/krb` | Zona KRB I–III (opsional) | GeoJSON sintetis |

> **Open question (rekam di `OSSYWAY_OPEN_QUESTIONS.md`)**: path endpoint & bentuk respons MAGMA riil **belum diketahui** (docs dikirim bersama akses). Registry di atas adalah kontrak; saat kredensial tiba, isi path & map respons ke types §6 tanpa ubah UI.

**LLM Proxy (opsional)**: `POST /api/ai/answer` menerima `{ contextPayload, question }` → 
- Urut degrade: `Gemini (GEMINI_API_KEY) → Groq (GROQ_API_KEY) → Deterministik`. 
- Bila LLM ok: balikan `decision` (4-poin) + `aiSource:'gemini'|'groq'`. 
- Bila gagal/tak ada key: balikan `{ decision: fallbackRulesOutput, aiSource:'deterministik' }` (bukan error — UI tetap jalan).

### 5.7 Pipeline Python (`scripts/pipeline/`)

**Tujuan** (defer, tapi kode ada + terdokumentasi untuk poin keberlanjutan): regenerasi GeoJSON koridor dari sumber terbuka.

`fetch_hazards.py` (urutan):
1. `requests` ambil NASA FIRMS/EONET (anomali termal & abu) + Open-Meteo (hujan hulu + angin) + OSM road graph (versi mingguan).
2. Validasi + simpan `raw/` (JSON/CSV). Output: `raw/firms.json`, `raw/eonet.json`, `raw/openmeteo.json`, `raw/road_graph.geojson`.

`build_corridors.py` (urutan, `geopandas`+`shapely`):
1. Baca `raw/`. 
2. `turf.buffer`/`shapely.buffer` alur sungai berhulu kawah → **koridor lahar** (severitas dari hujan hulu).
3. Proyeksi **sektor abu** (kerucut arah angin dari puncak, `shapely` polygon berdasar `wind_direction_deg`).
4. `geopandas` simplify + `round(coords, 4)` + compact JSON. 
5. Tulis `public/data/volcano-studi-kasus.geojson` + update `manifest.json` (ukuran, `updated_at`, checksum, sumber). 
6. Jalankan `check-geojson-size.mjs` → **gagal build** jika >350KB.

`build_mock_dataset.py` (NEW, WAJIB jalan di MVP): generate **studi kasus sintetis** konsisten mockup (angka §D8), dipakai saat pipeline live belum tersedia. Ini sumber `public/data/*.geojson` default.

**`ingest-hazard-data.yml`**: `on: schedule: cron '*/60 * * * *'` (1 jam; boleh 1–3 jam) + `workflow_dispatch`. Job: checkout → python → `build_mock_dataset.py`/`build_corridors.py` → `check-geojson-size` → commit balik ke branch (atau R2, defer).

---

## 6. Skema Data

### 6.1 Types Utama (`src/lib/types.ts` — salin ke coder)

```ts
export type VolcLevel = 1 | 2 | 3 | 4; // I AMAN, II WASPADA, III SIAGA, IV AWAS
export interface VolcanoStatus {
  name: string; code: string;
  level: VolcLevel; levelLabel: string;      // "LEVEL III (SIAGA)"
  updated_at: string;                         // ISO
  source: string;                             // "MAGMA Indonesia, PVMBG"
  summary: string;
}

export type Severity = 'low' | 'moderate' | 'high' | 'critical';
export interface CorridorLayer {
  id: string;
  type: 'lahar' | 'ash' | 'krb';
  name: string;
  severity: Severity;
  active: boolean;
  geometry: Feature<Geometry>;                 // GeoJSON (dari public/data)
  data_source: string;
  updated_at: string;
}

// v1.1 §D12 — model ancaman multi-hazard (set layer berjenjang, §1.2)
export type HazardType =
  | 'aktivitas' | 'krb' | 'abu' | 'awan_panas' | 'guguran'
  | 'lava' | 'lahar' | 'blokir' | 'asap' | 'kebakaran';

export interface HazardLayer {
  type: HazardType;
  active: boolean;
  severity: Severity;
  linked_from?: HazardType;            // pemicu — rantai bahaya (§1.2)
  affects_routing?: boolean;           // dibaca routing.ts (§5.3)
  geometry?: Feature<Geometry>;        // opsional: hanya hazard ber-geometri (MVP: krb, abu, lahar, blokir; §D12)
}

// v1.1 §D11 — laporan lapangan warga (anekdotal, default unverified, tanpa auth/DB)
export interface FieldReport {
  id: string;
  type: 'jembatan_terendam' | 'jalan_longsor' | 'abu_tebal' | 'listrik_sinyal_padam' | 'lainnya'; // quick chips §1.3
  text: string;                        // teks bebas singkat, ≤140 huruf
  coords: [number, number];            // [lng, lat]
  reported_at: string;                // ISO
  data_as_of: string;                 // WIB — freshness per laporan (untuk konteks AI, §5.4)
  status: 'unverified' | 'confirmed'; // default 'unverified' → penalti skor; 'confirmed' → hard-block (§5.3)
  segment_id?: string;                // snapped via turf.nearestPointOnLine → GraphEdge.id (§5.3)
}

export interface Shelter {
  id: string; name: string;
  type: 'balai' | 'gor' | 'lapangan' | 'puskesmas' | 'posko';
  coords: [number, number];                    // [lng, lat]
  elevation_m: number; capacity: number;        // 800 dsb.
  status: 'AMAN' | 'PAPARAN_ABU' | 'TERDAMPAK' | 'PENUH';
  inLaharCorridor: boolean; inAshSector: boolean;
  facilities: string[];
  // dihitung routing.ts:
  distanceFromUserKm?: number; etaMin?: number;
}

export interface GraphNode { id: string; lng: number; lat: number; }
export interface GraphEdge { id: string; from: string; to: string; name: string; isBridge: boolean; lengthM: number; }
export interface RoadGraph { nodes: GraphNode[]; edges: GraphEdge[]; }

export interface RouteStep { instruction: string; distance_m: number; coords: [number, number][]; }
export interface RouteOption {
  id: string;                                   // R1, R2
  targetShelterId: string; targetName: string;
  distance_km: number; eta_min: number;
  crosses_river: boolean; crossesLaharCorridor: boolean; inAshSector: boolean;
  blocked: boolean; steps: RouteStep[];
  lineCoords: [number, number][];              // [lng,lat][] utk peta
  safetyScore: number;                         // 0..100
}

export interface ContextPayload {
  volcano: { name: string; status_level: number; status_label: string; updated_at: string; source: string };
  user_location: { lat: number; lng: number; distance_to_summit_km: number; in_lahar_corridor: boolean; in_ash_sector: boolean };
  weather: { summit_rain_mm_h: number; wind_direction_deg: number; wind_speed_ms: number; ash_sector_affected: boolean };
  candidate_routes: Array<{ id: string; target: string; distance_km: number; eta_min: number; crosses_river: boolean }>;
  field_constraints: { group_size: number; vulnerable_members: string[]; transport: string; blocked_segments: string[] };
  telemetry: { data_as_of: string };
  // v1.1 §D11 & §D12 — field baru, jangan hapus field di atas:
  field_reports: FieldReport[];        // laporan warga (id, jenis, teks, koordinat, timestamp, data_as_of, status) — boleh []
  hazard_chain: HazardLayer[];        // status aktif per jenis bahaya (HazardType, §1.2)
}

export interface DecisionCardData {
  title: string;            // "PANDUAN TERVERIFIKASI"
  dataAsOf: string;        // "Data Pukul 11:00 WIB"
  points: [string, string, string, string]; // [Status Lokasi, Rute Pilihan, Penyesuaian, Wajib Dihindari]
  aiSource: 'gemini' | 'groq' | 'deterministik' | 'fallback';
}

export interface TelemetryLog {
  layer: string; source: string; last_sync: string; // "42 mnt lalu"
  status: 'OK' | 'STALE' | 'ERROR'; updatedAt: string; geojsonSizeKb?: number;
}

// helpers GeoJSON
import type { Feature, Geometry } from 'geojson';
```

### 6.2 Aturan Ukuran & Format GeoJSON (`public/data/`)

- **Total < 350 KB** ( semua `*.geojson` di folder) → `scripts/check-geojson-size.mjs` assert; gagal build jika >350KB.
- Koordinat **round 4 desimal** (ketelitian ±11m, cukup).
- **Compact JSON** (tanpa spasi/indent).
- **Simplify** (Douglas-Peucker / `turf.simplify`, tolerance ≈ 0.0005°).
- Setiap file punya `properties` minimal: `id, name, data_source, updated_at`.
- `manifest.json`: `{ generatedAt, checksums, sizes: { [file]: kb }, totalKb, source, attribution: "MAGMA Indonesia, PVMBG / sumber terbuka", disclaimer: "Bukan kanal peringatan resmi PVMBG" }`.
- File: `volcano-studi-kasus.geojson` (Point kawah + Polygon KRB I/II/III + LineString lahar + Polygon sectorAbu), `road-graph.geojson` (FeatureCollection node+edge), `shelters.geojson` (FeatureCollection Point).

### 6.3 Angka Konsisten (WAJIP dipakai, dari mockup)

| Elemen | Nilai |
|--------|-------|
| Status | Level III (SIAGA) |
| Hujan hulu | **18.5 mm/jam** (display pill "18 mm/jam" rounding) |
| User → puncak | **8.4 km** |
| R1 Balai Desa Aman A | **4.2 km / 12 mnt**, bebas sungai lahar, elev 620 mdpl, luar KRB I–III |
| R2 GOR Kecamatan Timur | **6.8 km / 19 mnt**, kapasitas 800 jiwa, elev 540 mdpl |
| Lapangan Desa Barat | PAPARAN ABU, terdampak barat laut, dialihkan mesin routing |
| Anomali termal | 2 titik (NASA FIRMS) |
| Sinkron pipeline | EONET/FIRMS 42 mnt lalu [OK]; Open-Meteo 18 mnt lalu [OK]; OSM Versi Mingguan [OK] |
| Koordinat referensi | -7.942 / 112.953 (area studi kasus) |

---

## 7. Strategi AI

### 7.1 Arsitektur AI (Deterministik-First, LLM-Enhanced) — §D4
- **Sumber kebenaran** = `fallbackRules.ts` (selalu jalan, offline, anti-halusinasi).
- **LLM = enhancer** (opsional): menulis ulang 4-poin & menambah catatan, **tidak mengubah fakta**. 
- UI **identik** di mode live/fallback; hanya label `aiSource` + banner berubah.

### 7.2 System Prompt Guardrail (draft siap pakai — pakai apa adanya)

```
Kamu adalah "OSSYWAY Field AI" — pemandu evakuasi vulkanik yang bekerja
HANYA berdasarkan data terverifikasi yang diberikan. Menyimpulkan di luar
data DILARANG.

ATURAN KERAS:
1. Gunakan HANYA nama jalan/jembatan/posko/rute yang ada di field
   candidate_routes, shelters, dan field_constraints pada konteks.
   DILARANG mengarang nama apa pun di luar daftar tersebut.
2. Jika pengguna melapor hambatan baru, JANGAN kalkulasi ulang sendiri:
   mesin deterministik sudah rerouting. Jawab sesuai rute hasil engine.
3. Jawaban WAJIB ringkas, MAKSIMAL 4 Poin, urut & bernomor 1-4:
   1) Status Lokasi   2) Rute Pilihan   3) Penyesuaian Kondisi Kelompok   4) Hal yang Harus Dihindari
   Satu kalimat per poin, bahasa Indonesia sederhana, tanpa basa-basi.
4. Cantumkan "Data per <telemetry.data_as_of>". Jika >30 menit: tambahkan
   "data mungkin tertunda, konfirmasi ke petugas setempat".
5. DILARANG nasihat medis. DILARANG mengklaim kanal peringatan resmi PVMBG.
   Tutup jawaban: "Sumber: MAGMA Indonesia, PVMBG — bukan kanal peringatan resmi."
6. Jika konteks konflit/ kurang: nyatakan ketidakpastian & arahkan ke rute
   teraman yang terverifikasi (jangan menebak).
7. (v1.1 §D11) WAJIB mempertimbangkan field_reports terbaru di konteks.
   Saat menyebut dampak suatu laporan, cantumkan status verifikasinya:
   "laporan warga, belum diverifikasi" (unverified) atau
   "laporan warga terkonfirmasi" (confirmed). Sebut juga data_as_of
   laporan tersebut.
8. (v1.1 §D11) Laporan warga bersifat ANEKDOTAL dan TIDAK BOLEH menimpa
   / mengubah data resmi MAGMA/PVMBG (status, level, KRB, telemetri).
   Jika laporan warga konflit dengan data resmi, data resmi yang menang;
   nyatakan konfliknya secara eksplisit dalam jawaban.

Konteks (JSON ContextPayload) diberikan setelah prompt ini.
```

### 7.3 Format Jawaban 4-Poin
Persis §3.2: `PANDUAN TERVERIFIKASI (Data Pukul 11:00 WIB)` → 4 poin verbatim mockup. `DecisionCard` merender 4 poin + footer atribusi + badge `aiSource`.

### 7.4 Alur Fallback & Urutan Degrade
1. **Deterministik selalu** menghasilkan 4-poin (mesin local).
2. Worker coba LLM urut: `Gemini → Groq`. 
3. Jika LLM ok → balikan 4-poin yang **disetujukan dengan engine** ( Worker membandingkan; jika LLM melanggar nama/shelter → tolak, pakai engine).
4. Jika LLM gagal/tak ada key/429 → **turunkan** ke `fallbackRules` (bukan error). 
5. UI: `aiSource:'deterministik'|'fallback'` + `FallbackBanner` "Mode Fallback Siaga". 
6. Koneksi putus total → browser tetap pakai engine local (`routing.ts` + `fallbackRules.ts`) → **aplikasi tetap berfungsi offline** (keunggulan utama, poin inovasi).

---

## 8. Rencana 4 Hari (10–13 Des) + Checklist Submit

### 8.1 Pembagian & Paralelisasi (asumsi tim 3–4; jika solo, urut serial)

**Lanes (paralel):**
- **Lane A (Map/Routing)**: HazardMap, layers, routing.ts, block-segment, ShelterList.
- **Lane B (UI/Design)**: theme.css, Logo, komponen common, AppShell/Header/StatusBar, 4 pages shell.
- **Lane C (AI/Worker)**: contextBuilder, fallbackRules, DecisionCard, QuickChips, magmaClient, Worker ai-proxy, .env.example.
- **Lane D (Data/Pipeline/Docs)**: syntheticDataset + `public/data` GeoJSON + manifest, check-geojson-size, pipeline python, `API_MAGMA_USAGE.md`, README, npm audit, video.

**Serial (solo dev)**: B → A → C → D.

### 8.2 Task Harian + Definisi "Selesai"

**Hari 1 (10 Des) — Fondasi & Data** *(Lane B + D; briefing pagi: catat docs MAGMA saat kredensial tiba)*
- [ ] Scaffold Vite+React+TS+Tailwind; install `maplibre-gl, @turf/turf, lucide-react, react-router-dom`.
- [ ] `theme.css` (10 token) + tailwind mapping; `AppShell/Header/StatusBar/Logo`; routing 4 route + `_redirects`.
- [ ] `build_mock_dataset.py` → `public/data/*.geojson` (angka §6.3) + `manifest.json` + `check-geojson-size` pass.
- [ ] `types.ts` (§6.1).
- **Selesai**: `npm run dev` jalan; 4 route render dark theme; peta menampilkan gunung+KRB+lahar+ash+shelter statis; ukuran <350KB lolos.

**Hari 2 (11 Des) — Peta Interaktif + Routing** *(Lane A)*
- [ ] `HazardMap.tsx` + `layers.ts` (KRB, lahar, ash, route, user, legend).
- [ ] `routing.ts` (A* + Turf, §5.3) + `useHazardStore`.
- [ ] Pilih user (klik/GPS) + shelter → 2–3 route; "Tandai Jalan/Jembatan Tertutup" → reroute.
- [ ] Panel `LocationSummary` + `ShelterList` (label §3.1).
- **Selesai**: klik shelter → rute biru di peta; blok jembatan → rute hitung ulang; label persis mockup.

**Hari 3 (12 Des) — AI + Fallback + MAGMA Client + Worker** *(Lane C)*
- [ ] `contextBuilder.ts` (§5.4) + `fallbackRules.ts` (§5.5).
- [ ] `DecisionCard` + `ChatProbe`/`ChatThread`; alur kirim-umpan-jawab (§3.2, redesain 10 Des).
- [ ] `magmaClient.ts` (§5.6.1) + Worker `ai-proxy.ts` (§5.6.2) + LLM degrade.
- [ ] `.env.example` + validasi input (zod) + keamanan dasar.
- [ ] `FallbackBanner` + atribusi PVMBG di semua layar data.
- **Selesai**: tanya AI → 4-poin + timestamp; tanpa key → mock + fallback; Worker `wrangler dev` jalan.

**Hari 4 (13 Des) — Shelters + Data + Polish + Submit Prep** *(Lane D + final)*
- [ ] `/shelters` (filter + status + auto-divert) + `/data` (telemetri + sync log + size).
- [ ] `ingest-hazard-data.yml` + `fetch_hazards.py`/`build_corridors.py` (defer, kode ada).
- [ ] `npm audit` (hasil disimpan) + checklist keamanan §9.
- [ ] `README.md` + `docs/API_MAGMA_USAGE.md` + daftar komponen/lisensi + **video demo**.
- [ ] Uji E2E semua layar di mock mode; perbaiki label/spacing.
- **Selesai**: 4 layar lengkap; docs+video+audit siap; **submit sebelum 14 Des**.

### 8.3 Checklist Submit Final (sebelum 14 Des)
- [ ] **Kode** lengkap di repo; `npm run build` sukses.
- [ ] **Aplikasi bisa dijalankan/didemonstrasikan** (mock mode tanpa key) — rekam video.
- [ ] **Dokumentasi**: nama/deskripsi, masalah, fitur & cara kerja, **pemanfaatan API MAGMA**, teknologi, instalasi/pemakaian, tautan repo.
- [ ] `docs/API_MAGMA_USAGE.md`: alur bearer/cache/rate-limit/mock-live + endpoint registry + cara isi `.env` saat kredensial tiba.
- [ ] **Daftar komponen**: nama/versi/sumber/**lisensi** (semua open-source teridentifikasi).
- [ ] **`npm audit`** hasil (lampirkan; perbaiki yang critical).
- [ ] **Video demo** singkat (rekam semua 4 layar + AI + fallback + blocking).
- [ ] **Atribusi PVMBG** di setiap data vulkanik + "bukan kanal peringatan resmi PVMBG" + timestamp.
- [ ] `.env.example` ada; **tidak ada** secret/token di repo (cek `git grep`).
- [ ] Surat pengalihan HKI siap tanda tangan seluruh tim (Bagian 9).

### 8.4 Persiapan Kredensial & Akses (Checklist Pemilik — SIAPKAN SEBELUM 10 Des)

> Dua kategori terpisah: **(A) kredensial APLIKASI** (dipakai sistem saat deploy) dan **(B) akses OTOMASI** (dipakai orkestrator/CI agar kerja jalan remote tanpa intervensi manual). Mock-first (D1) menjamin **tidak ada satu pun yang menahan eksekusi Hari 1** — semua bersifat "isi saat tersedia".

**A. Kredensial Aplikasi (env Worker / `.env` — TIDAK boleh masuk repo):**

| # | Kredensial | Untuk | Didapat dari | Target siap | Jika belum ada |
|---|-----------|-------|--------------|-------------|----------------|
| A1 | `MAGMA_APP_ID` + `MAGMA_SECRET_KEY` | Live mode API MAGMA (20% integrasi) | Panitia (1 pasang/tim, bersama akses API) | Saat briefing 10 Des | **Mock mode** jalan penuh (D1); registry endpoint tinggal diisi |
| A2 | `GEMINI_API_KEY` (Google AI Studio) | AI enhancer LLM tier gratis | Daftar gratis, 2 menit | Hari 1 | Fallback deterministik (D4) — UI identik |
| A3 | `GROQ_API_KEY` | Cadangan LLM (urutan degrade §7.4) | Daftar gratis | Opsional | Lewati, Gemini→deterministik |
| A4 | `CLOUDFLARE_API_TOKEN` (Pages + Workers + KV) | Deploy HTTPS gratis + Worker proxy | Akun Cloudflare gratis | Sebelum 13 Des | Dev lokal (`wrangler dev`) sudah cukup untuk demo |
| A5 | `NASA_FIRMS_API_KEY` (MAP_KEY) — **opsional** | Pipeline live ambil titik panas FIRMS (`scripts/pipeline/`) | Daftar gratis di earthdata.nasa.gov | Sebelum 13 Des | **Tidak ada kunci = tanpa kunci**: EONET, Open-Meteo, Overpass/OSM, BMKG, DEM semuanya API terbuka tanpa autentikasi; data FIRMS pakai nilai sintetis/mockup di MVP (defer §2.2) |

**Catatan API (bukan cuma MAGMA):** MAGMA = satu-satunya API ber-kredensial yang **wajib** (aturan kompetisi, 20% integrasi). Sisanya — EONET, Open-Meteo, Overpass, BMKG, DEM — terbuka tanpa kunci; NASA FIRMS hanya punya kunci opsional gratis (A5). Seluruh fetch live API ini masuk pipeline GitHub Actions (B2), bukan ke client (kepatuhan & kecepatan).

**B. Akses otomasi (untuk kerja remote & pipeline tanpa intervensi manual):**

| # | Akses | Untuk | Status | Catatan |
|---|-------|-------|--------|---------|
| B1 | GitHub (`gh` CLI / token) | Push repo, buka PR, Actions cron pipeline | **Sudah ada** (akun `bangdhidotcom` terautentikasi di mesin ini) | Repo baru `ossyway` dibuat saat init |
| B2 | GitHub Actions secret (`MAGMA_*`, `LLM_*`) | Cron pipeline `ingest-hazard-data.yml` jalan terjadwal di cloud | Isi setelah A1–A3 ada | Pipeline tetap bisa dijalankan lokal via `python scripts/pipeline/*` |
| B3 | Cloudflare Pages deploy otomatis | `git push` → deploy live | Setelah A4 | Alternatif tanpa A4: build statis + GitHub Pages |
| B4 | Akses mesin / sesi orkestrator | Eksekusi penuh dari sesi ini (bekerja lokal di `E:\ossyway`) | **Sudah ada** | Tidak perlu kredensial tambahan — seluruh build/test jalan lokal |
| B5 | Akun Supabase | DB PostGIS | **TIDAK perlu MVP** (defer D6) | Jalur keberlanjutan saja |

**Aturan keamanan (wajib):** semua baris A masuk **env Worker/server saja**; repo hanya berisi `.env.example` dengan placeholder; sebelum submit jalankan `git grep -iE "(secret|token|key)"` untuk memastikan tak ada nilai nyata; `wrangler.toml`/CI memakai *encrypted secrets*, bukan file.

---

## 9. Rencana Pengujian

### 9.1 Unit Test (Vitest, target modul murni)
- `routing.ts`: A* rute terpendek; block 1 edge → rute berubah; `crossesLahar` terdeteksi via `lineIntersect`; `safetyScore` urut benar.
- `fallbackRules.ts`: tiap if-then (§5.5) → string 4-poin benar; hanya nama valid (anti-halusinasi).
- `contextBuilder.ts`: bentuk `ContextPayload` sesuai types; field tak dikenal ditolak (zod).
- `check-geojson-size`: assert <350KB (test positif & negatif).
- `magmaClient`: mock mode tanpa key → `mode:'mock'`; cache TTL bekerja.

### 9.2 Skenario QA Manual per Layar
- **`/`**: load → peta tampil; klik shelter → rute; blok jembatan → reroute; responsif mobile (panel sheet) & desktop.
- **`/assistant`**: pilih chip → kirim pesan contoh → 4-poin + timestamp; putuskan LLM (hapus key) → fallback banner, UI sama.
- **Laporan warga §D11 (v1.1)**: user kirim laporan "jembatan X tertutup" (quick chip `Jembatan Kali Selatan Tertutup` atau `Jalan Longsor / Tertutup Material` + teks ≤140 huruf) di `/assistant` → **marker "Laporan Warga" muncul di peta** (tooltip: jenis · jam WIB · status "belum diverifikasi") → laporan di-snap ke segmen (`turf.nearestPointOnLine` → `segment_id`) → **reroute deterministik terjadi** (rute terpilih menghindari segmen tersebut; status default `unverified` = penalti skor, `confirmed` = hard-block) → **jawaban 4-poin menyebut pengalihan** ("Rute Pilihan: … dialihkan menjauhi <jembatan X>, laporan warga belum diverifikasi") + **disclaimer laporan warga** di poin terkait & atribusi peta (§3.1) → data resmi MAGMA tetap tak berubah (§7.2 rule 8).
- **`/shelters`**: filter jarak/ambulans/status → daftar tersaring; kartu `PAPARAN_ABU` tampil catatan divert.
- **`/data`**: sync log, `2 titik FIRMS`, `18.5 mm/jam`, ukuran <350KB, atribusi PVMBG ada.
- **E2E mock mode**: tanpa key → semua layar berfungsi; tanpa internet → routing+fallback masih jalan.

### 9.3 Checklist Keamanan (7% Fungsionalitas)
- [ ] `.env.example` placeholder; **secret/token** hanya di Worker env (Cloudflare), **bukan** repo/client.
- [ ] `git grep` tidak menemukan `MAGMA_SECRET_KEY`/token nyata.
- [ ] HTTPS (bawaan Pages/Worker).
- [ ] Validasi input semua chat/parameter (zod) + batas ukuran.
- [ ] **Tidak ada** upload berkas / fungsi admin tanpa auth (design: memang tidak ada → compliant).
- [ ] Cache aktif + `updated_at`; **jangan** polling <3 dtk; hormati rate-limit.
- [ ] API **server-side** (Worker); browser tak pernah pegang secret.
- [ ] Atribusi + disclaimer + timestamp di semua data vulkanik.
- [ ] `npm audit` (dan `pip-audit` untuk pipeline) — lampirkan hasil; perbaiki critical.
- [ ] Semua dependensi open-source berlisensi jelas (daftar §8.3).

### 9.4 Cara Uji Tanpa Kredensial MAGMA
1. Jalankan Worker lokal: `npx wrangler dev` (tanpa `MAGMA_*` env). 
2. Client `getVolcanoStatus()` → dapat mock (`syntheticDataset`) + `mode:'mock'`. 
3. Uji UI lengkap (4 layar) dalam mock; `FallbackBanner` tampil "Mode Studi Kasus". 
4. Uji LLM: kosongkan `GEMINI/GROQ` → alur degrade ke `fallbackRules`. 
5. Uji routing/ETA/4-poin **tanpa network** (browser offline) → membuktikan keunggulan offline. 

---

## 10. Risiko & Mitigasi (wajib)

| # | Risiko | Kemungkinan | Dampak | Mitigasi |
|---|--------|------------|--------|----------|
| R1 | Kredensial MAGMA tak kunjung tiba / docs API telat | **Tinggi** | High | **Mock-first** (§D1): demo submit tanpa key; endpoint registry siap diisi saat tiba (§5.6.2). Rekam open question. |
| R2 | Deadline 4 hari tak cukup | **Tinggi** | High | Scope ketat §2 (IN/OUT); paralel lanes §8; defer D6; fokus "resep menang" §2.3. |
| R3 | LLM gratis habis/429 saat demo | Sedang | Medium | Degrade ke deterministik (§7.4); UI identik; banner fallback. |
| R4 | Koneksi lemah/putus saat demo (juri offline) | Sedang | High | Routing+fallback **local** (§D3); aplikasi berfungsi offline; GeoJSON kecil. |
| R5 | GeoJSON >350KB / berat muat | Sedang | Medium | simplify+round+compact; CI `check-geojson-size` gagal build jika melebihi; monitor `manifest`. |
| R6 | Endpoint/respons MAGMA tak sesuai asumsi | Sedang | Medium | Registry bentuk-stabil; map respons ke types tanpa ubah UI; mock sebagai fallback aman. |
| R7 | Hallusinasi AI → jawaban salah/merusak | Sedang | High | Deterministik-first (§D4); Worker memvalidasi LLM vs engine; tolak nama di luar data. |
| R8 | Secret key bocor ke repo/client → diskualifikasi | Rendah | **Kritikal** | Kunci di Worker env; `.env.example`; `git grep` pre-submit; pre-commit hook cek; jangan commit `.env`. |
| R9 | Fitur tak "menggunakan API MAGMA sebagai sumber utama" | Sedang | High | Status/level **selalu** lewat `magmaClient` (mock/live); `API_MAGMA_USAGE.md` eksplisit; atribusi PVMBG. |
| R10 | Tim tak paham kode saat presentasi (Bagian 9) | Rendah | Medium | Kode modular + komentar; docs; latihan presentasi Hari 4; semua orang review tiap modul. |
| R11 | Warna/logo tak sesuai spesifikasi (juri cek detail) | Rendah | Medium | Token 10 hex terkunci §4; logo path-level §4.4; review against mockup §hal1. |
| R12 | R2/Supabase live bikin demo rawan gagal | Sedang | Medium | **Defer** (§D6): MVP static + KV cache; DB = jalur keberlanjutan terdokumentasi. |
| R13 | Laporan warga keliru/palsu menyesatkan routing (§D11) | Sedang | Medium | Status default **`unverified` → hanya penalti skor**, bukan hard-block; **hanya `confirmed` hard-block** (§5.3); disclaimer UI ("Laporan warga = anekdot lapangan — bukan data resmi PVMBG", §3.1) & AI ("laporan warga, belum diverifikasi", §7.2 rule 7); **data resmi MAGMA tetap dominan** (§7.2 rule 8); bobot laporan terbaru lebih tinggi hanya untuk routing lokal. |
| R14 | Model multi-hazard (§D12) membuat dataset/scope meledak | Sedang | High | **MVP hanya 4 hazard ber-geometri** (`krb`, `abu`, `lahar`, `blokir` — + `asap` sebagai penalti derived dari `abu`); hazard lainnya (`awan_panas`, `guguran`, `lava`, `kebakaran`) = **status-only** (terdaftar di enum `HazardType` §6.1, tampil di `/data`, tanpa geometri) — aturan §D12 & tabel §1.2; poligon = jalur pengembangan (§2.2 OUT). |

---

## Lampiran A — Keputusan Paling Penting (ringkas untuk quick-sync tim)
1. **Mock-first**: demo 100% tanpa kredensial MAGMA; key tinggal isi `.env` (§D1).
2. **API MAGMA via Worker server-side** (bearer+cache+rate-limit) — kunci 20% integrasi & keamanan (§5.6).
3. **Routing deterministik local (A*+Turf)** — offline & "reroute sebelum AI" (§D3).
4. **AI Deterministik-First, LLM hanya enhancer** — anti-halusinasi, aman saat kuota habis (§D4).
5. **4 layar persis mockup** (label verbatim §3) — tulang punggung 25% dampak (§D10).
6. **Supabase/DB di-defer**, keberlanjutan lewat pipeline+docs (§D6).
7. **GeoJSON <350KB + CI guard** + angka konsisten mockup (§6.3).
8. **Atribusi PVMBG + disclaimer + timestamp** di semua data vulkanik (§9.3).
9. **Cloudflare Pages + BrowserRouter + `_redirects`** (HTTPS, gratis, deep-link aman) (§D5).
10. **Submit checklist** = kode+build, video, docs API MAGMA, daftar lisensi, npm audit, `.env.example` (§8.3).
11. **(v1.1 §D11) Laporan lapangan warga = sumber konteks setara data web/satelit** — quick chips + teks singkat di `/assistant`; default `unverified` (anekdotal, disclaimer, tidak menimpa data resmi MAGMA), `confirmed` = hard-block; snapping ke segmen + reroute deterministik (§5.3, §7.2 rule 7-8, §1.3).
12. **(v1.1 §D12) Model ancaman multi-hazard, layer set berjenjang (bukan koridor lahar tunggal)** — routing reaktif gabungan kondisi (koridor lahar ∪ sektor abu ∪ segmen blokir ∪ asap/visibilitas); MVP hanya 4 hazard ber-geometri, sisanya status-only (§1.2, §5.3, §6.1, R14).
