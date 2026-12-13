import { AbsoluteFill, Audio, Sequence, interpolate, staticFile } from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { Act1 } from "./scenes/Act1";
import { DemoSegment } from "./scenes/DemoSegment";
import { Outro } from "./scenes/Outro";

/**
 * Timeline v2 — SKENARIO CERITA:
 *  ACT 1  animasi pembuka (fajar → alarm → panik → buka HP) + VO
 *  ACT 2  6 segmen demo before/after + VO + SFX klik
 *  ACT 3  penutup CTA + disclaimer + kredit lisensi
 * Durasi VO (detik) diukur dari file MP3 hasil Gemini TTS (Charon Act1,
 * Puck Act2-3) — lihat VO_SCRIPT.md.
 */

// ---- Durasi klip VO (detik, terukur dari file MP3 Gemini, 13/13 klip) ----
const VO = {
  "act1-1": 5.41,
  "act1-2": 5.85,
  "act1-3": 7.61,
  "act1-4": 5.61,
  "act2-1": 6.17,
  "act2-2": 4.93,
  "act2-3": 5.65,
  "act2-4": 6.45,
  "act2-5": 6.05,
  "act2-6": 5.05,
  "act2-7": 5.85,
  "act3-1": 5.33,
  "act3-2": 6.41,
} as const;

const FPS = 30;
const JEDA = 1.2; // jeda antar kalimat VO Act1

// ---- Akt 1: awal tiap klip VO ----
const ACT1_TIMINGS: Record<string, number> = (() => {
  const keys = ["act1-1", "act1-2", "act1-3", "act1-4"] as const;
  let t = 0;
  const out: Record<string, number> = {};
  for (const k of keys) {
    out[k] = t;
    t += VO[k] + JEDA;
  }
  return out;
})();
const ACT1_END = Math.ceil((ACT1_TIMINGS["act1-4"] + VO["act1-4"] + 2.0) * FPS);

// ---- Akt 2: daftar segmen before/after ----
type Seg = {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  vo: keyof typeof VO;
  cursor: { fromX: number; fromY: number; toX: number; toY: number };
  clickAt: number;
  callout?: { text: string; x: number; y: number };
};

const SEGMENTS: Seg[] = [
  {
    id: "peta",
    index: "01",
    title: "Peta Koridor",
    subtitle: "Status MAGMA langsung, zona bahaya, dan koridor lahar — satu peta.",
    vo: "act2-1",
    cursor: { fromX: 88, fromY: 86, toX: 54, toY: 48 },
    clickAt: 2.9,
    callout: { text: "Banner MAGMA LIVE ✓", x: 50, y: 16 },
  },
  {
    id: "rute",
    index: "02",
    title: "Rute Aman",
    subtitle: "Pilih titik kumpul — rute teraman & waktu tempuh langsung terhitung.",
    vo: "act2-2",
    cursor: { fromX: 95, fromY: 88, toX: 84.5, toY: 26.8 },
    clickAt: 3.0,
    callout: { text: "Rute + jarak & waktu tempuh", x: 74, y: 40 },
  },
  {
    id: "ai",
    index: "03",
    title: "Asisten Keputusan",
    subtitle: "Tanya bahasa sehari-hari → kartu keputusan 4 poin terverifikasi.",
    vo: "act2-3",
    cursor: { fromX: 55, fromY: 92, toX: 94, toY: 86 },
    clickAt: 3.1,
    callout: { text: "Kartu 4 poin anti-halusinasi", x: 34, y: 52 },
  },
  {
    id: "shelters",
    index: "04",
    title: "Titik Aman",
    subtitle: "Enam titik kumpul riil — satu ketuk untuk menuju tujuan.",
    vo: "act2-4",
    cursor: { fromX: 86, fromY: 90, toX: 17.4, toY: 48.8 },
    clickAt: 3.0,
    callout: { text: "Zoom pas ke tujuan", x: 52, y: 44 },
  },
  {
    id: "offline",
    index: "05",
    title: "Mode Offline",
    subtitle: "Sinyal hilang? Jaringan jalan tersimpan di perangkat — panduan tetap jalan.",
    vo: "act2-5",
    cursor: { fromX: 60, fromY: 93, toX: 94, toY: 86 },
    clickAt: 3.4,
    callout: { text: "Fallback deterministik ✓", x: 70, y: 24 },
  },
  {
    id: "multi",
    index: "06",
    title: "Multi-Gunung",
    subtitle: "Empat area gunung — seluruh data mengikuti posisi terbaru Anda.",
    vo: "act2-6",
    cursor: { fromX: 94, fromY: 90, toX: 90.3, toY: 57 },
    clickAt: 3.0,
    callout: { text: "Pindah area — peta & rute ikut", x: 52, y: 44 },
  },
  {
    id: "data",
    index: "07",
    title: "Transparansi Data",
    subtitle: "Status jujur per sumber — tanpa angka fiktif.",
    vo: "act2-7",
    cursor: { fromX: 88, fromY: 90, toX: 55, toY: 55 },
    clickAt: 3.0,
    callout: { text: "Telemetri per sumber ✓", x: 54, y: 38 },
  },
];

