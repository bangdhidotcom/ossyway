import { useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import * as turf from '@turf/turf'
import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson'
import { useHazardStore } from '../../state/hazardStore'
import type { HazardType } from '../../lib/types'
import { REPORT_TYPE_LABEL } from './layers'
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
            blocked: store.blockedSegments.includes(e.id),
          },
          geometry: { type: 'LineString', coordinates: [from, to] },
        }
      }),
    }
  }, [store.roadGraph, store.blockedSegments])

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

      // Sektor abu (amber, garis putus-putus §4.1)
      map.addLayer({ id: 'ash-fill', type: 'fill', source: 'ash', paint: { 'fill-color': C.amber, 'fill-opacity': 0.1 } })
      map.addLayer({
        id: 'ash-line', type: 'line', source: 'ash',
        paint: { 'line-color': C.amber, 'line-width': 1.5, 'line-dasharray': [4, 3], 'line-opacity': 0.85 },
      })

      // Koridor lahar: buffer + garis utama (amber pekat)
      map.addLayer({
        id: 'lahar-buffer-fill', type: 'fill', source: 'lahar',
        filter: ['==', ['geometry-type'], 'Polygon'],
        paint: { 'fill-color': C.amber, 'fill-opacity': 0.12 },
      })
      map.addLayer({
        id: 'lahar-line', type: 'line', source: 'lahar',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': C.amber, 'line-width': 3, 'line-opacity': 0.95 },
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

      // Rute aman: utama biru solid (§4.1 jalur evakuasi terverifikasi),
      // alternatif sky biru putus (§4.1 vektor rute awal).
      map.addLayer({
        id: 'route-other', type: 'line', source: 'routes',
        filter: ['!=', ['get', 'primary'], true],
        paint: { 'line-color': C.sky, 'line-width': 3, 'line-dasharray': [8, 6], 'line-opacity': 0.75 },
      })
      map.addLayer({
        id: 'route-primary', type: 'line', source: 'routes',
        filter: ['==', ['get', 'primary'], true],
        paint: { 'line-color': C.signal, 'line-width': 5, 'line-opacity': 0.95 },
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

      setReady(true)
    })

    return () => {
      popupRef.current?.remove()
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
    set('routes', routesFc)
    set('shelters', sheltersFc)
    set('user', userFc)
    set('reports', reportsFc)
  }, [ready, krbFc, ashFc, laharFc, roadsFc, routesFc, sheltersFc, userFc, reportsFc])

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

  return (
    <div className={cn('relative overflow-hidden rounded-card border border-line bg-obsidian', className)}>
      <div ref={containerRef} className="h-full w-full" aria-label="Peta koridor evakuasi" />
      {!ready && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-obsidian">
          <p className="font-mono text-caption text-muted">Memuat lapisan…</p>
        </div>
      )}
      {ready && store.markingActive && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-card border border-critical/60 bg-surface/95 px-3 py-1.5 font-mono text-caption text-ink shadow-dark">
          Mode tandai aktif — klik segmen jalan / jembatan untuk memblokir.
        </div>
      )}
    </div>
  )
}
