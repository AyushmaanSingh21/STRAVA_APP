import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment as EnvMap, PerformanceMonitor, Stars } from "@react-three/drei";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import { LANE_W, LANES, RUNNER_OFFSET, TRACK_W, pointAt, ribbonGeometry } from "./course";
import { race } from "./progress";
import { boardPosition, boardU, sampleRace } from "./timeline";
import Environment from "./Environment";
import Stages from "./Stages";
import Stadium, { EndStand } from "./Stadium";
import type { Chapter } from "./chapters";

const TRACK_COLOR = "#A9452E";   // classic synthetic red track
const LINE_COLOR = "#E9E4F7";
const PACE_COLOR = "#FFB84D";     // our amber pacer line

/** The synthetic track: surface, white lane lines, kerbs, and the glowing pace line in our lane. */
const Track = () => {
  const surface = useMemo(() => ribbonGeometry(-TRACK_W / 2, TRACK_W / 2, 900, 0.01), []);
  const lines = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= LANES; i++) {
      const x = -TRACK_W / 2 + i * LANE_W;
      geos.push(ribbonGeometry(x - 0.04, x + 0.04, 900, 0.02));
    }
    return geos;
  }, []);
  const kerbL = useMemo(() => ribbonGeometry(-TRACK_W / 2 - 0.6, -TRACK_W / 2, 900, 0.06), []);
  const kerbR = useMemo(() => ribbonGeometry(TRACK_W / 2, TRACK_W / 2 + 0.6, 900, 0.06), []);
  const pace = useMemo(() => ribbonGeometry(RUNNER_OFFSET - 0.12, RUNNER_OFFSET + 0.12, 900, 0.03), []);

  return (
    <group>
      <mesh geometry={surface} receiveShadow>
        {/* damp synthetic: low-ish roughness so the moonlit HDR gives it a sheen */}
        <meshStandardMaterial color={TRACK_COLOR} roughness={0.42} metalness={0.12} envMapIntensity={1.4} />
      </mesh>
      {lines.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color={LINE_COLOR} roughness={0.8} />
        </mesh>
      ))}
      <mesh geometry={kerbL}><meshStandardMaterial color="#F4F1EA" /></mesh>
      <mesh geometry={kerbR}><meshStandardMaterial color="#F4F1EA" /></mesh>
      <mesh geometry={pace}>
        <meshStandardMaterial color={PACE_COLOR} emissive={PACE_COLOR} emissiveIntensity={2.2} toneMapped={false} />
      </mesh>
    </group>
  );
};

/**
 * Runner's-eye camera. Eases toward scroll progress, maps it through the
 * pit-stop timeline, runs lane 4, and at a stop turns toward the billboard.
 */
const CameraRig = ({ chapters }: { chapters: Chapter[] }) => {
  const pos = useRef(new THREE.Vector3());
  const look = useRef(new THREE.Vector3());
  const board = useRef(new THREE.Vector3());
  const bobAmp = useRef(0);
  const smoothLook = useRef(new THREE.Vector3(0, 1.4, -20));
  const { camera: cam, size } = useThree();
  // Portrait phones see far less to the sides: widen the lens so the
  // roadside billboards and crowds stay in frame.
  useEffect(() => {
    const c = cam as THREE.PerspectiveCamera;
    const aspect = size.width / size.height;
    c.fov = aspect < 0.8 ? 80 : aspect < 1.2 ? 70 : 62;
    c.updateProjectionMatrix();
  }, [cam, size.width, size.height]);

  useFrame(({ camera, clock }, dt) => {
    const step = Math.min(dt, 0.05); // a long frame (tab switch) must not teleport us
    // Follow the scroll with a soft ~0.3s lag: speed tracks your scrolling,
    // but a jerky wheel tick never becomes a jerky camera.
    race.current += (race.target - race.current) * (1 - Math.exp(-step / 0.3));

    const s = sampleRace(race.current);
    race.speed = Math.abs(s.u - race.u) / Math.max(step, 1e-3);
    race.u = s.u;
    race.focus = s.focus;
    race.stop = s.stop;
    race.lastStop = s.lastStop;

    pointAt(s.u, RUNNER_OFFSET, pos.current);
    // Running bob fades in with speed and settles completely at a pit stop.
    const target = Math.min(race.speed * 25, 1);
    bobAmp.current += (target - bobAmp.current) * (1 - Math.pow(0.02, step));
    const bob = Math.sin(clock.elapsedTime * 11) * 0.045 * bobAmp.current;
    camera.position.set(pos.current.x, 1.65 + bob, pos.current.z);

    pointAt(s.u + 0.012, RUNNER_OFFSET * 0.4, look.current);
    look.current.y = 1.35;
    if (s.stop !== null && s.focus > 0) {
      // Passing a board: a gentle glance toward it while we keep running.
      boardPosition(chapters[s.stop], board.current);
      board.current.y = 3.6;
      look.current.lerp(board.current, s.focus * (size.width / size.height < 0.8 ? 0.1 : 0.22));
    }
    smoothLook.current.lerp(look.current, 1 - Math.exp(-step / 0.25));
    camera.lookAt(smoothLook.current);
  });
  return null;
};

