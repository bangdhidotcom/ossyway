// ============================================================================
// OSSYWAY — src/state/hazardStore.tsx
// Context store bersama `useHazardStore` (BLUEPRINT §3.1 "State yang dipegang",
// §8.2 Hari 2). Satu sumber kebenaran untuk 4 layar: lokasi user, set layer
// ancaman §D12, laporan warga §D11, hasil routing deterministik §5.3, status
// gunung dari `magmaClient` (mock-first §D1), dan toggle legenda.
//
// Semua nilai turunan (jarak ke puncak, userHits, blockedSegments, opsi rute)
// dihitung lewat useMemo — tidak ada state ganda yang bisa drift.
// ============================================================================
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import * as turf from '@turf/turf'
import type { ContextPayload, FieldReport, HazardLayer, HazardType, RoadGraph, Shelter, VolcanoStatus } from '../lib/types'
import {
  DEFAULT_USER_LOCATION,
  MOCK_DATA_AS_OF,
  SYNTHETIC_FIELD_REPORT_EXAMPLE,
  SYNTHETIC_HAZARD_LAYERS,
  LIVE_SHELTERS,
  SYNTHETIC_VOLCANO_STATUS,
  SYNTHETIC_WEATHER,
} from '../lib/syntheticDataset'
import {
  annotateSheltersFromRoutes,
  computeAllRoutes,
  computeRouteOptions,
  pickTopRoutes,
  resolveBlockedSegments,
  snapPointToGraph,
  userHazardHits,
  type LngLat,
  type RouteOptionDetailed,
} from '../lib/routing'
import { DEFAULT_FIELD_CONSTRAINTS, toWibTimeLabel } from '../lib/contextBuilder'
import { DEFAULT_SELECTED_CHIPS, type ProbeSpec } from '../lib/probe'
import { getVolcanoStatus, getWeather, getVolcanoDirectory, type WeatherLive, type VolcanoDirectoryEntry } from '../lib/magmaClient'
import { Capacitor } from '@capacitor/core'
import { areaById, findAreaForLocation, type VolcanoArea } from '../lib/areas'
import { loadGraphFromUrl, loadSheltersFromUrl } from '../lib/roadGraphLoader'
import { notifyIfLevelRose, notifyIfVarChanged } from '../lib/notify'
import {
  fetchGpsLocation,
  fetchIpLocation,
  loadSavedLocation,
  pushHistory,
  saveLocation,
  type LocationRecord,
  type LocationSource,
} from '../lib/location'

/** Chip §3.2 → `FieldReport.type` §6.1 (chip laporan dari probe /assistant). */
const CHIP_TO_REPORT_TYPE: Record<string, FieldReport['type']> = {
  'Jembatan Terendam': 'jembatan_terendam',
  'Jalan Longsor / Tertutup Material': 'jalan_longsor',
  'Abu Tebal · Jarak Pandang <10 M': 'abu_tebal',
  'Listrik & Sinyal Padam': 'listrik_sinyal_padam',
  Lainnya: 'lainnya',
}

function round1(x: number): number {
  return Math.round(x * 10) / 10
}

export interface FieldReportInput {
  chip?: string
  text: string
  coords: LngLat
}

/** Pesan chat /assistant — struktur identik dengan `ChatMessage` (ChatThread). */
export interface ChatMessageState {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp?: string
  probe?: ProbeSpec
}

/**
 * State percakapan /assistant — DISIMPAN DI STORE agar obrolan tidak hilang
 * saat user berpindah tab (permintaan user 10 Des 2026).
 */
export interface AssistantChatState {
  messages: ChatMessageState[]
  /** id pesan AI yang probe-nya masih menunggu jawaban. */
  activeProbeId: string | null
  lastQuestion: string
  /** Ringkasan teks jawaban probe terakhir → konteks AI untuk pesan lanjutan. */
  lastAnswerSummary: string | null
  /** Chip kondisi rombongan (juga menggerakkan kotak deterministik). */
  selectedChips: string[]
}

