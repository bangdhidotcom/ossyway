# QA_REPORT — OSSYWAY (MAGMA API Hackathon 2026)

**Peran:** QA Independen (tidak memperbaiki — hanya melaporkan temuan).
**Repo:** `E:\ossyway` · **Tanggal:** 10 Des 2026 · **Referensi:** `docs/BLUEPRINT_OSSYWAY.md` (§3 layar, §4 design system, §5 modul, §6 data, §8.3 checklist submit, §9 pengujian).
**Cakupan klaim diverifikasi:** build/dev 4 rute, `public/data` 8 file 13,8 KB + manifest, angka mockup, modul `src/lib` (routing/fallbackRules/contextBuilder/magmaClient), label UI verbatim, keamanan (7%), kepatuhan data, pipeline, `npm audit`.

> Catatan metodologi: sumber kode **berubah selama QA** (sesi paralel masih menulis `src/state/`, `HazardMap`, dll.). Semua temuan di bawah diklaimkan terhadap **state terkini** saat diuji; artefak HMR transien (error provider saat reload cepat) **dibedakan** dari bug nyata (uji pemuatan bersih). `public/data` dikembalikan ke state mockup asli setelah tes pipeline (diverifikasi byte-identik + `generated_at` asli `2026-12-09T12:22:18Z`).

---

## 1. Verifikasi klaim "sudah selesai" (jangan percaya — periksa)

| Klaim | Status | Bukti |
|---|---|---|
| `npm run build` exit 0 | ✅ LULUS | 2× jalan, `EXIT_CODE=0`. Guard ukuran + `tsc` (strict) + `vite build` semua hijau. (Build awal sempat warning "empty chunk: turf" — **transien**, hilang di build akhir karena Lane A/C sudah mengimpor turf.) |
| `npm run dev` jalan, 4 rute | ✅ LULUS | Vite siap di `http://127.0.0.1:5199`; `/`, `/assistant`, `/shelters`, `/data` render; deep-link `/data` = 200. |
| `public/data` 8 file, 13,8 KB + manifest | ✅ LULUS | 8 file, `manifest.total_kb=13.8` (guard menghitung 17.3 KB termasuk `manifest.json`+`hazard_layers.json`). Jauh di bawah 350 KB. |
| Angka mockup (R1 4,2/12 · R2 6,8/19 · user 8,4 · hujan 18,5 · LEVEL III SIAGA · 2 FIRMS) | ✅ LULUS | `[assert OK] user->puncak 8.39; R1 4.2/12; R2 6.8/19; R3 3.1/9` dari `build_mock_dataset.py`; cocok di `Data.tsx`, `Header` pill, `manifest`. |
| Modul `src/lib` lolos verifier | ✅ LULUS (diverifikasi ulang) | Verifier temporer milik coder diuji ulang **oleh QA** terhadap source asli `E:\ossyway\src\lib` via **82 kasus adversarial** (esbuild-bundled, Node 24): **82/82 PASS** — routing (3 opsi, reroute blokir, confirmed hard-block, unverified penalti−15, snap, edge-case graph kosong, deterministik, ETA moda), fallbackRules (4 poin + seluruh rule if-then + anti-halusinasi), contextBuilder (validasi, tolak field tak dikenal, throw, toWibTimeLabel), magmaClient (worker down/500/hang/bentuk-jahat → fallback mock, tak pernah telepon MAGMA langsung). |

**Kesimpulan klaim:** semua klaim inti **terverifikasi benar**. Tidak ada klaim palsu.

---

## 2. Hasil tes per kategori

### 2.1 Gate build
- `npm run build` → **exit 0**, 2038 modul, chunk: `index ~305 KB`, `turf 310 KB`, `maplibre 1.054 MB`, CSS 84 KB. Guard `check-geojson-size` **LULUS** (17,3 KB < 350 KB).
- Tidak ada warning nyata di build akhir. ✅

### 2.2 Unit/behavior modul `src/lib` (82 kasus)
- routing: **17/17 PASS** · fallbackRules: **20/20 PASS** · contextBuilder: **18/18 PASS** · magmaClient: **13/13 PASS** (+3 sub-check deterministik/timeout). **Total 82/82 PASS, 0 FAIL.**
- Skenario kunci yang terbukti benar:
  - 3 opsi rute R1/R2/R3 dengan angka mockup persis; urut `safetyScore` desc; deterministik (2 run identik).
  - Reroute saat `userBlockedEdges=['e01']` → hanya rute Lapangan Barat tersisa (jalur timur terpotong).
  - Laporan warga `confirmed` pada segmen → **hard-block** (GOR keluar dari opsi). Laporan `unverified` → **bukan hard-block**, skor dipotong **−15** (dibuktikan selisih 80→65).
  - Snapping laporan tanpa `segment_id` → segmen terdekat benar (`e04`).
  - Graph kosong / shelter kosong / `aStar(start==goal)` / node tak dikenal → aman (tak melempar).

