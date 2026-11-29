import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { TRACK_W, pointAt, yawAt } from "./course";
import { BOARD_LATERAL, boardU } from "./timeline";
import { race } from "./progress";
import type { Chapter } from "./chapters";
import { BOLD_THEMES } from "@/components/wrapCards";
import { fitFont, useTextTexture, wrapLines } from "./textTexture";

const ACCENT = "#FFB84D";
/** Over-bright amber so post-process bloom treats the strips as light. */
const ACCENT_GLOW = new THREE.Color(ACCENT).multiplyScalar(2.6);
const POST_X = TRACK_W / 2 + 1.4;
const BANNER_W = POST_X * 2 + 0.5;
const BANNER_H = 2.2;

const spacing = (ctx: CanvasRenderingContext2D, px: number) => {
  // letterSpacing is Chromium/Firefox; harmless no-op elsewhere.
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`;
};

/** Arch spanning all 8 lanes with the chapter headline (texture, not DOM). */
export const Gantry = ({ chapter }: { chapter: Chapter }) => {
  const p = pointAt(chapter.u);
  const yaw = yawAt(chapter.u);
  const isEnd = chapter.id === "start" || chapter.id === "finish";
  const W = 2048;
  const H = Math.round((W * BANNER_H) / BANNER_W);
  const tex = useTextTexture(W, H, (ctx, w, h) => {
    ctx.fillStyle = "#141317";
    ctx.fillRect(0, 0, w, h);
    const text = chapter.gantry.toUpperCase();
    fitFont(ctx, text, '"Anton"', Math.round(h * 0.72), w * 0.86);
    ctx.fillStyle = isEnd ? "#FFFFFF" : ACCENT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h * 0.54);
  }, [chapter.gantry, isEnd]);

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
            <meshBasicMaterial color={ACCENT_GLOW} toneMapped={false} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 6.4, 0]}>
        <boxGeometry args={[BANNER_W, BANNER_H, 0.35]} />
        <meshStandardMaterial color="#141317" roughness={0.7} />
      </mesh>
      {tex && (
        <mesh position={[0, 6.4, 0.18]}>
          <planeGeometry args={[BANNER_W, BANNER_H]} />
          <meshBasicMaterial map={tex} toneMapped={false} />
        </mesh>
      )}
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

  const tex = useTextTexture(1200, 800, (ctx, w, h) => {
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, w, h);
    const x = 84;
    ctx.textBaseline = "alphabetic";
    // kicker
    ctx.fillStyle = theme.sub;
    ctx.font = '700 34px "JetBrains Mono"';
    spacing(ctx, 10);
    ctx.fillText(chapter.kicker.toUpperCase(), x, 150);
    spacing(ctx, 0);
    // big value + unit on one baseline
    ctx.fillStyle = theme.ink;
    const bigSize = fitFont(ctx, chapter.big, '"Anton"', 270, chapter.unit ? 720 : w - x * 2);
    ctx.fillText(chapter.big, x, 170 + bigSize * 0.95);
    if (chapter.unit) {
      const bigW = ctx.measureText(chapter.big).width;
      ctx.fillStyle = theme.sub;
      fitFont(ctx, chapter.unit, '"Condiment"', 100, w - x * 2 - bigW - 30);
      ctx.fillText(chapter.unit, x + bigW + 28, 170 + bigSize * 0.95);
    }
    // title, up to two lines
    ctx.fillStyle = theme.ink;
    ctx.font = '84px "Anton"';
    wrapLines(ctx, chapter.title.toUpperCase(), w - x * 2, 2).forEach((line, i) => ctx.fillText(line, x, 600 + i * 88));
  }, [chapter.id, chapter.big, chapter.unit, chapter.title, chapter.kicker, chapter.theme]);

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
      <mesh position={[0, 5.2, -0.24]}>
        <boxGeometry args={[7.0, 4.8, 0.06]} />
        <meshBasicMaterial ref={glow} color={ACCENT} transparent opacity={0.15} toneMapped={false} />
      </mesh>
      <mesh position={[0, 5.2, -0.12]}>
        <boxGeometry args={[6.6, 4.4, 0.2]} />
        <meshBasicMaterial color={theme.bg} toneMapped={false} />
      </mesh>
      {tex && (
        <mesh position={[0, 5.2, -0.01]}>
          <planeGeometry args={[6.6, 4.4]} />
          <meshBasicMaterial map={tex} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
};

/** One km sign (own component so each gets its own text texture). */
const KmSign = ({ f, i, totalKm }: { f: number; i: number; totalKm: number }) => {
  const u = f * 0.985;
  const side = i % 2 === 0 ? 1 : -1;
  const p = pointAt(u, side * (TRACK_W / 2 + 2.6));
  const label = `${Math.round(f * totalKm)}K`;
  const tex = useTextTexture(380, 180, (ctx, w, h) => {
    ctx.fillStyle = "#F4F1EA";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#0B0910";
    fitFont(ctx, label, '"Anton"', 140, w - 40);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, w / 2, h * 0.54);
  }, [label]);
  return (
    <group position={[p.x, 0, p.z]} rotation-y={yawAt(u) - side * 0.25}>
      <mesh position={[0, 1.1, 0]}>
        <boxGeometry args={[0.1, 2.2, 0.1]} />
        <meshStandardMaterial color="#2B2B33" />
      </mesh>
      <mesh position={[0, 2.55, 0]}>
        <boxGeometry args={[1.9, 0.9, 0.08]} />
        <meshStandardMaterial color="#F4F1EA" />
      </mesh>
      {tex && (
        <mesh position={[0, 2.55, 0.045]}>
          <planeGeometry args={[1.9, 0.9]} />
          <meshBasicMaterial map={tex} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
};

/** Kilometre signs: every tenth of the runner's real season distance. */
export const KmMarkers = ({ totalKm }: { totalKm: number }) => (
  <>
    {Array.from({ length: 9 }, (_, i) => (i + 1) / 10).map((f, i) => (
      <KmSign key={f} f={f} i={i} totalKm={totalKm} />
    ))}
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
