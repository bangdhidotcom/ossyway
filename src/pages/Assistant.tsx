import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Send } from 'lucide-react'
import Button from '../components/common/Button'
import ChatThread, { type ChatMessage } from '../components/chat/ChatThread'
import DecisionCard, { type DecisionCardData } from '../components/chat/DecisionCard'
import { REPORT_TYPE_LABEL } from '../components/map/layers'
import { useHazardStore } from '../state/hazardStore'
import { buildAndValidate, type ContextBuilderInput } from '../lib/contextBuilder'
import { buildDecisionCard, type DecisionCardInput } from '../lib/fallbackRules'
import { buildFallbackReply } from '../lib/chatReply'
import { getWorkerBaseUrl } from '../lib/magmaClient'
import {
  LOCAL_PROBE,
  answersToReports,
  describeAnswers,
  normalizeProbe,
  type ProbeAnswers,
} from '../lib/probe'
import { krbLevelForPoint } from '../lib/routing'
import type { ContextPayload, VolcanoStatus } from '../lib/types'

/**
 * Layar 2 — `/assistant` (AI Asisten Keputusan Lapangan), blueprint §3.2.
 * Redesign 10 Des 2026 (permintaan user):
 *   - KIRI: SATU kotak deterministik (§D4) — selalu tampil offline (Mode
 *     Fallback Siaga), tinggi SEJAJAR dengan chatbox, diperbarui otomatis
 *     dengan data terbaru + umpan balik lapangan user.
 *   - KANAN: chat box biasa. Interaksi PERTAMA: user kirim pesan → AI membalas
 *     DENGAN UMPAN (probe) → pilihan + detail opsional → SATU tombol kirim →
 *     AI menjawab. Pesan LANJUTAN dijawab langsung (konteks + jawaban probe
 *     terakhir) → terasa seperti chat AI biasa (permintaan 10 Des).
 *   - State chat (pesan/probe/chips) DISIMPAN DI STORE → tidak hilang saat
 *     berpindah tab (permintaan 10 Des).
 *   - Bila LLM tidak tersedia → balasan naratif deterministik
 *     (`lib/chatReply`) — bukan sekadar konfirmasi "panduan diperbarui".
 * Alur teknis (§3.2 langkah 5–7 & §7):
 *   1. `contextBuilder` menyusun `ContextPayload` live → divalidasi.
 *   2. `fallbackRules` menghasilkan 4-poin deterministik (sumber kebenaran §D4).
 *   3. Kirim ke Worker `POST /api/ai/probe` lalu `POST /api/ai/answer`
 *      (§5.6.2) — LLM Gemini → Groq → deterministik (§7.4). Tanpa Worker/key
 *      → probe lokal + balasan lokal (§3.2 error state).
 */
const AI_TIMEOUT_MS = 25000 // latency LLM nyata bisa >15 dtk (Gemini 503/retry + Groq) — jangan abort lebih dulu

function toTuple4(points: unknown, fallback: [string, string, string, string]): [string, string, string, string] {
  if (!Array.isArray(points)) return fallback
  const out = points.slice(0, 4).map((p) => String(p))
  while (out.length < 4) out.push(fallback[out.length])
  return out as [string, string, string, string]
}

function sourceLabel(source: DecisionCardData['aiSource']): string {
  switch (source) {
    case 'gemini':
      return 'AI Gemini'
    case 'groq':
      return 'AI Groq'
    case 'fallback':
      return 'Mode Fallback (Worker/key tidak tersedia — panduan deterministik tetap tampil)'
    default:
      return 'Deterministik'
  }
}

