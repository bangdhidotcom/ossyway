// ============================================================================
// OSSYWAY — workers/ai-proxy.ts (BLUEPRINT §5.6.2)
//
// Cloudflare Worker edge = SATU-SATUNYA pemegang secret (MAGMA App ID/Secret,
// kunci LLM). Browser tidak pernah memanggil API MAGMA langsung (aturan
// kompetisi Bagian 2 lampiran: permintaan API wajib dari sisi server).
//
// Endpoint:
//   GET  /api/volcano/status   — status aktivitas + level (mock/live)
//   GET  /api/volcano/summary  — narasi aktivitas terkini
//   GET  /api/volcano/krb      — poligon KRB (live) / penanda mock
//   POST /api/ai/probe         — umpan terarah (probe) untuk chat /assistant:
//                                LLM → deterministik (LOCAL_PROBE, §D4)
//   POST /api/ai/answer        — LLM enhancer + jawaban probe, urut degrade
//                                Gemini -> Groq -> Deterministik (§7.4)
//   GET  /                     — self-info (mode + daftar endpoint)
//
// Mock-first (§D1): tanpa MAGMA_APP_ID → mode 'mock' memakai dataset sintetis
// yang sama dengan sisi klien (single source of truth).
//
// Catatan open question (docs/OSSYWAY_OPEN_QUESTIONS.md): path endpoint &
// bentuk respons MAGMA riil belum diketahui — didistribusikan bersama akses.
// Registry di bawah adalah KONTRAK; saat dokumen diterima, isi env
// MAGMA_LOGIN_PATH / MAGMA_STATUS_PATH TANPA mengubah kode maupun UI.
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
  /** Kunci FIRMS dipakai pipeline GitHub Actions, bukan Worker ini. */
  /** Override endpoint MAGMA saat dokumentasi API diterima (open question). */
  MAGMA_BASE_URL?: string; // default: https://magma.esdm.go.id
  MAGMA_LOGIN_PATH?: string; // default: /api/auth/login (ISI saat docs datang)
  MAGMA_STATUS_PATH?: string; // default: /api/volcano/status (ISI saat docs datang)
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
// Token MAGMA: cache 55 mnt (< 1 jam), login maksimal 1× per jam per
// kredensial, anti-double-login via kunci lock, 401 → re-login maks 1×.
// ---------------------------------------------------------------------------
const KV_TOKEN = 'magma:token';
const KV_LOGIN_LOCK = 'magma:login:lock';
const TOKEN_TTL_S = 55 * 60;
const LOCK_TTL_S = 10;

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

async function loginMagma(env: Env): Promise<string | null> {
  if (!env.MAGMA_APP_ID || !env.MAGMA_SECRET_KEY) return null;
  const base = env.MAGMA_BASE_URL ?? 'https://magma.esdm.go.id';
  const path = env.MAGMA_LOGIN_PATH ?? '/api/auth/login';
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ appId: env.MAGMA_APP_ID, secret: env.MAGMA_SECRET_KEY }),
  });
  if (!res.ok) return null;
  return extractToken(await res.json());
}

/**
 * Ambil bearer token: cache KV → login (berkunci anti-stampede).
 * 401 saat memakai data → hapus cache + re-login MAKSIMAL 1× (lalu gagal → mock).
 */
async function getBearer(env: Env): Promise<string | null> {
  const cached = await env.magma_cache.get(KV_TOKEN);
  if (cached) return cached;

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
    const token = await loginMagma(env);
    if (token) await env.magma_cache.put(KV_TOKEN, token, { expirationTtl: TOKEN_TTL_S });
    return token;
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

function mockStatusBody(): VolcanoStatusBody {
  return {
    status: SYNTHETIC_VOLCANO_STATUS,
    mode: 'mock',
    data_as_of: MOCK_DATA_AS_OF,
    source: SYNTHETIC_VOLCANO_STATUS.source,
  };
}

/** Petakan respons MAGMA riil → VolcanoStatus §6.1 (sesuaikan bila docs berbeda). */
function mapLiveStatus(raw: Record<string, unknown>): VolcanoStatusBody | null {
  const levelRaw = Number(raw.level ?? raw.status_level ?? raw.warning_level ?? 0);
  const level = ([1, 2, 3, 4] as const).includes(levelRaw as 1 | 2 | 3 | 4)
    ? (levelRaw as 1 | 2 | 3 | 4)
    : null;
  if (!level) return null;
  const labels = ['LEVEL I (NORMAL)', 'LEVEL II (WASPADA)', 'LEVEL III (SIAGA)', 'LEVEL IV (AWAS)'];
  const updated =
    typeof raw.updated_at === 'string'
      ? raw.updated_at
      : typeof raw.last_updated === 'string'
        ? raw.last_updated
        : new Date().toISOString();
  return {
    status: {
      name: typeof raw.name === 'string' ? raw.name : SYNTHETIC_VOLCANO_STATUS.name,
      code: typeof raw.code === 'string' ? raw.code : SYNTHETIC_VOLCANO_STATUS.code,
      level,
      levelLabel: labels[level - 1],
      updated_at: updated,
      source: 'MAGMA Indonesia, PVMBG',
      summary:
        typeof raw.summary === 'string'
          ? raw.summary
          : typeof raw.description === 'string'
            ? raw.description
            : SYNTHETIC_VOLCANO_STATUS.summary,
    },
    mode: 'live',
    data_as_of: new Date(updated).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false }) + ' WIB',
    source: 'MAGMA Indonesia, PVMBG',
  };
}

