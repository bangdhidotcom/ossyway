import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { C, FONT, MONO, pageBackground } from "../theme";

export type Callout = {
  /** Detik ke-… (mulai tampil). */
  at: number;
  /** Teks label. */
  text: string;
  /** Posisi relatif frame footage (0–100). */
  x: number;
  y: number;
  /** Panah menunjuk ke (opsional): "tl" | "tr" | "bl" | "br" — arah ekor panah. */
  arrow?: "tl" | "tr" | "bl" | "br";
};

export type ScreenSceneProps = {
  /** Nomor urut ("01"…). */
  index: string;
  /** Judul scene besar. */
  title: string;
  /** File di public/. */
  src: string;
  /** Subtitle bahasa awam di bawah. */
  subtitle: string;
  callouts?: Callout[];
  /** Detik awal potongan di dalam file footage. */
  trimStart?: number;
};

const ARROW: Record<string, string> = {
  tl: "M0,0 L44,0 L44,44 Z",
  tr: "M60,0 L16,0 L16,44 Z",
  bl: "M0,44 L44,44 L44,0 Z",
  br: "M60,44 L16,44 L16,0 Z",
};

const CalloutBubble: React.FC<{ c: Callout; frame: number; fps: number }> = ({ c, frame, fps }) => {
  const start = c.at * fps;
  const p = spring({ frame: frame - start, fps, config: { damping: 16, stiffness: 140 } });
  if (frame < start - 1) return null;
  const left = `${c.x}%`;
  const top = `${c.y}%`;
  return (
    <div
      style={{
        position: "absolute",
        left,
        top,
        transform: `translate(-50%,-50%) scale(${0.6 + 0.4 * p})`,
        opacity: Math.min(1, p * 1.6),
        zIndex: 5,
      }}
    >
      {c.arrow && (
        <svg
          width="60"
          height="48"
          viewBox="0 0 60 48"
          style={{
            position: "absolute",
            ...(c.arrow === "tl"
              ? { left: -52, top: -40 }
              : c.arrow === "tr"
                ? { right: -52, top: -40 }
                : c.arrow === "bl"
                  ? { left: -52, bottom: -40 }
                  : { right: -52, bottom: -40 }),
          }}
        >
          <path d={ARROW[c.arrow]} fill={C.yellow} />
        </svg>
      )}
      <div
        style={{
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: 38,
          color: C.text,
          background: "rgba(11,15,23,0.92)",
          border: `3px solid ${C.yellow}`,
          borderRadius: 16,
          padding: "14px 26px",
          whiteSpace: "nowrap",
          boxShadow: "0 12px 40px rgba(0,0,0,0.55)",
        }}
      >
        {c.text}
      </div>
    </div>
  );
};

/**
 * Scene rekaman layar: nomor+judul, bingkai browser berisi footage nyata,
 * callout kuning, subtitle besar. Ken Burns halus pada footage.
 */
export const ScreenScene: React.FC<ScreenSceneProps> = ({
  index,
  title,
  src,
  subtitle,
  callouts = [],
  trimStart = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const headP = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 22 });
  const subIn = interpolate(frame, [8, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // Ken Burns sangat halus pada frame footage
  const kb = interpolate(frame, [0, durationInFrames], [1.0, 1.035], {
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ ...pageBackground, fontFamily: FONT, color: C.text }}>
      {/* Header scene */}
      <div
        style={{
          position: "absolute",
          top: 54,
          left: 90,
          right: 90,
          display: "flex",
          alignItems: "baseline",
          gap: 30,
          opacity: headP,
          transform: `translateY(${(1 - headP) * -30}px)`,
        }}
      >
        <span style={{ fontFamily: MONO, fontSize: 56, color: C.yellow, fontWeight: 700 }}>
          {index}
        </span>
        <span style={{ fontSize: 74, fontWeight: 800, letterSpacing: 1 }}>{title}</span>
        <span
          style={{
            flex: 1,
            height: 5,
            background: `linear-gradient(90deg, ${C.blue}, transparent)`,
            borderRadius: 3,
            transform: `scaleX(${headP})`,
            transformOrigin: "left",
          }}
        />
      </div>

      {/* Bingkai browser */}
      <div
        style={{
          position: "absolute",
          top: 176,
          left: 90,
          right: 90,
          height: 720,
          borderRadius: 22,
          border: `2px solid ${C.border}`,
          background: C.surface,
          boxShadow: "0 30px 90px rgba(0,0,0,0.6)",
          overflow: "hidden",
          opacity: headP,
          transform: `translateY(${(1 - headP) * 40}px)`,
        }}
      >
        {/* Bar browser */}
        <div
          style={{
            height: 58,
            display: "flex",
            alignItems: "center",
            gap: 18,
            padding: "0 26px",
            background: "#0E1420",
            borderBottom: `1px solid ${C.border}`,
          }}
        >
          {["#EF4444", "#FACC15", "#22C55E"].map((col) => (
            <div key={col} style={{ width: 18, height: 18, borderRadius: 9, background: col }} />
          ))}
          <div
            style={{
              flex: 1,
              maxWidth: 760,
              margin: "0 auto",
              background: C.base,
              border: `1px solid ${C.border}`,
              borderRadius: 999,
              padding: "8px 26px",
              fontFamily: MONO,
              fontSize: 26,
              color: C.muted,
              textAlign: "center",
            }}
          >
            🔒 ossyway.pages.dev
          </div>
        </div>
        {/* Footage */}
        <div style={{ position: "relative", width: "100%", height: "calc(100% - 58px)", overflow: "hidden" }}>
          <OffthreadVideo
            src={staticFile(src)}
            trimBefore={Math.round(trimStart * fps)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${kb})`,
            }}
            muted
          />
          {callouts.map((c, i) => (
            <CalloutBubble key={i} c={c} frame={frame} fps={fps} />
          ))}
        </div>
      </div>

      {/* Subtitle */}
      <div
        style={{
          position: "absolute",
          bottom: 64,
          left: 130,
          right: 130,
          textAlign: "center",
          opacity: subIn,
          transform: `translateY(${(1 - subIn) * 26}px)`,
        }}
      >
        <span
          style={{
            fontSize: 52,
            fontWeight: 700,
            lineHeight: 1.25,
            color: C.text,
            background: "rgba(11,15,23,0.82)",
            border: `1px solid ${C.border}`,
            borderRadius: 18,
            padding: "16px 42px",
            display: "inline-block",
            boxShadow: "0 10px 40px rgba(0,0,0,0.45)",
          }}
        >
          {subtitle}
        </span>
      </div>
    </AbsoluteFill>
  );
};
