import { useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { TRACK_W, pointAt, yawAt } from "./course";
import { BOARD_LATERAL, boardU } from "./timeline";
import { race } from "./progress";
import type { Chapter } from "./chapters";
import { BOLD_THEMES } from "@/components/wrapCards";

const ACCENT = "#FFB84D";
const POST_X = TRACK_W / 2 + 1.4;

const _w = new THREE.Vector3();
const _dir = new THREE.Vector3();

/**
 * DOM text pinned into the 3D world. Only MOUNTED while the runner is
 * approaching it (DOM-in-3D re-projects every frame, so idle labels down the
 * course were the main source of scroll jank), and fades in with distance.
 */
const WorldLabel = ({ children, maxDist = 150, ...props }: React.ComponentProps<typeof Html> & { maxDist?: number }) => {
  const anchor = useRef<THREE.Group>(null);
  const el = useRef<HTMLDivElement>(null);
  const nearRef = useRef(false);
  const [near, setNear] = useState(false);

  useFrame(({ camera }) => {
    if (!anchor.current) return;
    anchor.current.getWorldPosition(_w);
    const d = _w.distanceTo(camera.position);
    const ahead = _dir.copy(_w).sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3())) > -2;
    const n = ahead && d < maxDist + 10;
    if (n !== nearRef.current) {
      nearRef.current = n;
      setNear(n);
    }
    if (el.current) el.current.style.opacity = String(THREE.MathUtils.clamp((maxDist - d) / 40, 0, 1));
  });

  return (
    <group ref={anchor}>
      {near && (
        <Html ref={el} transform zIndexRange={[10, 0]} style={{ pointerEvents: "none", opacity: 0 }} {...props}>
          {children}
        </Html>
      )}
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
          <mesh position={[-s * 0.24, 3.6, 0]}>
            <boxGeometry args={[0.05, 7.2, 0.18]} />
            <meshBasicMaterial color={ACCENT} toneMapped={false} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 6.4, 0]}>
        <boxGeometry args={[POST_X * 2 + 0.5, 2.2, 0.35]} />
        <meshStandardMaterial color="#141317" roughness={0.7} />
      </mesh>
      <WorldLabel position={[0, 6.4, 0.19]} distanceFactor={4.2} maxDist={170}>
        <div className="flex w-[1200px] items-baseline justify-center gap-6 whitespace-nowrap">
          <span className="font-grotesk text-[150px] uppercase leading-none tracking-tight" style={{ color: isEnd ? "#FFFFFF" : ACCENT }}>
            {chapter.gantry}
          </span>
        </div>
      </WorldLabel>
      {isEnd && (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.04, 0]}>
          <planeGeometry args={[TRACK_W, 0.5]} />
          <meshBasicMaterial color="#F4F1EA" />
        </mesh>
      )}
    </group>
  );
};

/** Billboard in the chapter's Wrap palette; its frame glows during its pit stop. */
export const Billboard = ({ chapter, index }: { chapter: Chapter; index: number }) => {
  const theme = BOLD_THEMES[chapter.theme];
  const u = boardU(chapter);
  const p = pointAt(u, chapter.side * BOARD_LATERAL);
  const yaw = yawAt(u) - chapter.side * 0.42;
  const glow = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(() => {
    if (!glow.current) return;
    const f = race.stop === index ? race.focus : 0;
    glow.current.opacity = 0.15 + 0.85 * f;
  });

  return (
    <group position={[p.x, 0, p.z]} rotation-y={yaw}>
      {[-1.9, 1.9].map((x) => (
        <mesh key={x} position={[x, 1.6, -0.1]}>
          <boxGeometry args={[0.18, 3.2, 0.18]} />
          <meshStandardMaterial color="#141317" />
        </mesh>
      ))}
      {/* glowing frame */}
      <mesh position={[0, 5.2, -0.24]}>
        <boxGeometry args={[7.0, 4.8, 0.06]} />
        <meshBasicMaterial ref={glow} color={ACCENT} transparent opacity={0.15} toneMapped={false} />
      </mesh>
      <mesh position={[0, 5.2, -0.12]}>
        <boxGeometry args={[6.6, 4.4, 0.2]} />
        {/* unlit: the board shows its exact Wrap theme colour, not a lit grey */}
        <meshBasicMaterial color={theme.bg} toneMapped={false} />
      </mesh>
      <WorldLabel position={[0, 5.2, 0.0]} distanceFactor={2.35} maxDist={120}>
        {/* sized to fill the 6.6 × 4.4 board face exactly */}
        <div className="flex h-[800px] w-[1200px] flex-col justify-center px-20" style={{ background: theme.bg, color: theme.ink }}>
          <p className="font-mono text-[34px] font-bold uppercase tracking-[0.3em]" style={{ color: theme.sub }}>{chapter.kicker}</p>
          <p className="mt-6 whitespace-nowrap font-grotesk text-[260px] leading-[0.9] tracking-tight">
            {chapter.big}
            {chapter.unit && <span className="ml-6 font-condiment text-[96px] tracking-normal" style={{ color: theme.sub }}>{chapter.unit}</span>}
          </p>
          <p className="mt-6 line-clamp-2 font-grotesk text-[84px] uppercase leading-[0.95] tracking-tight">{chapter.title}</p>
        </div>
      </WorldLabel>
    </group>
  );
};

/** Kilometre signs: every tenth of the runner's real season distance. */
export const KmMarkers = ({ totalKm }: { totalKm: number }) => (
  <>
    {Array.from({ length: 9 }, (_, i) => (i + 1) / 10).map((f, i) => {
      const u = f * 0.985;
      const side = i % 2 === 0 ? 1 : -1;
      const p = pointAt(u, side * (TRACK_W / 2 + 2.6));
      return (
        <group key={f} position={[p.x, 0, p.z]} rotation-y={yawAt(u) - side * 0.25}>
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
              {Math.round(f * totalKm)}K
            </div>
          </WorldLabel>
        </group>
      );
    })}
  </>
);

const Stages = ({ chapters, totalKm }: { chapters: Chapter[]; totalKm: number }) => (
  <>
    {chapters.map((c, i) => (
      <group key={c.id}>
        <Gantry chapter={c} />
        <Billboard chapter={c} index={i} />
      </group>
    ))}
    <KmMarkers totalKm={totalKm} />
  </>
);

export default Stages;
