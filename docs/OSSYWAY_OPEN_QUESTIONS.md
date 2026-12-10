# OSSYWAY — Pertanyaan Terbuka (Open Questions)

Dokumen ini mencatat hal yang BELUM bisa diputuskan karena informasi belum
tersedia. Setiap entri: status, dampak, dan aksi saat informasi tiba.

## OQ-1 — Path & bentuk respons API MAGMA riil
- **Status:** MENUNGGU (dokumentasi API disampaikan bersama pemberian akses, sesuai Bagian 12 lampiran).
- **Dampak:** endpoint registry di `workers/ai-proxy.ts` memakai default
  `MAGMA_LOGIN_PATH=/api/auth/login` dan `MAGMA_STATUS_PATH=/api/volcano/status`
  beserta pemetaan `mapLiveStatus()` yang berbasis dugaan wajar.
- **Aksi saat tiba:** isi env `MAGMA_LOGIN_PATH` / `MAGMA_STATUS_PATH` (wrangler vars),
  sesuaikan `mapLiveStatus()` dengan bentuk respons sebenarnya, uji mode live,
  tanpa mengubah UI maupun `magmaClient.ts` (kontrak sudah stabil).

## OQ-2 — ID binding KV `magma_cache`
- **Status:** MENUNGGU — `wrangler.jsonc` masih berisi placeholder `REPLACE_WITH_KV_NAMESPACE_ID`.
- **Aksi:** jalankan `npx wrangler kv namespace create magma_cache`, tempelkan ID.

## OQ-3 — Tautan repository GitHub
- **Status:** MENUNGGU — repo belum dibuat/published; README memakai placeholder.
- **Aksi:** `git init` → push ke repo publik → isi tautan di README + formulir dokumentasi submit.

## OQ-4 — Nominal hadiah & detail final kompetisi
- **Status:** TIDAK disebutkan pada dokumen peraturan 9 halaman yang tersedia.
- **Dampak:** tidak ada — hanya pelengkap dokumen.
