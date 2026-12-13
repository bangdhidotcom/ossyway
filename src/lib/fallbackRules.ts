// ============================================================================
// OSSYWAY — src/lib/fallbackRules.ts
// Mesin 4-poin DETERMINISTIK (BLUEPRINT §5.5) — sumber kebenaran anti-
// halusinasi (§D4): SELALU jalan offline; LLM hanya boleh menulis ulang /
// menambah catatan, tidak mengubah fakta 4 poin ini (§7.1/§7.4).
//
// Eval per aspek first-match, urut persis §5.5:
//   STATUS_LOKASI → RUTE_PILIHAN → PENYESUAIAN → WAJIB_DIHINDARI
// Setiap string HANYA memakai nama dari candidate_routes / shelters /
// blocked segments (anti-halusinasi, aturan §5.5).
// ============================================================================
import * as turf from '@turf/turf';
import type { Feature, LineString, Point } from 'geojson';
import type { DecisionCardData, FieldReport, HazardLayer, RoadGraph, Shelter, VolcLevel } from './types';
import type { ContextPayload } from './types';
import {
  NEAR_USER_KM,
  compassDirection,
  krbLevelForPoint,
  type LngLat,
  type RouteOptionDetailed,
} from './routing';

export interface DecisionCardInput {
  userLocation: LngLat; // [lng, lat]
  distanceToSummitKm: number; // 8.4 (mockup §6.3)
  inLaharCorridor: boolean;
  inAshSector: boolean;
  /** Curah hujan hulu (mockup: 18.5 mm/jam). */
  rainHuluMmH: number;
  /** `hazard_chain` (§D12) — aturan STATUS_LOKASI membacanya, bukan hanya mengejar lahar. */
  hazardLayers: HazardLayer[];
  /** Hasil `routing.computeRouteOptions` (R1.. sudah terurut). */
  routeOptions: RouteOptionDetailed[];
  shelters: Shelter[];
  /** Segmen hard-block teresolusi (penandaan user ∪ laporan `confirmed`). */
  blockedSegments: string[];
  /** §D11 — laporan warga (untuk visibilitas & status verifikasi). */
  fieldReports: FieldReport[];
  fieldConstraints: ContextPayload['field_constraints'];
  /** "11:00 WIB". */
  dataAsOf: string;
  /** Opsional: tes "dekat user" pada segmen blokir tanpa laporan. */
  roadGraph?: RoadGraph;
  /** Untuk tes freshness 30 menit (default `new Date()`). */
  now?: Date;
}

