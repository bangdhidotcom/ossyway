import { RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import * as turf from '@turf/turf'
import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson'
import { useHazardStore } from '../../state/hazardStore'
import type { HazardType } from '../../lib/types'
import { REPORT_TYPE_LABEL } from './layers'
import LoadingMark from '../common/LoadingMark'
import { cn } from '../common/cn'

/**
 * HazardMap — blueprint §3.1: kanvas MapLibre gelap (offline, tanpa tile
 * network §1.3) dengan seluruh set layer ancaman multi-hazard §D12:
 *   KRB I–III · sektor abu · koridor lahar (+buffer) · jalan & segmen blokir ·
 *   rute aman R1–R3 · titik user · marker laporan warga §D11.
 *
 * Interaksi §3.1: klik shelter → pilih + sorot rute; klik segmen saat mode
 * tandai → blokir → reroute; klik marker laporan → tooltip; klik area kosong
 * → set lokasi Anda. Legenda (`LayerLegend`) mengontrol visibilitas grup
 * lahar/ash/route/user lewat store `activeLayers`.
 */
export interface HazardMapProps {
  className?: string
  center?: [number, number]
  zoom?: number
}

const VOLCANO_CENTER: [number, number] = [112.953, -7.942]
const VOLCANO_ZOOM = 11

// Token warna §4.1 (hex literal — MapLibre tidak membaca CSS variable).
const C = {
  obsidian: '#0B0F17',
  surface: '#131A26',
  border: '#232E42',
  signal: '#2563EB',
  sky: '#38BDF8',
  hazard: '#FACC15',
  amber: '#F59E0B',
  /** Amber GARIS (lebih terang) — kontras non-teks ≥3:1 di atas basemap. */
  amberLine: '#FBBF24',
  /** Sky lebih terang untuk rute alternatif — kontras naik dari 2,2:1 → ~2,9:1. */
  skyLine: '#7DD3FC',
  critical: '#EF4444',
  ink: '#F8FAFC',
  muted: '#94A3B8',
} as const

// Style minimis: latar obsidian + raster basemap (nama jalan, sungai, kota)
// agar peta terbaca oleh awam. Tile OSM standar (gratis, tanpa API key —
// CARTO sejak 2025 menyajikan tile error "API key required", jadi tidak
// dipakai). Bila offline/gagal dimuat, layer raster kosong dan latar
// obsidian + garis ancaman tetap tampil penuh (mode offline §1.3 aman).
const DARK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg-obsidian', type: 'background', paint: { 'background-color': C.obsidian } }],
} as maplibregl.StyleSpecification

// OSM = peta "pada umumnya" (jalan, nama tempat, sungai). Kebijakan tile
// OSM: gunakan hanya tile.openstreetmap.org + atribusi wajib (§2.1.8).
const BASEMAP_TILES = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png']

const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] }

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;'
      case '<': return '&lt;'
      case '>': return '&gt;'
      case '"': return '&quot;'
      default: return '&#39;'
    }
  })
}

function formatWib(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const wib = new Date(d.getTime() + (7 * 60 + d.getTimezoneOffset()) * 60_000)
  return `${String(wib.getHours()).padStart(2, '0')}:${String(wib.getMinutes()).padStart(2, '0')} WIB`
}

/** Ambil feature aktif tipe tertentu dari `hazardLayers` (§D12, MVP ber-geometri). */
function hazardFeature(layers: ReturnType<typeof useHazardStore>['hazardLayers'], type: HazardType): Feature | null {
  const l = layers.find((x) => x.type === type && x.active && x.geometry)
  return l ? (l.geometry as Feature) : null
}

/** Pecah MultiPolygon KRB jadi 3 feature Polygon ber-label level I/II/III. */
function krbFeatures(layers: ReturnType<typeof useHazardStore>['hazardLayers']): Feature<Polygon>[] {
  const f = hazardFeature(layers, 'krb')
  if (!f) return []
  const props = (f.properties ?? {}) as Record<string, unknown>
  if (f.geometry?.type === 'Polygon') {
    return [{ type: 'Feature', properties: { level: 'III', ...props }, geometry: f.geometry }]
  }
  if (f.geometry?.type === 'MultiPolygon') {
    const levels = (props.krb_levels as string[] | undefined) ?? ['I', 'II', 'III']
    return f.geometry.coordinates.map((poly, i) => ({
      type: 'Feature',
      properties: { ...props, level: levels[i] ?? 'III' },
      geometry: { type: 'Polygon', coordinates: poly },
    }))
  }
  return []
}

