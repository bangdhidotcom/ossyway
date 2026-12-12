// ============================================================================
// OSSYWAY — workers/ai-proxy.ts (BLUEPRINT §5.6.2)
//
// Cloudflare Worker edge = SATU-SATUNYA pemegang secret (MAGMA App ID/Secret,
// kunci LLM). Browser tidak pernah memanggil API MAGMA langsung (aturan
// kompetisi Bagian 2 lampiran: permintaan API wajib dari sisi server).
//
// Endpoint:
//   GET  /api/volcano/status    — status aktivitas + level (mock/live)
//   GET  /api/volcano/summary   — narasi aktivitas terkini
//   GET  /api/volcano/krb       — penanda KRB (peta statis di sisi klien)
//   GET  /api/volcano/location  — zona bahaya per koordinat (Geohazard
//                                 Location Awareness, tanpa token)
//   GET  /api/weather           — curah hujan & angin terkini (Open-Meteo)
//   GET  /api/geoip             — lokasi klien dari IP (request.cf, tanpa kunci)
//   GET  /api/firms             — jumlah titik panas NASA FIRMS (3 hari)
//   POST /api/ai/probe          — umpan terarah (probe) untuk chat /assistant:
//                                 LLM → deterministik (LOCAL_PROBE, §D4)
//   POST /api/ai/answer         — LLM enhancer + jawaban probe, urut degrade
//                                 Gemini -> Groq -> Deterministik (§7.4)
//   GET  /                      — self-info (mode + daftar endpoint)
//
// Mock-first (§D1): tanpa MAGMA_APP_ID → mode 'mock' memakai dataset sintetis
// yang sama dengan sisi klien (single source of truth).
//
// Dokumentasi resmi diterima 11 Des 2026 (Postman "MAGMA - OPEN API v2",
// PVMBG — tautan di .env). Kontrak yang dipakai:
//   login   POST /api/login/stakeholder?app_id={UUID}&secret_key={JWT}
//           → {token, type, days_remaining, expired_at}; sukses ≤1×/jam,
//           gagal ≤10×/jam (429 + Retry-After)
//   status  GET /api/v2/volcano/list (array: ga_code, ga_nama_gapi, ga_status,
//           lat/lon/elev, since) + GET /api/v2/volcano/var/:code (laporan)
//   lokasi  GET /api/public/geohazard/my-location?lat&lng (TANPA token)
// HANYA endpoint terdokumentasi yang dipanggil (aturan kompetisi Bagian 5).
// ============================================================================
import { MOCK_DATA_AS_OF, SYNTHETIC_VOLCANO_STATUS } from '../src/lib/syntheticDataset';
import { LOCAL_PROBE, normalizeProbe, type ProbeSpec } from '../src/lib/probe';

// ---------------------------------------------------------------------------
// Tipe minimal (tanpa dependensi @cloudflare/workers-types agar berdiri sendiri
// dan bisa diuji langsung di Node untuk QA).
// ---------------------------------------------------------------------------
interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface Env {
  /** Kredensial MAGMA (dari `wrangler secret put`, BUKAN di repo). */
  MAGMA_APP_ID?: string;
  MAGMA_SECRET_KEY?: string;
  /** Kunci LLM gratis (opsional — tanpa ini = deterministik). */
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  /** MAP_KEY NASA FIRMS (server-side; dipakai endpoint /api/firms). */
  NASA_FIRMS_API_KEY?: string;
  /** Kunci FIRMS dipakai pipeline GitHub Actions, bukan Worker ini. */
  /** Endpoint MAGMA (dokumentasi resmi 11 Des 2026 — diset di wrangler.jsonc). */
  MAGMA_BASE_URL?: string; // default: https://vsi.esdm.go.id/data
  MAGMA_LOGIN_PATH?: string; // default: /api/login/stakeholder
  MAGMA_STATUS_PATH?: string; // default: /api/v2/volcano/list
  /** Gunung api yang dipantau (dicocokkan ke ga_nama_gapi, case-insensitive). */
  MAGMA_VOLCANO?: string; // default: Bromo
  /** Batas rate-limit (hormati batas resmi bila docs menyebut angka lain). */
  MAGMA_MAX_PER_MIN?: string; // default 30
  MAGMA_MAX_PER_DAY?: string; // default 1000
  /** Override model LLM bila nama default berubah. */
  GEMINI_MODEL?: string; // default gemini-3.8-flash (2.0-flash dipensiunkan Google — 404, temuan 10 Des)
  GROQ_MODEL?: string; // default llama-3.3-70b-versatile
  /** Origin klien yang diizinkan (dev: http://localhost:5173). */
  CORS_ORIGIN?: string;
  /** Binding KV (wrangler.jsonc). */
  magma_cache: KVNamespace;
}

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

type LlmSource = 'gemini' | 'groq' | 'deterministik';

/** Bentuk respons /api/volcano/* — kontrak yang dikonsumsi src/lib/magmaClient.ts. */
interface VolcanoStatusBody {
  status: typeof SYNTHETIC_VOLCANO_STATUS;
  mode: 'mock' | 'live';
  data_as_of: string;
  source: string;
}

// ---------------------------------------------------------------------------
// Util HTTP + CORS
// ---------------------------------------------------------------------------
const DEFAULT_CORS = 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174';

function corsHeaders(env: Env, request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allow = env.CORS_ORIGIN ?? DEFAULT_CORS;
  // Cermin Origin bila diizinkan (daftar koma) atau '*' dikonfigurasi.
  const allowed =
    allow === '*' ? '*' : allow.split(',').map((s) => s.trim()).includes(origin) ? origin : '';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

function json(env: Env, request: Request, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...corsHeaders(env, request),
    },
  });
}

