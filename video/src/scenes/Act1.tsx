import { AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, MONO, pageBackground } from "../theme";

/**
 * ACT 1 — Pembukaan cerita (animasi vektor murni):
 *  A1 fajar di lereng → A2 kawah mengepul + alarm → A3 warga panik →
 *  A4 buka HP → OSSYWAY → transisi ke demo.
 * Durasi tiap sub-scene = klip VO + jeda (diisi dari VO_ACT1).
 */

export type Act1Timing = Record<string, number>; // detik mulai VO per klip

const V = {
  a1: staticFile("audio/act1-1.mp3"),
  a2: staticFile("audio/act1-2.mp3"),
  a3: staticFile("audio/act1-3.mp3"),
  a4: staticFile("audio/act1-4.mp3"),
};

// ---------- Latar fajar ----------
const DawnSky: React.FC<{ progress: number }> = ({ progress }) => {
  const sunY = interpolate(progress, [0, 1], [118, 62]);
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(180deg, #1A1440 0%, #3B1E5E 38%, #7A2E5C 66%, #C2453B 88%, #E8703A 100%)`,
      }}
    >
      {/* matahari terbit */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: `${sunY}%`,
          width: 170,
          height: 170,
          marginLeft: -85,
          borderRadius: "50%",
          background: "radial-gradient(circle, #FFE8A3 0%, #FFB347 45%, rgba(255,179,71,0) 70%)",
          boxShadow: "0 0 140px 60px rgba(255,179,71,0.35)",
        }}
      />
      {/* bintang samar */}
      {[
        [12, 14],
        [28, 8],
        [70, 12],
        [86, 20],
        [55, 6],
        [40, 16],
      ].map(([x, y], i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: `${x}%`,
            top: `${y}%`,
            width: 4,
            height: 4,
            borderRadius: 2,
            background: "#fff",
            opacity: interpolate(progress, [0, 0.5], [0.7, 0], { extrapolateRight: "clamp" }),
          }}
        />
      ))}
    </AbsoluteFill>
  );
};

// ---------- Siluet gunung berlapis (parallax) ----------
const Mountains: React.FC<{ shift: number; smoke: number; alarm: number }> = ({
  shift,
  smoke,
  alarm,
}) => (
  <AbsoluteFill style={{ transform: `translateX(${shift}px)` }}>
    {/* gunung belakang */}
    <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <path d="M0 1080 L0 700 L420 430 L760 640 L1050 380 L1400 660 L1920 520 L1920 1080 Z" fill="#241735" />
      <path d="M0 1080 L0 860 L500 640 L980 830 L1350 620 L1920 780 L1920 1080 Z" fill="#150E22" />
    </svg>
    {/* puncak aktif (kanan-tengah) + kawah */}
    <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <path d="M760 1080 L1140 300 L1520 1080 Z" fill="#0E0A18" />
      {/* glow kawah saat alarm */}
      <ellipse
        cx="1140"
        cy="310"
        rx={60 + alarm * 26}
        ry={16 + alarm * 8}
        fill="#EF4444"
        opacity={0.25 + alarm * 0.65}
      />
      <path d="M1096 302 L1140 288 L1184 302" stroke="#F87171" strokeWidth="6" fill="none" opacity={0.4 + alarm * 0.6} />
    </svg>
    {/* asap kawah (blob naik) */}
    <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      {[0, 1, 2, 3].map((i) => {
        const t = (smoke + i * 0.25) % 1;
        const y = 290 - t * 330;
        const r = 34 + t * 95;
        return (
          <circle
            key={i}
            cx={1140 + Math.sin((smoke + i) * 4) * (26 + t * 70)}
            cy={y}
            r={r}
            fill="#8892A8"
            opacity={(1 - t) * 0.42 * (0.5 + smoke)}
          />
        );
      })}
    </svg>
  </AbsoluteFill>
);