/** Initial quality: ?fx=low|high forces it (testing), else start high and adapt. */
const initialFx = (): "high" | "low" => {
  const q = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("fx") : null;
  return q === "low" ? "low" : "high";
};
const fxForced = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("fx");

/** title: what the finish scoreboard calls this race, e.g. "2025" or "JUN 2025". */
const Scene = ({ chapters, totalKm, title }: { chapters: Chapter[]; totalKm: number; title: string }) => {
  const [fx, setFx] = useState<"high" | "low">(initialFx);
  const keepout = useMemo(() => chapters.map((c) => ({ u: boardU(c), side: c.side })), [chapters]);
  return (
    <>
      {/* Adaptive quality: if this device can't hold ~60fps, drop the bloom /
          vignette pass (the costliest per-pixel work). Fast devices keep it. */}
      {!fxForced() && (
        <PerformanceMonitor
          bounds={() => [45, 58]}
          flipflops={2}
          onDecline={() => setFx("low")}
          onIncline={() => setFx("high")}
          onFallback={() => setFx("low")}
        />
      )}
      <color attach="background" args={["#07060D"]} />
      <fog attach="fog" args={["#07060D", 60, 260]} />
      {/* Image-based lighting: a real moonlit night (Poly Haven, CC0) lights and
          reflects off every surface. Lighting only - the sky stays ours. */}
      <EnvMap files="/race/moonlit_golf_1k.hdr" environmentIntensity={0.42} />
      <ambientLight intensity={0.25} color="#B9B4D8" />
      {/* moonlight key from the HDR's moon side */}
      <directionalLight position={[-60, 80, 40]} intensity={0.8} color="#CFD6FF" />
      <hemisphereLight args={["#5A5390", "#1A1622", 0.35]} />
      <Stars radius={320} depth={60} count={2500} factor={5} saturation={0} fade speed={0.4} />

      {/* Ground */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.01, -580]}>
        <planeGeometry args={[1600, 1600]} />
        <meshStandardMaterial color="#2A2E22" roughness={1} />
      </mesh>

      <Track />
      <Environment keepout={keepout} />
      <Stages chapters={chapters} totalKm={totalKm} />
      <Stadium />
      <EndStand title={title} totalKm={totalKm} />
      <CameraRig chapters={chapters} />

      {/* Only colours brighter than white (lamps, pace line, accents) glow. */}
      {fx === "high" && (
        <EffectComposer multisampling={0} enableNormalPass={false}>
          <Bloom mipmapBlur levels={5} resolutionScale={0.5} luminanceThreshold={1} luminanceSmoothing={0.2} intensity={0.9} radius={0.7} />
          <Vignette offset={0.32} darkness={0.55} />
        </EffectComposer>
      )}
    </>
  );
};

export default Scene;