### 2.3 UI di browser (Playwright, pemuatan bersih)
Semua label verbatim §3 **ADA**:
`Status: WASPADA LINTASAN` · `Tanya AI Asisten Lapangan` · `! Tandai Jalan / Jembatan Tertutup` · `OPSI TITIK KUMPUL TERDEKAT` · `PANDUAN TERVERIFIKASI` · `DIREKTORI TITIK AMAN` · `DATA SATELIT & STATUS` · legend `Layer Aktif: Koridor Lahar | Sektor Abu | Rute Aman | Titik Anda` · pill `LEVEL III (SIAGA) · Hujan Hulu: 18 mm/jam` · atribusi `MAGMA Indonesia, PVMBG · Bukan kanal peringatan resmi PVMBG`.

Perilaku yang terbukti bekerja:
- Navigasi 4 rute + deep-link `/data` 200. Klik shelter → terpilih (rute primer). Tombol Tandai → mode aktif (overlay + `aria-pressed`).
- `/shelters`: filter jarak `≤3 km` → empty state; filter zona `Paparan Abu` → hanya Lapangan; filter `Akses Ambulans` → hanya GOR; `Tampilkan di peta` → kembali ke `/`.
- `/assistant`: 4-poin deterministik live + badge `Deterministik`; alur `Kirim` → `Mode Fallback` saat Worker down (§7.4, UI tetap tampil); form laporan warga → ack + disclaimer "bukan data resmi PVMBG".
- Layout mobile-first (390×844): **tidak ada horizontal overflow** di ke-4 rute; panel turun jadi sheet di bawah peta.
- Peta menggambar set layer §D12 (KRB konsentris, sektor abu putus-putus, koridor lahar+buffer, jalan, segmen blokir merah, rute R1–R3, titik user, marker laporan).

### 2.4 Kepatuhan keamanan (7%)
- **Tidak ada secret bocor.** Nilai nyata GEMINI/GROQ/CF/R2/FIRMS **hanya** di `.env`; absen di `package.json`, `src/`, `docs/`, `scripts/`, `.github/`, `.env.example`. Pindaian pola generik (`ghp_`, `AIza`, `AKIA`, `sk-`, `hf_`) = kosong. ✅
- `.gitignore` mengecualikan `.env`; `.env.example` = placeholder kosong saja; `wrangler.jsonc` memakai `secret put` (bukan hard-code). ✅
- Klien **hanya** memanggil `WORKER_URL` (`/api/volcano/status`, `/api/ai/answer`) + asset statis `manifest.json`; tak pernah endpoint MAGMA langsung. ✅
- Tidak ada fitur upload/admin. ✅
- **Verdict keamanan: LULUS.**

### 2.5 Kepatuhan data
- `public/data` = 17,3 KB total (< 350 KB) ✅; `manifest.json` lengkap (ukuran, checksum sha256, `updated_at`, sumber, `attribution`+`disclaimer`) ✅; atribusi "MAGMA Indonesia, PVMBG" + "Bukan kanal peringatan resmi PVMBG" ada di `Attribution`, `DecisionCard`, popup peta, form laporan ✅.

### 2.6 Pipeline
- `build_mock_dataset.py` → **exit 0**, deterministik (re-run: 7 file byte-identik, hanya `manifest.generated_at` berubah — sesuai dokumentasi skrip). ✅
- `fetch_hazards.py` → **exit 0, graceful** (EONET gagal DNS → marker; Open-Meteo ok; tanpa `requests` juga exit 0 + marker). ✅
- `build_corridors.py` → **exit 0, graceful tanpa geopandas** (fallback stdlib). **TAPI** lihat temuan D1.
- Workflow YAML **valid** (struktur, `cron '*/60 * * * *'`, `workflow_dispatch`, `permissions.contents:write`, **tanpa secret kosong** yang bikin gagal). ✅

### 2.7 `npm audit`
- **`found 0 vulnerabilities`** (critical 0 / high 0). ✅
- Catatan minor: `npm warn` `.npmrc allow-scripts` diabaikan karena `package.json` mendeklarasikan `allowScripts` (harmless).

---

## 3. Tabel temuan

