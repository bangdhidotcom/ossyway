import { AbsoluteFill, Audio, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, MONO, pageBackground } from "../theme";
import { GlowSweep, OssywayLogo } from "../OssywayLogo";

/** Penutup: CTA web+APK, disclaimer resmi, kredit lisensi audio. */
export const Outro: React.FC<{ voDur: number }> = ({ voDur }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const s = (from: number, dur = 22) =>
    spring({ frame: frame - from, fps, config: { damping: 200 }, durationInFrames: dur });

  const logoP = s(0, 24);
  const titleP = s(12, 24);
  const webP = s(28, 22);
  const apkP = s(42, 22);
  const footP = s(64, 22);

  const cards: { kicker: string; main: string; sub: string; accent: string; p: number }[] = [
    {
      kicker: "LANGSUNG DI BROWSER",
      main: "ossyway.pages.dev",
      sub: "Tanpa install · selalu versi terbaru",
      accent: C.sky,
      p: webP,
    },
    {
      kicker: "APK ANDROID · 5,07 MB",
      main: "Unduh dari tombol di situs",
      sub: "Sekali unduh — panduan tetap jalan walau sinyal hilang",
      accent: C.yellow,
      p: apkP,
    },
  ];

  return (
    <AbsoluteFill style={{ ...pageBackground, fontFamily: FONT, color: C.text }}>
      <GlowSweep />
      <Audio src={staticFile("audio/act3-1.mp3")} />
      <Sequence from={Math.round(voDur * fps) - 6} durationInFrames={durationInFrames}>
        <Audio src={staticFile("audio/act3-2.mp3")} />
      </Sequence>

      <div
        style={{
          position: "absolute",
          top: 84,
          left: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 30,
        }}
      >
        <div style={{ opacity: logoP, transform: `scale(${0.85 + 0.15 * logoP})` }}>
          <OssywayLogo size={140} draw={false} />
        </div>
        <div
          style={{
            fontSize: 92,
            fontWeight: 800,
            letterSpacing: 5,
            opacity: titleP,
            transform: `translateY(${(1 - titleP) * 34}px)`,
          }}
        >
          Siap Sebelum Erupsi.
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          top: 440,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          gap: 52,
        }}
      >
        {cards.map((c) => (
          <div
            key={c.kicker}
            style={{
              width: 740,
              borderRadius: 24,
              border: `2px solid ${c.accent}`,
              background: "rgba(19,26,38,0.92)",
              padding: "40px 52px",
              opacity: c.p,
              transform: `translateY(${(1 - c.p) * 46}px)`,
              boxShadow: "0 24px 70px rgba(0,0,0,0.55)",
            }}
          >
            <div style={{ fontFamily: MONO, fontSize: 28, color: c.accent, letterSpacing: 2 }}>{c.kicker}</div>
            <div style={{ fontSize: 48, fontWeight: 800, marginTop: 16 }}>{c.main}</div>
            <div style={{ fontSize: 32, color: C.muted, marginTop: 12, lineHeight: 1.35 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      <div
        style={{
          position: "absolute",
          bottom: 96,
          left: 0,
          right: 0,
          textAlign: "center",
          opacity: footP,
          transform: `translateY(${(1 - footP) * 22}px)`,
        }}
      >
        <div
          style={{
            display: "inline-block",
            fontSize: 38,
            fontWeight: 700,
            color: C.base,
            background: C.yellow,
            borderRadius: 14,
            padding: "13px 38px",
          }}
        >
          Bukan kanal peringatan resmi PVMBG — ikuti petugas setempat.
        </div>
        <div style={{ fontFamily: MONO, fontSize: 24, color: C.muted, marginTop: 22, lineHeight: 1.6 }}>
          Sumber: MAGMA Indonesia, PVMBG · Open-Meteo · NASA FIRMS · © OpenStreetMap contributors
          <br />
          Musik: “Epic Drone Shots 001” — Sascha Ende (CC BY 4.0) · “Horizon Flare” — Alexander
          Nakarada (CC BY 4.0) · SFX: Freesound (CC0)
        </div>
      </div>
    </AbsoluteFill>
  );
};
