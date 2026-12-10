import { useEffect, useRef } from 'react'
import { cn } from '../common/cn'
import LoadingMark from '../common/LoadingMark'
import ChatProbe from './ChatProbe'
import type { ProbeAnswers, ProbeSpec } from '../../lib/probe'

/**
 * ChatThread — blueprint §3.2: alur pesan pengguna ↔ asisten, kini berbentuk
 * chat box biasa (permintaan user 10 Des). Pesan AI dapat membawa `probe`
 * (umpan terarah) yang dirender jadi pilihan + detail opsional + satu tombol
 * kirim (ChatProbe). Isi pesan AI (genus LLM + deterministik) = Lane C.
 */
export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp?: string
  /** Umpan (probe) yang menyertai pesan AI — dirender sebagai pilihan. */
  probe?: ProbeSpec
}

export interface ChatThreadProps {
  messages: ChatMessage[]
  /** id pesan AI yang probe-nya masih aktif dijawab (null = tidak ada). */
  activeProbeId?: string | null
  onProbeSubmit?: (answers: ProbeAnswers) => void
  /** true = AI sedang menyusun balasan (indikator "mengetik…"). */
  typing?: boolean
  /** Nonaktifkan interaksi probe saat permintaan lain berjalan. */
  probeDisabled?: boolean
  className?: string
}

export default function ChatThread({
  messages,
  activeProbeId = null,
  onProbeSubmit,
  typing = false,
  probeDisabled = false,
  className,
}: ChatThreadProps) {
  const endRef = useRef<HTMLDivElement | null>(null)

  // Auto-scroll ke bawah setiap ada pesan/probe baru (perilaku chat umum).
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, activeProbeId, typing])

  if (messages.length === 0 && !typing) {
    return (
      <p
        role="status"
        className={cn('rounded-card border border-dashed border-line p-4 text-caption text-muted', className)}
      >
        Belum ada pesan. Kirim sapaan — mis.{' '}
        <span className="font-medium text-ink">"halo, bantu saya bernavigasi untuk mencari titik aman"</span>{' '}
        — AI akan mengirim <span className="font-medium text-ink">umpan</span> (pilihan kondisi lapangan)
        yang Anda jawab dalam satu kali kirim. Kotak deterministik di kiri tetap tampil meski tanpa
        koneksi (Mode Fallback Siaga).
      </p>
    )
  }

  return (
    <div className={cn('overscroll-contain overflow-y-auto', className)}>
      <div className="flex min-h-full flex-col justify-end gap-3">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn(
              'max-w-[min(88%,44rem)] rounded-card border p-3 text-sm leading-5',
              msg.role === 'user'
                ? 'self-end border-line bg-surface'
                : 'self-start border-signal/40 bg-signal/10',
            )}
          >
            <p className="whitespace-pre-line">{msg.text}</p>
            {msg.timestamp && (
              <p className="mt-1 font-mono text-caption text-muted">{msg.timestamp}</p>
            )}
            {msg.probe && msg.id === activeProbeId && onProbeSubmit && (
              <ChatProbe spec={msg.probe} disabled={probeDisabled} onSubmit={onProbeSubmit} />
            )}
          </div>
        ))}

        {typing && (
          <div
            role="status"
            aria-label="Asisten sedang mengetik"
            className="self-start rounded-card border border-signal/40 bg-signal/10 px-3 py-2"
          >
            {/* Indikator bermerek (permintaan 10 Des): logo OSSYWAY + bar +
                label spesifik proses — LLM nyata 18–24 dtk, user perlu tahu
                sedang menunggu apa. */}
            <LoadingMark size="sm" label="AI menyusun jawaban… (±20 dtk)" />
          </div>
        )}
        <div ref={endRef} />
      </div>
    </div>
  )
}
