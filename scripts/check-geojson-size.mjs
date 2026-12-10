#!/usr/bin/env node
// ============================================================================
// OSSYWAY — guard ukuran GeoJSON (BLUEPRINT §D9/§6.2).
// Gagal (exit 1) bila total file data di public/data/ melebihi 350 KB —
// batas mockup "agar tetap dapat dimuat pada jaringan seluler 3G/4G lemah".
// Dipakai di npm run check:data (dan dijalankan pipeline GitHub Actions).
// ============================================================================
import { readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = join(ROOT, 'public', 'data');
const LIMIT_BYTES = 350 * 1024; // 350 KB

const EXT = new Set(['.geojson', '.json', '.topojson']);

let total = 0;
const rows = [];

for (const name of readdirSync(DATA_DIR).sort()) {
  if (!EXT.has(name.slice(name.lastIndexOf('.')))) continue;
  const size = statSync(join(DATA_DIR, name)).size;
  total += size;
  rows.push({ name, kb: (size / 1024).toFixed(1) });
}

console.log('OSSYWAY — guard ukuran data (batas 350 KB)');
for (const r of rows) console.log(`  ${r.name.padEnd(28)} ${r.kb.padStart(8)} KB`);
console.log(`  ${'TOTAL'.padEnd(28)} ${(total / 1024).toFixed(1).padStart(8)} KB`);

if (total > LIMIT_BYTES) {
  console.error(
    `\nGAGAL: total ${(total / 1024).toFixed(1)} KB melebihi ${LIMIT_BYTES / 1024} KB (§D9).` +
      '\nSederhanakan geometri (simplify + round 5 desimal) lalu jalankan ulang.',
  );
  process.exit(1);
}
console.log('\nLULUS — data siap untuk jaringan 3G/4G lemah.');
