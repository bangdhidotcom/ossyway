/**
 * chatReply — balasan NARATIF deterministik untuk chat /assistant (permintaan
 * user 10 Des: "AI menjawab layaknya chat AI sesuai input prompt", bukan
 * hanya konfirmasi "laporan diterima"/"panduan diperbarui").
 *
 * Dipakai sebagai fallback bila Worker/LLM tidak mengembalikan `reply`
 * (§7.4 degrade: Gemini -> Groq -> deterministik). SEMUA fakta diambil dari
 * input (data live + poin fallbackRules) — tanpa mengarang (anti-halusinasi §D4).
 */
import type { DecisionCardData } from '../components/chat/DecisionCard'

export interface FallbackReplyInput {
  /** Pertanyaan/pesan user terakhir. */
  question: string
  /** Ringkasan teks jawaban probe terakhir (null bila belum ada). */
  answerSummary?: string | null
  /** Kartu 4-poin deterministik (sumber fakta + timestamp). */
  decision: DecisionCardData
  distanceToSummitKm: number
  zoneText: string
  /** Opsi rute teratas dari mesin routing (null bila tak ada jalur). */
  topRoute?: { name: string; distanceKm: number; etaMin: number; note: string } | null
}

const DISCLAIMER = 'Sumber: MAGMA Indonesia, PVMBG — bukan kanal peringatan resmi PVMBG.'

function oneLine(s: string, max: number): string {
  return s.replace(/\s+/g, ' ').trim().slice(0, max)
}

/** Buang kepala label "Wajib Dihindari: …" → hanya isi kalimatnya. */
function pointBody(point: string): string {
  const idx = point.indexOf(': ')
  if (idx > 0 && idx <= 40 && !/[.!?]$/.test(point.slice(0, idx))) return point.slice(idx + 2)
  return point
}

export function buildFallbackReply(input: FallbackReplyInput): string {
  const q = oneLine(input.question, 300).toLowerCase()
  const pos = `Posisi Anda ${input.distanceToSummitKm} km dari puncak (${input.zoneText}).`
  const route = input.topRoute
    ? `Rute terbaik saat ini menuju ${input.topRoute.name} — ${input.topRoute.distanceKm} km, ±${input.topRoute.etaMin} menit${input.topRoute.note ? ` (${input.topRoute.note})` : ''}.`
    : 'Semua jalur utama sedang tertutup — tetap di tempat aman dan ikuti arahan petugas setempat.'
  const avoid = pointBody(input.decision.points[3])
  // dataAsOf mockup = "Data Pukul 11:00 WIB" → jangan jadi "Data per Data …".
  const asOf = input.decision.dataAsOf
  const dataNote = `${/^data\b/i.test(asOf) ? asOf : `Data per ${asOf}`}. ${DISCLAIMER}`
  const ack = input.answerSummary
    ? `Catatan atas laporan Anda: ${oneLine(input.answerSummary, 140)} — sudah masuk konteks dan lapisan Laporan Warga.`
    : ''

  const isThanks = /(terima kasih|makasih|thanks|tengkyu)/.test(q)
  const isNav = /(navigasi|titik aman|rute|jalur|jalan|keluar|evakuasi|menuju|arah|selamat|aman|hindari|jembatan)/.test(q)
  const isStatus = /(status|bahaya|level|erupsi|letusan|abu|lahar|hujan|cuaca|puncak|krb|mm\/jam)/.test(q)
  const isGreet = /^(halo|hai|hi|hello|pagi|siang|sore|malam|test|tes)\b/.test(q)

  if (isThanks) {
    return `Sama-sama. Tetap ikuti rute terbaru dan arahan petugas di lapangan — data di sini selalu diperbarui. ${dataNote}`
  }
  if (isNav) {
    return `Tentu — saya bantu navigasi Anda. ${pos} ${route} Perhatikan: ${avoid} ${ack} ${dataNote}`
  }
  if (isStatus) {
    return `${pointBody(input.decision.points[0])} ${route} ${ack} ${dataNote}`
  }
  if (isGreet) {
    return `Halo! Saya OSSYWAY Field AI, pemandu evakuasi berbasis data aktif. ${pos} ${route} Silakan ceritakan kondisi Anda — mis. rombongan, kondisi jalan — atau langsung tanya rute aman. ${dataNote}`
  }
  // Default: rangkum posisi + rute + tunjuk kartu panduan.
  return `${pos} ${route} Panduan 4-poin lengkap ada di kotak di samping. ${ack} ${dataNote}`
}
