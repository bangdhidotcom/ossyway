# OSSYWAY — Pertanyaan Terbuka (Open Questions)

Dokumen ini mencatat hal yang BELUM bisa diputuskan karena informasi belum
tersedia. Setiap entri: status, dampak, dan aksi saat informasi tiba.

## OQ-1 — Path & bentuk respons API MAGMA riil
- **Status:** ✅ **SELESAI (11 Des 2026)** — dokumentasi resmi diterima sebagai tautan
  Postman Documenter di `.env` ("MAGMA - OPEN API v2 (Public)", PVMBG:
  <https://documenter.getpostman.com/view/8106830/2sBY4Mu1rW>).
- **Aksi yang sudah dijalankan:** env `MAGMA_BASE_URL=https://vsi.esdm.go.id/data`,
  `MAGMA_LOGIN_PATH=/api/login/stakeholder` (kredensial via **query param**
  `app_id`/`secret_key`), `MAGMA_STATUS_PATH=/api/v2/volcano/list` (+ VAR `:code`);
  `mapLiveStatus()` diganti mapper `findVolcano()`/`fetchVarSummary()` sesuai
  skema `ga_code`/`ga_status`/`since` dan `laporan_terakhir`. Uji live 11 Des:
  `mode:"live"` — Bromo LEVEL II (WASPADA), laporan VAR 10 Des 2026.
  Endpoint `/api/volcano/location` (Geohazard `my-location`) & `/api/weather`
  (Open-Meteo) ditambahkan; panggilan ke path tak-terdokumentasi dihapus.

## OQ-2 — ID binding KV `magma_cache`
- **Status:** ✅ **SELESAI (10 Des 2026)** — namespace dibuat; ID
  `c55abd961fca42159451761eb410865f` tertempel di `wrangler.jsonc`.

## OQ-3 — Tautan repository GitHub
- **Status:** ✅ **SELESAI (10 Des 2026)** — repo publik
  <https://github.com/bangdhidotcom/ossyway> terpasang di README + build Pages.

## OQ-4 — Nominal hadiah & detail final kompetisi
- **Status:** TIDAK disebutkan pada dokumen peraturan 9 halaman yang tersedia.
- **Dampak:** tidak ada — hanya pelengkap dokumen.

## Catatan penting (11 Des 2026)
- Masa berlaku kredensial MAGMA: `expired_at = 2026-12-13 00:00:00 UTC`
  (**13 Des 2026 07:00 WIB**, `days_remaining: 2`). Setelah itu login → 403 dan
  Worker otomatis jatuh ke `mode:'mock'` dengan banner "Data Bahaya Cadangan"
  (kopy jujur, aplikasi tetap jalan). Bila butuh live melewati 13 Des 07:00 WIB,
  minta perpanjangan kredensial ke panitia.