function nodeMap(nodes: { id: string; lng: number; lat: number }[]): Map<string, [number, number]> {
  return new Map(nodes.map((n) => [n.id, [n.lng, n.lat] as [number, number]]))
}

export default function HazardMap({ className, center = VOLCANO_CENTER, zoom = VOLCANO_ZOOM }: HazardMapProps) {
  const store = useHazardStore()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const popupRef = useRef<maplibregl.Popup | null>(null)
  const focusPopupRef = useRef<maplibregl.Popup | null>(null)
  const hoverPopupRef = useRef<maplibregl.Popup | null>(null)
  const storeRef = useRef(store)
  storeRef.current = store // handler peta selalu baca state terbaru
  const [ready, setReady] = useState(false)

  // --- GeoJSON turunan (dihitung ulang saat state store berubah) -----------
  const krbFc = useMemo<FeatureCollection<Polygon>>(
    () => ({ type: 'FeatureCollection', features: krbFeatures(store.hazardLayers) }),
    [store.hazardLayers],
  )

  const ashFc = useMemo<FeatureCollection>(() => {
    const f = hazardFeature(store.hazardLayers, 'abu')
    return { type: 'FeatureCollection', features: f ? [f] : [] }
  }, [store.hazardLayers])

  const laharFc = useMemo<FeatureCollection>(() => {
    const f = hazardFeature(store.hazardLayers, 'lahar')
    if (!f || f.geometry?.type !== 'LineString') return EMPTY_FC
    const bufferKm = Number((f.properties as Record<string, unknown> | null)?.buffer_km ?? 0.3)
    const buf = turf.buffer(f as Feature<LineString>, bufferKm, { units: 'kilometers' })
    return {
      type: 'FeatureCollection',
      features: [f, ...(buf ? [buf as Feature<Polygon>] : [])],
    }
  }, [store.hazardLayers])

  const roadsFc = useMemo<FeatureCollection<LineString>>(() => {
    const byId = nodeMap(store.roadGraph.nodes)
    return {
      type: 'FeatureCollection',
      features: store.roadGraph.edges.map((e) => {
        const from = byId.get(e.from) ?? [0, 0]
        const to = byId.get(e.to) ?? [0, 0]
        return {
          type: 'Feature',
          properties: {
            id: e.id,
            name: e.name,
            isBridge: e.isBridge,
            road_class: e.road_class ?? 'jalan',
            blocked: store.blockedSegments.includes(e.id),
          },
          geometry: { type: 'LineString', coordinates: e.coords && e.coords.length >= 2 ? e.coords : [from, to] },
        }
      }),
    }
  }, [store.roadGraph, store.blockedSegments])

  // Simpul jaringan (node) — untuk hover identifikasi "simpul/persimpangan"
  // (permintaan 10 Des: kursor ke titik/node → keterangan).
  const nodesFc = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: store.roadGraph.nodes.map((n) => ({
        type: 'Feature',
        properties: { id: n.id, name: n.name ?? n.id },
        geometry: { type: 'Point', coordinates: [n.lng, n.lat] },
      })),
    }),
    [store.roadGraph],
  )

  const routesFc = useMemo<FeatureCollection<LineString>>(() => {
    const primaryTarget = store.selectedShelterId
    const primary = primaryTarget
      ? store.routeOptions.find((o) => o.targetShelterId === primaryTarget)?.id
      : store.routeOptions[0]?.id
    return {
      type: 'FeatureCollection',
      features: store.routeOptions
        .filter((o) => o.lineCoords.length >= 2)
        .map((o) => ({
          type: 'Feature',
          properties: { id: o.id, target: o.targetName, primary: o.id === primary },
          geometry: { type: 'LineString', coordinates: o.lineCoords },
        })),
    }
  }, [store.routeOptions, store.selectedShelterId])

  const sheltersFc = useMemo<FeatureCollection<Point>>(() => ({
    type: 'FeatureCollection',
    features: store.shelters.map((s) => ({
      type: 'Feature',
      properties: { id: s.id, name: s.name, status: s.status, selected: s.id === store.selectedShelterId },
      geometry: { type: 'Point', coordinates: s.coords },
    })),
  }), [store.shelters, store.selectedShelterId])

  const userFc = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { id: 'user' }, geometry: { type: 'Point', coordinates: store.userLocation } }],
    }),
    [store.userLocation],
  )

  // --- Fokus garis "posisi Anda → titik kumpul" (permintaan 12 Des #7) ----
  // Aktif hanya saat `store.mapFocus` diisi tombol "Tampilkan di peta";
  // dihapus (tombol Reset) → garis hilang dan peta kembali ke rute pilihan.
  const focusFc = useMemo<FeatureCollection>(() => {
    const f = store.mapFocus
    if (!f) return EMPTY_FC
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { label: f.label, shelterId: f.shelterId ?? '' },
          geometry: { type: 'LineString', coordinates: [store.userLocation, f.to] },
        },
      ],
    }
  }, [store.mapFocus, store.userLocation])

  const reportsFc = useMemo<FeatureCollection<Point>>(() => ({
    type: 'FeatureCollection',
    features: store.fieldReports.map((r) => ({
      type: 'Feature',
      properties: {
        id: r.id,
        label: `${REPORT_TYPE_LABEL[r.type] ?? r.type} · ${formatWib(r.reported_at)} · ${
          r.status === 'confirmed' ? 'terkonfirmasi' : 'belum diverifikasi'
        }`,
        text: r.text,
        status: r.status,
      },
      geometry: { type: 'Point', coordinates: r.coords },
    })),
  }), [store.fieldReports])

  // --- Init peta (sekali) + semua source/layer + handler -------------------
  useEffect(() => {
    if (!containerRef.current) return
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: DARK_STYLE,
      center,
      zoom,
      attributionControl: false, // atribusi wajib ditampilkan AppShell (§2.1.8)
      dragRotate: false,
      pitchWithRotate: false,
    })
    // Zoom in/out (perlu untuk membaca peta; tanpa ini user hanya bisa scroll).
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    // Kredit tile wajib (lisensi OSM) — pojok kiri bawah, di luar legenda.
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left')
    mapRef.current = map
    // Hook uji (dev only): proyeksi koordinat & query fitur presisi saat QA browser.
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__ossyway_map = map

    map.on('load', () => {
      // ---- Basemap raster (layer dasar — di bawah semua layer ancaman) ----
      // OSM standar: jalan/nama tempat/sungai terbaca; sedikit diredam
      // (opacity + desaturasi) agar menyatu dengan UI gelap; gagal dimuat →
      // latar obsidian tetap (tidak ada layer kosong yang menutupi).
      map.addSource('basemap', {
        type: 'raster',
        tiles: BASEMAP_TILES,
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap contributors',
      })
      map.addLayer({
        id: 'basemap',
        type: 'raster',
        source: 'basemap',
        paint: { 'raster-opacity': 0.92, 'raster-saturation': -0.1 },
      })

      // ---- Sources (data kosong dulu; diisi effect data di bawah) ----
      map.addSource('krb', { type: 'geojson', data: EMPTY_FC })
      map.addSource('ash', { type: 'geojson', data: EMPTY_FC })
      map.addSource('lahar', { type: 'geojson', data: EMPTY_FC })
      map.addSource('roads', { type: 'geojson', data: EMPTY_FC })
      map.addSource('nodes', { type: 'geojson', data: EMPTY_FC })
      map.addSource('routes', { type: 'geojson', data: EMPTY_FC })
      map.addSource('shelters', { type: 'geojson', data: EMPTY_FC })
      map.addSource('user', { type: 'geojson', data: EMPTY_FC })
      map.addSource('reports', { type: 'geojson', data: EMPTY_FC })

      // ---- Layers (urutan = urutan render, dasar → atas) ----
      // KRB I (paling dalam) paling pekat → merah (§4.1 zona bahaya tinggi)
      map.addLayer({
        id: 'krb-fill-iii', type: 'fill', source: 'krb',
        filter: ['==', ['get', 'level'], 'III'],
        paint: { 'fill-color': C.critical, 'fill-opacity': 0.07 },
      })
      map.addLayer({
        id: 'krb-fill-ii', type: 'fill', source: 'krb',
        filter: ['==', ['get', 'level'], 'II'],
        paint: { 'fill-color': C.critical, 'fill-opacity': 0.12 },
      })
      map.addLayer({
        id: 'krb-fill-i', type: 'fill', source: 'krb',
        filter: ['==', ['get', 'level'], 'I'],
        paint: { 'fill-color': C.critical, 'fill-opacity': 0.18 },
      })
      map.addLayer({
        id: 'krb-line', type: 'line', source: 'krb',
        paint: {
          'line-color': ['match', ['get', 'level'], 'I', C.critical, 'II', C.critical, C.amber],
          'line-width': 1.5,
          'line-opacity': 0.7,
        },
      })

      // Sektor abu (amber, garis putus-putus §4.1) — casing gelap agar tetap
      // terbaca di atas basemap OSM terang (permintaan 12 Des: kontras).
      map.addLayer({ id: 'ash-fill', type: 'fill', source: 'ash', paint: { 'fill-color': C.amber, 'fill-opacity': 0.1 } })
      map.addLayer({
        id: 'ash-casing', type: 'line', source: 'ash',
        paint: { 'line-color': C.obsidian, 'line-width': 5, 'line-dasharray': [4, 3], 'line-opacity': 1 },
      })
      map.addLayer({
        id: 'ash-line', type: 'line', source: 'ash',
        paint: { 'line-color': C.amberLine, 'line-width': 2.5, 'line-dasharray': [4, 3], 'line-opacity': 1 },
      })

      // Koridor lahar: buffer + garis utama (amber pekat) + casing gelap
      map.addLayer({
        id: 'lahar-buffer-fill', type: 'fill', source: 'lahar',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': C.amber, 'fill-opacity': 0.12 },
      })
      map.addLayer({
        id: 'lahar-casing', type: 'line', source: 'lahar',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': C.obsidian, 'line-width': 7.5, 'line-opacity': 1 },
      })
      map.addLayer({
        id: 'lahar-line', type: 'line', source: 'lahar',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': C.amberLine, 'line-width': 4, 'line-opacity': 1 },
      })

      // Jalan: casing + garis; segmen blokir merah putus (§4.1)
      map.addLayer({ id: 'road-casing', type: 'line', source: 'roads', paint: { 'line-color': C.border, 'line-width': 6 } })
      map.addLayer({
        id: 'road-line', type: 'line', source: 'roads',
        filter: ['!=', ['get', 'blocked'], true],
        paint: { 'line-color': C.muted, 'line-width': 2.5 },
      })
      map.addLayer({
        id: 'road-blocked', type: 'line', source: 'roads',
        filter: ['==', ['get', 'blocked'], true],
        paint: { 'line-color': C.critical, 'line-width': 4, 'line-dasharray': [6, 4] },
      })

      // Simpul jaringan (persimpangan/node) — titik kecil di atas jalan agar
      // kursor dapat mengidentifikasinya (permintaan 10 Des).
      map.addLayer({
        id: 'node-dot', type: 'circle', source: 'nodes',
        paint: {
          'circle-radius': 4.5,
          'circle-color': C.sky,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': C.obsidian,
        },
      })

      // Rute aman: utama biru solid (§4.1 jalur evakuasi terverifikasi),
      // alternatif sky biru putus (§4.1 vektor rute awal). Casing gelap +
      // lebar/opacity naik agar menonjol di atas basemap (permintaan 12 Des).
      map.addLayer({
        id: 'route-other-casing', type: 'line', source: 'routes',
        filter: ['!=', ['get', 'primary'], true],
        paint: { 'line-color': C.obsidian, 'line-width': 6, 'line-dasharray': [8, 6], 'line-opacity': 1 },
      })
      map.addLayer({
        id: 'route-other', type: 'line', source: 'routes',
        filter: ['!=', ['get', 'primary'], true],
        paint: { 'line-color': C.skyLine, 'line-width': 3.5, 'line-dasharray': [8, 6], 'line-opacity': 1 },
      })
      map.addLayer({
        id: 'route-primary-casing', type: 'line', source: 'routes',
        filter: ['==', ['get', 'primary'], true],
        paint: { 'line-color': C.obsidian, 'line-width': 9, 'line-opacity': 1 },
      })
      map.addLayer({
        id: 'route-primary', type: 'line', source: 'routes',
        filter: ['==', ['get', 'primary'], true],
        paint: { 'line-color': C.signal, 'line-width': 5.5, 'line-opacity': 1 },
      })
      // Inti rute pilihan (putih tipis) — menaikkan keterbacaan di atas
      // basemap terang & membedakan rute pilihan dari rute alternatif.
      map.addLayer({
        id: 'route-primary-core', type: 'line', source: 'routes',
        filter: ['==', ['get', 'primary'], true],
        paint: { 'line-color': C.ink, 'line-width': 1.5, 'line-opacity': 0.9 },
      })

      // --- Fokus "posisi Anda → titik kumpul" (permintaan 12 Des #7) -------
      // Hanya tampil saat `store.mapFocus` aktif (tombol "Tampilkan di peta").
      map.addSource('focus', { type: 'geojson', data: EMPTY_FC })
      map.addLayer({
        id: 'focus-casing', type: 'line', source: 'focus',
        paint: { 'line-color': C.obsidian, 'line-width': 9, 'line-opacity': 1 },
      })
      map.addLayer({
        id: 'focus-line', type: 'line', source: 'focus',
        paint: { 'line-color': C.hazard, 'line-width': 5, 'line-opacity': 1, 'line-dasharray': [1.5, 1.5] },
      })

      // Shelter: halo sorot untuk yang dipilih
      map.addLayer({
        id: 'shelter-halo', type: 'circle', source: 'shelters',
        filter: ['==', ['get', 'selected'], true],
        paint: { 'circle-radius': 15, 'circle-color': C.hazard, 'circle-opacity': 0.25 },
      })
      map.addLayer({
        id: 'shelter-circle', type: 'circle', source: 'shelters',
        paint: {
          'circle-radius': 7,
          'circle-color': ['match', ['get', 'status'], 'AMAN', C.signal, 'PAPARAN_ABU', C.amber, C.critical],
          'circle-stroke-width': ['case', ['==', ['get', 'selected'], true], 2.5, 2],
          'circle-stroke-color': ['case', ['==', ['get', 'selected'], true], C.hazard, C.obsidian],
        },
      })

      // Titik user (kuning §4.1) + halo
      map.addLayer({
        id: 'user-halo', type: 'circle', source: 'user',
        paint: { 'circle-radius': 18, 'circle-color': C.hazard, 'circle-opacity': 0.18 },
      })
      map.addLayer({
        id: 'user-dot', type: 'circle', source: 'user',
        paint: { 'circle-radius': 9, 'circle-color': C.hazard, 'circle-stroke-width': 2.5, 'circle-stroke-color': C.obsidian },
      })

      // Laporan warga §D11: kuning = belum diverifikasi, merah = confirmed
      map.addLayer({
        id: 'report-dot', type: 'circle', source: 'reports',
        paint: {
          'circle-radius': 7,
          'circle-color': ['case', ['==', ['get', 'status'], 'confirmed'], C.critical, C.amber],
          'circle-stroke-width': 2,
          'circle-stroke-color': C.ink,
        },
      })

      // ---- Interaksi §3.1 ----
      const interactive = ['road-line', 'road-blocked', 'shelter-circle', 'report-dot']
      for (const id of interactive) {
        map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer' })
        map.on('mouseleave', id, () => { map.getCanvas().style.cursor = '' })
      }

      map.on('click', (e) => {
        const s = storeRef.current
        const layers = interactive.filter((l) => map.getLayer(l))
        const hit = map.queryRenderedFeatures(e.point, { layers })[0]

        if (hit && (hit.layer.id === 'road-line' || hit.layer.id === 'road-blocked')) {
          // Mode tandai (§3.1 langkah 4): klik segmen → blokir → reroute.
          if (s.markingActive) {
            s.toggleBlockEdge(String(hit.properties?.id ?? ''))
            return
          }
          // Di luar mode tandai: jalan tetap area peta — jatuh ke bawah
          // agar klik memindah titik Anda (bukan diam).
        } else if (hit?.layer.id === 'shelter-circle') {
          // §3.1 langkah 3: pilih shelter → sorot rute & tujuan.
          s.selectShelter(String(hit.properties?.id ?? ''))
          return
        }
        if (hit?.layer.id === 'report-dot') {
          // §3.1 langkah 5: tooltip jenis + jam + status verifikasi.
          const p = hit.properties ?? {}
          popupRef.current
            ?.remove()
          popupRef.current = new maplibregl.Popup({ closeButton: true, maxWidth: '260px' })
            .setLngLat(e.lngLat)
            .setHTML(
              `<div style="font:12px/1.5 ui-monospace,monospace;color:${C.ink}">` +
                `<strong>${escapeHtml(String(p.label ?? ''))}</strong>` +
                `<br>${escapeHtml(String(p.text ?? ''))}` +
                `<br><span style="color:${C.muted}">Anekdot warga — bukan data resmi PVMBG.</span>` +
                `</div>`,
            )
            .addTo(map)
          return
        }

        popupRef.current?.remove()
        // Klik area kosong (di luar mode tandai) = set lokasi Anda (§8.2 Hari 2).
        if (!s.markingActive) s.setUserLocation([e.lngLat.lng, e.lngLat.lat])
      })

      // ---- Hover identifikasi fitur (permintaan 10 Des): kursor ke titik /
      // simpul / edge / garis → keterangan apa fitur itu. Satu popup yang
      // di-update hanya bila fitur berganti (hemat re-render). ----
      const HOVER_LAYERS = ['node-dot', 'road-line', 'road-blocked', 'shelter-circle', 'report-dot', 'route-primary', 'route-other', 'user-dot']
      let hoverKey = ''
      // Prioritas identifikasi: titik (node/shelter/laporan/user) > jalan/edge >
      // rute — rute menumpuk di atas jalan, tapi yang dicari user saat kursor
      // ke simpul/edge adalah IDENTITAS fitur itu (permintaan 10 Des).
      const PICK_ORDER = ['node-dot', 'shelter-circle', 'report-dot', 'user-dot', 'road-blocked', 'road-line']
      const describe = (f: maplibregl.MapGeoJSONFeature, routeNote: string): string => {
        const p = (f.properties ?? {}) as Record<string, unknown>
        const id = String(p.id ?? '')
        let html: string
        switch (f.layer.id) {
          case 'node-dot':
            html = `<strong>Simpul jaringan</strong><br>${escapeHtml(String(p.name ?? id))}`
            break
          case 'road-line':
          case 'road-blocked': {
            const cls = p.road_class === 'jalur'
              ? 'Jalur non-konvensional · medan curam'
              : 'Jalan resmi (terlihat di peta)'
            const blocked = p.blocked === true ? '<br><span style="color:#EF4444">TERBLOKIR</span>' : ''
            html = `<strong>Edge jalan</strong><br>${escapeHtml(String(p.name ?? id))}<br><span style="color:${C.muted}">${cls}</span>${blocked}`
            break
          }
          case 'shelter-circle':
            html = `<strong>Titik kumpul (shelter)</strong><br>${escapeHtml(String(p.name ?? id))} · ${escapeHtml(String(p.status ?? ''))}`
            break
          case 'report-dot':
            html = `<strong>Laporan warga</strong><br>${escapeHtml(String(p.label ?? id))}`
            break
          case 'route-primary':
          case 'route-other':
            html = `<strong>${f.layer.id === 'route-primary' ? 'Garis rute pilihan' : 'Garis rute alternatif'}</strong><br>Menuju ${escapeHtml(String(p.target ?? id))}`
            break
          case 'user-dot':
            html = '<strong>Titik posisi Anda</strong>'
            break
          default:
            html = escapeHtml(String(p.name ?? id))
        }
        return routeNote ? `${html}<br><span style="color:${C.muted}">${routeNote}</span>` : html
      }

      map.on('mousemove', (e) => {
        const layers = HOVER_LAYERS.filter((l) => map.getLayer(l))
        if (layers.length === 0) return
        const box: [[number, number], [number, number]] = [
          [e.point.x - 7, e.point.y - 7],
          [e.point.x + 7, e.point.y + 7],
        ]
        const hits = map.queryRenderedFeatures(box, { layers })
        const hit =
          hits.find((h) => PICK_ORDER.slice(0, 4).includes(h.layer.id)) ??
          hits.find((h) => PICK_ORDER.includes(h.layer.id)) ??
          hits[0]
        if (!hit) {
          if (hoverKey) {
            hoverKey = ''
            hoverPopupRef.current?.remove()
            hoverPopupRef.current = null
          }
          return
        }
        const key = `${hit.layer.id}:${String(hit.properties?.id ?? '')}`
        if (key === hoverKey) return
        hoverKey = key
        // Jalan yang dilalui rute → sertakan info rute agar tetap terbaca.
        let routeNote = ''
        if (hit.layer.id === 'road-line' || hit.layer.id === 'road-blocked') {
          const rt = hits.find((h) => h.layer.id === 'route-primary' || h.layer.id === 'route-other')
          if (rt) {
            routeNote = `${rt.layer.id === 'route-primary' ? 'Dilewati rute pilihan' : 'Dilewati rute alternatif'} → ${String(rt.properties?.target ?? '')}`
          }
        }
        hoverPopupRef.current?.remove()
        hoverPopupRef.current = new maplibregl.Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 14,
          maxWidth: '240px',
        })
          .setLngLat(e.lngLat)
          .setHTML(`<div style="font:12px/1.5 ui-monospace,monospace;color:${C.ink};background:${C.surface};padding:4px 8px;border:1px solid ${C.border};border-radius:6px">${describe(hit, routeNote)}</div>`)
          .addTo(map)
      })
      map.on('mouseleave', () => {
        hoverKey = ''
        hoverPopupRef.current?.remove()
        hoverPopupRef.current = null
      })
      // Cadangan DOM: keluar dari widget peta (menuju header/sidebar) → hapus
      // tooltip agar tidak mengambang di luar kanvas.
      containerRef.current?.addEventListener('mouseleave', () => {
        hoverKey = ''
        hoverPopupRef.current?.remove()
        hoverPopupRef.current = null
      })

      setReady(true)
    })

    return () => {
      popupRef.current?.remove()
      hoverPopupRef.current?.remove()
      focusPopupRef.current?.remove()
      map.remove()
      mapRef.current = null
      setReady(false)
    }
    // center/zoom hanya untuk init
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // --- Isi source saat data berubah ---------------------------------------
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const set = (id: string, data: FeatureCollection) => {
      const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined
      src?.setData(data)
    }
    set('krb', krbFc)
    set('ash', ashFc)
    set('lahar', laharFc)
    set('roads', roadsFc)
    set('nodes', nodesFc)
    set('routes', routesFc)
    set('shelters', sheltersFc)
    set('user', userFc)
    set('reports', reportsFc)
    set('focus', focusFc)
  }, [ready, krbFc, ashFc, laharFc, roadsFc, nodesFc, routesFc, sheltersFc, userFc, reportsFc, focusFc])

  // --- Visibilitas grup layer = toggle legenda (§3.1 `activeLayers`) -------
  const LAYER_GROUPS: Record<string, string[]> = {
    lahar: ['lahar-buffer-fill', 'lahar-line'],
    ash: ['ash-fill', 'ash-line'],
    route: ['route-other', 'route-primary'],
    user: ['user-halo', 'user-dot'],
  }
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    for (const [group, layers] of Object.entries(LAYER_GROUPS)) {
      const visible = store.activeLayers.includes(group)
      for (const id of layers) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
      }
    }
  }, [ready, store.activeLayers])

  // --- Kursor mode tandai di seluruh kanvas --------------------------------
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.getCanvas().style.cursor = store.markingActive ? 'crosshair' : ''
  }, [ready, store.markingActive])

  // --- Fokus zoom dari tombol "Lihat di peta" DecisionCard (permintaan 10 Des)
  // URL `/?focus=lng,lat,zoom&label=...` → flyTo + tooltip nama fitur,
  // lalu param dibersihkan (replace) agar tidak terbang ulang saat re-render.
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    const map = mapRef.current
    const focus = searchParams.get('focus')
    if (!ready || !map || !focus) return
    const parts = focus.split(',').map(Number)
    if (parts.length < 3 || !parts.every(Number.isFinite)) return
    const [lng, lat, z] = parts as [number, number, number]
    // `bounds=w,s,e,n` (opsional) → bingkai rute penuh alih-alih satu titik,
    // agar posisi terbaru + tujuan terlihat sekaligus (permintaan 12 Des).
    const boundsRaw = searchParams.get('bounds')
    let anchor: [number, number] = [lng, lat]
    if (boundsRaw) {
      const b = boundsRaw.split(',').map(Number)
      if (b.length === 4 && b.every(Number.isFinite)) {
        const box = new maplibregl.LngLatBounds([b[0], b[1]], [b[2], b[3]])
        map.fitBounds(box, { padding: 64, maxZoom: z, duration: 900, speed: 1.4 })
        anchor = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
      }
    } else {
      map.flyTo({ center: [lng, lat], zoom: z, speed: 1.6, curve: 1.4 })
    }
    const label = searchParams.get('label')
    popupRef.current?.remove()
    popupRef.current = new maplibregl.Popup({ closeButton: true, offset: 16, maxWidth: '240px' })
      .setLngLat(anchor)
      .setHTML(
        `<div style="font:12px/1.5 ui-monospace,monospace;color:${C.ink};background:${C.surface};padding:4px 8px;border:1px solid ${C.border};border-radius:6px">` +
          `<strong>${escapeHtml(label ?? 'Titik fokus')}</strong></div>`,
      )
      .addTo(map)
    setSearchParams({}, { replace: true })
  }, [ready, searchParams, setSearchParams])

  // --- Pindah area (multi-jalur, 12 Des): terbang ke puncak area aktif -----
  const prevAreaRef = useRef<string | null>(null)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const id = store.activeArea.id
    if (prevAreaRef.current === null) {
      prevAreaRef.current = id
      return // inisialisasi pertama — center/zoom bawaan sudah benar
    }
    if (prevAreaRef.current === id) return
    prevAreaRef.current = id
    map.flyTo({ center: store.activeArea.peak, zoom: 11, speed: 1.6, curve: 1.4 })
  }, [ready, store.activeArea])

  // --- Peta ikut ke lokasi terbaru (permintaan 12 Des #3) ------------------
  // Token `locationFlyToken` naik saat user BERPINDAH lokasi lewat GPS/IP/
  // riwayat → peta flyTo titik itu. Klik peta (pin) TIDAK menaikkan token,
  // jadi peta tidak akan "loncat" saat user menempatkan pin sendiri.
  const prevFlyTokenRef = useRef(0)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    if (prevFlyTokenRef.current === store.locationFlyToken) return
    prevFlyTokenRef.current = store.locationFlyToken
    map.flyTo({ center: store.userLocation, zoom: Math.max(map.getZoom(), 13.5), speed: 1.6, curve: 1.4 })
  }, [ready, store.locationFlyToken, store.userLocation])

  // --- Fokus garis "posisi → titik kumpul" + tombol Reset (#7) ------------
  // Saat `mapFocus` aktif: fitBounds agar GARIS + kedua ujung terlihat pas.
  // Saat `mapFocus` dihapus (Reset): kembali membingkai RUTE PILIHAN terbaru.
  const prevFocusRef = useRef<string | null>(null)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const f = store.mapFocus
    const key = f ? `${f.to[0].toFixed(6)},${f.to[1].toFixed(6)}|${f.label}` : ''
    if (prevFocusRef.current === key) return
    const wasActive = prevFocusRef.current !== null && prevFocusRef.current !== ''
    prevFocusRef.current = key

    const fit = (coords: [number, number][], opts: maplibregl.FitBoundsOptions) => {
      if (coords.length < 2) return false
      const b = new maplibregl.LngLatBounds(coords[0], coords[0])
      for (const c of coords) b.extend(c)
      map.fitBounds(b, { padding: 64, maxZoom: 14.5, duration: 900, ...opts })
      return true
    }

    if (f) {
      fit([store.userLocation, f.to], { maxZoom: 15 })
      return
    }
    if (!wasActive) return // belum pernah aktif → jangan ganggu tampilan awal
    // Reset → bingkai rute pilihan terbaru (ikut posisi terbaru user).
    const primaryId = store.selectedShelterId
      ? store.routeOptions.find((o) => o.targetShelterId === store.selectedShelterId)?.id
      : store.routeOptions[0]?.id
    const primary = store.routeOptions.find((o) => o.id === primaryId)
    const ok = primary && primary.lineCoords.length >= 2 ? fit(primary.lineCoords, {}) : false
    if (!ok) map.flyTo({ center: store.activeArea.peak, zoom: 11, speed: 1.6, curve: 1.4 })
  }, [
    ready,
    store.mapFocus,
    store.userLocation,
    store.routeOptions,
    store.selectedShelterId,
    store.activeArea,
  ])

  // Popup label garis fokus (tombol "Tampilkan di peta") — muncul bersamaan
  // dengan garis, hilang saat Reset.
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const f = store.mapFocus
    if (!f) {
      // Hanya tutup popup fokus (bukan popup klik/laporan).
      if (focusPopupRef.current) {
        focusPopupRef.current.remove()
        focusPopupRef.current = null
      }
      return
    }
    focusPopupRef.current?.remove()
    focusPopupRef.current = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: '240px' })
      .setLngLat(f.to)
      .setHTML(
        `<div style="font:12px/1.5 ui-monospace,monospace;color:${C.ink};background:${C.surface};padding:4px 8px;border:1px solid ${C.border};border-radius:6px">` +
          `<strong>${escapeHtml(f.label)}</strong><br>` +
          `<span style="color:${C.muted}">Garis putus-putus kuning = dari posisi Anda.</span></div>`,
      )
      .addTo(map)
  }, [ready, store.mapFocus])

  return (
    <div className={cn('relative overflow-hidden rounded-card border border-line bg-obsidian', className)}>
      <div ref={containerRef} className="h-full w-full" aria-label="Peta koridor evakuasi" />
      {!ready && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-obsidian">
          <LoadingMark size="md" label="Memuat lapisan peta…" />
        </div>
      )}
      {ready && store.markingActive && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-card border border-critical/60 bg-surface/95 px-3 py-1.5 font-mono text-caption text-ink shadow-dark">
          Mode tandai aktif — klik segmen jalan / jembatan untuk memblokir.
        </div>
      )}
      {/* Tombol Reset (#7): HANYA tampil saat garis fokus "posisi → titik
          kumpul" aktif; diklik → garis hilang, peta kembali membungkus rute
          pilihan terbaru, tombol langsung tidak ada. */}
      {ready && store.mapFocus && (
        <button
          type="button"
          onClick={() => store.clearMapFocus()}
          className={cn(
            'absolute left-3 z-10 flex items-center gap-1.5 rounded-card border border-hazard/60 bg-surface/95 px-3 py-1.5 font-mono text-caption text-ink shadow-dark transition hover:bg-hazard/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-hazard',
            store.markingActive ? 'top-14' : 'top-3',
          )}
        >
          <RotateCcw aria-hidden size={13} />
          Reset ke rute pilihan
        </button>
      )}
    </div>
  )
}