// ---------------------------------------------------------------------------
// Token MAGMA (dokumentasi resmi 11 Des 2026):
//   POST {base}/api/login/stakeholder?app_id={UUID}&secret_key={JWT}
//   respons: {token, type:"Bearer", days_remaining, expired_at}
//   Batas resmi: login SUKSES ≤1×/jam, GAGAL ≤10×/jam (429 + Retry-After).
// Strategi: token di-cache KV sampai menjelang `expired_at` (dibatasi maks
// 24 jam → praktis ≤1 login/hari); login gagal → jeda 10 menit agar kuota
// 10 gagal/jam tidak habis; lock anti-stampede; 401 → re-login maks 1×.
// ---------------------------------------------------------------------------
const KV_TOKEN = 'magma:token';
const KV_LOGIN_LOCK = 'magma:login:lock';
const KV_LOGIN_FAIL = 'magma:login:fail';
const TOKEN_TTL_S = 55 * 60; // fallback bila expired_at tak terbaca
const LOGIN_FAIL_TTL_S = 10 * 60;
const LOCK_TTL_S = 60; // minimum TTL KV = 60 detik (temuan 11 Des)

function num(v: string | undefined, fallback: number): number {
  const n = v ? Number.parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/** Ekstrak bearer token dari berbagai bentuk respons login yang mungkin. */
function extractToken(raw: unknown): string | null {
  if (typeof raw === 'string') return raw;
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    for (const k of ['token', 'access_token', 'bearer', 'jwt', 'data']) {
      const v = o[k];
      if (typeof v === 'string' && v.length > 8) return v;
      if (v && typeof v === 'object') {
        const nested = extractToken(v);
        if (nested) return nested;
      }
    }
  }
  return null;
}

/**
 * Login stakeholder MAGMA — kredensial dikirim sebagai QUERY parameter
 * persis seperti dokumentasi resmi (bukan body JSON). Mengembalikan token
 * beserta TTL cache dari `expired_at`.
 */
async function loginMagma(env: Env): Promise<{ token: string; ttlS: number } | null> {
  if (!env.MAGMA_APP_ID || !env.MAGMA_SECRET_KEY) return null;
  const base = env.MAGMA_BASE_URL ?? 'https://vsi.esdm.go.id/data';
  const path = env.MAGMA_LOGIN_PATH ?? '/api/login/stakeholder';
  const url =
    `${base}${path}?app_id=${encodeURIComponent(env.MAGMA_APP_ID)}` +
    `&secret_key=${encodeURIComponent(env.MAGMA_SECRET_KEY)}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      // 401 = kredensial salah · 403 = nonaktif/kedaluwarsa · 429 = batas
      // tercapai. Jeda sebelum percobaan berikutnya (kuota 10 gagal/jam).
      const retryAfter = Number.parseInt(res.headers.get('Retry-After') ?? '', 10);
      const ttl =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter, LOGIN_FAIL_TTL_S)
          : LOGIN_FAIL_TTL_S;
      await env.magma_cache.put(KV_LOGIN_FAIL, '1', { expirationTtl: ttl });
      return null;
    }
    const raw = (await res.json()) as Record<string, unknown>;
    const token = extractToken(raw);
    if (!token) return null;
    return { token, ttlS: ttlFromExpiredAt(raw.expired_at) };
  } catch {
    return null;
  }
}

/**
 * TTL token dari `expired_at` ("YYYY-MM-DD HH:MM:SS", diasumsikan UTC —
 * 00:00 UTC = 07:00 WIB) dikurangi jeda aman 10 menit; dibatasi 10 mnt–24 jam
 * agar login praktis ≤1×/hari (batas resmi 1×/jam jauh terlampaui aman).
 */
function ttlFromExpiredAt(expiredAt: unknown): number {
  if (typeof expiredAt !== 'string') return TOKEN_TTL_S;
  const s = expiredAt.trim();
  const iso = s.replace(' ', 'T') + (/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? '' : 'Z');
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return TOKEN_TTL_S;
  const seconds = Math.floor((t - Date.now()) / 1000) - 600;
  return Math.min(Math.max(seconds, 10 * 60), 24 * 3600);
}

/**
 * Ambil bearer token: cache KV → login (berkunci anti-stampede).
 * 401 saat memakai data → hapus cache + re-login MAKSIMAL 1× (lalu gagal → mock).
 */
async function getBearer(env: Env): Promise<string | null> {
  const cached = await env.magma_cache.get(KV_TOKEN);
  if (cached) return cached;

  // Login gagal baru-baru → jangan bakar kuota 10 gagal/jam; sajikan mock.
  if (await env.magma_cache.get(KV_LOGIN_FAIL)) return null;

  // Lock singkat agar beberapa request serentak tidak dobel login
  // (aturan: login maksimal 1×/jam per kredensial).
  const lock = await env.magma_cache.get(KV_LOGIN_LOCK);
  if (lock) {
    // Sedang login oleh request lain → tunggu hasilnya dari KV.
    for (let i = 0; i < 10; i++) {
      await new Promise((r) => setTimeout(r, 200));
      const t = await env.magma_cache.get(KV_TOKEN);
      if (t) return t;
    }
    return null;
  }
  await env.magma_cache.put(KV_LOGIN_LOCK, '1', { expirationTtl: LOCK_TTL_S });

  try {
    const res = await loginMagma(env);
    if (res) await env.magma_cache.put(KV_TOKEN, res.token, { expirationTtl: res.ttlS });
    return res?.token ?? null;
  } finally {
    await env.magma_cache.delete(KV_LOGIN_LOCK);
  }
}

// ---------------------------------------------------------------------------
// Rate-limit (per menit / per hari) + backoff 429
// ---------------------------------------------------------------------------
async function rateLimited(env: Env): Promise<boolean> {
  const perMin = num(env.MAGMA_MAX_PER_MIN, 30);
  const perDay = num(env.MAGMA_MAX_PER_DAY, 1000);
  const backoff = await env.magma_cache.get('magma:backoff');
  if (backoff) return true;

  const [minRaw, dayRaw] = await Promise.all([
    env.magma_cache.get('magma:rl:min'),
    env.magma_cache.get('magma:rl:day'),
  ]);
  const min = Number.parseInt(minRaw ?? '0', 10);
  const day = Number.parseInt(dayRaw ?? '0', 10);
  if (min >= perMin || day >= perDay) return true;

  await Promise.all([
    env.magma_cache.put('magma:rl:min', String(min + 1), { expirationTtl: 60 }),
    env.magma_cache.put('magma:rl:day', String(day + 1), { expirationTtl: 24 * 3600 }),
  ]);
  return false;
}

async function markBackoff(env: Env): Promise<void> {
  // Backoff singkat: jangan tekan API saat 429; sajikan cache/mock dulu.
  await env.magma_cache.put('magma:backoff', '1', { expirationTtl: 60 });
}

// ---------------------------------------------------------------------------
// Data MAGMA: cache data 10 menit, 401 → re-login 1×, 429 → backoff → mock
// ---------------------------------------------------------------------------
const KV_STATUS = 'magma:data:status';
const DATA_TTL_S = 10 * 60;
const LEVEL_LABELS = ['LEVEL I (NORMAL)', 'LEVEL II (WASPADA)', 'LEVEL III (SIAGA)', 'LEVEL IV (AWAS)'];

function mockStatusBody(): VolcanoStatusBody {
  return {
    status: SYNTHETIC_VOLCANO_STATUS,
    mode: 'mock',
    data_as_of: MOCK_DATA_AS_OF,
    source: SYNTHETIC_VOLCANO_STATUS.source,
  };
}

/** Bersihkan entitas HTML umum pada narasi laporan MAGMA. */
function cleanText(v: unknown, max = 400): string {
  if (typeof v !== 'string') return '';
  return v
    .replace(/&deg;/g, '°')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Format `data_as_of`: tanggal-saja → "4 Desember 2026"; penuh → + WIB. */
function formatAsOf(v: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = new Date(`${v}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    }
  }
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return `${d.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false })} WIB`;
}