export interface HazardStoreValue {
  // --- data dasar ---
  userLocation: LngLat
  distanceToSummitKm: number
  hazardLayers: HazardLayer[]
  roadGraph: RoadGraph
  /** Shelter dianotasi `distanceFromUserKm`/`etaMin` dari hasil routing. */
  shelters: Shelter[]
  fieldReports: FieldReport[]
  volcanoStatus: VolcanoStatus
  volcanoMode: 'mock' | 'live'
  weather: typeof SYNTHETIC_WEATHER
  /** Cuaca live mengikuti lokasi aktif (null = belum/tak terjangkau). */
  liveWeather: WeatherLive | null
  dataAsOf: string
  /** Epoch ms status MAGMA terakhir berhasil diambil — dasar label "Diperbarui". */
  statusFetchedAt: number | null
  // --- lokasi aktif (12 Des: GPS/IP/pin + riwayat) ---
  locationSource: LocationSource
  locationLabel: string | null
  locationHistory: LocationRecord[]
  /**
   * Token "terbang ke lokasi terbaru" — tiap kali user BERPINDAH lokasi secara
   * eksplisit (tombol GPS/IP, pilih riwayat) nilainya naik; peta (HazardMap)
   * meng-amati token ini lalu flyTo ke `userLocation`. Klik peta (pin) TIDAK
   * menaikkan token karena peta sudah berada di titik itu.
   */
  locationFlyToken: number
  /** Fokus sementara "garis posisi Anda → titik kumpul" (tab Titik Aman). */
  mapFocus: { to: LngLat; label: string; shelterId?: string } | null
  /** Direktori gunung live (MAGMA v2) — kosong bila belum terjangkau. */
  directory: VolcanoDirectoryEntry[]
  /** Area gunung aktif (multi-jalur): graph & titik kumpul ikut area ini. */
  activeArea: VolcanoArea
  areaLoading: boolean
  setArea: (id: string) => void
  // --- turunan §3.1 ---
  userHits: HazardType[]
  inLaharCorridor: boolean
  inAshSector: boolean
  /** Opsi rute top-3 (R1/R2/R3) memakai constraint default (motor, §6.3). */
  routeOptions: RouteOptionDetailed[]
  /** Penandaan user ∪ laporan `confirmed` (§D11) — dipakai reroute & keputusan. */
  blockedSegments: string[]
  // --- state UI ---
  activeLayers: string[]
  markingActive: boolean
  selectedShelterId: string | null
  // --- state chat /assistant (persisten lintas tab, 10 Des) ---
  chat: AssistantChatState
  setChat: (updater: (prev: AssistantChatState) => AssistantChatState) => void
  // --- aksi ---
  toggleLayer: (id: string) => void
  setMarkingActive: (active: boolean) => void
  toggleBlockEdge: (edgeId: string) => void
  /** Atur lokasi aktif (default sumber = pin manual). `fly = true` → peta ikut terbang. */
  setUserLocation: (coords: LngLat, source?: LocationSource, label?: string, fly?: boolean) => void
  selectShelter: (id: string | null) => void
  addFieldReport: (input: FieldReportInput) => FieldReport
  /** Hitung ulang rute dengan constraint berbeda (mis. moda jalan kaki). */
  routesFor: (fieldConstraints: ContextPayload['field_constraints']) => RouteOptionDetailed[]
  // --- aksi lokasi (12 Des) ---
  /** `fly = true` → peta ikut berpindah ke lokasi hasil pencarian (permintaan 12 Des). */
  useGps: (fly?: boolean) => Promise<boolean>
  useIp: (fly?: boolean) => Promise<boolean>
  refreshLocation: () => Promise<void>
  clearLocationHistory: () => void
  /** Set fokus garis "posisi → titik kumpul" (tombol "Tampilkan di peta"). */
  setMapFocus: (focus: { to: LngLat; label: string; shelterId?: string }) => void
  /** Hapus fokus garis → peta kembali ke rute pilihan (tombol Reset). */
  clearMapFocus: () => void
  /** Paksa peta terbang ke `userLocation` terkini (sumber non-klik peta). */
  flyToLocation: () => void
}

const HazardStoreContext = createContext<HazardStoreValue | null>(null)

/** Kunci sessionStorage untuk chat /assistant (persisten lintas tab + reload). */
const CHAT_SESSION_KEY = 'ossyway.chat.v1'

