import { useState } from 'react'
import { Send } from 'lucide-react'
import Button from '../common/Button'
import Chip from '../common/Chip'
import { cn } from '../common/cn'
import type { ProbeAnswers, ProbeSpec } from '../../lib/probe'

/**
 * ChatProbe — merender "umpan" (probe) dari AI di dalam thread chat
 * (permintaan user 10 Des): pilihan per kondisi lapangan + detail opsional
 * + SATU tombol kirim. Semua jawaban dikirim bersama konteks terkini dalam
 * satu request (tombol lain tidak ada di sini — input chat bebas tetap
 * tersedia di bawah thread untuk pesan lanjutan).
 */
export interface ChatProbeProps {
  spec: ProbeSpec
  /** true saat permintaan AI lain sedang berjalan (kirim dinonaktifkan). */
  disabled?: boolean
  onSubmit: (answers: ProbeAnswers) => void
  className?: string
}

export default function ChatProbe({ spec, disabled = false, onSubmit, className }: ChatProbeProps) {
  const [values, setValues] = useState<Record<string, string[]>>({})
  const [detail, setDetail] = useState('')

  function toggle(fieldId: string, option: string, multi: boolean) {
    setValues((prev) => {
      const cur = prev[fieldId] ?? []
      if (multi) {
        return { ...prev, [fieldId]: cur.includes(option) ? cur.filter((x) => x !== option) : [...cur, option] }
      }
      // Single-choice: klik lagi saat terpilih = lepas.
      return { ...prev, [fieldId]: cur[0] === option ? [] : [option] }
    })
  }

  function submit() {
    onSubmit({ values, detail: detail.trim() })
    setValues({})
    setDetail('')
  }

  return (
    <div
      className={cn(
        'mt-2 flex flex-col gap-3 rounded-card border border-signal/40 bg-signal/10 p-3',
        className,
      )}
    >
      <p className="text-caption font-semibold text-sky">Umpan balik yang saya butuhkan:</p>

      {spec.fields.map((field) => {
        const picked = values[field.id] ?? []
        return (
          <div key={field.id} role="group" aria-label={field.label} className="flex flex-col gap-1.5">
            <p className="text-caption font-medium text-ink">
              {field.label}
              {field.required && <span className="text-critical"> *</span>}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {field.options.map((opt) => (
                <Chip
                  key={opt}
                  selected={picked.includes(opt)}
                  tone={field.warning?.includes(opt) ? 'red' : 'blue'}
                  disabled={disabled}
                  onToggle={() => toggle(field.id, opt, field.multi)}
                >
                  {opt}
                </Chip>
              ))}
            </div>
          </div>
        )
      })}

      <label className="flex flex-col gap-1 text-caption text-muted">
        <span>Detail lapangan (opsional, maks 140 huruf)</span>
        <textarea
          value={detail}
          maxLength={140}
          rows={2}
          disabled={disabled}
          onChange={(e) => setDetail(e.target.value)}
          placeholder="mis. jembatan di dekat posko terendam setinggi lutut, tidak bisa dilintas"
          className="w-full resize-none rounded-card border border-line bg-obsidian px-3 py-2 text-sm text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-sky disabled:opacity-60"
        />
        <span className="self-end font-mono text-caption">{detail.length}/140</span>
      </label>

      <div className="flex flex-col gap-1">
        <Button variant="emergency" iconLeft={Send} onClick={submit} disabled={disabled}>
          Kirim Jawaban
        </Button>
        <p className="font-mono text-caption text-muted">
          Satu kirim — jawaban + data terkini dikirim bersamaan.
        </p>
      </div>
    </div>
  )
}