/** ID segmen → nama tampil ("jembatan-kali-selatan" → "Jembatan Kali Selatan"). */
export function segmentDisplayName(segmentId: string): string {
  return segmentId
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function withinMinutes(iso: string, now: Date, minutes: number): boolean {
  const t = new Date(iso).getTime();
  return Number.isFinite(t) && now.getTime() - t <= minutes * 60 * 1000;
}

function statusLabel(status: FieldReport['status']): string {
  return status === 'confirmed' ? 'laporan warga terkonfirmasi' : 'laporan warga belum diverifikasi';
}

function bearingToDirection(from: LngLat, to: LngLat): string {
  const b = turf.bearing(turf.point(from), turf.point(to));
  return compassDirection(b);
}

// ---------------------------------------------------------------------------
// 1) STATUS_LOKASI (multi-hazard §D12 — baca hazard_chain, first-match urut §5.5)
// ---------------------------------------------------------------------------
function evalStatusLokasi(input: DecisionCardInput, now: Date): string {
  const { userLocation, inLaharCorridor, inAshSector, rainHuluMmH, hazardLayers, blockedSegments, fieldReports, roadGraph } = input;

  // (1) Koridor lahar + hujan hulu tinggi
  if (inLaharCorridor && rainHuluMmH > 20)
    return 'Dekat alur lahar & hujan hulu tinggi — JAUHI bantaran, evakuasi segera.';

  // (2) Dalam sektor abu
  if (inAshSector) return 'Dalam sektor abu (barat laut) — waspadai jarak pandang & atap rapuh.';

  // (3)–(4) KRB: layer `krb` aktif pada hazard_chain yang memuat user
  // (KRB I = radius terkecil = zona rawan tertinggi).
  const krb = krbLevelForPoint(userLocation, hazardLayers);
  if (krb === 'I') return 'Dalam KRB I — zona rawan tertinggi, siap evakuasi.';
  if (krb === 'II' || krb === 'III') return `Dalam KRB ${krb} — zona rawan, siapkan evakuasi.`;

  // (5) Asap/visibilitas aktif: layer asap severity ≥ moderate ATAU laporan
  //     `abu_tebal` warga dalam 30 menit (jarak pandang <10 m).
  const asap = hazardLayers.find((l) => l.type === 'asap' && l.active);
  const asapThick = !!asap && (asap.severity === 'moderate' || asap.severity === 'high' || asap.severity === 'critical');
  const thickAshReport = fieldReports.some((r) => r.type === 'abu_tebal' && withinMinutes(r.reported_at, now, 30));
  if (asapThick || thickAshReport)
    return 'Hujan abu/asap tebal — visibilitas rendah, hindari aktivitas luar, waspadai atap rapuh.';

  // (6) Blokir aktif dekat user (layer blokir ∪ laporan warga `confirmed`
  //     pada segmen sekitar) — jarak segmen ≤ NEAR_USER_KM dari user.
  const confirmedNear = fieldReports.some(
    (r) =>
      r.status === 'confirmed' &&
      !!r.segment_id &&
      blockedSegments.includes(r.segment_id) &&
      withinMinutes(r.reported_at, now, 30),
  );
  const segmenDekat =
    roadGraph !== undefined &&
    blockedSegments.some((id) => {
      const e = roadGraph.edges.find((x) => x.id === id);
      if (!e) return false;
      const a = roadGraph.nodes.find((n) => n.id === e.from);
      const b = roadGraph.nodes.find((n) => n.id === e.to);
      if (!a || !b) return false;
      const mid: LngLat = [(a.lng + b.lng) / 2, (a.lat + b.lat) / 2];
      return turf.distance(userLocation, mid, { units: 'kilometers' }) <= NEAR_USER_KM;
    });
  if (confirmedNear || segmenDekat)
    return `Jalan/jembatan ${segmentDisplayName(blockedSegments[0])} terblokir di dekat Anda — siapkan rute alternatif.`;

  // (7) default
  return 'Luar zona rawan — tetap siaga, siapkan dokumen & kebutuhan.';
}

// ---------------------------------------------------------------------------
// 2) RUTE_PILIHAN (first-match, urut §5.5) — kembalikan teks + opsi terpilih
//    (opsi terpilih dipakai PENYESUAIAN untuk nama tujuan).
// ---------------------------------------------------------------------------
function evalRutePilihan(input: DecisionCardInput): { text: string; chosen: RouteOptionDetailed | undefined } {
  const { routeOptions, shelters, fieldReports, fieldConstraints, userLocation } = input;
  const base0 = routeOptions[0];
  if (!base0)
    return { text: 'Tidak ada rute aman terverifikasi — tetap di tempat aman, pantau petugas setempat.', chosen: undefined };

  let chosen = base0;
  let divertedNote = '';

  // (a) Jangan potong lahar: naik ke opsi berikutnya.
  if (chosen.crossesLaharCorridor) {
    const next = routeOptions.find((o) => o.targetShelterId !== chosen.targetShelterId && !o.blocked);
    if (next) {
      chosen = next;
      divertedNote = 'menjauhi alur lahar';
    }
  }

  // (b) v1.1 §D11: laporan warga memblokir segmen pada rute terpilih →
  //     dialihkan ke opsi berikutnya + sebut segmen & status verifikasinya.
  const reportsOnChosen = fieldReports.filter((r) => !!r.segment_id && chosen.edgeIds.includes(r.segment_id));
  if (reportsOnChosen.length > 0) {
    const next = routeOptions.find((o) => o.targetShelterId !== chosen.targetShelterId && !o.blocked);
    if (next) {
      chosen = next;
      divertedNote = `dialihkan menjauhi ${segmentDisplayName(reportsOnChosen[0].segment_id!)} (${statusLabel(reportsOnChosen[0].status)})`;
    }
  }

  // (c) Kelompok rentan + jalan kaki → prioritaskan rute terpendek & tanpa jembatan.
  if (fieldConstraints.vulnerable_members.length > 0 && fieldConstraints.transport === 'jalan_kaki') {
    const noBridge = routeOptions.filter((o) => !o.edgeIds.some((id) => /jembatan|bridge/i.test(id)));
    const pool = noBridge.length > 0 ? noBridge : routeOptions;
    const shortest = [...pool].sort((a, b) => a.distance_km - b.distance_km)[0];
    if (shortest) chosen = shortest;
  }

  const shelter = shelters.find((s) => s.id === chosen.targetShelterId);
  const arah = shelter ? bearingToDirection(userLocation, shelter.coords) : 'aman';
  let text = `jalur ${arah} ke ${chosen.targetName} (${chosen.distance_km} km, ~${chosen.eta_min} mnt)`;

  if (divertedNote) {
    text += `, ${divertedNote}`;
  } else if (input.blockedSegments.length > 0) {
    // (d) Penjelasan pengalihan dari segmen tertutup yang TAK dilalui rute terpilih
    // (mockup: "dialihkan menjauhi jembatan Kali Selatan").
    const offRoute = input.blockedSegments.filter((id) => !chosen.edgeIds.includes(id));
    if (offRoute.length > 0) text += `, dialihkan menjauhi ${segmentDisplayName(offRoute[0])}`;
  }
  // Fase-2 (permintaan 10 Des): rute memakai jalur non-konvensional →
  // eksplisit di panduan agar user tahu medan yang akan dilalui.
  if (chosen.offRoad) {
    text += ', jalur non-konvensional (medan curam — jalan resmi tak terjangkau)';
  }
  return { text, chosen };
}

// ---------------------------------------------------------------------------
// 3) PENYESUAIAN (kondisi kelompok + blokir, urut §5.5)
// ---------------------------------------------------------------------------
function evalPenyesuaian(input: DecisionCardInput, chosen: RouteOptionDetailed | undefined): { label: string; text: string } {
  const { fieldConstraints, blockedSegments } = input;
  const vulnerable = fieldConstraints.vulnerable_members;
  let label = 'Penyesuaian Kondisi Kelompok';
  let text: string;

  if (vulnerable.length > 0) {
    // Mockup: "Penyesuaian Lansia: nenek dengan 1 pendamping naik motor ke
    // Posko A (~12 menit), motor kembali menjemput 3 anggota lain."
    // Anti-halusinasi: sebut KATEGRI rentan, bukan nama orang (tidak ada di data).
    label = `Penyesuaian ${cap(vulnerable[0])}`;
    const n = Math.max(fieldConstraints.group_size - 2, 1);
    if (fieldConstraints.transport === 'motor') {
      text = `${cap(vulnerable[0])} dengan 1 pendamping naik motor ke ${chosen?.targetName ?? 'posko terdekat'} (~${chosen?.eta_min ?? 0} mnt), motor kembali menjemput ${n} anggota lain.`;
    } else {
      text = `${cap(vulnerable[0])} diprioritaskan di rute terpendek dengan 1 pendamping khusus.`;
    }
  } else if (fieldConstraints.transport === 'jalan_kaki' && (chosen?.distance_km ?? 0) > 3) {
    text = 'Bagi perjalanan, titipkan barang berat di titik tengah.';
  } else {
    text = 'Ikuti rute pilihan; tidak ada penyesuaian khusus.';
  }

  // §5.5: IF blocked_segments > 0 → "Jangan kembali ke <segmen tertutup>."
  if (blockedSegments.length > 0) {
    text += ` Jangan kembali ke ${segmentDisplayName(blockedSegments[0])}.`;
  }
  return { label, text };
}

// ---------------------------------------------------------------------------
// 4) WAJIB_DIHINDARI (akumulasi, urut §5.5)
// ---------------------------------------------------------------------------
function evalWajibDihindari(input: DecisionCardInput, now: Date): string {
  const parts: string[] = [];

  // Selalu (§5.5)
  parts.push('Jangan menyeberangi bantaran sungai.');

  // Abu: layer aktif, user dalam sektor, atau ada shelter dalam sektor.
  const ashExpected =
    input.hazardLayers.some((l) => l.type === 'abu' && l.active) ||
    input.inAshSector ||
    input.routeOptions.some((o) => o.inAshSector);
  if (ashExpected) parts.push('Jangan berteduh di bawah atap rapuh saat abu turun.');

  // Laporan visibilitas warga terbaru (≤30 mnt) — §D11 rule 7, disclaimer wajib.
  const visReport = input.fieldReports.find((r) => r.type === 'abu_tebal' && withinMinutes(r.reported_at, now, 30));
  if (visReport)
    parts.push(
      `Perhatikan jarak pandang (<10 m, ${statusLabel(visReport.status)} — bukan data resmi PVMBG): pakai masker/kacamata, ikuti kendaraan di depan.`,
    );

  // Moda motor
  if (input.fieldConstraints.transport === 'motor')
    parts.push('Gunakan masker/kaca, jaga jarak saat hujan abu.');

  return parts.join(' ');
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Target zoom peta per poin (permintaan 10 Des — tombol "Lihat di peta")
// ---------------------------------------------------------------------------

/** Titik tengah edge (untuk target "Wajib Dihindari" = segmen terblokir). */
function edgeMidpoint(graph: RoadGraph, edgeId: string): LngLat | null {
  const e = graph.edges.find((x) => x.id === edgeId);
  if (!e) return null;
  const a = graph.nodes.find((n) => n.id === e.from);
  const b = graph.nodes.find((n) => n.id === e.to);
  if (!a || !b) return null;
  return [(a.lng + b.lng) / 2, (a.lat + b.lat) / 2];
}

/** Ujung-ujung edge → dipakai fitBounds agar segmen terblokir terlihat penuh. */
function edgeBounds(graph: RoadGraph, edgeId: string): [[number, number], [number, number]] | null {
  const e = graph.edges.find((x) => x.id === edgeId);
  if (!e) return null;
  const a = graph.nodes.find((n) => n.id === e.from);
  const b = graph.nodes.find((n) => n.id === e.to);
  if (!a || !b) return null;
  return boundsOf([
    [a.lng, a.lat],
    [b.lng, b.lat],
  ]);
}

/**
 * Kotak pembungkus sekumpulan titik → `MapFocus.bounds`.
 * Titik sangat berdekatan (mis. satu shelter) diberi minimum ~300 m agar
 * zoom tidak "mentok" terlalu dekat (garis tak terlihat).
 */
function boundsOf(points: LngLat[]): [[number, number], [number, number]] | null {
  const pts = points.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length === 0) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [lng, lat] of pts) {
    if (lng < w) w = lng;
    if (lng > e) e = lng;
    if (lat < s) s = lat;
    if (lat > n) n = lat;
  }
  // Minimum spread ~0.003° (±330 m) — pusat tetap, hanya kotak yang melebar.
  const pad = 0.003;
  const cx = (w + e) / 2;
  const cy = (s + n) / 2;
  if (e - w < pad) { w = cx - pad / 2; e = cx + pad / 2; }
  if (n - s < pad) { s = cy - pad / 2; n = cy + pad / 2; }
  return [[w, s], [e, n]];
}

