import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { slide } from "@remotion/transitions/slide";
import { fade } from "@remotion/transitions/fade";
import { Intro } from "./scenes/Intro";
import { ScreenScene, type Callout } from "./scenes/ScreenScene";
import { Outro } from "./scenes/Outro";

export type SceneSpec = {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  /** Detik mulai potongan footage (bukan awal file). */
  trimStart: number;
  /** Detik akhir potongan. */
  trimEnd: number;
  callouts?: Callout[];
};

/**
 * Timeline utama — durasi tiap scene = trimEnd − trimStart (diisi dari
 * metadata footage .footage/*.webm). Transisi overlap18 frame.
 */
export const SCENES: SceneSpec[] = [
  {
    id: "a-peta",
    index: "01",
    title: "Peta Koridor",
    subtitle: "Status MAGMA live, zona KRB, koridor lahar — semua di satu peta.",
    trimStart: 16,
    trimEnd: 42,
    callouts: [
      { at: 4, text: "Banner MAGMA LIVE", x: 50, y: 14, arrow: "br" },
      { at: 16, text: "Legenda lapisan bahaya", x: 74, y: 78, arrow: "tl" },
    ],
  },
  {
    id: "b-rute",
    index: "02",
    title: "Rute Aman",
    subtitle: "Pilih titik kumpul — rute terbaik + ETA langsung terhitung.",
    trimStart: 20,
    trimEnd: 40.5,
    callouts: [{ at: 5, text: "ETA & jarak rute nyata", x: 32, y: 34, arrow: "br" }],
  },
  {
    id: "c-ai",
    index: "03",
    title: "Asisten Keputusan",
    subtitle: "Tanya bahasa manusia → kartu 4 poin anti-halusinasi + tombol lihat di peta.",
    trimStart: 58,
    trimEnd: 100,
    callouts: [
      { at: 8, text: "Kartu 4 poin terverifikasi", x: 30, y: 55, arrow: "tr" },
      { at: 26, text: "Zoom ke rute pilihan", x: 66, y: 40, arrow: "bl" },
    ],
  },
  {
    id: "d-shelters",
    index: "04",
    title: "Titik Aman",
    subtitle: "Zoom pas ke tujuan — satu ketuk untuk kembali ke rute pilihan.",
    trimStart: 14,
    trimEnd: 29.3,
    callouts: [{ at: 5, text: "Fokus garis ke tujuan", x: 50, y: 40, arrow: "bl" }],
  },
  {
    id: "e-data",
    index: "05",
    title: "Transparansi Data",
    subtitle: "Status jujur per sumber — tanpa angka fiktif.",
    trimStart: 9,
    trimEnd: 20.3,
    callouts: [{ at: 4, text: "Telemetri per sumber", x: 50, y: 35, arrow: "br" }],
  },
  {
    id: "f-offline",
    index: "06",
    title: "Mode Offline",
    subtitle: "Sinyal hilang? Panduan evakuasi tetap tampil.",
    trimStart: 14,
    trimEnd: 38.9,
    callouts: [{ at: 12, text: "Fallback deterministik", x: 70, y: 24, arrow: "bl" }],
  },
  {
    id: "g-multi",
    index: "07",
    title: "Multi-Gunung",
    subtitle: "4 area OSM — peta, jaringan jalan & rute ikut berganti.",
    trimStart: 49.5,
    trimEnd: 83.5,
    callouts: [
      { at: 3, text: "Pindah area — peta terbang", x: 50, y: 42, arrow: "tl" },
      { at: 16, text: "Graph jalan & titik kumpul berganti", x: 46, y: 70, arrow: "tr" },
    ],
  },
];

const TRANSITION = 18;

export const OssywayDemo: React.FC = () => {
  return (
    <TransitionSeries>
      <TransitionSeries.Sequence name="Intro" durationInFrames={140}>
        <Intro />
      </TransitionSeries.Sequence>
      <TransitionSeries.Transition
        presentation={fade()}
        timing={linearTiming({ durationInFrames: TRANSITION })}
      />
      {SCENES.flatMap((sc, i) => [
        <TransitionSeries.Sequence
          key={sc.id}
          name={`${sc.index} ${sc.title}`}
          durationInFrames={Math.round((sc.trimEnd - sc.trimStart) * 30)}
        >
          <ScreenScene
            index={sc.index}
            title={sc.title}
            src={`footage/${sc.id}.webm`}
            subtitle={sc.subtitle}
            callouts={sc.callouts}
            trimStart={sc.trimStart}
          />
        </TransitionSeries.Sequence>,
        <TransitionSeries.Transition
          key={`${sc.id}-t`}
          presentation={i % 2 === 0 ? slide({ direction: "from-right" }) : fade()}
          timing={linearTiming({ durationInFrames: TRANSITION })}
        />,
      ])}
      <TransitionSeries.Sequence name="Outro" durationInFrames={170}>
        <Outro />
      </TransitionSeries.Sequence>
    </TransitionSeries>
  );
};
