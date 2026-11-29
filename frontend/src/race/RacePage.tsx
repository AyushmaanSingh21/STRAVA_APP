import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import Scene from "./Scene";
import { useScrollProgress } from "./progress";

/**
 * Race Mode — run back through your year. The canvas is fixed full-screen;
 * a tall invisible scroller underneath turns scrolling into distance.
 */
const RacePage = () => {
  useScrollProgress(true);

  return (
    <div className="relative bg-[#07060D] text-white">
      <div className="fixed inset-0">
        <Canvas
          dpr={[1, 1.75]}
          camera={{ fov: 62, near: 0.1, far: 600, position: [0, 1.65, 0] }}
          gl={{ antialias: true, powerPreference: "high-performance" }}
        >
          <Suspense fallback={null}>
            <Scene />
          </Suspense>
        </Canvas>
      </div>

      {/* Scroll runway: its height is the length of the race. */}
      <div aria-hidden style={{ height: "1400vh" }} />
    </div>
  );
};

export default RacePage;