// ---------- Orang siluet berlari ----------
const Runner: React.FC<{
  x: number;
  y: number;
  scale: number;
  phase: number;
  color?: string;
  flip?: boolean;
}> = ({ x, y, scale, phase, color = "#07040F", flip }) => {
  const legA = Math.sin(phase) * 38;
  const legB = Math.sin(phase + Math.PI) * 38;
  const armA = Math.sin(phase + Math.PI) * 32;
  const armB = Math.sin(phase) * 32;
  const bob = Math.abs(Math.sin(phase)) * 6;
  return (
    <g transform={`translate(${x} ${y - bob}) scale(${flip ? -scale : scale} ${scale})`}>
      <circle cx="0" cy="-96" r="17" fill={color} />
      <path d={`M0 -78 L0 -34`} stroke={color} strokeWidth="17" strokeLinecap="round" />
      {/* lengan */}
      <path d={`M0 -66 L${armA * 0.55} -40`} stroke={color} strokeWidth="12" strokeLinecap="round" />
      <path d={`M0 -66 L${armB * 0.55} -42`} stroke={color} strokeWidth="12" strokeLinecap="round" />
      {/* kaki */}
      <path d={`M0 -34 L${legA * 0.6} 0 L${legA} 34`} stroke={color} strokeWidth="14" strokeLinecap="round" fill="none" />
      <path d={`M0 -34 L${legB * 0.6} 0 L${legB} 34`} stroke={color} strokeWidth="14" strokeLinecap="round" fill="none" />
    </g>
  );
};

// ---------- Sub-scene A1: fajar ----------
const A1Dawn: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [0, dur], [0, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <DawnSky progress={p} />
      <Mountains shift={interpolate(p, [0, 1], [18, -18])} smoke={p * 0.5} alarm={0} />
      {/* teks pembuka */}
      <div
        style={{
          position: "absolute",
          top: 120,
          left: 0,
          right: 0,
          textAlign: "center",
          fontFamily: MONO,
          fontSize: 34,
          letterSpacing: 8,
          color: "rgba(255,255,255,0.85)",
          opacity: interpolate(frame, [10, 40], [0, 1], { extrapolateRight: "clamp" }),
        }}
      >
        LERENG GUNUNG API — INDONESIA
      </div>
    </AbsoluteFill>
  );
};

// ---------- Sub-scene A2: kawah alarm ----------
const A2Alarm: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [0, dur], [0, 1], { extrapolateRight: "clamp" });
  const zoom = interpolate(p, [0, 1], [1, 1.55]);
  const shake = p > 0.35 ? Math.sin(frame * 1.7) * 5 * Math.min(1, (p - 0.35) * 4) : 0;
  const blink = Math.floor(frame / 8) % 2 === 0;
  return (
    <AbsoluteFill style={{ transform: `translate(${shake}px, ${-shake}px)` }}>
      <DawnSky progress={1} />
      <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: "59% 30%" }}>
        <Mountains shift={-18} smoke={0.6 + p * 0.9} alarm={Math.min(1, p * 1.6)} />
      </AbsoluteFill>
      {/* bar alarm */}
      <div
        style={{
          position: "absolute",
          top: 110,
          left: "50%",
          transform: "translateX(-50%)",
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 56,
          color: "#fff",
          background: blink ? "#EF4444" : "#7F1D1D",
          border: "4px solid #FCA5A5",
          borderRadius: 18,
          padding: "16px 46px",
          letterSpacing: 4,
          opacity: interpolate(p, [0.25, 0.45], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          boxShadow: "0 18px 60px rgba(239,68,68,0.45)",
        }}
      >
        ⚠ AKTIVITAS MENINGKAT
      </div>
    </AbsoluteFill>
  );
};

