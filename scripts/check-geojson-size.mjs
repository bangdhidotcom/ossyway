#!/usr/bin/env node
// ============================================================================
// OSSYWAY — guard ukuran data (BLUEPRINT §D9/§6.2).
// Gagal (exit 1) bila total file LAYER di public/data/ melebihi 350 KB —
// batas mockup "agar tetap dapat dimuat pada jaringan seluler 3G/4G lemah".
//
// Fase LIVE (10 Des 2026): `road_graph.json` (jaringan jalan OSM nyata ±1,7 MB)
// BUKAN layer GeoJSON — dia data operasional routing yang diunduh sekali saat
// boot lalu di-cache browser/CDN (di produksi Cloudflare mengirim brotli/gzip,
// menyusut ~6-8x). Karena itu dikecualikan dari batas §D9 TAPI tetap dipantau
// guard terpisah (MAX_GRAPH_KB) agar tak meledak diam-diam.
//
// Multi-area (12 Des 2026): `road_graph_<area>.json` & `shelters_<area>.json`
// diunduh LAZY (hanya saat pengguna memilih area) — aturan sama: dikecualikan
// dari §D9, dipantau guard per-graph (MAX_AREA_GRAPH_KB) + total graph.
// Dipakai di npm run check:data (dan dijalankan pipeline GitHub Actions).
// ============================================================================
import { readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = join(ROOT, 'public', 'data');
const LIMIT_BYTES = 350 * 1024; // 350 KB — §D9 (layer)
const MAX_GRAPH_KB = 2560; // guard graph routing utama (bukan layer)
const MAX_AREA_GRAPH_KB = 6144; // guard per graph area (lazy-load, di-cache)
const MAX_TOTAL_GRAPH_KB = 12288; // guard total semua graph routing

// File yang dikecualikan dari total §D9 (bukan layer GeoJSON):
// graph routing (utama + area) dan titik kumpul area.
function isOperational(name) {
  return name === 'road_graph.json' || /^road_graph_[a-z]+\.json$/.test(name) || /^shelters_[a-z]+\.json$/.test(name);
}

const EXT = new Set(['.geojson', '.json', '.topojson']);

let total = 0;
let graphKb = null;
const areaGraphs = []; // { name, kb } — graph area (lazy)
let totalGraphKb = 0; // semua graph routing (utama + area)
const rows = [];

for (const name of readdirSync(DATA_DIR).sort()) {
  if (!EXT.has(name.slice(name.lastIndexOf('.')))) continue;
  const size = statSync(join(DATA_DIR, name)).size;
  if (isOperational(name)) {
    if (name === 'road_graph.json') graphKb = size / 1024;
    else if (/^road_graph_/.test(name)) areaGraphs.push({ name, kb: size / 1024 });
    if (/^road_graph/.test(name)) totalGraphKb += size / 1024;
    continue;
  }
  total += size;
  rows.push({ name, kb: (size / 1024).toFixed(1) });
}

console.log('OSSYWAY — guard ukuran data (batas 350 KB)');
for (const r of rows) console.log(`  ${r.name.padEnd(28)} ${r.kb.padStart(8)} KB`);
console.log(`  ${'TOTAL (layer §D9)'.padEnd(28)} ${(total / 1024).toFixed(1).padStart(8)} KB`);
if (graphKb !== null) {
  console.log(`  ${'road_graph.json (ops.)'.padEnd(28)} ${graphKb.toFixed(1).padStart(8)} KB  [guard ${MAX_GRAPH_KB} KB]`);
}
for (const g of areaGraphs) {
  console.log(`  ${g.name.padEnd(28)} ${g.kb.toFixed(1).padStart(8)} KB  [lazy, guard ${MAX_AREA_GRAPH_KB} KB]`);
}
if (areaGraphs.length > 0) {
  console.log(`  ${'total graph routing'.padEnd(28)} ${totalGraphKb.toFixed(1).padStart(8)} KB  [guard ${MAX_TOTAL_GRAPH_KB} KB]`);
}

if (total > LIMIT_BYTES) {
  console.error(
    `\nGAGAL: total ${(total / 1024).toFixed(1)} KB melebihi ${LIMIT_BYTES / 1024} KB (§D9).` +
      '\nSederhanakan geometri (simplify + round 5 desimal) lalu jalankan ulang.',
  );
  process.exit(1);
}
if (graphKb !== null && graphKb > MAX_GRAPH_KB) {
  console.error(
    `\nGAGAL: road_graph.json ${graphKb.toFixed(1)} KB melebihi guard ${MAX_GRAPH_KB} KB.` +
      '\nNaikkan toleransi simplify di build_live_graph.py atau turunkan radius area.',
  );
  process.exit(1);
}
for (const g of areaGraphs) {
  if (g.kb > MAX_AREA_GRAPH_KB) {
    console.error(
      `\nGAGAL: ${g.name} ${g.kb.toFixed(1)} KB melebihi guard ${MAX_AREA_GRAPH_KB} KB.` +
        '\nNaikkan toleransi simplify di build_live_graph_multi.py atau turunkan radius area.',
    );
    process.exit(1);
  }
}
if (totalGraphKb > MAX_TOTAL_GRAPH_KB) {
  console.error(
    `\nGAGAL: total graph routing ${totalGraphKb.toFixed(1)} KB melebihi guard ${MAX_TOTAL_GRAPH_KB} KB.`,
  );
  process.exit(1);
}
console.log('\nLULUS — data siap untuk jaringan 3G/4G lemah.');