/** Titik tengah bbox (untuk popup label saat mode fitBounds). */
function boundsCenter(b: [[number, number], [number, number]]): LngLat {
  return [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2];
}

/** Titik pada LineString lahar yang paling dekat dari `from`. */
function nearestOnLahar(from: LngLat, input: DecisionCardInput): LngLat | null {
  for (const l of input.hazardLayers) {
    if (l.type !== 'lahar' || !l.active || !l.geometry) continue;
    const g = l.geometry as unknown as Feature;
    if (g.geometry?.type !== 'LineString') continue;
    const res = turf.nearestPointOnLine(g as Feature<LineString>, turf.point(from), { units: 'kilometers' }) as unknown;
    const f = (res as { type: string; features?: Feature<Point>[] }).type === 'FeatureCollection'
      ? (res as { features: Feature<Point>[] }).features[0]
      : (res as Feature<Point>);
    if (f) return f.geometry.coordinates as LngLat;
  }
  return null;
}

/**
 * Susun `DecisionCardData` 4-poin deterministik (§5.5).
 * Urutan poin: [Status Lokasi, Rute Pilihan, Penyesuaian, Wajib Dihindari].
 * `aiSource` = 'deterministik' (LLM enhancer mengganti labelnya, §7.4).
 * `pointTargets` = koordinat zoom per poin (index sejajar) untuk tombol peta.
 */
