import { Composition } from "remotion";
import { OssywayDemo, SCENES } from "./OssywayDemo";

/** Durasi total = intro + Σ(scene) + outro − overlap transisi. */
const TRANSITION = 18;
const INTRO = 140;
const OUTRO = 170;
const scenesTotal = SCENES.reduce((a, s) => a + Math.round((s.trimEnd - s.trimStart) * 30), 0);
const TOTAL =
  INTRO +
  OUTRO +
  scenesTotal -
  TRANSITION * (SCENES.length + 1); // transisi setelah intro + tiap scene + sebelum outro… dihitung eksplisit di bawah

/**
 * Catatan: TransitionSeries memasukkan transisi antar PASANGAN scene.
 * Ada (SCENES.length + 1) transisi: intro→A, A→B … G→outro.
 */
export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="OssywayDemo"
      component={OssywayDemo}
      durationInFrames={Math.max(TOTAL, 60)}
      fps={30}
      width={1920}
      height={1080}
    />
  );
};