/** Muat state chat dari sessionStorage (aman dari JSON rusak). */
function loadChatState(): AssistantChatState {
  const fallback: AssistantChatState = {
    messages: [],
    activeProbeId: null,
    lastQuestion: '',
    lastAnswerSummary: null,
    selectedChips: [...DEFAULT_SELECTED_CHIPS],
  }
  try {
    const raw = sessionStorage.getItem(CHAT_SESSION_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<AssistantChatState>
    if (!Array.isArray(parsed.messages)) return fallback
    const messages = parsed.messages.filter(
      (m): m is ChatMessageState =>
        Boolean(m) && typeof m.id === 'string' && typeof m.text === 'string' &&
        (m.role === 'user' || m.role === 'assistant'),
    )
    return {
      messages,
      activeProbeId: typeof parsed.activeProbeId === 'string' ? parsed.activeProbeId : null,
      lastQuestion: typeof parsed.lastQuestion === 'string' ? parsed.lastQuestion : '',
      lastAnswerSummary: typeof parsed.lastAnswerSummary === 'string' ? parsed.lastAnswerSummary : null,
      selectedChips:
        Array.isArray(parsed.selectedChips) && parsed.selectedChips.length
          ? parsed.selectedChips
          : [...DEFAULT_SELECTED_CHIPS],
    }
  } catch {
    return fallback
  }
}

export function HazardStoreProvider({
  children,
  initialRoadGraph,
}: {
  children: ReactNode
  /** Jaringan jalan nyata (OSM) — dimuat main.tsx sebelum render. */
  initialRoadGraph: RoadGraph
}) {
  // Lokasi awal = tersimpan (localStorage) bila ada, selain itu titik default
  // mockup §6.3 (8.4 km dari puncak). Sumber & riwayat ikut dimuat.
  const [savedInit] = useState(() => loadSavedLocation())
  const [userLocation, setUserLocationState] = useState<LngLat>(
    () => (savedInit ? ([...savedInit.coords] as LngLat) : ([...DEFAULT_USER_LOCATION] as LngLat)),
  )
  const [locationSource, setLocationSource] = useState<LocationSource>(savedInit?.source ?? 'default')
  const [locationLabel, setLocationLabel] = useState<string | null>(savedInit?.label ?? null)
  const [locationHistory, setLocationHistory] = useState<LocationRecord[]>(savedInit?.history ?? [])
  const [locationFlyToken, setLocationFlyToken] = useState(0)
  const [mapFocus, setMapFocusState] = useState<{ to: LngLat; label: string; shelterId?: string } | null>(null)
  const [liveWeather, setLiveWeather] = useState<WeatherLive | null>(null)
  const [directory, setDirectory] = useState<VolcanoDirectoryEntry[]>([])
  const [allHazardLayers] = useState<HazardLayer[]>(SYNTHETIC_HAZARD_LAYERS)
  const [roadGraph, setRoadGraph] = useState<RoadGraph>(initialRoadGraph)
  const [baseShelters, setBaseShelters] = useState<Shelter[]>(LIVE_SHELTERS)

  // --- Area gunung aktif (multi-jalur, 12 Des) ---
  const [activeAreaId, setActiveAreaId] = useState<string>('bromo')
  const [areaLoading, setAreaLoading] = useState(false)
  const activeArea = useMemo(() => areaById(activeAreaId), [activeAreaId])

  // Zona bahaya (KRB/abu/lahar) = poligon sintetis kawasan Bromo. Di luar
  // area Bromo poligon itu TIDAK berlaku → kosongkan (jujur): rute & peta tidak
  // menampilkan zona palsu. Zona live per lokasi tetap ada di halaman Data
  // (`GET /api/volcano/location`, point-in-polygon MAGMA).
  const hazardLayers = useMemo(
    () => (activeAreaId === 'bromo' ? allHazardLayers : []),
    [activeAreaId, allHazardLayers],
  )

  // §D11 — laporan awal = contoh §5.4 (jembatan Kali Selatan, unverified).
  const [fieldReports, setFieldReports] = useState<FieldReport[]>([{ ...SYNTHETIC_FIELD_REPORT_EXAMPLE }])

  // Penandaan user. Default = `DEFAULT_FIELD_CONSTRAINTS.blocked_segments`
  // (§5.4: "Jembatan Kali Selatan Tertutup" — chip default tercentang §3.2).
  const [userBlockedEdges, setUserBlockedEdges] = useState<string[]>([...DEFAULT_FIELD_CONSTRAINTS.blocked_segments])

  const [activeLayers, setActiveLayers] = useState<string[]>(['lahar', 'ash', 'route', 'user'])
  const [markingActive, setMarkingActive] = useState(false)
  const [selectedShelterId, setSelectedShelterId] = useState<string | null>(null)

  // Chat /assistant persisten lintas rute + reload (permintaan 10 Des) —
  // default chips = mockup §3.2 (angka mockup tetap sebelum ada probe).
  const [chat, setChat] = useState<AssistantChatState>(loadChatState)

  // Simpan ke sessionStorage setiap perubahan (obrolan tidak hilang saat
  // berpindah tab maupun saat halaman di-reload).
  useEffect(() => {
    try {
      sessionStorage.setItem(CHAT_SESSION_KEY, JSON.stringify(chat))
    } catch {
      /* kuota penuh/di-block — state tetap hidup di memori */
    }
  }, [chat])

  // Status gunung dari Worker (`magmaClient`, cache 60 mnt §5.6.1) — tanpa
  // Worker/kredensial → sintetis (Level III SIAGA, mock-first §D1).
  const [volcanoStatus, setVolcanoStatus] = useState<VolcanoStatus>(SYNTHETIC_VOLCANO_STATUS)
  const [volcanoMode, setVolcanoMode] = useState<'mock' | 'live'>('mock')
  const [dataAsOf, setDataAsOf] = useState<string>(MOCK_DATA_AS_OF)
  const [statusFetchedAt, setStatusFetchedAt] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    getVolcanoStatus()
      .then((res) => {
        if (cancelled) return
        setVolcanoStatus(res.status)
        setVolcanoMode(res.mode)
        setDataAsOf(res.data_as_of)
        setStatusFetchedAt(Date.now())
        // Notifikasi lokal (tugas 4, tanpa kredensial): hanya berbunyi bila
        // level NAIK / laporan VAR berubah dari yang terakhir terlihat.
        void notifyIfLevelRose(res.status.level, res.status.levelLabel, res.status.name)
        void notifyIfVarChanged(res.status.summary, res.status.name)
      })
      .catch(() => {
        /* getVolcanoStatus tidak me-throw; biarkan default sintetis */
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Direktori gunung live (tugas multi-gunung) — sekali per sesi (client
  // cache 10 menit di magmaClient), gagal → array kosong (label jujur).
  useEffect(() => {
    let cancelled = false
    getVolcanoDirectory().then((res) => {
      if (!cancelled && res.entries.length > 0) setDirectory(res.entries)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // --- Turunan §3.1 -------------------------------------------------------
  const distanceToSummitKm = useMemo(
    () => round1(turf.distance(userLocation, activeArea.peak, { units: 'kilometers' })),
    [userLocation, activeArea],
  )

  const userHits = useMemo(() => userHazardHits(userLocation, hazardLayers), [userLocation, hazardLayers])
  const inLaharCorridor = userHits.includes('lahar')
  const inAshSector = userHits.includes('abu')

  const blocked = useMemo(
    () => resolveBlockedSegments(userBlockedEdges, fieldReports, roadGraph),
    [userBlockedEdges, fieldReports, roadGraph],
  )
  const blockedSegments = blocked.hardBlocked

  const computeRoutes = useCallback(
    (fieldConstraints: ContextPayload['field_constraints']) =>
      computeRouteOptions({
        userLocation,
        shelters: baseShelters,
        roadGraph,
        hazardLayers,
        userBlockedEdges,
        fieldReports,
        fieldConstraints,
      }),
    [userLocation, baseShelters, roadGraph, hazardLayers, userBlockedEdges, fieldReports],
  )

  const allRoutes = useMemo(() => computeAllRoutes({
    userLocation,
    shelters: baseShelters,
    roadGraph,
    hazardLayers,
    userBlockedEdges,
    fieldReports,
    fieldConstraints: DEFAULT_FIELD_CONSTRAINTS,
  }), [userLocation, baseShelters, roadGraph, hazardLayers, userBlockedEdges, fieldReports])

  // Top-3 (R1/R2/R3) untuk peta/Home/Asisten — objek sama dengan allRoutes
  // (pickTopRoutes hanya assign id in-place), jadi shelter di luar top-3
  // tetap punya ETA di direktori (Fase LIVE 10 Des).
  const routeOptions = useMemo(() => pickTopRoutes(allRoutes), [allRoutes])

  const shelters = useMemo(() => annotateSheltersFromRoutes(baseShelters, allRoutes), [baseShelters, allRoutes])

  const routesFor = useCallback(
    (fieldConstraints: ContextPayload['field_constraints']) => computeRoutes(fieldConstraints),
    [computeRoutes],
  )

  // --- Aksi ---------------------------------------------------------------
  const toggleLayer = useCallback((id: string) => {
    setActiveLayers((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }, [])

  const toggleBlockEdge = useCallback((edgeId: string) => {
    setUserBlockedEdges((prev) => (prev.includes(edgeId) ? prev.filter((x) => x !== edgeId) : [...prev, edgeId]))
  }, [])

  // --- Lokasi aktif (12 Des: GPS/IP/pin + riwayat + cache) ----------------
  const applyLocation = useCallback(
    (coords: LngLat, source: LocationSource, label: string | null, addToHistory: boolean) => {
      const c: LngLat = [coords[0], coords[1]]
      setUserLocationState(c)
      setLocationSource(source)
      setLocationLabel(label)
      setSelectedShelterId(null)
      if (addToHistory) {
        setLocationHistory((prev) => pushHistory(prev, { coords: c, source, label, at: Date.now() }))
      }
    },
    [],
  )

  // Pin manual (klik peta) → lokasi aktif terbaru; semua data ikut mengikuti.
  // `fly = true` dipakai PEMILIH RIWAYAT (bukan klik peta): peta ikut terbang
  // ke titik yang dipilih — permintaan 12 Des #3 (semua sumber non-klik-peta).
  const setUserLocation = useCallback(
    (coords: LngLat, source: LocationSource = 'pin', label?: string, fly = false) => {
      applyLocation(coords, source, label ?? null, true)
      if (fly) setLocationFlyToken((t) => t + 1)
    },
    [applyLocation],
  )

  const useGps = useCallback(
    async (fly = false): Promise<boolean> => {
      const coords = await fetchGpsLocation()
      if (!coords) return false
      applyLocation(coords, 'gps', 'lokasi perangkat', true)
      if (fly) setLocationFlyToken((t) => t + 1)
      return true
    },
    [applyLocation],
  )

  const useIp = useCallback(
    async (fly = false): Promise<boolean> => {
      const res = await fetchIpLocation()
      if (!res) return false
      applyLocation(res.coords, 'ip', res.label, true)
      if (fly) setLocationFlyToken((t) => t + 1)
      return true
    },
    [applyLocation],
  )

  // Peta ikut berpindah saat user memilih lokasi lain (riwayat / GPS / IP).
  const flyToLocation = useCallback(() => setLocationFlyToken((t) => t + 1), [])

  // Fokus garis "posisi → titik kumpul" (permintaan 12 Des, tab Titik Aman).
  const setMapFocus = useCallback((focus: { to: LngLat; label: string; shelterId?: string }) => {
    setMapFocusState({ ...focus, to: [focus.to[0], focus.to[1]] })
  }, [])
  const clearMapFocus = useCallback(() => setMapFocusState(null), [])

  const refreshLocation = useCallback(async () => {
    if (locationSource === 'gps') await useGps()
    else if (locationSource === 'ip') await useIp()
    // 'pin' & 'default' → manual, tidak di-refresh otomatis
  }, [locationSource, useGps, useIp])

  const clearLocationHistory = useCallback(() => setLocationHistory([]), [])

  // Cache: simpan lokasi aktif + riwayat setiap berubah.
  useEffect(() => {
    saveLocation({
      coords: userLocation,
      source: locationSource,
      label: locationLabel,
      at: Date.now(),
      history: locationHistory,
    })
  }, [userLocation, locationSource, locationLabel, locationHistory])

  // Inisialisasi: APK → GPS (fallback IP); web → IP. Lokasi tersimpan dengan
  // sumber 'default' (warisan reload pertama) TETAP dicari ulang — hanya sumber
  // eksplisit (pin/gps/ip) yang dihormati sebagai pilihan pengguna.
  useEffect(() => {
    if (savedInit && savedInit.source !== 'default') return
    let cancelled = false
    const boot = async () => {
      if (Capacitor.isNativePlatform()) {
        const ok = await useGps()
        if (!ok && !cancelled) await useIp()
      } else {
        await useIp()
      }
    }
    void boot()
    return () => {
      cancelled = true
    }
  }, [savedInit, useGps, useIp])

  // Perbarui berkala (5 menit) untuk sumber ip/gps agar data tetap segar.
  useEffect(() => {
    if (locationSource !== 'ip' && locationSource !== 'gps') return
    const id = window.setInterval(() => {
      void refreshLocation()
    }, 5 * 60 * 1000)
    return () => window.clearInterval(id)
  }, [locationSource, refreshLocation])

  // Cuaca live mengikuti lokasi aktif (zona bahaya & FIRMS diambil per halaman).
  useEffect(() => {
    let cancelled = false
    getWeather(userLocation[1], userLocation[0])
      .then((w) => {
        if (!cancelled) setLiveWeather(w)
      })
      .catch(() => {
        /* biarkan null — label jujur di UI */
      })
    return () => {
      cancelled = true
    }
  }, [userLocation])

  // --- Area gunung: deteksi dari lokasi (multi-jalur, 12 Des) -------------
  // Lokasi masuk radius area → area aktif berganti → graph & rute ikut.
  // Hanya dipicu perubahan lokasi (bukan perubahan area) agar pilihan area
  // eksplisit tidak "ditimpa" kembali oleh lokasi lama.
  useEffect(() => {
    const found = findAreaForLocation(userLocation)
    if (found && found.id !== activeAreaId) setActiveAreaId(found.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userLocation])

  // Muat graph + titik kumpul area saat berganti (Bromo sudah termuat boot).
  useEffect(() => {
    if (activeAreaId === 'bromo') {
      setRoadGraph(initialRoadGraph)
      setBaseShelters(LIVE_SHELTERS)
      return
    }
    let cancelled = false
    setAreaLoading(true)
    const area = areaById(activeAreaId)
    Promise.all([
      loadGraphFromUrl(area.graphFile),
      area.shelterFile ? loadSheltersFromUrl(area.shelterFile) : Promise.resolve(LIVE_SHELTERS),
    ])
      .then(([g, s]) => {
        if (cancelled) return
        setRoadGraph(g)
        setBaseShelters(s.length > 0 ? s : LIVE_SHELTERS)
      })
      .catch(() => {
        /* gagal muat → pertahankan graph lama (UI tetap jalan) */
      })
      .finally(() => {
        if (!cancelled) setAreaLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeAreaId, initialRoadGraph])

  const selectShelter = useCallback((id: string | null) => setSelectedShelterId(id), [])

  const addFieldReport = useCallback(
    (input: FieldReportInput): FieldReport => {
      const nowIso = new Date().toISOString()
      // Snap ke segmen terdekat (§5.3) agar laporan ikut memicu penalti/hard-block.
      const snap = snapPointToGraph(input.coords, roadGraph)
      const report: FieldReport = {
        id: `fr-${Date.now().toString(36)}`,
        type: CHIP_TO_REPORT_TYPE[input.chip ?? ''] ?? 'lainnya',
        text: (input.text || input.chip || 'Kondisi lapangan').slice(0, 140),
        coords: [input.coords[0], input.coords[1]],
        reported_at: nowIso,
        data_as_of: toWibTimeLabel(nowIso),
        status: 'unverified', // §D11: default anekdot — confirmed hanya dari verifikasi
        ...(snap ? { segment_id: snap.edge.id } : {}),
      }
      setFieldReports((prev) => [...prev, report])
      return report
    },
    [roadGraph],
  )

  const value: HazardStoreValue = {
    userLocation,
    distanceToSummitKm,
    hazardLayers,
    roadGraph,
    shelters,
    fieldReports,
    volcanoStatus,
    volcanoMode,
    weather: SYNTHETIC_WEATHER,
    liveWeather,
    dataAsOf,
    statusFetchedAt,
    locationSource,
    locationLabel,
    locationHistory,
    locationFlyToken,
    mapFocus,
    directory,
    activeArea,
    areaLoading,
    setArea: setActiveAreaId,
    userHits,
    inLaharCorridor,
    inAshSector,
    routeOptions,
    blockedSegments,
    activeLayers,
    markingActive,
    selectedShelterId,
    chat,
    setChat,
    toggleLayer,
    setMarkingActive,
    toggleBlockEdge,
    setUserLocation,
    selectShelter,
    addFieldReport,
    routesFor,
    useGps,
    useIp,
    refreshLocation,
    clearLocationHistory,
    setMapFocus,
    clearMapFocus,
    flyToLocation,
  }

  return <HazardStoreContext.Provider value={value}>{children}</HazardStoreContext.Provider>
}

/** Ambil store. Wajib dipakai di dalam `HazardStoreProvider`. */
export function useHazardStore(): HazardStoreValue {
  const ctx = useContext(HazardStoreContext)
  if (!ctx) throw new Error('useHazardStore harus dipakai di dalam HazardStoreProvider')
  return ctx
}
