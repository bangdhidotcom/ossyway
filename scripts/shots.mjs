// ============================================================================
// OSSYWAY — scripts/shots.mjs
// Screenshot kondisi SEBELUM/SESUDAH untuk video Remotion v2 (pengganti
// rekaman layar — ringan & deterministik). Output: .shots/*.png
// Jalankan: node scripts/shots.mjs [segmenId]
// ============================================================================
import { chromium } from 'playwright'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const BASE = 'https://ossyway.pages.dev'
const OUT = join(process.cwd(), '.shots')

/**
 * Tiap segmen: steps + `shot:<nama>` menyimpan screenshot 1440x900 @2x.
 * before = state awal, after = state setelah aksi (dipakai Remotion).
 */
const SEGMENTS = [
  {
    id: 'peta',
    steps: [
      { goto: '/', settle: 900 }, // splash masih tampil → SEBELUM
      { shot: 'peta-before' },
      { wait: 'RINGKASAN LOKASI ANDA' },
      { wait: 'Status Langsung MAGMA', optional: true, timeout: 30000 },
      { waitMs: 6000 }, // peta + tiles termuat penuh
      { shot: 'peta-after' },
    ],
  },
  {
    id: 'rute',
    steps: [
      { goto: '/' },
      { wait: 'RINGKASAN LOKASI ANDA' },
      { waitMs: 6000 },
      { shot: 'rute-before' }, // tab Lokasi (default), tanpa rute
      { clickEval: `document.getElementById('ringkasan-tab-kumpul')?.click()` },
      { wait: 'OPSI TITIK KUMPUL TERDEKAT' },
      { waitMs: 5000 }, // garis rute + ETA tampil
      { shot: 'rute-after' },
    ],
  },
  {
    id: 'ai',
    steps: [
      { goto: '/assistant' },
      { wait: 'PANDUAN TERVERIFIKASI' },
      { waitMs: 4000 },
      { shot: 'ai-before' }, // chat kosong
      { type: 'Aman bawa lansia ke Argosari?' },
      { submit: true },
      { wait: 'Kirim Jawaban' },
      { waitMs: 1200 },
      { click: 'Jembatan Kali Selatan Tertutup' },
      { waitMs: 500 },
      { click: 'Ada Lansia / Anak / Difabel' },
      { waitMs: 700 },
      { click: 'Kirim Jawaban' },
      { wait: 'Lihat di peta', timeout: 45000 },
      { waitMs: 6000 }, // kartu final + jawaban AI tampil
      { shot: 'ai-after' },
    ],
  },
  {
    id: 'shelters',
    steps: [
      { goto: '/shelters' },
      { wait: 'Tampilkan di peta' },
      { waitMs: 4000 },
      { shot: 'shelters-before' }, // daftar kartu
      { click: 'Tampilkan di peta' },
      { wait: 'Reset ke rute pilihan', timeout: 20000 },
      { waitMs: 6000 }, // peta membungkus garis fokus
      { shot: 'shelters-after' },
    ],
  },
  {
    id: 'offline',
    steps: [
      { goto: '/assistant' },
      { wait: 'PANDUAN TERVERIFIKASI' },
      { waitMs: 4000 },
      { shot: 'offline-before' },
      { offline: true },
      { waitMs: 800 },
      { type: 'Aman ke Argosari sekarang?' },
      { submit: true },
      { wait: 'Kirim Jawaban', timeout: 25000 },
      { waitMs: 800 },
      { click: 'Kirim Jawaban' },
      { wait: 'Mode Fallback', timeout: 35000 },
      { waitMs: 5000 },
      { shot: 'offline-after' },
      { offline: false },
    ],
  },
  {
    id: 'multi',
    steps: [
      { goto: '/' },
      { wait: 'RINGKASAN LOKASI ANDA' },
      { waitMs: 6000 },
      { shot: 'multi-before' }, // area Bromo
      { clickEval: `[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.textContent.includes('Merapi')&&b.getAttribute('aria-pressed')==='false')?.click()` },
      { waitMs: 12000 }, // graph Merapi termuat + peta terbang
      { shot: 'multi-after' },
    ],
  },
  {
    id: 'data',
    steps: [
      { goto: '/data' },
      { wait: 'FIRMS', optional: true, timeout: 30000 },
      { waitMs: 5000 },
      { shot: 'data-before' },
      { scrollBy: 700 },
      { waitMs: 4000 },
      { shot: 'data-after' },
    ],
  },
]

async function runStep(page, ctx, s, name) {
  if (s.goto) {
    await page.goto(BASE + s.goto, { waitUntil: 'domcontentloaded', timeout: 60000 })
    if (s.settle) await page.waitForTimeout(s.settle)
    return
  }
  if (s.shot) {
    await page.screenshot({ path: join(OUT, `${s.shot}.png`) })
    console.log(`  📸 ${s.shot}.png`)
    return
  }
  if (s.wait) {
    try {
      await page
        .getByText(s.wait, { exact: false })
        .first()
        .waitFor({ state: 'visible', timeout: s.timeout ?? 45000 })
    } catch (e) {
      if (!s.optional) throw new Error(`wait "${s.wait}" gagal`)
      console.log(`    (opsional lewat: ${s.wait})`)
    }
    return
  }
  if (s.waitMs) {
    await page.waitForTimeout(s.waitMs)
    return
  }
  if (s.click) {
    await page.getByText(s.click, { exact: false }).first().click({ timeout: 15000 })
    return
  }
  if (s.clickEval) {
    await page.evaluate(s.clickEval)
    return
  }
  if (s.scrollBy) {
    await page.evaluate(`window.scrollBy({top:${s.scrollBy},behavior:'smooth'})`)
    return
  }
  if (s.type) {
    const input = page.locator('#assistant-chat-input')
    await input.click()
    await input.fill(s.type)
    return
  }
  if (s.submit) {
    await page.locator('#assistant-chat-input').press('Enter')
    return
  }
  if (s.offline !== undefined) {
    await ctx.setOffline(s.offline)
    return
  }
}

async function runSegment(seg) {
  console.log(`\n=== ${seg.id} ===`)
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2, // tajam untuk zoom Ken Burns di video 1080p
    locale: 'id-ID',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  try {
    for (const s of seg.steps) {
      await runStep(page, context, s, seg.id)
    }
    console.log(`OK ${seg.id}`)
  } catch (e) {
    console.log(`GAGAL ${seg.id}: ${e.message}`)
  }
  await browser.close()
}

mkdirSync(OUT, { recursive: true })
if (process.argv[2]) rmSync(join(OUT, `${process.argv[2]}-*.png`), { force: true })
const only = process.argv[2]
for (const seg of SEGMENTS) {
  if (only && seg.id !== only) continue
  await runSegment(seg)
}
console.log('\nSelesai. Output:', OUT)