/**
 * Kumpulkan kandidat gunung dari berbentuk respons yang didokumentasikan:
 * array flat `/api/v2/volcano/list` (ga_code, ga_nama_gapi, ga_status, since)
 * ATAU grup level `/list/status{,-date}` (latest[].daftar_gunungapi).
 */
function collectCandidates(raw: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    if (Array.isArray(o.data)) return o.data as Array<Record<string, unknown>>;
    if (Array.isArray(o.latest)) {
      const out: Array<Record<string, unknown>> = [];
      for (const grp of o.latest as Array<Record<string, unknown>>) {
        const level = Number(grp.level);
        const list = Array.isArray(grp.daftar_gunungapi) ? grp.daftar_gunungapi : [];
        for (const item of list) {
          if (typeof item === 'string') {
            out.push({ ga_nama_gapi: item, ga_status: level });
          } else if (item && typeof item === 'object') {
            const it = item as Record<string, unknown>;
            out.push({
              ga_nama_gapi: it.name ?? it.ga_nama_gapi,
              ga_status: level,
              since: it.date ?? it.since,
            });
          }
        }
      }
      return out;
    }
  }
  return [];
}

interface LiveVolcano {
  code: string;
  name: string;
  level: 1 | 2 | 3 | 4;
  since: string;
}

/**
 * Teks tanggal dari berbagai bentuk `since` pada respons MAGMA: string
 * langsung ATAU objek `{ date: "YYYY-MM-DD", ... }` (temuan 11 Des — list v2
 * memakai objek; String(objek) = "[object Object]"). Kosong bila tak terbaca.
 */
function sinceText(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const d = o.date ?? o.tanggal ?? o.updated_at;
    if (typeof d === 'string') return d.trim();
  }
  return '';
}

/** Cari gunung target (default Bromo) + level 1–4 + tanggal berlaku. */
function findVolcano(raw: unknown, target: string): LiveVolcano | null {
  const t = target.trim().toLowerCase();
  if (!t) return null;
  for (const item of collectCandidates(raw)) {
    const name = String(item.ga_nama_gapi ?? item.name ?? item.ga_nama ?? '').trim();
    if (!name) continue;
    const lower = name.toLowerCase();
    if (lower !== t && !lower.includes(t)) continue;
    const levelRaw = Number(item.ga_status ?? item.status ?? item.level);
    if (![1, 2, 3, 4].includes(levelRaw)) continue;
    return {
      code: String(item.ga_code ?? item.code ?? '').trim(),
      name,
      level: levelRaw as 1 | 2 | 3 | 4,
      since: sinceText(item.since) || sinceText(item.date) || sinceText(item.updated_at),
    };
  }
  return null;
}

/**
 * Laporan aktivitas terbaru `GET /api/v2/volcano/var/:code?page=1`
 * → narasi ringkas (visual + seisme) + tanggal laporan.
 */
