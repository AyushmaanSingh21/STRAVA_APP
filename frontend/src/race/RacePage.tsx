import { Suspense, useMemo } from "react";
import { Link } from "react-router-dom";
import { Canvas } from "@react-three/fiber";
import Scene from "./Scene";
import HUD from "./HUD";
import { useScrollProgress } from "./progress";
import { buildChapters } from "./chapters";
import { useWrapData, useWrapStats } from "@/hooks/useWrapData";
import { currentWrapYear } from "@/utils/wrapYear";

/**
 * Race Mode — run back through your year. The canvas is fixed full-screen;
 * a tall invisible scroller underneath turns scrolling into distance.
 */
const RacePage = () => {
  const { loading, profile, activities } = useWrapData();
  const stats = useWrapStats(activities, profile);
  const year = currentWrapYear();
  const chapters = useMemo(() => (stats ? buildChapters(stats, year) : []), [stats, year]);
  useScrollProgress(!loading && !!stats);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07060D]">
        <p className="font-mono text-xs uppercase tracking-[0.4em] text-white/50">/ marking the course…</p>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#07060D] px-6 text-center text-white">
        <p className="font-grotesk text-4xl uppercase">No {year} runs to race</p>
        <p className="font-mono text-sm text-white/55">Log a run on Strava and the course builds itself.</p>
        <Link to="/dashboard" className="mt-2 rounded-full bg-[#FFB84D] px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-black">
          Back to dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="relative bg-[#07060D] text-white">
      <div className="fixed inset-0">
        <Canvas
          dpr={[1, 1.75]}
          camera={{ fov: 62, near: 0.1, far: 600, position: [0, 1.65, 0] }}
          gl={{ antialias: true, powerPreference: "high-performance" }}
        >
          <Suspense fallback={null}>
            <Scene chapters={chapters} />
          </Suspense>
        </Canvas>
      </div>

      <HUD
        chapters={chapters}
        totalKm={stats.totalKm}
        totalMinutes={stats.totalMinutes}
        name={profile?.firstname ? String(profile.firstname).toUpperCase() : "ATHLETE"}
      />

      {/* Scroll runway: its height is the length of the race. */}
      <div aria-hidden style={{ height: "1400vh" }} />
    </div>
  );
};

export default RacePage;