async function getVolcanoStatus(env: Env): Promise<{ body: VolcanoStatusBody; live: boolean }> {
  // 0) Tanpa kredensial → mock instan (mode default MVP).
  if (!env.MAGMA_APP_ID || !env.MAGMA_SECRET_KEY) return { body: mockStatusBody(), live: false };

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

  // 3) Panggil API MAGMA dari server dengan bearer token.
  const base = env.MAGMA_BASE_URL ?? 'https://magma.esdm.go.id';
  const path = env.MAGMA_STATUS_PATH ?? '/api/volcano/status';
  let token = await getBearer(env);
  if (!token) return { body: mockStatusBody(), live: false };

  let res = await fetch(`${base}${path}`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
  });

  // 401 → re-login MAKSIMAL 1× lalu retry sekali.
  if (res.status === 401) {
    await env.magma_cache.delete(KV_TOKEN);
    token = await getBearer(env);
    if (!token) return { body: mockStatusBody(), live: false };
    res = await fetch(`${base}${path}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
  }

  if (res.status === 429) {
    await markBackoff(env);
    if (cached) return { body: JSON.parse(cached) as VolcanoStatusBody, live: true };
    return { body: mockStatusBody(), live: false };
  }
  if (!res.ok) return { body: mockStatusBody(), live: false };

  try {
    const mapped = mapLiveStatus((await res.json()) as Record<string, unknown>);
    if (!mapped) return { body: mockStatusBody(), live: false };
    await env.magma_cache.put(KV_STATUS, JSON.stringify(mapped), { expirationTtl: DATA_TTL_S });
    return { body: mapped, live: true };
  } catch {
    return { body: mockStatusBody(), live: false };
  }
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
  // Poligon KRB riil disajikan dari registry MAGMA saat docs diterima;
  // pada mode mock, klien memakai public/data/krb.geojson (single source).
  if (!env.MAGMA_APP_ID) {
    return json(env, request, {
      mode: 'mock',
      geojson: null,
      note: 'Mode studi kasus — poligon KRB dibaca dari public/data/krb.geojson di sisi klien.',
      source: 'MAGMA Indonesia, PVMBG',
    });
  }
  const base = env.MAGMA_BASE_URL ?? 'https://magma.esdm.go.id';
  const path = '/api/volcano/krb'; // isi ulang dari docs saat diterima
  const token = await getBearer(env);
  if (!token) return json(env, request, { mode: 'mock', geojson: null });
  try {
    const res = await fetch(`${base}${path}`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return json(env, request, { mode: 'mock', geojson: null });
    return json(env, request, { mode: 'live', geojson: await res.json() });
  } catch {
    return json(env, request, { mode: 'mock', geojson: null });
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
            'GET /api/volcano/summary',
            'GET /api/volcano/krb',
            'POST /api/ai/probe',
            'POST /api/ai/answer',
          ],
          attribution: 'MAGMA Indonesia, PVMBG — bukan kanal peringatan resmi PVMBG',
        });
      }
      if (url.pathname === '/api/volcano/status' && request.method === 'GET') {
        return await handleStatus(env, request);
      }
      if (url.pathname === '/api/volcano/summary' && request.method === 'GET') {
        return await handleSummary(env, request);
      }
      if (url.pathname === '/api/volcano/krb' && request.method === 'GET') {
        return await handleKrb(env, request);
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