async function fetchVarSummary(
  base: string,
  token: string,
  code: string,
): Promise<{ summary: string; tanggal: string } | null> {
  if (!code) return null;
  try {
    const res = await fetch(`${base}/api/v2/volcano/var/${encodeURIComponent(code)}?page=1`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as Record<string, unknown>;
    const first = Array.isArray(raw?.data) ? (raw.data as Array<Record<string, unknown>>)[0] : null;
    const l = first?.laporan_terakhir as Record<string, unknown> | undefined;
    if (!l) return null;
    const visual = cleanText((l.visual as Record<string, unknown> | undefined)?.deskripsi, 200);
    const gempaRaw = (l.gempa as Record<string, unknown> | undefined)?.deskripsi;
    const gempa = cleanText(Array.isArray(gempaRaw) ? gempaRaw.join(' ') : gempaRaw, 240);
    const parts: string[] = [];
    if (visual) parts.push(`Visual: ${visual}`);
    if (gempa) parts.push(`Seisme: ${gempa}`);
    const tanggal = cleanText(l.tanggal, 20);
    return {
      summary:
        parts.join(' · ') ||
        `Laporan aktivitas terbaru${tanggal ? ` ${tanggal}` : ''}. Sumber: MAGMA Indonesia, PVMBG.`,
      tanggal,
    };
  } catch {
    return null;
  }
}

interface LiveResult {
  body: VolcanoStatusBody | null;
  /** true = token ditolak (401) → boleh re-login 1×. */
  unauthorized: boolean;
}

/**
 * Ambil status LIVE sesuai dokumentasi 11 Des 2026:
 * 1) `GET /api/v2/volcano/list` → cari gunung target + level + `since`;
 * 2) `GET /api/v2/volcano/var/:code` → narasi laporan terakhir (bila gagal,
 *    narasi fallback dari status itu sendiri — bukan penghalang live).
 */
async function fetchLiveStatus(env: Env, token: string): Promise<LiveResult> {
  const base = env.MAGMA_BASE_URL ?? 'https://vsi.esdm.go.id/data';
  const path = env.MAGMA_STATUS_PATH ?? '/api/v2/volcano/list';
  const target = env.MAGMA_VOLCANO ?? 'Bromo';

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
  } catch {
    return { body: null, unauthorized: false };
  }
  if (res.status === 401) return { body: null, unauthorized: true };
  if (res.status === 429) {
    await markBackoff(env);
    return { body: null, unauthorized: false };
  }
  if (!res.ok) return { body: null, unauthorized: false };

  let payload: unknown;
  try {
    payload = await res.json();
  } catch {
    return { body: null, unauthorized: false };
  }
  const found = findVolcano(payload, target);
  if (!found) return { body: null, unauthorized: false };

  const varInfo = await fetchVarSummary(base, token, found.code);
  const since = varInfo?.tanggal || found.since || '';
  const levelLabel = LEVEL_LABELS[found.level - 1];
  const summary =
    varInfo?.summary ||
    `Status terkini ${levelLabel}${since ? `, berlaku sejak ${since}` : ''}. Sumber: MAGMA Indonesia, PVMBG.`;

  return {
    body: {
      status: {
        name: found.name,
        code: found.code || 'BRO',
        level: found.level,
        levelLabel,
        updated_at: since || new Date().toISOString(),
        source: 'MAGMA Indonesia, PVMBG',
        summary,
      },
      mode: 'live',
      data_as_of: since ? formatAsOf(since) : formatAsOf(new Date().toISOString()),
      source: 'MAGMA Indonesia, PVMBG',
    },
    unauthorized: false,
  };
}

async function getVolcanoStatus(env: Env): Promise<{ body: VolcanoStatusBody; live: boolean }> {  // 0) Tanpa kredensial → mock instan (mode default MVP).
  if (!env.MAGMA_APP_ID || !env.MAGMA_SECRET_KEY) {
    return { body: mockStatusBody(), live: false };
  }

  // 1) Cache data (KV) — mengurangi beban API (aturan "cache wajib").
  const cached = await env.magma_cache.get(KV_STATUS);
  if (cached) {
    try {
      return { body: JSON.parse(cached) as VolcanoStatusBody, live: true };
    } catch {
      /* cache korup → lanjut fetch */
    }
  }

  // 2) Rate-limit & backoff → hormati batas, jangan polling.
  if (await rateLimited(env)) {
    if (cached) return { body: JSON.parse(cached) as VolcanoStatusBody, live: true };
    return { body: mockStatusBody(), live: false };
  }

  // 3) Panggil API MAGMA dari server dengan bearer token (dokumentasi 11 Des).
  let token = await getBearer(env);
  if (!token) return { body: mockStatusBody(), live: false };

  let live = await fetchLiveStatus(env, token);

  // 401 → re-login MAKSIMAL 1× lalu retry sekali.
  if (live.unauthorized) {
    await env.magma_cache.delete(KV_TOKEN);
    token = await getBearer(env);
    if (!token) return { body: mockStatusBody(), live: false };
    live = await fetchLiveStatus(env, token);
  }

  if (!live.body) return { body: mockStatusBody(), live: false };

  try {
    await env.magma_cache.put(KV_STATUS, JSON.stringify(live.body), { expirationTtl: DATA_TTL_S });
    return { body: live.body, live: true };
  } catch {
    return { body: mockStatusBody(), live: false };
  }
}

// ---------------------------------------------------------------------------
// Direktori gunung live (12 Des 2026 — tugas "multi-gunung"): daftar seluruh
// gunung api + level dari `GET /api/v2/volcano/list` (endpoint TERDOKUMENTASI
// — satu-satunya sumber, tanpa path tambahan, aturan Bagian 5). Cache KV 10
// menit; tanpa kredensial / gagal → daftar kosong + mode jujur.
// ---------------------------------------------------------------------------
const KV_DIRECTORY = 'magma:data:directory';

interface DirectoryEntry {
  code: string;
  name: string;
  level: 1 | 2 | 3 | 4;
  levelLabel: string;
  since: string;
}