export default function Assistant() {
  const navigate = useNavigate()
  const store = useHazardStore()
  const chat = store.chat
  const [probing, setProbing] = useState(false) // menunggu umpan dari AI
  const [loading, setLoading] = useState(false) // menunggu jawaban AI
  const [draft, setDraft] = useState('')
  const [sentDecision, setSentDecision] = useState<DecisionCardData | null>(null)

  const zoneText = useMemo(
    () =>
      [
        store.userHits.includes('krb')
          ? `dalam KRB ${krbLevelForPoint(store.userLocation, store.hazardLayers) ?? ''}`.trim()
          : 'luar KRB',
        store.userHits.includes('abu') ? 'dalam sektor abu' : 'luar sektor abu',
        store.userHits.includes('lahar') ? 'dalam koridor lahar' : 'luar koridor lahar',
      ].join(' · '),
    [store.userHits, store.userLocation, store.hazardLayers],
  )

  // §3.2 langkah 2–4: kondisi rombongan → constraint (live dari chips store;
  // diperbarui saat user menjawab umpan AI — persisten lintas tab).
  const fieldConstraints = useMemo<ContextPayload['field_constraints']>(
    () => ({
      group_size: 5,
      vulnerable_members: chat.selectedChips.includes('Ada Lansia / Anak / Difabel') ? ['lansia'] : [],
      transport: chat.selectedChips.includes('Tanpa Kendaraan (Jalan Kaki)') ? 'jalan_kaki' : 'motor',
      blocked_segments: [...store.blockedSegments],
    }),
    [chat.selectedChips, store.blockedSegments],
  )

  const { routesFor } = store
  const routes = useMemo(() => routesFor(fieldConstraints), [routesFor, fieldConstraints])

  // --- Kartu jawaban basi: buang saat SIGNIFIKAN DATA berubah ---------------
  // Sebelumnya HANYA lokasi yang membuang `sentDecision` → setelah ada update
  // (rute/blokir/laporan/hujan) kartu lama bertahan sampai user pindah tab
  // (state reset) — laporan 13 Des. Kini semua perubahan data memicu refresh
  // ke kartu deterministik terbaru (dengan tombol "Lihat di peta" segar).
  const dataSignature = useMemo(() => {
    const routeSig = routes
      .map((r) => `${r.id}:${r.targetShelterId}:${r.distance_km}:${r.eta_min}`)
      .join('|')
    const rain = store.liveWeather?.rain_mm_h ?? store.weather.summit_rain_mm_h
    return [
      store.userLocation.join(','),
      store.dataAsOf,
      routeSig,
      [...store.blockedSegments].sort().join(','),
      String(store.fieldReports.length),
      store.inLaharCorridor ? 1 : 0,
      store.inAshSector ? 1 : 0,
      String(rain),
    ].join(';')
  }, [
    routes,
    store.userLocation,
    store.dataAsOf,
    store.blockedSegments,
    store.fieldReports,
    store.inLaharCorridor,
    store.inAshSector,
    store.liveWeather,
    store.weather,
  ])
  const prevSigRef = useRef<string | null>(null)
  useEffect(() => {
    if (prevSigRef.current === null) {
      prevSigRef.current = dataSignature
      return
    }
    if (prevSigRef.current === dataSignature) return
    prevSigRef.current = dataSignature
    setSentDecision(null)
  }, [dataSignature])

  // Input keputusan §5.5 — dihitung ulang saat state/apapun berubah.
  const decisionInput = useMemo<DecisionCardInput>(
    () => ({
      userLocation: store.userLocation,
      distanceToSummitKm: store.distanceToSummitKm,
      inLaharCorridor: store.inLaharCorridor,
      inAshSector: store.inAshSector,
      rainHuluMmH: store.liveWeather?.rain_mm_h ?? store.weather.summit_rain_mm_h,
      hazardLayers: store.hazardLayers,
      routeOptions: routes,
      shelters: store.shelters,
      blockedSegments: store.blockedSegments,
      fieldReports: store.fieldReports,
      fieldConstraints,
      dataAsOf: store.dataAsOf,
      roadGraph: store.roadGraph,
    }),
    [
      store.userLocation,
      store.distanceToSummitKm,
      store.inLaharCorridor,
      store.inAshSector,
      store.weather,
      store.hazardLayers,
      store.shelters,
      store.blockedSegments,
      store.fieldReports,
      store.dataAsOf,
      store.roadGraph,
      routes,
      fieldConstraints,
    ],
  )

  // Kartu awal (empty state §3.2) = output deterministik live, bukan teks statis.
  const liveDecision = useMemo(() => buildDecisionCard(decisionInput), [decisionInput])
  const decision = sentDecision ?? liveDecision

  function pushMessage(msg: Omit<ChatMessage, 'id'>): string {
    const id = `${msg.role}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    store.setChat((prev) => ({ ...prev, messages: [...prev.messages, { ...msg, id }] }))
    return id
  }

  /** §5.4 — ContextPayload live dari store; null bila validasi gagal. */
  function buildContext(
    constraints: ContextPayload['field_constraints'],
    routesNow: ReturnType<typeof store.routesFor>,
  ): ContextPayload | null {
    // Konteks AI WAJIB menyebut AREA AKTIF (permintaan 13 Des: pin di Semeru
    // tapi AI menjawab "Bromo" — `volcanoStatus` store selalu status Bromo).
    // Area Bromo → data apa adanya; area lain → nama area + level dari
    // direktori MAGMA live (bila ada), tanpa data → label jujur (bukan
    // mengarang level dari status Bromo).
    const dirEntry =
      store.activeArea.id === 'bromo'
        ? undefined
        : store.directory.find(
            (d) =>
              d.name.toLowerCase().replace(/^gunung\s+/, '') ===
              store.activeArea.name.replace('Gunung ', '').toLowerCase(),
          )
    const contextVolcano: VolcanoStatus =
      store.activeArea.id === 'bromo'
        ? store.volcanoStatus
        : {
            ...store.volcanoStatus,
            name: store.activeArea.name,
            ...(dirEntry
              ? { code: dirEntry.code, level: dirEntry.level, levelLabel: dirEntry.levelLabel }
              : { levelLabel: 'BELUM TERPANTAU OSSYWAY' }),
          }
    try {
      const input: ContextBuilderInput = {
        volcanoStatus: contextVolcano,
        userLocation: store.userLocation,
        distanceToSummitKm: store.distanceToSummitKm,
        inLaharCorridor: store.inLaharCorridor,
        inAshSector: store.inAshSector,
        weather: store.weather,
        routeOptions: routesNow,
        fieldConstraints: constraints,
        fieldReports: store.fieldReports,
        hazardLayers: store.hazardLayers,
        dataAsOf: store.dataAsOf,
      }
      return buildAndValidate(input)
    } catch {
      return null // validasi gagal → kirim tanpa konteks, keputusan tetap deterministik
    }
  }

  /**
   * Satu jalur jawaban (dipakai interaksi probe PERTAMA & pesan lanjutan):
   * konteks + fallback deterministik → Worker `/api/ai/answer` → `reply`
   * naratif LLM, atau komposer `chatReply` bila LLM tak ada → bubble + kartu.
   * `chips` = kondisi rombongan hasil umpan terbaru (menghindari state basi).
   */
  async function runAnswer(question: string, answerSummary: string | null, chips?: string[]): Promise<void> {
    setLoading(true)

    const effectiveChips = chips ?? chat.selectedChips
    const constraints: ContextPayload['field_constraints'] = {
      group_size: 5,
      vulnerable_members: effectiveChips.includes('Ada Lansia / Anak / Difabel') ? ['lansia'] : [],
      transport: effectiveChips.includes('Tanpa Kendaraan (Jalan Kaki)') ? 'jalan_kaki' : 'motor',
      blocked_segments: [...store.blockedSegments],
    }
    const routesNow = store.routesFor(constraints)
    const inputNow: DecisionCardInput = {
      ...decisionInput,
      fieldConstraints: constraints,
      routeOptions: routesNow,
    }
    const deterministic = buildDecisionCard(inputNow) // anti-halusinasi §D4
    const payload = buildContext(constraints, routesNow)

    let final: DecisionCardData = deterministic
    let reply: string | null = null
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), AI_TIMEOUT_MS)
      const res = await fetch(`${getWorkerBaseUrl()}/api/ai/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          contextPayload: payload,
          fallback: deterministic,
          ...(answerSummary ? { probeAnswers: { summary: answerSummary } } : {}),
        }),
        signal: ctrl.signal,
      })
      clearTimeout(timer)
      if (!res.ok) throw new Error(`worker ${res.status}`)
      const data = (await res.json()) as {
        reply?: unknown
        decision?: { title?: string; dataAsOf?: string; points?: unknown }
        aiSource?: string
      }
      if (typeof data.reply === 'string' && data.reply.trim()) reply = data.reply.trim()
      const source = data.aiSource
      if ((source === 'gemini' || source === 'groq') && Array.isArray(data.decision?.points)) {
        final = {
          title: data.decision?.title ?? deterministic.title,
          dataAsOf: data.decision?.dataAsOf ?? deterministic.dataAsOf,
          points: toTuple4(data.decision.points, deterministic.points),
          // Label tetap dari deterministik (LLM hanya mengubah isi poin).
          pointLabels: deterministic.pointLabels,
          // Target zoom TETAP dari deterministik — tanpa ini kartu AI kehilangan
          // semua tombol "Lihat di peta" sampai user pindah tab (laporan 13 Des).
          pointTargets: deterministic.pointTargets,
          aiSource: source,
        }
      } else if (source === 'deterministik' && Array.isArray(data.decision?.points)) {
        final = {
          ...deterministic,
          points: toTuple4(data.decision.points, deterministic.points),
          aiSource: 'deterministik',
        }
      } else {
        final = { ...deterministic, aiSource: 'fallback' }
      }
    } catch {
      final = { ...deterministic, aiSource: 'fallback' }
    }

    // Balasan naratif: `reply` LLM bila ada; kalau tidak, komposer deterministik
    // yang MENJAWAB pertanyaan user (bukan sekadar "panduan diperbarui").
    const top = routesNow[0]
    const narrative =
      reply ??
      buildFallbackReply({
        question,
        answerSummary,
        decision: final,
        distanceToSummitKm: store.distanceToSummitKm,
        zoneText,
        topRoute: top
          ? {
              name: top.targetName,
              distanceKm: top.distance_km,
              etaMin: top.eta_min,
              note: top.crosses_river
                ? 'melewati alur lahar — hindari'
                : top.inAshSector
                  ? 'terpapar abu saat ini'
                  : 'aman dari alur sungai',
            }
          : null,
      })

    setSentDecision(final)
    setLoading(false)
    pushMessage({ role: 'assistant', text: narrative, timestamp: 'Sekarang' })
    void sourceLabel(final.aiSource) // label sumber tetap terbaca di kartu (badge)
  }

  // --- Langkah 1: pesan pertama → AI membalas dengan umpan (probe); ---------
  //     pesan lanjutan → langsung dijawab (chat interaktif, permintaan 10 Des).
  async function handleSend(text: string) {
    pushMessage({ role: 'user', text, timestamp: 'Sekarang' })
    const question = text
    store.setChat((prev) => ({ ...prev, lastQuestion: question }))

    const probeAnswered = chat.lastAnswerSummary !== null
    const probePending = chat.activeProbeId !== null
    const hadProbe = chat.messages.some((m) => m.probe)

    if (probeAnswered || hadProbe) {
      // Pesan lanjutan: tutup umpan yang belum dijawab (bila ada), lalu
      // jawab langsung dengan konteks + jawaban probe terakhir.
      if (probePending) store.setChat((prev) => ({ ...prev, activeProbeId: null }))
      await runAnswer(question, chat.lastAnswerSummary)
      return
    }

    setProbing(true)
    let spec = LOCAL_PROBE // default: probe deterministik (offline aman)
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), AI_TIMEOUT_MS)
      const res = await fetch(`${getWorkerBaseUrl()}/api/ai/probe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, contextPayload: buildContext(fieldConstraints, routes) }),
        signal: ctrl.signal,
      })
      clearTimeout(timer)
      if (!res.ok) throw new Error(`worker ${res.status}`)
      const data = (await res.json()) as { probe?: unknown }
      spec = normalizeProbe(data.probe) ?? LOCAL_PROBE
    } catch {
      spec = LOCAL_PROBE
    }

    const id = pushMessage({ role: 'assistant', text: spec.intro, timestamp: 'Sekarang', probe: spec })
    store.setChat((prev) => ({ ...prev, activeProbeId: id }))
    setProbing(false)
  }

  // --- Langkah 2: SATU request berisi semua jawaban umpan + konteks -------
  async function handleProbeSubmit(answers: ProbeAnswers) {
    const spec = chat.messages.find((m) => m.id === chat.activeProbeId)?.probe ?? LOCAL_PROBE
    const summary = describeAnswers(spec, answers)
    // Kondisi rombongan → kotak deterministik kiri ikut diperbarui (§D4).
    const chips = Array.isArray(answers.values.rombongan) ? answers.values.rombongan : chat.selectedChips

    store.setChat((prev) => ({
      ...prev,
      activeProbeId: null,
      lastAnswerSummary: summary,
      selectedChips: chips,
    }))
    pushMessage({ role: 'user', text: summary, timestamp: 'Sekarang' })

    // §D11 — chip lapangan → field_reports (marker "Laporan Warga" + konteks).
    for (const r of answersToReports(answers)) {
      const report = store.addFieldReport({ chip: r.chip, text: r.text, coords: store.userLocation })
      pushMessage({
        role: 'assistant',
        text: `Laporan diterima: ${REPORT_TYPE_LABEL[report.type] ?? report.type} · ${report.data_as_of} — status "belum diverifikasi" (anekdot warga, bukan data resmi PVMBG). Masuk ke lapisan peta & konteks AI; bila terverifikasi petugas, segmen otomatis diblokir.`,
        timestamp: 'Sekarang',
      })
    }

    await runAnswer(chat.lastQuestion, summary, chips)
  }

  function handleInputSubmit(e: FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text || loading || probing) return
    setDraft('')
    void handleSend(text)
  }

  const isLlmCard = decision.aiSource === 'gemini' || decision.aiSource === 'groq'

  return (
    // min-h-0 + grid baris `minmax(0,1fr)` (lg): tinggi halaman = tinggi
    // viewport (tanpa dobel scroll, permintaan 10 Des) — konten yang kepanjangan
    // scroll DI DALAM masing-masing panel (kartu kiri & thread chat), composer
    // selalu terpaku di bawah chat. Mobile tetap satu scroll halaman.
    <div className="flex flex-1 flex-col gap-4 py-4 lg:min-h-0 lg:py-6">
      {/* §3.2 langkah 1 — header layar */}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-display">OSSYWAY Field AI — Pemandu Evakuasi Berbasis Data Aktif</h1>
        <p className="font-mono text-caption text-muted">
          Konteks Terkini: GPS + Cuaca + {Math.max(routes.length, 1)} Rute Aman
        </p>
      </header>

      <div className="grid flex-1 grid-cols-1 gap-4 lg:min-h-0 lg:grid-cols-[380px_1fr] lg:grid-rows-[minmax(0,1fr)]">
        {/* KIRI — SATU kotak deterministik: tinggi sejajar chatbox (flex-1),
            offline, diperbarui data terbaru (permintaan 10 Des) */}
        <aside className="order-2 flex flex-col lg:order-1 lg:min-h-0">
          <DecisionCard
            data={decision}
            loading={loading}
            onFocusPoint={(t) => {
              // Garis fokus kuning posisi→tujuan (mekanisme Titik Aman yang
              // terverifikasi benar) — poin Rute/Penyesuaian membawa `to`.
              if (t.to) {
                store.setMapFocus({ to: t.to, label: t.label ?? 'Tujuan', shelterId: t.shelterId })
              }
              navigate(
                `/?focus=${t.center[0]},${t.center[1]},${t.zoom}` +
                  (t.bounds ? `&bounds=${t.bounds[0][0]},${t.bounds[0][1]},${t.bounds[1][0]},${t.bounds[1][1]}` : '') +
                  (t.label ? `&label=${encodeURIComponent(t.label)}` : ''),
              )
            }}
            note={
              isLlmCard
                ? 'Diperbarui AI dengan data terkini + umpan balik lapangan Anda.'
                : 'Mode deterministik — selalu tersedia offline; diperbarui otomatis dengan data terbaru yang diperoleh, termasuk umpan balik lapangan Anda.'
            }
            className="lg:min-h-0 lg:flex-1"
          />
        </aside>

        {/* KANAN — chat box biasa (tanpa panel aksi) */}
        <section
          aria-label="Percakapan asisten"
          className="card order-1 flex min-h-[440px] flex-col gap-3 p-4 lg:order-2 lg:min-h-0"
        >
          <ChatThread
            messages={chat.messages}
            activeProbeId={chat.activeProbeId}
            onProbeSubmit={handleProbeSubmit}
            typing={probing}
            probeDisabled={loading}
            className="lg:min-h-0 lg:flex-1"
          />
            {/* `relative` WAJIB: label sr-only position:absolute tanpa positioned
              ancestor → containing block = ICB → posisi statisnya menambah
              scrollHeight dokumen (dobel scroll di mobile, temuan 10 Des). */}
          <form className="relative flex items-center gap-2 border-t border-line pt-3" onSubmit={handleInputSubmit}>
            <label className="sr-only" htmlFor="assistant-chat-input">
              Pesan untuk asisten
            </label>
            <input
              id="assistant-chat-input"
              type="text"
              value={draft}
              maxLength={200}
              placeholder="Tulis pesan… (mis. halo, bantu saya bernavigasi untuk mencari titik aman)"
              onChange={(e) => setDraft(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-card border border-line bg-obsidian px-3 text-sm text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-sky"
            />
            <Button
              variant="emergency"
              type="submit"
              iconLeft={Send}
              disabled={!draft.trim() || loading || probing}
              className="px-4"
              style={{ width: 'auto' }}
            >
              Kirim
            </Button>
          </form>
        </section>
      </div>
    </div>
  )
}
