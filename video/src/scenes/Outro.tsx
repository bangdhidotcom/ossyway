import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, MONO, pageBackground } from "../theme";
import { GlowSweep, OssywayLogo } from "../OssywayLogo";

/** Penutup: unduhan web + APK, URL, disclaimer resmi, atribusi. */
export const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = (from: number, dur = 22) =>
    spring({ frame: frame - from, fps, config: { damping: 200 }, durationInFrames: dur });

  const logoP = s(0, 24);
  const titleP = s(14, 24);
  const webP = s(30, 22);
  const apkP = s(44, 22);
  const footP = s(66, 22);

  const cards: {
    kicker: string;
    main: string;
    sub: string;
    accent: string;
    p: number;
  }[] = [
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
      <div
        style={{
          position: "absolute",
          top: 96,
          left: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 34,
        }}
      >
        <div style={{ opacity: logoP, transform: `scale(${0.85 + 0.15 * logoP})` }}>
          <OssywayLogo size={150} draw={false} />
        </div>
        <div
          style={{
            fontSize: 96,
            fontWeight: 800,
            letterSpacing: 6,
            opacity: titleP,
            transform: `translateY(${(1 - titleP) * 36}px)`,
          }}
        >
          Siap Sebelum Erupsi.
        </div>
      </div>

      {/* Dua kartu unduh */}
      <div
        style={{
          position: "absolute",
          top: 470,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          gap: 56,
        }}
      >
        {cards.map((c) => (
          <div
            key={c.kicker}
            style={{
              width: 760,
              borderRadius: 24,
              border: `2px solid ${c.accent}`,
              background: "rgba(19,26,38,0.92)",
              padding: "44px 54px",
              opacity: c.p,
              transform: `translateY(${(1 - c.p) * 50}px)`,
              boxShadow: `0 24px 70px rgba(0,0,0,0.55)`,
            }}
          >
            <div style={{ fontFamily: MONO, fontSize: 30, color: c.accent, letterSpacing: 2 }}>
              {c.kicker}
            </div>
            <div style={{ fontSize: 52, fontWeight: 800, marginTop: 18 }}>{c.main}</div>
            <div style={{ fontSize: 34, color: C.muted, marginTop: 14, lineHeight: 1.35 }}>
              {c.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Disclaimer + atribusi */}
      <div
        style={{
          position: "absolute",
          bottom: 70,
          left: 0,
          right: 0,
          textAlign: "center",
          opacity: footP,
          transform: `translateY(${(1 - footP) * 24}px)`,
        }}
      >
        <div
          style={{
            display: "inline-block",
            fontSize: 40,
            fontWeight: 700,
            color: C.base,
            background: C.yellow,
            borderRadius: 14,
            padding: "14px 40px",
          }}
        >
          Bukan kanal peringatan resmi PVMBG — ikuti petugas setempat.
        </div>
        <div style={{ fontFamily: MONO, fontSize: 26, color: C.muted, marginTop: 26 }}>
          Sumber: MAGMA Indonesia, PVMBG · Curah hujan Open-Meteo · FIRMS NASA · © OpenStreetMap
          contributors
        </div>
      </div>
    </AbsoluteFill>
  );
};