async function getVolcanoDirectory(env: Env): Promise<{ entries: DirectoryEntry[]; mode: 'live' | 'mock' }> {
  if (!env.MAGMA_APP_ID || !env.MAGMA_SECRET_KEY) return { entries: [], mode: 'mock' };

  const cached = await env.magma_cache.get(KV_DIRECTORY);
  if (cached) {
    try {
      return { entries: JSON.parse(cached) as DirectoryEntry[], mode: 'live' };
    } catch {
      /* cache korup → lanjut fetch */
    }
  }
  if (await rateLimited(env)) return { entries: [], mode: 'mock' };

  const path = env.MAGMA_STATUS_PATH ?? '/api/v2/volcano/list';
  const base = env.MAGMA_BASE_URL ?? 'https://vsi.esdm.go.id/data';

  const pull = async (token: string): Promise<DirectoryEntry[] | null> => {
    try {
      const res = await fetch(`${base}${path}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) return null;
      if (res.status === 429) {
        await markBackoff(env);
        return [];
      }
      if (!res.ok) return [];
      const payload = await res.json();
      const out: DirectoryEntry[] = [];
      const seen = new Set<string>();
      for (const item of collectCandidates(payload)) {
        const name = String(item.ga_nama_gapi ?? item.name ?? item.ga_nama ?? '').trim();
        const levelRaw = Number(item.ga_status ?? item.status ?? item.level);
        if (!name || ![1, 2, 3, 4].includes(levelRaw)) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          code: String(item.ga_code ?? item.code ?? '').trim(),
          name,
          level: levelRaw as 1 | 2 | 3 | 4,
          levelLabel: LEVEL_LABELS[levelRaw - 1],
          since: sinceText(item.since) || sinceText(item.date) || sinceText(item.updated_at),
        });
      }
      out.sort((a, b) => b.level - a.level || a.name.localeCompare(b.name, 'id'));
      return out;
    } catch {
      return [];
    }
  };

  let token = await getBearer(env);
  if (!token) return { entries: [], mode: 'mock' };

  let entries = await pull(token);
  if (entries === null) {
    // 401 → re-login MAKSIMAL 1× (sama seperti status).
    await env.magma_cache.delete(KV_TOKEN);
    token = await getBearer(env);
    if (!token) return { entries: [], mode: 'mock' };
    entries = await pull(token);
  }
  if (entries === null || entries.length === 0) return { entries: [], mode: 'mock' };

  try {
    await env.magma_cache.put(KV_DIRECTORY, JSON.stringify(entries), { expirationTtl: DATA_TTL_S });
  } catch {
    /* gagal cache bukan penghalang */
  }
  return { entries, mode: 'live' };
}

// ---------------------------------------------------------------------------
// LLM Proxy: Gemini → Groq → Deterministik (§7.4). Tidak pernah me-throw —
// bila gagal, kembalikan poin deterministik dari klien (bukan error).
// ---------------------------------------------------------------------------
interface AiRequest {
  question?: string;
  contextPayload?: unknown;
  /** Poin 4-poin hasil fallbackRules.ts (deterministik) dari klien. */
  fallback?: { title?: string; dataAsOf?: string; points: string[] };
  /** Jawaban probe dari user (satu request = satu konteks, 10 Des). */
  probeAnswers?: {
    values?: Record<string, string[]>;
    detail?: string;
    /** Ringkasan teks jawaban (dibangun klien via describeAnswers). */
    summary?: string;
  };
}

interface ProbeRequest {
  question?: string;
  contextPayload?: unknown;
}

const GUARDRAIL = `Kamu adalah "OSSYWAY Field AI" — pemandu evakuasi vulkanik yang bekerja
HANYA berdasarkan data terverifikasi yang diberikan. Menyimpulkan di luar data DILARANG.
ATURAN KERAS: (1) hanya nama jalan/jembatan/posko/rute dari konteks; (2) jangan hitung ulang
rute — mesin deterministik sudah; (3) MAKSIMAL 4 poin berurutan: Status Lokasi, Rute Pilihan,
Penyesuaian Kondisi Kelompok, Hal yang Harus Dihindari — satu kalimat per poin, bahasa
Indonesia sederhana; (4) cantumkan "Data per <data_as_of>"; (5) DILARANG nasihat medis dan
klaim sebagai kanal peringatan resmi PVMBG — tutup dengan "Sumber: MAGMA Indonesia, PVMBG —
bukan kanal peringatan resmi."; (6) sebutkan status verifikasi laporan warga bila ada
(unverified/confirmed); (7) bila ada JAWABAN UMPAN BALIK PENGGUNA, buka dengan field "reply":
panduan naratif 2-4 kalimat yang merangkum tindakan sesuai jawaban tersebut.
Balas HANYA JSON: {"reply":"...","points":["...","...","...","..."]}`;

const PROBE_GUARDRAIL = `Kamu adalah "OSSYWAY Field AI" — pemandu evakuasi vulkanik.
Tugas: balas SATU probe (umpan balik terarah) agar pengguna memberi detail kondisi lapangan
SEBELUM Anda memberi panduan. Balas HANYA JSON dengan struktur PERSIS:
{"intro":"1-2 kalimat: sapa pengguna dengan ramah, nyatakan Anda butuh detail umpan balik dari kondisi lapangan untuk memandu lebih akurat","fields":[{"id":"rombongan","label":"Kondisi rombongan","options":["Ada Lansia / Anak / Difabel","Tanpa Kendaraan (Jalan Kaki)","Jembatan Kali Selatan Tertutup","Hujan Abu Tebal / Gelap"],"multi":true,"required":false,"warning":["Jembatan Kali Selatan Tertutup"]},{"id":"lapangan","label":"Kondisi jalan & lingkungan (lapangan)","options":["Jembatan Terendam","Jalan Longsor / Tertutup Material","Abu Tebal · Jarak Pandang <10 M","Listrik & Sinyal Padam","Lainnya"],"multi":true,"required":false},{"id":"prioritas","label":"Prioritas utama","options":["Sesegera mungkin keluar dari zona bahaya","Utamakan keselamatan lansia / anak / difabel","Hindari alur sungai & jembatan"],"multi":false,"required":false}]}
ATURAN KERAS: "fields" (id, label, options, multi, required, warning) WAJIB persis seperti di atas —
label & opsi terkunci kontrak mockup; yang boleh kamu ubah HANYA teks "intro" agar sesuai
pertanyaan pengguna. JANGAN menambah/mengurangi field atau opsi, JANGAN mengarang nama jalan.`;

function buildPrompt(req: AiRequest): string {
  const lines = [
    GUARDRAIL,
    '',
    'KONTEKS (JSON):',
    JSON.stringify(req.contextPayload ?? {}),
    '',
    `PERTANYAAN PENGGUNA: ${req.question ?? '(tidak ada)'}`,
  ];
  const summary = req.probeAnswers?.summary?.trim();
  if (summary) {
    lines.push('', 'JAWABAN UMPAN BALIK PENGGUNA (probe):', summary.slice(0, 800));
  }
  return lines.join('\n');
}

function buildProbeBody(req: ProbeRequest): string {
  return [
    'KONTEKS (JSON):',
    JSON.stringify(req.contextPayload ?? {}),
    '',
    `PERMINTAAN PENGGUNA: ${req.question ?? '(tidak ada)'}`,
  ].join('\n');
}

/** Ambil teks dari respons Gemini REST. */
function parseGeminiText(raw: unknown): string | null {
  const o = raw as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const text = o?.candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof text === 'string' && text.trim() ? text.trim() : null;
}

/** Bersihkan teks LLM (toleran markdown fence) → objek JSON, atau null. */
function parseJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

/** Ambil 4 poin dari teks LLM (toleran terhadap markdown fence). */
function parsePoints(text: string): string[] | null {
  const cleaned = text.replace(/```(?:json)?/g, '').trim();
  try {
    const obj = JSON.parse(cleaned) as { points?: unknown };
    if (Array.isArray(obj.points) && obj.points.length >= 3) {
      return obj.points.slice(0, 4).map((p) => String(p));
    }
  } catch {
    /* bukan JSON → coba garis bernomor */
  }
  const lines = cleaned
    .split('\n')
    .map((l) => l.replace(/^\s*\d+[.)]\s*/, '').trim())
    .filter((l) => l.length > 10);
  return lines.length >= 3 ? lines.slice(0, 4) : null;
}

/** Ambil narasi `reply` (opsional) dari output LLM. */
function parseReply(text: string): string | null {
  const obj = parseJson(text) as { reply?: unknown } | null;
  if (obj && typeof obj.reply === 'string' && obj.reply.trim()) {
    return obj.reply.trim().slice(0, 1200);
  }
  return null;
}

async function callGemini(env: Env, prompt: string): Promise<string | null> {
  const key = env.GEMINI_API_KEY;
  if (!key) return null;
  const model = env.GEMINI_MODEL ?? 'gemini-3.8-flash';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7_000); // Gemini lambat/503 → cepat fallback ke Groq
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        signal: ctrl.signal,
      },
    );
    if (!res.ok) return null;
    return parseGeminiText(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function callGroq(env: Env, prompt: string, system: string = GUARDRAIL): Promise<string | null> {
  const key = env.GROQ_API_KEY;
  if (!key) return null;
  const model = env.GROQ_MODEL ?? 'openai/gpt-oss-120b'; // llama-3.3-70b sudah dihapus Groq (404, temuan 10 Des)
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data?.choices?.[0]?.message?.content;
    return typeof content === 'string' && content.trim() ? content.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function handleAi(env: Env, request: Request): Promise<Response> {
  let req: AiRequest;
  try {
    req = (await request.json()) as AiRequest;
  } catch {
    return json(env, request, { error: 'body bukan JSON valid' }, 400);
  }

  const prompt = buildPrompt(req);
  const fallback = {
    title: req.fallback?.title ?? 'PANDUAN TERVERIFIKASI',
    dataAsOf: req.fallback?.dataAsOf ?? MOCK_DATA_AS_OF,
    points: Array.isArray(req.fallback?.points) ? req.fallback.points.slice(0, 4) : [],
  };

  // Urut degrade §7.4: Gemini → Groq → Deterministik (bukan error).
  const geminiText = await callGemini(env, prompt);
  const geminiPoints = geminiText ? parsePoints(geminiText) : null;
  const geminiReply = geminiText ? parseReply(geminiText) : null;
  if (geminiPoints && geminiPoints.length >= 3) {
    return json(env, request, {
      ...(geminiReply ? { reply: geminiReply } : {}),
      decision: { ...fallback, points: geminiPoints },
      aiSource: 'gemini' satisfies LlmSource,
    });
  }

  const groqText = await callGroq(env, prompt);
  const groqPoints = groqText ? parsePoints(groqText) : null;
  const groqReply = groqText ? parseReply(groqText) : null;
  if (groqPoints && groqPoints.length >= 3) {
    return json(env, request, {
      ...(groqReply ? { reply: groqReply } : {}),
      decision: { ...fallback, points: groqPoints },
      aiSource: 'groq' satisfies LlmSource,
    });
  }

  return json(env, request, {
    decision: fallback,
    aiSource: 'deterministik' satisfies LlmSource,
  });
}

/**
 * POST /api/ai/probe — umpan terarah untuk chat /assistant (10 Des).
 * LLM menyusun intro + field pilihan; bila tidak ada key/gagal/invalid →
 * probe deterministik LOCAL_PROBE (§D4, identik dengan fallback klien).
 */
async function handleProbe(env: Env, request: Request): Promise<Response> {
  let req: ProbeRequest;
  try {
    req = (await request.json()) as ProbeRequest;
  } catch {
    return json(env, request, { error: 'body bukan JSON valid' }, 400);
  }

  const body = buildProbeBody(req);

  const geminiText = await callGemini(env, `${PROBE_GUARDRAIL}\n\n${body}`);
  const geminiProbe = geminiText ? normalizeProbe(parseJson(geminiText)) : null;
  if (geminiProbe) {
    return json(env, request, { probe: geminiProbe, aiSource: 'gemini' satisfies LlmSource });
  }

  const groqText = await callGroq(env, body, PROBE_GUARDRAIL);
  const groqProbe = groqText ? normalizeProbe(parseJson(groqText)) : null;
  if (groqProbe) {
    return json(env, request, { probe: groqProbe, aiSource: 'groq' satisfies LlmSource });
  }

  const probe: ProbeSpec = LOCAL_PROBE;
  return json(env, request, { probe, aiSource: 'deterministik' satisfies LlmSource });
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
async function handleStatus(env: Env, request: Request): Promise<Response> {
  const { body } = await getVolcanoStatus(env);
  return json(env, request, body);
}

/** Direktori gunung live (daftar level seluruh gunung api dari MAGMA v2). */
async function handleDirectory(env: Env, request: Request): Promise<Response> {
  const { entries, mode } = await getVolcanoDirectory(env);
  return json(env, request, {
    mode,
    count: entries.length,
    entries,
    source: 'MAGMA Indonesia, PVMBG',
    attribution: 'Sumber: MAGMA Indonesia, PVMBG · bukan kanal peringatan resmi PVMBG',
  });
}

async function handleSummary(env: Env, request: Request): Promise<Response> {
  const { body, live } = await getVolcanoStatus(env);
  return json(env, request, {
    summary: body.status.summary,
    mode: body.mode,
    live,
    data_as_of: body.data_as_of,
    source: body.source,
  });
}

async function handleKrb(env: Env, request: Request): Promise<Response> {
  // Poligon KRB resmi TIDAK tersedia di API MAGMA v2 (dokumentasi 11 Des:
  // "Workspaces & Layers" mengembalikan `layers: []`; tidak ada endpoint
  // poligon KRB). Panggilan ke path tak-terdokumentasi DIHAPUS (aturan
  // Bagian 5). KRB tetap disajikan dari public/data/krb.geojson di klien.
  return json(env, request, {
    mode: 'static',
    geojson: null,
    note: 'KRB = peta statis public/data/krb.geojson — API MAGMA v2 tidak menyediakan poligon KRB.',
    source: 'MAGMA Indonesia, PVMBG · peta KRB = kajian statis',
  });
}

/**
 * GET /api/volcano/location?lat=&lng= — proxy "Geohazard Location Awareness"
 * (`/api/public/geohazard/my-location`, TANPA token menurut dokumentasi).
 * Browser tidak pernah memanggil MAGMA langsung; cache per koordinat
 * (dibulatkan 0.1°) 10 menit agar hemat kuota.
 */
async function handleLocation(env: Env, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const lat = Number.parseFloat(url.searchParams.get('lat') ?? '');
  const lng = Number.parseFloat(url.searchParams.get('lng') ?? '');
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -11.5 || lat > 6.5 || lng < 94.5 || lng > 141.5) {
    return json(
      env,
      request,
      { error: 'lat/lng wajib ada dan dalam rentang Indonesia (-11.5..6.5, 94.5..141.5)' },
      400,
    );
  }
  const key = `magma:data:loc:${lat.toFixed(1)},${lng.toFixed(1)}`;
  const cached = await env.magma_cache.get(key);
  if (cached) {
    try {
      return json(env, request, JSON.parse(cached));
    } catch {
      /* cache korup → lanjut fetch */
    }
  }
  const base = env.MAGMA_BASE_URL ?? 'https://vsi.esdm.go.id/data';
  try {
    const res = await fetch(
      `${base}/api/public/geohazard/my-location?lat=${lat}&lng=${lng}`,
      { headers: { Accept: 'application/json' } },
    );
    if (!res.ok) {
      return json(env, request, { success: false, mode: 'unavailable' }, 502);
    }
    const raw = (await res.json()) as Record<string, unknown>;
    const body = {
      success: true,
      mode: 'live',
      data: raw && typeof raw === 'object' && 'data' in raw ? raw.data : raw,
      source: 'MAGMA Indonesia, PVMBG',
    };
    await env.magma_cache.put(key, JSON.stringify(body), { expirationTtl: DATA_TTL_S });
    return json(env, request, body);
  } catch {
    return json(env, request, { success: false, mode: 'unavailable' }, 502);
  }
}

// Koordinat puncak Gunung Bromo (titik acuan "Curah Hujan Hulu", §3.4).
const WEATHER_LAT = -7.942;
const WEATHER_LNG = 112.95;

/**
 * GET /api/firms?lat=&lng= — jumlah titik panas (anomali termal) NASA FIRMS
 * VIIRS SNPP NRT di sekitar lokasi aktif, lewat proxy resmi NASA (MAP_KEY =
 * secret Worker). Format area `[W,S,E,N]`, rentang 3 hari. Tanpa koordinat →
 * bbox default Jawa Timur (Bromo). Cache per koordinat 30 menit.
 */
const FIRMS_BBOX_DEFAULT = '111.5,-9.0,114.5,-6.5'; // Jawa Timur sekitar Gunung Bromo

function firmsBboxAround(lat: number, lng: number): string {
  const dLat = 1.25; // ~±1,25° lintang (≈139 km)
  const dLng = 1.5; // ~±1,5° bujur (≈165 km)
  const w = (lng - dLng).toFixed(3);
  const s = (lat - dLat).toFixed(3);
  const e = (lng + dLng).toFixed(3);
  const n = (lat + dLat).toFixed(3);
  return `${w},${s},${e},${n}`;
}

async function handleFirms(env: Env, request: Request): Promise<Response> {
  const key = env.NASA_FIRMS_API_KEY;
  if (!key) return json(env, request, { mode: 'unavailable' }, 503);
  const url = new URL(request.url);
  const latRaw = Number.parseFloat(url.searchParams.get('lat') ?? '');
  const lngRaw = Number.parseFloat(url.searchParams.get('lng') ?? '');
  const hasPoint = Number.isFinite(latRaw) && Number.isFinite(lngRaw);
  const bbox = hasPoint ? firmsBboxAround(latRaw, lngRaw) : FIRMS_BBOX_DEFAULT;
  const cacheKey = hasPoint
    ? `magma:data:firms:${latRaw.toFixed(1)},${lngRaw.toFixed(1)}`
    : 'magma:data:firms';
  const cached = await env.magma_cache.get(cacheKey);
  if (cached) {
    try {
      return json(env, request, JSON.parse(cached));
    } catch {
      /* cache korup → lanjut fetch */
    }
  }
  const days = 3;
  const date = new Date().toISOString().slice(0, 10);
  try {
    const res = await fetch(
      `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${key}/VIIRS_SNPP_NRT/${bbox}/${days}/${date}`,
      { headers: { Accept: 'text/csv' } },
    );
    if (!res.ok) return json(env, request, { mode: 'unavailable' }, 502);
    const lines = (await res.text())
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    // Header CSV wajib di baris pertama; selebihnya = pesan error NASA.
    if (lines.length === 0 || !lines[0].startsWith('latitude,')) {
      return json(env, request, { mode: 'unavailable' }, 502);
    }
    const body = {
      mode: 'live',
      hotspot_count: Math.max(0, lines.length - 1),
      window_days: days,
      ...(hasPoint ? { lat: latRaw, lng: lngRaw } : {}),
      source: 'NASA FIRMS (VIIRS SNPP NRT)',
    };
    await env.magma_cache.put(cacheKey, JSON.stringify(body), { expirationTtl: 30 * 60 });
    return json(env, request, body);
  } catch {
    return json(env, request, { mode: 'unavailable' }, 502);
  }
}

/**
 * GET /api/geoip — lokasi dari IP klien (web). Memakai `request.cf` bawaan
 * Cloudflare (koordinat perkiraan kota) — TANPA kredensial & tanpa panggilan
 * eksternal. `success:false` bila tak tersedia (mis. wrangler dev lokal).
 */
async function handleGeoIp(_env: Env, request: Request): Promise<Response> {
  const cf = (request as unknown as { cf?: Record<string, unknown> }).cf;
  const toNum = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : Number.parseFloat(String(v ?? ''));
    return Number.isFinite(n) ? n : null;
  };
  const lat = toNum(cf?.latitude);
  const lng = toNum(cf?.longitude);
  if (lat !== null && lng !== null && !(lat === 0 && lng === 0)) {
    return json(_env, request, {
      success: true,
      lat,
      lng,
      city: String(cf?.city ?? ''),
      region: String(cf?.region ?? ''),
      country: String(cf?.country ?? ''),
      source: 'ip',
    });
  }
  return json(_env, request, { success: false, source: 'ip' });
}

/**
 * GET /api/weather?lat=&lng= — curah hujan & angin dari Open-Meteo (API
 * terbuka tanpa kunci; server-side). Tanpa koordinat → default puncak Bromo.
 * Cache KV per koordinat (dibulatkan 0,01°) 10 menit.
 */
async function handleWeather(env: Env, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const latRaw = Number.parseFloat(url.searchParams.get('lat') ?? '');
  const lngRaw = Number.parseFloat(url.searchParams.get('lng') ?? '');
  const lat = Number.isFinite(latRaw) ? latRaw : WEATHER_LAT;
  const lng = Number.isFinite(lngRaw) ? lngRaw : WEATHER_LNG;
  const cacheKey = `magma:data:weather:${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = await env.magma_cache.get(cacheKey);
  if (cached) {
    try {
      return json(env, request, JSON.parse(cached));
    } catch {
      /* cache korup → lanjut fetch */
    }
  }
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
        '&current=precipitation,rain,wind_speed_10m,wind_direction_10m&timezone=Asia%2FJakarta',
      { headers: { Accept: 'application/json' } },
    );
    if (!res.ok) return json(env, request, { mode: 'unavailable' }, 502);
    const raw = (await res.json()) as Record<string, Record<string, unknown>>;
    const cur = raw.current ?? {};
    const body = {
      mode: 'live',
      rain_mm_h: Number(cur.precipitation ?? cur.rain ?? 0),
      wind_speed_kmh: Number(cur.wind_speed_10m ?? 0),
      wind_direction_deg: Number(cur.wind_direction_10m ?? 0),
      observed_at: String(cur.time ?? ''),
      lat,
      lng,
      source: `Open-Meteo · ${lat.toFixed(3)}, ${lng.toFixed(3)}`,
    };
    await env.magma_cache.put(cacheKey, JSON.stringify(body), { expirationTtl: DATA_TTL_S });
    return json(env, request, body);
  } catch {
    return json(env, request, { mode: 'unavailable' }, 502);
  }
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);

    // Preflight CORS (dev lokal 5173 → Worker 8787).
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env, request) });
    }

    try {
      if (url.pathname === '/' && request.method === 'GET') {
        return json(env, request, {
          service: 'ossyway-ai-proxy',
          mode: env.MAGMA_APP_ID ? 'live-ready' : 'mock',
          endpoints: [
            'GET /api/volcano/status',
            'GET /api/volcano/directory',
            'GET /api/volcano/summary',
            'GET /api/volcano/krb',
            'GET /api/volcano/location',
            'GET /api/weather',
            'GET /api/geoip',
            'GET /api/firms',
            'POST /api/ai/probe',
            'POST /api/ai/answer',
          ],
          attribution: 'MAGMA Indonesia, PVMBG — bukan kanal peringatan resmi PVMBG',
        });
      }
      if (url.pathname === '/api/volcano/status' && request.method === 'GET') {
        return await handleStatus(env, request);
      }
      if (url.pathname === '/api/volcano/directory' && request.method === 'GET') {
        return await handleDirectory(env, request);
      }
      if (url.pathname === '/api/volcano/summary' && request.method === 'GET') {
        return await handleSummary(env, request);
      }
      if (url.pathname === '/api/volcano/krb' && request.method === 'GET') {
        return await handleKrb(env, request);
      }
      if (url.pathname === '/api/volcano/location' && request.method === 'GET') {
        return await handleLocation(env, request);
      }
      if (url.pathname === '/api/weather' && request.method === 'GET') {
        return await handleWeather(env, request);
      }
      if (url.pathname === '/api/geoip' && request.method === 'GET') {
        return await handleGeoIp(env, request);
      }
      if (url.pathname === '/api/firms' && request.method === 'GET') {
        return await handleFirms(env, request);
      }
      if (url.pathname === '/api/ai/probe' && request.method === 'POST') {
        return await handleProbe(env, request);
      }
      if (url.pathname === '/api/ai/answer' && request.method === 'POST') {
        return await handleAi(env, request);
      }
      return json(env, request, { error: 'endpoint tidak ditemukan' }, 404);
    } catch (err) {
      // Jangan pernah mematikan UI: semua error → 200 dengan mode mock (§5.6.2).
      console.error('worker error', err);
      if (url.pathname.startsWith('/api/ai/probe')) {
        return json(env, request, { probe: LOCAL_PROBE, aiSource: 'deterministik' });
      }
      if (url.pathname.startsWith('/api/ai/answer')) {
        return json(env, request, {
          decision: { title: 'PANDUAN TERVERIFIKASI', dataAsOf: MOCK_DATA_AS_OF, points: [] },
          aiSource: 'deterministik',
        });
      }
      return json(env, request, mockStatusBody());
    }
  },
};
