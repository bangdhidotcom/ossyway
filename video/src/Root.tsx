import { Composition } from "remotion";
import { OssywayDemo, TOTAL_FRAMES } from "./OssywayDemo";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="OssywayDemo"
      component={OssywayDemo}
      durationInFrames={TOTAL_FRAMES}
      fps={30}
      width={1920}
      height={1080}
    />
  );
};