| ID | Severitas | File : baris | Deskripsi | Saran fix |
|----|-----------|--------------|-----------|-----------|
| **D1** | **TINGGI** | `scripts/pipeline/build_corridors.py` : 200–221 | **Jebakan integritas dataset.** Jalur live menulis `public/data/ash_sector.geojson` (angin riil, contoh run QA: `189°` vs mockup `300°`), `lahar_corridors.geojson` (buffer jalan OSM riil), dan patch `manifest.json` — **mengganti angka mockup §6.3** yang jadi dasar semua UI. CI aman (diakhiri `build_mock_dataset.py` yang memulihkan), tetapi **menjalankan `fetch_hazards.py`+`build_corridors.py` secara lokal** (disarankan §8.4-B2) akan mengontaminasi `public/data` + `manifest` secara diam-diam sebelum demo/commit. | Gate penulisan live di balik flag env (mis. `OSSYWAY_LIVE=1`) ATAU tulis ke dir staging; jangan overwrite `public/data` mockup secara default. Dokumentasikan "selalu `build_mock_dataset.py` terakhir". |
| **D2** | SEDANG | `scripts/pipeline/fetch_hazards.py` : 39–44, 101–105 | Param FIRMS memakai `str(float)` → `areaMaxLong1=113.10300000000000001` (artefak float) → **HTTP 400**. Road graph Overpass mengembalikan **0 way** (query/BBOX tak tervalidasi). Jalur live tak pernah benar-benar berfungsi end-to-end. | Bulatkan BBOX `f"{x:.4f}"`; validasi respons (400/0-way → log + marker, bukan diam). Uji jalur live sekali sampai benar. |
| **U1** | RENDAH | `src/lib/magmaClient.ts` : 110–129 ; efek di `src/state/hazardStore.tsx` : 118–133 | Tanpa Worker, tiap pemuatan halaman memunculkan **2× `ERR_CONNECTION_REFUSED`** di console (StrictMode). By-design fallback, tetapi juri yang buka devtools akan melihat error merah. | Preflight/`debug`-level logging, atau jalankan `wrangler dev` saat demo agar bersih. |
| **V1** | RENDAH | `src/components/chat/DecisionCard.tsx` : 24–33 | Label poin di-heuristik via `splitPointLabel` + `POINT_LABELS[2]='Penyesuaian Lansia'` di-hardcode, padahal `fallbackRules` bisa menghasilkan `Penyesuaian Difabel/Kondisi Kelompok`. Rapuh bila teks poin kebetulan diawali kata label. | Kembalikan `label[]` eksplisit dari `fallbackRules` (jangan parse string). |
| **V2** | INFO | `src/pages/Assistant.tsx` (DecisionCard) vs BLUEPRINT §3.2 | 4-poin yang tampil = **teks mesin deterministik** (§5.5), bukan kalimat verbatim mockup §3.2 (mis. mockup `Status Lokasi: 8.4 km dari puncak…` vs mesin `Status Lokasi: Jalan/jembatan … terblokir…`). Sesuai desain (§D4 engine = sumber kebenaran), tapi demo tak akan cocok literal dengan mockup. | Samakan ekspektasi juri / update mockup §hal2, atau catat di `API_MAGMA_USAGE`. |
| **H1** | RENDAH (hygiene) | `repro6.mts`, `repro6.mjs`, `ossyway-home.png`, `etc.txt`, `notes_*.md`, `raw/`, `__pycache__/` (root & `scripts/pipeline`) | Sampah dev di root + `raw/` & `__pycache__` **tidak di-gitignore** → risiko ke-commit saat init repo / submit. | Bersihkan sebelum submit; tambahkan `raw/`, `__pycache__/`, `*.png` scratch ke `.gitignore`. |
| **H2** | RENDAH (hygiene) | `src/state/hazardStore.tsx`, `src/components/chat/FieldReportForm.tsx` | Vite "Could not Fast Refresh" (campur export komponen & konstanta/hook) — **dev-only**, tak memengaruhi build produksi. | Pisahkan hook/konstanta ke modul terpisah bila ingin HMR mulus. |

**Ringkas: 0 KRITIKAL · 1 TINGGI (D1) · 1 SEDANG (D2) · 4 RENDAH (U1, V1, H1, H2) · 1 INFO (V2).**

---

## 4. Coverage gaps (tak bisa / tak diuji)
- **Worker `ai-proxy.ts` tidak di-deploy/di-jalankan** (`localhost:8787` down). Alur *live* MAGMA/LLM (bearer, KV cache, rate-limit, degrade Gemini→Groq) **belum teruji runtime** — hanya teruji bahwa klien graceful saat Worker down. Butuh `wrangler dev` + (opsional) key untuk uji penuh.
- **Jalur live pipeline** (D2) hanya teruji hingga "fetch gagal → marker"; tak ada uji sukses end-to-end karena EONET DNS diblokir & Overpass 0-way di lingkungan ini.
- **Deep-link produksi** (`public/_redirects` di Cloudflare Pages) diverifikasi secara konten, **bukan** di-hosting Pages nyata.
- UI interaktif laporan-warga → **marker peta** (klik marker di kanvas) tak bisa dipukul presisi via koordinat pixel; sudah diverifikasi di level store/routing (snap + reroute) + form + disclaimer.

---

## 5. VERDICT GATE

**PASS** — MVP lolos gate QA untuk submit: build exit 0, 4 layar berfungsi penuh di mock mode tanpa key, label verbatim §3 lengkap, keamanan 7% bersih (0 secret bocor, API server-side), data <350 KB + manifest + atribusi PVMBG, pipeline deterministik & workflow valid, `npm audit` 0 kerentanan, dan 4 modul inti lolos 82/82 kasus adversarial.

**Prasyarat sebelum 14 Des (bisa dikerjakan ±1–2 jam):**
1. **D1 (tinggi):** kunci jalur live `build_corridors.py` agar tak mengontaminasi dataset mockup saat run lokal — atau tetapkan aturan "selalu `build_mock_dataset.py` terakhir" di `README`.
2. Bersihkan sampah dev + perkuat `.gitignore` (H1).
3. Opsional: jalankan `wrangler dev` saat demo untuk menghilangkan error merah console (U1).

Tidak ada temuan KRITIKAL yang memblokir submit.
