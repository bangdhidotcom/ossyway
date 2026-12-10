/**
 * Logo "Obsidian Node & Vector" (Opsi 3) — blueprint §4.4, geometri path-level PERSIS.
 * viewBox 0 0 96 96:
 *  1. Heksagon regular, pusat (48,48), radius 40, stroke Signal Blue 3px, fill none
 *     P0(48,8) P1(82.6,28) P2(82.6,68) P3(48,88) P4(13.4,68) P5(13.4,28)
 *  2. Simpul awal (warga): lingkaran r=5 Sky di (30,62)
 *  3. Vektor zigzag 3 segmen patah: 30,62 → 44,50 → 56,40 → 66,26 (Sky 2px, fill none)
 *  4. Simpul tujuan aman (posko): lingkaran r=6 Hazard Yellow di (66,26)
 *  5. Siluet puncak opsional: M40 40 L48 30 L56 40 (Sky 1px, opacity .5)
 *  6. Garis atas banner kuning 2px = komponen Header, BUKAN di dalam SVG ini (§4.4.6)
 * Jangan memakai logo resmi PVMBG/Badan Geologi/Kementerian ESDM (aturan §8 lampiran).
 */
export interface LogoProps {
  /** Ukuran sisi (px). Default 40. */
  size?: number
  className?: string
  /** Latar surface (bingkai logo, §4.4). Matikan bila logo tampil di atas surface. */
  withBackground?: boolean
}

export default function Logo({ size = 40, className, withBackground = true }: LogoProps) {
  return (
    <svg
      viewBox="0 0 96 96"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Logo OSSYWAY — Obsidian Node and Vector"
    >
      {withBackground && (
        <rect x="0" y="0" width="96" height="96" rx="14" fill="var(--obsidian-surface)" />
      )}
      {/* 1. Bingkai heksagon */}
      <polygon
        points="48,8 82.6,28 82.6,68 48,88 13.4,68 13.4,28"
        stroke="var(--signal-blue)"
        strokeWidth="3"
        fill="none"
        strokeLinejoin="round"
      />
      {/* 5. Siluet puncak (tipis, di bawah vektor) */}
      <path
        d="M40 40 L48 30 L56 40"
        stroke="var(--sky-blue)"
        strokeWidth="1"
        fill="none"
        opacity="0.5"
      />
      {/* 3. Garis vektor zigzag (lintasan berbelok, 3 segmen patah) */}
      <polyline
        points="30,62 44,50 56,40 66,26"
        stroke="var(--sky-blue)"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 2. Simpul awal (titik lokasi warga) */}
      <circle cx="30" cy="62" r="5" fill="var(--sky-blue)" />
      {/* 4. Simpul tujuan aman (posko) */}
      <circle cx="66" cy="26" r="6" fill="var(--hazard-yellow)" />
    </svg>
  )
}
