import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Stars } from "@react-three/drei";
import * as THREE from "three";
import { LANE_W, LANES, RUNNER_OFFSET, TRACK_W, pointAt, ribbonGeometry } from "./course";
import { race } from "./progress";
import Environment from "./Environment";
import Stages from "./Stages";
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
        <meshStandardMaterial color={TRACK_COLOR} roughness={0.95} />
      </mesh>
      {lines.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshStandardMaterial color={LINE_COLOR} roughness={0.8} />
        </mesh>
      ))}
      <mesh geometry={kerbL}><meshStandardMaterial color="#F4F1EA" /></mesh>
      <mesh geometry={kerbR}><meshStandardMaterial color="#F4F1EA" /></mesh>
      <mesh geometry={pace}>
        <meshStandardMaterial color={PACE_COLOR} emissive={PACE_COLOR} emissiveIntensity={1.6} toneMapped={false} />
      </mesh>
    </group>
  );
};

/** Runner's-eye camera: eases toward scroll progress, sits in lane 4, looks a little ahead. */
const CameraRig = () => {
  const pos = useRef(new THREE.Vector3());
  const look = useRef(new THREE.Vector3());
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
    const k = 1 - Math.pow(0.0025, dt); // frame-rate independent easing
    const prev = race.current;
    race.current += (race.target - race.current) * k;
    race.velocity = (race.current - prev) / Math.max(dt, 1e-3);

    // The camera stops just past the finish gantry so there is always track
    // ahead to look at (at u=1 the look-ahead point would collapse onto us).
    const u = race.current * 0.985;
    pointAt(u, RUNNER_OFFSET, pos.current);
    // Subtle running bob, only while moving.
    const moving = Math.min(Math.abs(race.velocity) * 60, 1);
    const bob = Math.sin(clock.elapsedTime * 11) * 0.045 * moving;
    camera.position.set(pos.current.x, 1.65 + bob, pos.current.z);

    pointAt(Math.min(u + 0.012, 1), RUNNER_OFFSET * 0.4, look.current);
    look.current.y = 1.35;
    smoothLook.current.lerp(look.current, 1 - Math.pow(0.02, dt));
    camera.lookAt(smoothLook.current);
  });
  return null;
};

const Scene = ({ chapters, totalKm }: { chapters: Chapter[]; totalKm: number }) => (
  <>
    <color attach="background" args={["#07060D"]} />
    <fog attach="fog" args={["#07060D", 60, 260]} />
    <ambientLight intensity={0.9} color="#B9B4D8" />
    <directionalLight position={[-60, 80, 40]} intensity={1.1} color="#DCD7FF" />
    <hemisphereLight args={["#5A5390", "#1A1622", 0.8]} />
    <Stars radius={320} depth={60} count={2500} factor={5} saturation={0} fade speed={0.4} />

    {/* Ground */}
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.01, -580]} receiveShadow>
      <planeGeometry args={[1600, 1600]} />
      <meshStandardMaterial color="#2A2E22" roughness={1} />
    </mesh>

    <Track />
    <Environment />
    <Stages chapters={chapters} totalKm={totalKm} />
    <CameraRig />
  </>
);

export default Scene;
