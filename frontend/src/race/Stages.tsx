import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { TRACK_W, pointAt, yawAt } from "./course";
import type { Chapter } from "./chapters";

const ACCENT = "#FFB84D";
const POST_X = TRACK_W / 2 + 1.4;

/**
 * DOM text pinned into the 3D world. Hidden when far away (keeps the
 * horizon clean and skips work for boards the runner can't read yet).
 */
const WorldLabel = ({ children, maxDist = 150, ...props }: React.ComponentProps<typeof Html> & { maxDist?: number }) => {
  const ref = useRef<HTMLDivElement>(null);
  const world = useRef(new THREE.Vector3());
  const anchor = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    if (!anchor.current || !ref.current) return;
    anchor.current.getWorldPosition(world.current);
    const d = world.current.distanceTo(camera.position);
    // Fade in as it approaches; gone once behind us or too far.
    const ahead = world.current.clone().sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3())) > 0;
    const o = !ahead ? 0 : THREE.MathUtils.clamp((maxDist - d) / 40, 0, 1);
    ref.current.style.opacity = String(o);
    ref.current.style.visibility = o === 0 ? "hidden" : "visible";
  });
  return (
    <group ref={anchor}>
      <Html ref={ref} transform zIndexRange={[10, 0]} style={{ pointerEvents: "none" }} {...props}>
        {children}
      </Html>
    </group>
  );
};

/** Arch spanning all 8 lanes with the chapter headline. */
export const Gantry = ({ chapter }: { chapter: Chapter }) => {
  const p = pointAt(chapter.u);
  const yaw = yawAt(chapter.u);
  const isEnd = chapter.id === "start" || chapter.id === "finish";
  return (
    <group position={[p.x, 0, p.z]} rotation-y={yaw}>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * POST_X, 0, 0]}>
          <mesh position={[0, 3.6, 0]}>
            <boxGeometry args={[0.45, 7.2, 0.45]} />
            <meshStandardMaterial color="#15141B" roughness={0.6} />
          </mesh>
          {/* accent strip on the inside face of each post */}
          <mesh position={[-s * 0.24, 3.6, 0]}>
            <boxGeometry args={[0.05, 7.2, 0.18]} />
            <meshBasicMaterial color={ACCENT} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {/* banner */}
      <mesh position={[0, 6.4, 0]}>
        <boxGeometry args={[POST_X * 2 + 0.5, 2.2, 0.35]} />
        <meshStandardMaterial color="#121118" roughness={0.7} />
      </mesh>
      <WorldLabel position={[0, 6.4, 0.19]} distanceFactor={4.2} maxDist={170}>
        <div className="flex w-[1200px] items-center justify-center gap-8 whitespace-nowrap">
          <span className="font-grotesk text-[46px] leading-none" style={{ color: ACCENT }}>{isEnd ? "»" : "«"}</span>
          <span className="font-grotesk text-[150px] uppercase leading-none tracking-tight" style={{ color: isEnd ? "#FFFFFF" : ACCENT }}>
            {chapter.gantry}
          </span>
          <span className="font-grotesk text-[46px] leading-none" style={{ color: ACCENT }}>{isEnd ? "«" : "»"}</span>
        </div>
      </WorldLabel>
      {isEnd && (
        // start/finish line painted across the track
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.04, 0]}>
          <planeGeometry args={[TRACK_W, 0.5]} />
          <meshBasicMaterial color="#F4F1EA" />
        </mesh>
      )}
    </group>
  );
};

/** Stat board on two legs beside the track, angled toward the runner. */
export const Billboard = ({ chapter, index, total }: { chapter: Chapter; index: number; total: number }) => {
  const u = Math.max(0, chapter.u - 0.012); // just before its gantry
  const p = pointAt(u, chapter.side * (TRACK_W / 2 + 6.5));
  const yaw = yawAt(u) - chapter.side * 0.42; // turned in toward the track
  return (
    <group position={[p.x, 0, p.z]} rotation-y={yaw}>
      {[-1.9, 1.9].map((x) => (
        <mesh key={x} position={[x, 1.6, -0.1]}>
          <boxGeometry args={[0.18, 3.2, 0.18]} />
          <meshStandardMaterial color="#1A1922" />
        </mesh>
      ))}
      <mesh position={[0, 5.2, -0.12]}>
        <boxGeometry args={[6.6, 4.4, 0.2]} />
        <meshStandardMaterial color="#0E0D13" roughness={0.8} />
      </mesh>
      <WorldLabel position={[0, 5.2, 0.0]} distanceFactor={2.35} maxDist={120}>
        <div className="w-[760px] rounded-[26px] border border-white/10 bg-[#0E0D13] px-14 py-12 text-white">
          <div className="flex items-center justify-between font-mono text-[22px] uppercase tracking-[0.3em]">
            <span style={{ color: ACCENT }}>{chapter.kicker}</span>
            <span className="text-white/35">{String(index + 1).padStart(2, "0")}/{String(total).padStart(2, "0")}</span>
          </div>
          <p className="mt-6 line-clamp-2 font-grotesk text-[64px] uppercase leading-[0.95] tracking-tight">{chapter.title}</p>
          <div className="mt-7 h-px bg-white/15" />
          <p className="mt-7 font-grotesk text-[150px] leading-none tracking-tight">
            {chapter.big}
            {chapter.unit && <span className="ml-4 font-mono text-[30px] uppercase tracking-[0.15em] text-white/55">{chapter.unit}</span>}
          </p>
          <p className="mt-6 font-mono text-[26px] leading-snug text-white/65">{chapter.note}</p>
        </div>
      </WorldLabel>
    </group>
  );
};

/** Kilometre signs: every tenth of the runner's real season distance. */
export const KmMarkers = ({ totalKm }: { totalKm: number }) => {
  const marks = Array.from({ length: 9 }, (_, i) => (i + 1) / 10);
  return (
    <>
      {marks.map((u, i) => {
        const side = i % 2 === 0 ? 1 : -1;
        const p = pointAt(u, side * (TRACK_W / 2 + 2.6));
        const km = Math.round(u * totalKm);
        return (
          <group key={u} position={[p.x, 0, p.z]} rotation-y={yawAt(u) - side * 0.25}>
            <mesh position={[0, 1.1, 0]}>
              <boxGeometry args={[0.1, 2.2, 0.1]} />
              <meshStandardMaterial color="#2B2B33" />
            </mesh>
            <mesh position={[0, 2.55, 0]}>
              <boxGeometry args={[1.9, 0.9, 0.08]} />
              <meshStandardMaterial color="#F4F1EA" />
            </mesh>
            <WorldLabel position={[0, 2.55, 0.05]} distanceFactor={1.6} maxDist={110}>
              <div className="w-[380px] text-center font-grotesk text-[120px] leading-none tracking-tight text-[#0B0910]">
                {String(km).padStart(2, "0")}K
              </div>
            </WorldLabel>
          </group>
        );
      })}
    </>
  );
};

const Stages = ({ chapters, totalKm }: { chapters: Chapter[]; totalKm: number }) => (
  <>
    {chapters.map((c, i) => (
      <group key={c.id}>
        <Gantry chapter={c} />
        <Billboard chapter={c} index={i} total={chapters.length} />
      </group>
    ))}
    <KmMarkers totalKm={totalKm} />
  </>
);

export default Stages;
