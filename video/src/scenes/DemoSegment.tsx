import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { C, FONT, MONO, pageBackground } from "../theme";

/**
 * Scene demo before/after (pengganti rekaman layar):
 *  1. gambar SEBELUM + pill abu-abu
 *  2. kursor bergerak → klik (ripple + SFX click)
 *  3. crossfade ke gambar SESUDAH + pill hijau + callout kuning
 *  4. VO berjalan sepanjang segmen.
 */
export type DemoSegmentProps = {
  index: string;
  title: string;
  beforeSrc: string;
  afterSrc: string;
  /** Teks subtitle = terjemahan visual VO. */
  subtitle: string;
  /** Klip VO (detik mulai = 0). */
  voSrc: string;
  /** Durasi klip VO (detik). */
  voDur: number;
  /** Posisi kursor dalam frame (persen): mulai → titik klik. */
  cursor: { fromX: number; fromY: number; toX: number; toY: number };
  /** Detik klik (relatif segmen). */
  clickAt: number;
  callout?: { at: number; text: string; x: number; y: number };
};

const Cursor: React.FC<{ x: number; y: number; press: number }> = ({ x, y, press }) => (
  <div
    style={{
      position: "absolute",
      left: `${x}%`,
      top: `${y}%`,
      transform: `translate(-4px, -4px) scale(${1 - press * 0.18})`,
      zIndex: 8,
      filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.6))",
    }}
  >
    <svg width="46" height="52" viewBox="0 0 46 52">
      <path
        d="M4 4 L4 40 L15 31 L23 47 L32 43 L24 27 L39 26 Z"
        fill="#fff"
        stroke="#0B0F17"
        strokeWidth="3"
        strokeLinejoin="round"
      />
    </svg>
  </div>
);