// ---------- Sub-scene A3: warga panik ----------
const A3Panic: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [0, dur], [0, 1], { extrapolateRight: "clamp" });
  const bgFade = interpolate(p, [0, 0.25], [0, 1], { extrapolateRight: "clamp" });
  // karakter berlari kanan → kiri, lalu berhenti di akhir
  const stopAt = 0.72;
  const runP = interpolate(p, [0, stopAt], [0, 1], { extrapolateRight: "clamp" });
  const x1 = interpolate(runP, [0, 1], [1560, 640]);
  const x2 = interpolate(runP, [0, 1], [1780, 880]);
  const x3 = interpolate(runP, [0, 1], [1980, 1120]);
  const phaseSpeed = p < stopAt ? 0.42 : 0;
  const stopped = p > stopAt + 0.06;
  return (
    <AbsoluteFill style={{ opacity: bgFade }}>
      {/* latar kota lereng senja */}
      <AbsoluteFill
        style={{
          background: "linear-gradient(180deg, #2A1B4D 0%, #6B2E52 60%, #B84A3C 100%)",
        }}
      />
      <svg viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <path d="M0 1080 L0 760 L380 520 L700 700 L1000 460 L1380 690 L1920 560 L1920 1080 Z" fill="#1B1130" />
        <path d="M760 1080 L1140 330 L1520 1080 Z" fill="#120C22" />
        <ellipse cx="1140" cy="340" rx="70" ry="18" fill="#EF4444" opacity="0.75" />
        {/* tanah */}
        <rect x="0" y="940" width="1920" height="140" fill="#0A0714" />
        {/* 3 pelari */}
        <Runner x={x1} y={935} scale={1.05} phase={frame * phaseSpeed} />
        <Runner x={x2} y={945} scale={0.9} phase={frame * phaseSpeed + 1.4} flip />
        <Runner x={x3} y={930} scale={1.15} phase={frame * phaseSpeed + 2.6} />
        {/* berhenti: karakter utama berdiri + tanda seru */}
        {stopped && (
          <>
            <circle cx={x1} cy={935 - 96 * 1.05 - 34} r="26" fill="none" stroke="#FACC15" strokeWidth="7" opacity={interpolate(p, [stopAt + 0.06, stopAt + 0.2], [0, 1], { extrapolateRight: "clamp" })} />
            <text x={x1} y={935 - 96 * 1.05 - 62} fill="#FACC15" fontSize="52" fontWeight="800" textAnchor="middle" opacity={interpolate(p, [stopAt + 0.06, stopAt + 0.2], [0, 1], { extrapolateRight: "clamp" })}>!</text>
          </>
        )}
      </svg>
      <div
        style={{
          position: "absolute",
          top: 110,
          left: 0,
          right: 0,
          textAlign: "center",
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 64,
          color: "#fff",
          textShadow: "0 6px 40px rgba(0,0,0,0.6)",
          opacity: interpolate(p, [0.1, 0.3], [0, 1], { extrapolateRight: "clamp" }),
        }}
      >
        PANIK ADALAH MUSUH TERBESAR
      </div>
    </AbsoluteFill>
  );
};

