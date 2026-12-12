import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C } from "./theme";

/**
 * Logo OSSYWAY "Obsidian Node & Vector" (blueprint §4.4) — path persis:
 * heksagon r40 pusat (48,48), simpul awal sky (30,62), zigzag 3 segmen,
 * simpul tujuan kuning (66,26). Versi animasi: garis menggambar sendiri.
 */
export const OssywayLogo: React.FC<{ size: number; draw?: boolean }> = ({
  size,
  draw = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = (from: number, dur = 18) =>
    spring({ frame: frame - from, fps, config: { damping: 200 }, durationInFrames: dur });

  // Panjang path heksagon (keliling heksagon r40 ≈ 240) untuk dashoffset.
  const hexLen = 240;
  const zigLen = 80;
  const hexP = draw ? t(4, 30) : 1;
  const nodeP = draw ? t(26, 14) : 1;
  const zigP = draw ? t(34, 22) : 1;
  const goalP = draw ? t(52, 14) : 1;

  return (
    <svg viewBox="0 0 96 96" width={size} height={size} role="img" aria-label="Logo OSSYWAY">
      <rect x="0" y="0" width="96" height="96" rx="14" fill={C.surface} />
      <polygon
        points="48,8 82.6,28 82.6,68 48,88 13.4,68 13.4,28"
        stroke={C.blue}
        strokeWidth="3"
        fill="none"
        strokeLinejoin="round"
        strokeDasharray={hexLen}
        strokeDashoffset={hexLen * (1 - hexP)}
      />
      <circle cx="30" cy="62" r="5" fill={C.sky} opacity={nodeP} />
      <path
        d="M30 62 L44 50 L56 40 L66 26"
        stroke={C.sky}
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
        strokeDasharray={zigLen}
        strokeDashoffset={zigLen * (1 - zigP)}
      />
      <path d="M40 40 L48 30 L56 40" stroke={C.sky} strokeWidth="1" fill="none" opacity={0.5 * goalP} />
      <circle
        cx="66"
        cy="26"
        r={6 * goalP}
        fill={C.yellow}
        opacity={goalP}
      />
    </svg>
  );
};

/** Kilau latar bergerak pelan (subtle) untuk intro/outro. */
export const GlowSweep: React.FC = () => {
  const frame = useCurrentFrame();
  const x = interpolate(frame, [0, 240], [-30, 130]);
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: `radial-gradient(700px 420px at ${x}% 40%, rgba(56,189,248,0.14), transparent 65%)`,
        pointerEvents: "none",
      }}
    />
  );
};