export function buildDecisionCard(input: DecisionCardInput): DecisionCardData {
  const now = input.now ?? new Date();
  const { text: routeText, chosen } = evalRutePilihan(input);
  const penyesuaian = evalPenyesuaian(input, chosen);

  // --- Target zoom per poin (semua deterministik, dari data live) ---------
  // Poin 2 & 3 memakai `bounds` (fitBounds) agar POSISI TERBARU user dan
  // tujuan terlihat sekaligus — permintaan 12 Des ("zoom pas", rute dari
  // posisi terbaru menuju tempat aman).
  const shelterTarget = chosen
    ? (input.shelters.find((s) => s.id === chosen.targetShelterId)?.coords ?? null)
    : null;
  const routePoints: LngLat[] = chosen && chosen.lineCoords.length >= 2 ? chosen.lineCoords : [];
  const shelterBounds = shelterTarget ? boundsOf([input.userLocation, shelterTarget]) : null;
  // Rute TANPA garis (lineCoords < 2) jangan membungkus hanya posisi user —
  // zoom jadi "nyorot lokasi" tanpa arah tujuan (laporan 13 Des). Fallback:
  // bingkai posisi → titik kumpul supaya poliline/peta menunjuk tujuan.
  // shelterTarget SELALU ikut dalam bounds supaya titik tujuan (pemukiman)
  // terlihat — bukan hanya pusat bbox yang bisa jatuh di hutan.
  const routeBounds =
    routePoints.length >= 2
      ? boundsOf([input.userLocation, ...routePoints, ...(shelterTarget ? [shelterTarget] : [])])
      : shelterBounds;
  // Poin 4: segmen terblokir → alur lahar terdekat → sektor abu → puncak.
  const blockedId = input.blockedSegments[0];
  const blockedMid = blockedId && input.roadGraph ? edgeMidpoint(input.roadGraph, blockedId) : null;
  const blockedBox = blockedId && input.roadGraph ? edgeBounds(input.roadGraph, blockedId) : null;
  const onLahar = nearestOnLahar(input.userLocation, input);
  const ashLayer = input.hazardLayers.find((l) => l.type === 'abu' && l.active && l.geometry);
  const ashCentroid = ashLayer
    ? (turf.centroid(ashLayer.geometry as unknown as Feature).geometry.coordinates as LngLat)
    : null;

  const pointTargets: NonNullable<DecisionCardData['pointTargets']> = [
    // 1. Status Lokasi → titik posisi TERBARU (pin/GPS/IP) + popup penanda.
    { center: input.userLocation, zoom: 14, label: 'Posisi Anda' },
    // 2. Rute Pilihan → buka seluruh rute dari posisi terbaru → tempat aman
    //    + `to`/`shelterId` → garis fokus kuning (sama seperti Titik Aman).
    routeBounds
      ? {
          center: boundsCenter(routeBounds),
          zoom: 13,
          label: `Rute pilihan → ${chosen?.targetName ?? 'tujuan'}`,
          bounds: routeBounds,
          ...(shelterTarget ? { to: shelterTarget, shelterId: chosen?.targetShelterId } : {}),
        }
      : null,
    // 3. Penyesuaian → buka garis posisi Anda → titik kumpul pilihan.
    shelterBounds
      ? {
          center: boundsCenter(shelterBounds),
          zoom: 13,
          label: chosen?.targetName ?? 'Titik kumpul',
          bounds: shelterBounds,
          ...(shelterTarget ? { to: shelterTarget, shelterId: chosen?.targetShelterId } : {}),
        }
      : null,
    // 4. Wajib Dihindari → segmen terblokir (fit panjang segmen) / lahar / abu.
    blockedBox && blockedMid
      ? {
          center: boundsCenter(blockedBox),
          zoom: 14.5,
          label: `Segmen ${segmentDisplayName(blockedId!)} terblokir`,
          bounds: blockedBox,
        }
      : blockedMid
        ? { center: blockedMid, zoom: 15, label: `Segmen ${segmentDisplayName(blockedId!)} terblokir` }
        : onLahar
          ? { center: onLahar, zoom: 14, label: 'Alur lahar terdekat' }
          : ashCentroid
            ? { center: ashCentroid, zoom: 12, label: 'Sektor abu' }
            : { center: [112.953, -7.942], zoom: 10.5, label: 'Puncak gunung' },
  ];

  return {
    title: 'PANDUAN TERVERIFIKASI',
    dataAsOf: `Data Pukul ${input.dataAsOf}`,
    points: [
      `Status Lokasi: ${evalStatusLokasi(input, now)}`,
      `Rute Pilihan: ${routeText}`,
      `${penyesuaian.label}: ${penyesuaian.text}`,
      `Wajib Dihindari: ${evalWajibDihindari(input, now)}`,
    ],
    pointLabels: ['Status Lokasi', 'Rute Pilihan', penyesuaian.label, 'Wajib Dihindari'],
    pointTargets,
    aiSource: 'deterministik',
  };
}

/** Label level resmi (dipakai UI / atribusi status). */
export const VOLC_LEVEL_LABEL: Record<VolcLevel, string> = {
  1: 'LEVEL I (AMAN)',
  2: 'LEVEL II (WASPADA)',
  3: 'LEVEL III (SIAGA)',
  4: 'LEVEL IV (AWAS)',
};
