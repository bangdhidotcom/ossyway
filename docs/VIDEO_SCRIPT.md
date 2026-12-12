# Naskah Video Demo OSSYWAY (§8.3 checklist submit)

**Durasi target**: 2–3 menit · **Sumber perekaman**: situs live https://ossyway.pages.dev
(atau `npm run dev` lokal bila ingin memperagakan mode offline) · **4 layar + AI + fallback + blocking**.

Rekam layar penuh 1440×900 (atau 1280×720), tanpa suara (subtitle teks cukup).

## A. Pembuka — Peta Koridor (±25 dtk)

1. Buka `https://ossyway.pages.dev` → splash "Memuat jaringan peta…" → peta muncul.
2. Tunjukkan banner biru **"Status Langsung MAGMA"** (status live per 11 Des 2026) + StatusBar
   `"Diperbarui 11 Desember 2026 · diambil <jam> WIB"` (kesegaran data live, bukan jam pipeline)
   + atribusi `Sumber: MAGMA Indonesia, PVMBG · bukan kanal peringatan resmi PVMBG`.
3. Arahkan kursor ke lapisan: KRB I–III, sektor abu, koridor lahar (LayerLegend).
4. Zoom/pan sedikit — tunjukkan jaringan jalan OSM nyata (bukan garis karangan).
   *Subtitle*: "Jaringan jalan 1.672 km & 6 titik kumpul dari OpenStreetMap — riil."

## B. Rute Aman + Blocking (±35 dtk)

1. Klik salah satu **Titik Kumpul** (mis. "SDN Argosari 01") → panel rute tampil:
   jarak + ETA (mis. 16,3 km · 47 mnt) → garis rute biru di peta.
   *Subtitle*: "A* dua-fase di 6.751 edge: fase-1 hanya jalan, fase-2 jalur darurat."
2. Klik tombol **"Tandai Jalan / Jembatan Tertutup"** → pilih segmen di peta
   (atau pakai Quick Chip "Jembatan Terendam") → **reroute instan** terjadi:
   rute baru + label detour/diagnosis.
   *Subtitle*: "Blokir segmen → perhitungan ulang deterministik <1 detik, offline."
3. Tunjukkan chip status rute (aman / potong lahar / di sektor abu).

## C. Asisten AI 4-Poin (±35 dtk)

1. Buka `/assistant`.
2. Klik Quick Chip contoh (**"Jalan Longsor / Tertutup Material"**) + kirim pertanyaan
   (mis. "Aman bawa lansia ke Argosari?").
3. Tampilkan **kartu keputusan**: 4 poin (Status Lokasi · Rute Pilihan · Penyesuaian ·
   Wajib Dihindari) + timestamp + tombol "Lihat di peta".
4. Tunjukkan badge sumber jawaban (LLM Gemini/Groq atau "deterministik").
   *Subtitle*: "Deterministik-first anti-halusinasi; LLM hanya memperkaya bahasa."

## D. Direktori Titik Aman (±20 dtk)

1. Buka `/shelters` — 6 titik kumpul riil (SMP Satu Atap, SDN Argosari 01/02,
   Ngadirejo, Wonokerto, Cemorotigo) dengan **elevasi nyata** (1.584–2.104 mdpl) + ETA.
2. Pakai filter **Maks Jarak** dan **Akses Ambulans** → daftar tersaring.
   *Subtitle*: "Nama & koordinat OSM, elevasi Open-Meteo, jarak = Haversine."
3. Klik **"Tampilkan di peta"** pada salah satu kartu → peta kembali ke `/` dan
   membungkus **garis putus-putus kuning** dari posisi Anda ke titik kumpul itu
   (zoom pas), tombol **"Reset ke rute pilihan"** muncul di pojok kiri atas peta.
   Klik Reset → garis hilang, peta kembali membungkus rute pilihan.
   *Subtitle*: "Zoom pas ke tujuan — satu ketuk untuk kembali ke rute pilihan."

## E. Transparansi Data (±15 dtk)

1. Buka `/data` — telemetri: FIRMS [OK · live], hujan [OK · live], zona bahaya
   BROMO dari MAGMA; **OSM Road Graph [OK] Sinkron 10 Des 2026**; ukuran GeoJSON (14,2 KB < 350 KB).
   *Subtitle*: "Status jujur per sumber — tanpa angka fiktif."

## F. Fallback Siaga (±20 dtk)

1. DevTools → Network → **Offline** (atau cabut koneksi).
2. Ulangi pertanyaan Asisten → jawaban 4-poin **tetap tampil** (fallback deterministik)
   + banner status koneksi.
   *Subtitle*: "Mode Fallback Siaga: panduan tetap jalan saat jaringan putus."

## G. Multi-Gunung, Lokasi & Peringatan (±30 dtk) — fitur baru 12 Des

1. Di tab **Lokasi**: tunjukkan badge lokasi aktif (`IP · Surabaya…` / `GPS`) + tombol
   GPS/IP + **riwayat lokasi** (untuk posko).
   *Klik tombol **IP** → peta ikut terbang ke titik terbaru (badge + jarak dari puncak berubah).*
   *Subtitle*: "GPS/IP/riwayat — peta selalu mengikuti posisi terbaru Anda."
2. Klik area **Merapi** → peta terbang ke puncak Merapi, jaringan jalan & titik kumpul
   berganti (panel "memuat…" sebentar). *Subtitle*: "4 area graph OSM: Bromo, Merapi,
   Semeru, Sinabung — rute ikut lokasi aktif."
3. Scroll ke **Direktori Gunung**: "69 terpantau · live MAGMA" + badge level (L2/L3);
   gunung tanpa graph ditandai jujur "pengembangan lanjutan".
4. Buka `/data`: "Lokasi aktif: -7,2492, 112,7508 · sumber IP" — hujan, FIRMS, zona
   bahaya ikut lokasi itu. *Subtitle*: "Semua data mengikuti lokasi aktif."
5. Klik **AKTIFKAN** pada "Peringatan Lokal" → izin notifikasi → konfirmasi.
   *Subtitle*: "Peringatan lokal tanpa server push — dibunyikan saat level naik."

## H. Penutup (±10 dtk)

- Tampilkan URL live + repo GitHub + baris "APK Android: `gradlew assembleDebug`".
- Disclaimer: "Bukan kanal peringatan resmi PVMBG — ikuti petugas setempat."

---

### Checklist perekaman

- [ ] 4 layar tampil semua (peta, asisten, shelters, data)
- [ ] Pindah area (Merapi) → graph/rute berganti + direktori 69 gunung live
- [ ] Lokasi aktif (IP/GPS) → data `/data` ikut berubah
- [ ] Peringatan lokal: tombol AKTIFKAN → izin notifikasi
- [ ] AI terjawab (badge sumber terlihat)
- [ ] Blocking → reroute terekam
- [ ] Fallback offline terekam
- [ ] Atribusi PVMBG & "bukan kanal peringatan resmi" terbaca jelas
- [ ] Durasi ≤ 3 menit, tanpa suara bising, tanpa data pribadi
