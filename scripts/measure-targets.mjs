// Ukur posisi elemen target kursor (dalam % viewport 1440x900) —
// dipakai untuk mengisi `cursor` di OssywayDemo.tsx agar klik tepat sasaran.
import { chromium } from 'playwright'

const BASE = 'https://ossyway.pages.dev'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'id-ID' })
const page = await ctx.newPage()
page.setDefaultTimeout(45000)

const pct = (r) => ({
  x: Math.round(((r.x + r.width / 2) / 1440) * 1000) / 10,
  y: Math.round(((r.y + r.height / 2) / 900) * 1000) / 10,
})

async function measure(name, fn) {
  try {
    const p = await fn()
    console.log(`${name}: ${JSON.stringify(p)}`)
  } catch (e) {
    console.log(`${name}: GAGAL ${e.message.split('\n')[0]}`)
  }
}

// rute: tab Titik Kumpul
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.getByText('RINGKASAN LOKASI ANDA', { exact: false }).first().waitFor({ timeout: 45000 })
await page.waitForTimeout(4000)
await measure('rute-tab', async () => {
  const r = await page.locator('#ringkasan-tab-kumpul').boundingBox()
  return pct(r)
})

// ai: tombol Kirim (composer)
await page.goto(BASE + '/assistant', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.getByText('PANDUAN TERVERIFIKASI', { exact: false }).first().waitFor({ timeout: 45000 })
await page.waitForTimeout(3000)
await measure('ai-kirim', async () => {
  const r = await page.locator('form button[type="submit"]').last().boundingBox()
  return pct(r)
})

// shelters: tombol "Tampilkan di peta" pertama
await page.goto(BASE + '/shelters', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.getByText('Tampilkan di peta', { exact: false }).first().waitFor({ timeout: 45000 })
await page.waitForTimeout(3000)
await measure('shelters-btn', async () => {
  const r = await page.getByText('Tampilkan di peta', { exact: false }).first().boundingBox()
  return pct(r)
})

// multi: chip area Merapi
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.getByText('RINGKASAN LOKASI ANDA', { exact: false }).first().waitFor({ timeout: 45000 })
await page.waitForTimeout(4000)
await measure('multi-chip', async () => {
  const el = page.locator('button[aria-pressed]').filter({ hasText: 'Merapi' }).first()
  const r = await el.boundingBox()
  return pct(r)
})

await browser.close()
