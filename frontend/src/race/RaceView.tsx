import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Canvas } from "@react-three/fiber";
import Scene from "./Scene";
import HUD from "./HUD";
import Intro from "./Intro";
import Finish from "./Finish";
import PitCards from "./PitCards";
import { buildTimeline } from "./timeline";
import { race, useScrollProgress } from "./progress";
import type { Chapter } from "./chapters";
import type { WrapStats } from "@/hooks/useWrapData";

/** Race Mode needs motion and WebGL2; everyone else gets the card view. */
export const canRace = () => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const gl = document.createElement("canvas").getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return !!gl;
};

type Props = {
  loading: boolean;
  failed: boolean;
  retry: () => void;
  profile: any;
  stats: WrapStats | null;
  build: (s: WrapStats) => Chapter[];
  /** "2025" / "June 2025": HUD, bib and finish panel */
  label: string;
  /** finish scoreboard text, e.g. "2025" / "JUN 2025" */
  boardTitle: string;
  /** "season" | "month" on the bib; "year" | "month" on the finish */
  bibNoun: string;
  finishNoun: string;
  skipTo: string;
  finishPrimary: { to: string; text: string };
  finishLinks?: { to: string; text: string }[];
  emptyTitle: string;
  emptyBack: { to: string; text: string };
  introExtra?: ReactNode;
};

/**
 * One race: the canvas is fixed full-screen; a tall invisible scroller
 * underneath turns scrolling into distance. Before "Start the run" the page
 * is locked at the start line.
 */
const RaceView = (p: Props) => {
  const { stats, build } = p;
  const chapters = useMemo(() => {
    const list = stats ? build(stats) : [];
    buildTimeline(list); // scroll → run / pit-stop segments
    return list;
  }, [stats, build]);
  const [started, setStarted] = useState(false);
  useScrollProgress(started && !!stats);

  // Lock scrolling at the start line until the runner hits start.
  useEffect(() => {
    if (started) return;
    window.scrollTo(0, 0);
    race.target = race.current = race.u = race.focus = race.speed = 0;
    race.stop = null;
    race.lastStop = 0;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = prev; };
  }, [started]);

  if (p.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07060D]">
        <p className="font-mono text-xs uppercase tracking-[0.4em] text-white/50">/ marking the course…</p>
      </div>
    );
  }

  if (p.failed) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#07060D] px-6 text-center text-white">
        <p className="font-grotesk text-4xl uppercase">Strava didn't answer</p>
        <p className="font-mono text-sm text-white/55">Probably a hiccup on their side. Give it a second.</p>
        <button onClick={p.retry} className="mt-2 rounded-full bg-[#FFB84D] px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-black">
          Try again
        </button>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#07060D] px-6 text-center text-white">
        <p className="font-grotesk text-4xl uppercase">{p.emptyTitle}</p>
        <p className="font-mono text-sm text-white/55">Walks and rides don't count here. Log a run on Strava and the course builds itself.</p>
        {p.introExtra}
        <Link to={p.emptyBack.to} className="mt-2 rounded-full bg-[#FFB84D] px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-black">
          {p.emptyBack.text}
        </Link>
      </div>
    );
  }

  const name = p.profile?.firstname ? String(p.profile.firstname).toUpperCase() : "ATHLETE";
  const handle = `@${String(p.profile?.username || p.profile?.firstname || "runner").toLowerCase()}`;

  return (
    <div className="relative bg-[#07060D] text-white">
      <div className="fixed inset-0">
        <Canvas
          dpr={[1, 1.25]}
          camera={{ fov: 62, near: 0.1, far: 600, position: [0, 1.65, 0] }}
          gl={{ antialias: true, powerPreference: "high-performance" }}
        >
          <Suspense fallback={null}>
            <Scene chapters={chapters} totalKm={stats.totalKm} title={p.boardTitle} />
          </Suspense>
        </Canvas>
      </div>

      {started && (
        <HUD chapters={chapters} totalKm={stats.totalKm} totalMinutes={stats.totalMinutes} handle={handle} label={p.label} />
      )}
      {started && <PitCards chapters={chapters} />}
      {started && (
        <Finish
          name={name}
          label={p.label}
          noun={p.finishNoun}
          totalKm={stats.totalKm}
          hours={Math.round(stats.totalMinutes / 60)}
          runs={stats.runCount}
          primary={p.finishPrimary}
          links={p.finishLinks}
        />
      )}

      <Intro
        name={name}
        label={p.label}
        noun={p.bibNoun}
        skipTo={p.skipTo}
        extra={p.introExtra}
        runs={stats.runCount}
        km={stats.totalKm}
        hours={Math.round(stats.totalMinutes / 60)}
        days={stats.runDates?.size ?? 0}
        wave={stats.animal.animal.toUpperCase()}
        started={started}
        onStart={() => setStarted(true)}
      />

      {/* Scroll runway: its height is the length of the race. */}
      <div aria-hidden style={{ height: "580vh" }} />
    </div>
  );
};

export default RaceView;
