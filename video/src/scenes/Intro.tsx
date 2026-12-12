import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, MONO, pageBackground } from "../theme";
import { GlowSweep, OssywayLogo } from "../OssywayLogo";

/** Scene pembuka: logo menggambar diri → judul → tagline → baris data live. */
export const Intro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = (from: number, dur = 20) =>
    spring({ frame: frame - from, fps, config: { damping: 200 }, durationInFrames: dur });

  const titleP = s(28, 26);
  const tagP = s(48, 24);
  const chipP = s(66, 20);
  const lineP = interpolate(frame, [80, 110], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ ...pageBackground, fontFamily: FONT, color: C.text }}>
      <GlowSweep />
      {/* Chip data live kecil */}
      <div
        style={{
          position: "absolute",
          top: 250,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          opacity: chipP,
          transform: `translateY(${(1 - chipP) * 16}px)`,
        }}
      >
        <div
          style={{
            fontFamily: MONO,
            fontSize: 30,
            color: C.sky,
            border: `2px solid rgba(56,189,248,0.45)`,
            background: "rgba(56,189,248,0.08)",
            borderRadius: 999,
            padding: "10px 28px",
            letterSpacing: 2,
          }}
        >
          MAGMA LIVE · OSM RIIL · OFFLINE-READY
        </div>
      </div>

      {/* Logo + judul */}
      <div
        style={{
          position: "absolute",
          top: 330,
          left: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 44,
        }}
      >
        <div style={{ transform: `scale(${0.8 + 0.2 * s(0, 26)})`, opacity: s(0, 14) }}>
          <OssywayLogo size={220} />
        </div>
        <div
          style={{
            fontSize: 170,
            fontWeight: 800,
            letterSpacing: 14,
            opacity: titleP,
            transform: `translateY(${(1 - titleP) * 50}px)`,
            textShadow: "0 0 60px rgba(37,99,235,0.55)",
          }}
        >
          OSSYWAY
        </div>
      </div>

      {/* Tagline */}
      <div
        style={{
          position: "absolute",
          top: 760,
          left: 0,
          right: 0,
          textAlign: "center",
          fontSize: 54,
          fontWeight: 600,
          color: C.text,
          opacity: tagP,
          transform: `translateY(${(1 - tagP) * 30}px)`,
        }}
      >
        Peta Koridor &amp; Jalur Evakuasi Bahaya Vulkanik
      </div>

      {/* Garis + disclaimer */}
      <div style={{ position: "absolute", bottom: 90, left: 0, right: 0, textAlign: "center" }}>
        <div
          style={{
            width: 620,
            height: 4,
            margin: "0 auto 28px",
            borderRadius: 2,
            background: `linear-gradient(90deg, transparent, ${C.yellow}, transparent)`,
            transform: `scaleX(${lineP})`,
          }}
        />
        <div style={{ fontFamily: MONO, fontSize: 27, color: C.muted, opacity: lineP }}>
          Sumber: MAGMA Indonesia, PVMBG · © OpenStreetMap contributors
        </div>
      </div>
    </AbsoluteFill>
  );
};