const segDur = (s: Seg) => Math.round((VO[s.vo] + 9) * FPS);

// ---- Akt 3 ----
const ACT3_DUR = Math.round((VO["act3-1"] + VO["act3-2"] + 3.4) * FPS);

export const TOTAL_FRAMES =
  ACT1_END + SEGMENTS.reduce((a, s) => a + segDur(s), 0) + ACT3_DUR - TRANSITIONS() * (SEGMENTS.length + 1);

function TRANSITIONS() {
  return 14;
}

/** Musik Act2+3 (horizon-flare) dengan fade in/out. */
const UpliftingMusic: React.FC<{ startFrame: number; totalFrames: number }> = ({
  startFrame,
  totalFrames,
}) => {
  return (
    <Sequence from={startFrame} durationInFrames={totalFrames}>
      <Audio
        src={staticFile("audio/horizon-flare-by-alexander-nakarada-42b150.ogg")}
        volume={(f) =>
          interpolate(f, [0, 45, totalFrames - 60, totalFrames - 6], [0, 0.3, 0.3, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        }
      />
    </Sequence>
  );
};

export const OssywayDemo: React.FC = () => {
  const t = TRANSITIONS();
  return (
    <AbsoluteFill style={{ backgroundColor: "#0B0F17" }}>
      <UpliftingMusic startFrame={ACT1_END - 10} totalFrames={TOTAL_FRAMES - ACT1_END + 10} />
      <TransitionSeries>
        <TransitionSeries.Sequence name="Act1" durationInFrames={ACT1_END}>
          <Act1 timings={ACT1_TIMINGS} />
        </TransitionSeries.Sequence>
        <TransitionSeries.Transition presentation={fade()} timing={linearTiming({ durationInFrames: t })} />
        {SEGMENTS.flatMap((sc, i) => [
          <TransitionSeries.Sequence
            key={sc.id}
            name={`${sc.index} ${sc.title}`}
            durationInFrames={segDur(sc)}
          >
            <DemoSegment
              index={sc.index}
              title={sc.title}
              beforeSrc={`shots/${sc.id}-before.png`}
              afterSrc={`shots/${sc.id}-after.png`}
              subtitle={sc.subtitle}
              voSrc={`audio/${sc.vo}.mp3`}
              voDur={VO[sc.vo]}
              cursor={sc.cursor}
              clickAt={sc.clickAt}
              callout={sc.callout ? { at: 0, ...sc.callout } : undefined}
            />
          </TransitionSeries.Sequence>,
          <TransitionSeries.Transition
            key={`${sc.id}-t`}
            presentation={fade()}
            timing={linearTiming({ durationInFrames: t })}
          />,
        ])}
        <TransitionSeries.Sequence name="Outro" durationInFrames={ACT3_DUR}>
          <Outro voDur={VO["act3-1"]} />
        </TransitionSeries.Sequence>
      </TransitionSeries>
    </AbsoluteFill>
  );
};
