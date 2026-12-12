// ============================================================================
// OSSYWAY — scripts/record-video.mjs
// Rekaman layar situs LIVE https://ossyway.pages.dev untuk video Remotion.
// Satu file .webm per scene (Playwright recordVideo, Chrome sistem, 1440x900).
// Jalankan: node scripts/record-video.mjs [sceneId]
// ============================================================================
import { chromium } from 'playwright'
import { mkdirSync, renameSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const BASE = 'https://ossyway.pages.dev'
const OUT = join(process.cwd(), '.footage')

/** Langkah rekaman per scene — urutan deterministik, jeda disengaja. */
const SCENES = [
  {
    id: 'a-peta',
    steps: [
      { goto: '/' },
      { wait: 'RINGKASAN LOKASI ANDA' },
      { wait: 'Status Langsung MAGMA', optional: true, timeout: 35000 },
      { waitMs: 4500 }, // peta + tiles + data live termuat
      { zoom: -400 }, // scroll wheel zoom-in di tengah peta
      { waitMs: 1400 },
      { zoom: -400 },
      { waitMs: 1600 },
      { zoom: 700 }, // zoom-out sedikit
      { waitMs: 2000 },
    ],
  },
  {
    id: 'b-rute',
    steps: [
      { goto: '/' },
      { wait: 'RINGKASAN LOKASI ANDA' },
      { waitMs: 3500 },
      { clickEval: `document.getElementById('ringkasan-tab-kumpul')?.click()` }, // paksa (animasi peta mengganggu klik Playwright)
      { wait: 'OPSI TITIK KUMPUL TERDEKAT' },
      { waitMs: 2500 }, // daftar rute R1..R3 + garis rute di peta
      { zoom: -350 },
      { waitMs: 1500 },
      { zoom: -350 },
      { waitMs: 2200 },
    ],
  },
  {
    id: 'c-ai',
    steps: [
      { goto: '/assistant' },
      { wait: 'PANDUAN TERVERIFIKASI' },
      { waitMs: 2500 },
      { type: 'Aman bawa lansia ke Argosari?' },
      { submit: true },
      { wait: 'Kirim Jawaban' }, // probe umpan balik muncul
      { waitMs: 1200 },
      { click: 'Jembatan Kali Selatan Tertutup' }, // chip → blokir segmen
      { waitMs: 500 },
      { click: 'Ada Lansia / Anak / Difabel' },
      { waitMs: 700 },
      { click: 'Kirim Jawaban' },
      { wait: 'Menyusun panduan', optional: true, timeout: 6000 },
      { wait: 'Lihat di peta', timeout: 40000 }, // kartu final (AI/fallback)
      { waitMs: 3500 }, // biarkan 4 poin terbaca
      { clickStartsWith: 'Lihat di peta: Rute pilihan' },
      { waitForUrl: '**/?focus=*', timeout: 30000 },
      { wait: '.maplibregl-popup-content', timeout: 45000, optional: true },
      { waitMs: 4000 }, // peta membungkus rute penuh
    ],
  },
  {
    id: 'd-shelters',
    steps: [
      { goto: '/shelters' },
      { wait: 'Tampilkan di peta' },
      { waitMs: 3000 },
      { click: 'Tampilkan di peta' },
      { wait: 'Reset ke rute pilihan', timeout: 15000 },
      { waitMs: 3000 }, // garis putus-putus posisi → tujuan
      { click: 'Reset ke rute pilihan' },
      { waitMs: 2500 },
    ],
  },
  {
    id: 'e-data',
    steps: [
      { goto: '/data' },
      { wait: 'FIRMS', optional: true, timeout: 10000 },
      { waitMs: 3000 }, // telemetri live terbaca
      { scrollBy: 650 },
      { waitMs: 3000 },
    ],
  },
  {
    id: 'f-offline',
    steps: [
      { goto: '/assistant' },
      { wait: 'PANDUAN TERVERIFIKASI' },
      { waitMs: 2500 },
      { offline: true },
      { waitMs: 800 },
      { type: 'Aman ke Argosari sekarang?' },
      { submit: true },
      { wait: 'Kirim Jawaban', timeout: 20000 }, // probe lokal tetap muncul
      { waitMs: 800 },
      { click: 'Kirim Jawaban' },
      { wait: 'Mode Fallback', timeout: 30000 }, // jawaban deterministik offline
      { waitMs: 4000 },
      { offline: false },
    ],
  },
  {
    id: 'g-multi',
    steps: [
      { goto: '/' },
      { wait: 'RINGKASAN LOKASI ANDA' },
      { waitMs: 3000 },
      { clickEval: `[...document.querySelectorAll('button[aria-pressed]')].find(b=>b.textContent.includes('Merapi')&&b.getAttribute('aria-pressed')==='false')?.click()` },
      { waitMs: 5500 }, // peta terbang + graph Merapi termuat
      // Tab "Lokasi" memang default aktif — tak perlu diklik.
      { clickEval: `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='IP')?.click()` }, // tepat: teks "IP" juga ada di badge lokasi
      { waitMs: 4500 },
      { scrollEval: `[...document.querySelectorAll('h3')].find(h=>h.textContent.includes('DIREKTORI GUNUNG'))?.scrollIntoView({behavior:'smooth',block:'center'})` },
      { waitMs: 3500 },
    ],
  },
]

async function runStep(page, ctx, s) {
  if (s.goto) {
    await page.goto(BASE + s.goto, { waitUntil: 'domcontentloaded', timeout: 45000 })
    return
  }
  if (s.wait) {
    try {
      await page.getByText(s.wait, { exact: false }).first().waitFor({ state: 'visible', timeout: s.timeout ?? 45000 })
    } catch (e) {
      if (!s.optional) throw new Error(`wait "${s.wait}" gagal: ${e.message.split('\n')[0]}`)
      console.log(`    (opsional lewat: ${s.wait})`)
    }
    return
  }
  if (s.waitMs) { await page.waitForTimeout(s.waitMs); return }
  if (s.click) {
    await page.getByText(s.click, { exact: false }).first().click({ timeout: 12000 })
    return
  }
  if (s.clickSel) {
    await page.locator(s.clickSel).first().click({ timeout: 12000 })
    return
  }
  if (s.waitForUrl) {
    await page.waitForURL(s.waitForUrl, { timeout: s.timeout ?? 30000 })
    return
  }
  if (s.clickStartsWith) {
    const el = page.locator('button', { hasText: new RegExp(`^${s.clickStartsWith}`) }).first()
    await el.click({ timeout: 12000 })
    return
  }
  if (s.clickEval) { await page.evaluate(s.clickEval); return }
  if (s.scrollEval) { await page.evaluate(s.scrollEval); return }
  if (s.scrollBy) { await page.evaluate(`window.scrollBy({top:${s.scrollBy},behavior:'smooth'})`); return }
  if (s.type) {
    const input = page.locator('#assistant-chat-input')
    await input.click()
    await input.fill(s.type)
    return
  }
  if (s.submit) { await page.locator('#assistant-chat-input').press('Enter'); return }
  if (s.offline !== undefined) { await ctx.setOffline(s.offline); return }
  if (s.zoom) {
    await page.mouse.move(720, 420)
    await page.mouse.wheel(0, s.zoom)
    return
  }
}

async function runScene(scene) {
  const tmp = join(OUT, 'tmp-' + scene.id)
  rmSync(tmp, { recursive: true, force: true })
  mkdirSync(tmp, { recursive: true })
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: tmp, size: { width: 1440, height: 900 } },
    locale: 'id-ID',
    deviceScaleFactor: 1,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  let failed = null
  const t0 = Date.now()
  try {
    for (const s of scene.steps) {
      const desc = Object.keys(s)[0] + (typeof Object.values(s)[0] === 'string' ? `:${String(Object.values(s)[0]).slice(0, 40)}` : '')
      process.stdout.write(`  · ${desc}\n`)
      await runStep(page, context, s)
      process.stdout.write(`    @${((Date.now() - t0) / 1000).toFixed(1)}s\n`)
    }
  } catch (e) {
    failed = e.message
    console.log(`  !! ${scene.id}: ${failed}`)
  }
  await page.waitForTimeout(1500)
  await context.close() // video di-flush saat context tutup
  await browser.close()
  const file = readdirSync(tmp).find((f) => f.endsWith('.webm'))
  if (file) {
    const dest = join(OUT, `${scene.id}.webm`)
    renameSync(join(tmp, file), dest)
    rmSync(tmp, { recursive: true, force: true })
    const { statSync } = await import('node:fs')
    const kb = Math.round(statSync(dest).size / 1024)
    console.log(`OK ${scene.id}.webm (${kb} KB)${failed ? ' — langkah terakhir gagal, footage sebagian' : ''}`)
  } else {
    console.log(`GAGAL ${scene.id}: tidak ada video`)
  }
}

mkdirSync(OUT, { recursive: true })
const only = process.argv[2]
for (const scene of SCENES) {
  if (only && scene.id !== only) continue
  console.log(`\n=== ${scene.id} ===`)
  await runScene(scene)
}
console.log('\nSelesai. Output:', OUT)