// ---------- Sub-scene A4: buka HP → OSSYWAY ----------
const A4Phone: React.FC<{ dur: number }> = ({ dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = interpolate(frame, [0, dur], [0, 1], { extrapolateRight: "clamp" });
  const phoneIn = spring({ frame: frame - 6, fps, config: { damping: 15, stiffness: 110 } });
  const screenOn = interpolate(p, [0.3, 0.5], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const logoP = spring({ frame: frame - Math.round(dur * 0.5), fps, config: { damping: 200 }, durationInFrames: 20 });
  const zoom = interpolate(p, [0.72, 1], [1, 3.4], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: "radial-gradient(900px 700px at 50% 45%, #1E2A4A 0%, #0B0F17 70%)" }}>
      <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: "50% 47%" }}>
        {/* HP */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "47%",
            width: 340,
            height: 680,
            marginLeft: -170,
            marginTop: -340,
            transform: `translateY(${(1 - phoneIn) * 400}px) rotate(${(1 - phoneIn) * -14}deg)`,
            borderRadius: 44,
            border: "10px solid #05070D",
            background: "#05070D",
            boxShadow: "0 40px 120px rgba(0,0,0,0.7), 0 0 90px rgba(37,99,235,0.35)",
            opacity: phoneIn,
          }}
        >
          {/* layar */}
          <div
            style={{
              position: "absolute",
              inset: 8,
              borderRadius: 32,
              background: `linear-gradient(160deg, #0B0F17 0%, #101A30 100%)`,
              opacity: 0.25 + screenOn * 0.75,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 26,
              overflow: "hidden",
            }}
          >
            {/* logo mini OSSYWAY */}
            <svg viewBox="0 0 96 96" width={120} height={120} style={{ opacity: logoP, transform: `scale(${0.7 + logoP * 0.3})` }}>
              <rect x="0" y="0" width="96" height="96" rx="14" fill={C.surface} />
              <polygon points="48,8 82.6,28 82.6,68 48,88 13.4,68 13.4,28" stroke={C.blue} strokeWidth="3" fill="none" strokeLinejoin="round" />
              <circle cx="30" cy="62" r="5" fill={C.sky} />
              <path d="M30 62 L44 50 L56 40 L66 26" stroke={C.sky} strokeWidth="2" fill="none" strokeLinecap="round" />
              <circle cx="66" cy="26" r="6" fill={C.yellow} />
            </svg>
            <div
              style={{
                fontFamily: FONT,
                fontWeight: 800,
                fontSize: 40,
                letterSpacing: 8,
                color: C.text,
                opacity: logoP,
              }}
            >
              OSSYWAY
            </div>
            <div
              style={{
                fontFamily: MONO,
                fontSize: 17,
                color: C.sky,
                opacity: logoP,
                textAlign: "center",
                lineHeight: 1.5,
                padding: "0 24px",
              }}
            >
              PETA KORIDOR &amp; JALUR
              <br />
              EVAKUASI BAHAYA VULKANIK
            </div>
          </div>
        </div>
      </AbsoluteFill>
      {/* kilat layar menyala */}
      <AbsoluteFill
        style={{
          background: "#38BDF8",
          opacity: interpolate(screenOn, [0, 0.12, 1], [0, 0.28, 0], { extrapolateRight: "clamp" }),
          pointerEvents: "none",
        }}
      />
    </AbsoluteFill>
  );
};

// ---------- Aktor Act1 ----------
export const Act1: React.FC<{ timings: Act1Timing }> = ({ timings }) => {
  const fps = 30;
  const seg = (key: string, next: string | null) => {
    const start = Math.round(timings[key] * fps);
    const end = next ? Math.round(timings[next] * fps) : Math.round((timings[key] + 9) * fps);
    return { start, dur: Math.max(30, end - start) };
  };
  const s1 = seg("act1-1", "act1-2");
  const s2 = seg("act1-2", "act1-3");
  const s3 = seg("act1-3", "act1-4");
  const s4 = seg("act1-4", null);

  return (
    <AbsoluteFill style={{ ...pageBackground, fontFamily: FONT }}>
      {/* musik tegang di Act1 */}
      <Audio src={staticFile("audio/epic-drone-shots-001-by-sascha-ende-edef53.mp3")} volume={0.22} />
      <Sequence from={s1.start} durationInFrames={s1.dur}>
        <A1Dawn dur={s1.dur} />
        <Audio src={V.a1} />
      </Sequence>
      <Sequence from={s2.start} durationInFrames={s2.dur}>
        <A2Alarm dur={s2.dur} />
        <Audio src={V.a2} />
        <Audio src={staticFile("audio/cinematic-deep-bass-rumble-d61225.mp3")} volume={0.5} />
      </Sequence>
      <Sequence from={s3.start} durationInFrames={s3.dur}>
        <A3Panic dur={s3.dur} />
        <Audio src={V.a3} />
      </Sequence>
      <Sequence from={s4.start} durationInFrames={s4.dur}>
        <A4Phone dur={s4.dur} />
        <Audio src={V.a4} />
        <Audio
          src={staticFile("audio/deep-whoosh-1-eab8a6.mp3")}
          volume={0.7}
          // whoosh saat zoom ke layar HP (transisi ke demo)
          trimBefore={Math.round(s4.dur * 0.62)}
        />
      </Sequence>
    </AbsoluteFill>
  );
};