export const DemoSegment: React.FC<DemoSegmentProps> = ({
  index,
  title,
  beforeSrc,
  afterSrc,
  subtitle,
  voSrc,
  voDur,
  cursor,
  clickAt,
  callout,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const clickF = Math.round(clickAt * fps);

  // Fase
  const moving = interpolate(frame, [Math.round((clickAt - 1.3) * fps), clickF], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cx = interpolate(moving, [0, 1], [cursor.fromX, cursor.toX]);
  const cy = interpolate(moving, [0, 1], [cursor.fromY, cursor.toY]);
  const press = frame >= clickF && frame < clickF + 6 ? 1 : 0;
  const cross = interpolate(frame, [clickF + 4, clickF + 16], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const headP = spring({ frame, fps, config: { damping: 200 }, durationInFrames: 20 });
  const subP = interpolate(frame, [6, 24], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  // Ken Burns pelan pada gambar aktif
  const kb = interpolate(frame, [0, durationInFrames], [1.0, 1.04], { extrapolateRight: "clamp" });

  // Callout (muncul sesudah klik)
  const callP =
    callout && frame >= Math.round((clickAt + 1.4) * fps)
      ? spring({
          frame: frame - Math.round((clickAt + 1.4) * fps),
          fps,
          config: { damping: 15, stiffness: 140 },
        })
      : 0;

  return (
    <AbsoluteFill style={{ ...pageBackground, fontFamily: FONT, color: C.text }}>
      <Audio src={staticFile(voSrc)} />
      {/* SFX klik — tepat di frame klik */}
      <Sequence from={clickF} durationInFrames={24}>
        <Audio src={staticFile("audio/select-granted-01-d1f545.mp3")} volume={0.9} />
      </Sequence>

      {/* Header segmen */}
      <div
        style={{
          position: "absolute",
          top: 52,
          left: 90,
          right: 90,
          display: "flex",
          alignItems: "baseline",
          gap: 28,
          opacity: headP,
          transform: `translateY(${(1 - headP) * -26}px)`,
        }}
      >
        <span style={{ fontFamily: MONO, fontSize: 52, color: C.yellow, fontWeight: 700 }}>{index}</span>
        <span style={{ fontSize: 70, fontWeight: 800 }}>{title}</span>
        <span
          style={{
            flex: 1,
            height: 5,
            background: `linear-gradient(90deg, ${C.blue}, transparent)`,
            transform: `scaleX(${headP})`,
            transformOrigin: "left",
          }}
        />
      </div>

      {/* Bingkai browser */}
      <div
        style={{
          position: "absolute",
          top: 168,
          left: 90,
          right: 90,
          height: 700,
          borderRadius: 22,
          border: `2px solid ${C.border}`,
          background: C.surface,
          boxShadow: "0 30px 90px rgba(0,0,0,0.6)",
          overflow: "hidden",
          opacity: headP,
          transform: `translateY(${(1 - headP) * 36}px)`,
        }}
      >
        {/* Bar browser */}
        <div
          style={{
            height: 56,
            display: "flex",
            alignItems: "center",
            gap: 16,
            padding: "0 24px",
            background: "#0E1420",
            borderBottom: `1px solid ${C.border}`,
          }}
        >
          {["#EF4444", "#FACC15", "#22C55E"].map((col) => (
            <div key={col} style={{ width: 17, height: 17, borderRadius: 9, background: col }} />
          ))}
          <div
            style={{
              flex: 1,
              maxWidth: 720,
              margin: "0 auto",
              background: C.base,
              border: `1px solid ${C.border}`,
              borderRadius: 999,
              padding: "7px 24px",
              fontFamily: MONO,
              fontSize: 24,
              color: C.muted,
              textAlign: "center",
            }}
          >
            🔒 ossyway.pages.dev
          </div>
        </div>

        {/* Area gambar */}
        <div style={{ position: "relative", width: "100%", height: "calc(100% - 56px)", overflow: "hidden", background: "#000" }}>
          <Img
            src={staticFile(beforeSrc)}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${kb})`,
              filter: cross > 0 ? `grayscale(${cross * 1}) brightness(${1 - cross * 0.35})` : "none",
              opacity: 1 - cross,
            }}
          />
          <Img
            src={staticFile(afterSrc)}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${kb})`,
              opacity: cross,
            }}
          />
          {/* Kilat singkat saat klik */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "#fff",
              opacity: interpolate(frame, [clickF + 2, clickF + 6, clickF + 14], [0, 0.35, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
              pointerEvents: "none",
            }}
          />

          {/* Pill status SEBELUM / SESUDAH */}
          <div
            style={{
              position: "absolute",
              top: 22,
              left: 24,
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: 30,
              letterSpacing: 3,
              padding: "10px 26px",
              borderRadius: 999,
              background: cross < 0.5 ? "rgba(148,163,184,0.92)" : "rgba(34,197,94,0.92)",
              color: "#0B0F17",
              opacity: headP,
              transform: `translateY(${(1 - headP) * -20}px)`,
            }}
          >
            {cross < 0.5 ? "SEBELUM" : "SESUDAH ✓"}
          </div>

          {/* Ripple klik */}
          {frame >= clickF && frame < clickF + 22 && (
            <div
              style={{
                position: "absolute",
                left: `${cursor.toX}%`,
                top: `${cursor.toY}%`,
                width: 30,
                height: 30,
                marginLeft: -15,
                marginTop: -15,
                borderRadius: "50%",
                border: "5px solid #FACC15",
                transform: `scale(${interpolate(frame, [clickF, clickF + 22], [0.4, 5])})`,
                opacity: interpolate(frame, [clickF, clickF + 22], [0.95, 0]),
              }}
            />
          )}

          {/* Kursor */}
          <Cursor x={cx} y={cy} press={press} />

          {/* Callout */}
          {callout && callP > 0 && (
            <div
              style={{
                position: "absolute",
                left: `${callout.x}%`,
                top: `${callout.y}%`,
                transform: `translate(-50%,-50%) scale(${0.6 + 0.4 * callP})`,
                opacity: Math.min(1, callP * 1.6),
                zIndex: 9,
              }}
            >
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 34,
                  color: C.text,
                  background: "rgba(11,15,23,0.92)",
                  border: `3px solid ${C.yellow}`,
                  borderRadius: 15,
                  padding: "12px 24px",
                  whiteSpace: "nowrap",
                  boxShadow: "0 12px 40px rgba(0,0,0,0.55)",
                }}
              >
                {callout.text}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Subtitle VO */}
      <div
        style={{
          position: "absolute",
          bottom: 58,
          left: 130,
          right: 130,
          textAlign: "center",
          opacity: subP,
          transform: `translateY(${(1 - subP) * 24}px)`,
        }}
      >
        <span
          style={{
            fontSize: 46,
            fontWeight: 700,
            lineHeight: 1.3,
            background: "rgba(11,15,23,0.85)",
            border: `1px solid ${C.border}`,
            borderRadius: 16,
            padding: "16px 40px",
            display: "inline-block",
          }}
        >
          {subtitle}
        </span>
      </div>

      {/* Progress tipis */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          height: 6,
          width: `${(frame / durationInFrames) * 100}%`,
          background: `linear-gradient(90deg, ${C.blue}, ${C.sky})`,
        }}
      />
    </AbsoluteFill>
  );
};
