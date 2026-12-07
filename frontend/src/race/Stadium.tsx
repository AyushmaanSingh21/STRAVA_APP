import { useMemo } from "react";
import * as THREE from "three";
import { STADIUM_ZONES, curve, pointAt, yawAt } from "./course";
import { fitFont, useTextTexture } from "./textTexture";
import { EDGE, Instances, rng, type Placed } from "./Environment";

/**
 * Stadium sections at the start and finish: stepped grandstands packed with
 * spectators under a roof, and floodlight towers whose lamp banks bloom.
 * All instanced (a handful of draw calls for thousands of pieces).
 */

const TIERS = 7;
const TIER_DEPTH = 1.1; // metres per step outward
const TIER_RISE = 0.7; // metres per step upward
const STAND_GAP = 2.6; // from the kerb edge to the first step

const SHIRTS = ["#E4572E", "#F2A541", "#3D7DD8", "#8E7BE8", "#2FB67C", "#F4F1EA", "#C9E265", "#D64A7A", "#FFB84D"].map((c) => new THREE.Color(c));
const SKINS = ["#8D5524", "#C68642", "#E0AC69", "#5C3A21", "#A0522D"].map((c) => new THREE.Color(c));

const Stadium = () => {
  const parts = useMemo(() => {
    const r = rng(77);
    const steps: Placed[] = [];
    const bodies: Placed[] = [];
    const heads: Placed[] = [];
    const roof: Placed[] = [];
    const posts: Placed[] = [];
    const masts: Placed[] = [];
    const lampBanks: Placed[] = [];
    const lampFrames: Placed[] = [];

    STADIUM_ZONES.forEach(([u0, u1]) => {
      const segs = 18;
      for (const side of [1, -1]) {
        for (let i = 0; i < segs; i++) {
          const u = u0 + ((i + 0.5) / segs) * (u1 - u0);
          if (u > 0.985) continue;
          const yaw = yawAt(u);
          const segLen = ((u1 - u0) / segs) * 1180 + 0.4; // course is ~1180 m long
          for (let t = 0; t < TIERS; t++) {
            const lat = EDGE + STAND_GAP + t * TIER_DEPTH;
            const h = (t + 1) * TIER_RISE;
            steps.push({
              pos: pointAt(u, side * (lat + TIER_DEPTH / 2)).setY(h / 2),
              yaw,
              scale: new THREE.Vector3(TIER_DEPTH, h, segLen),
              color: new THREE.Color(t % 2 === 0 ? "#2A2733" : "#24212C"),
            });
            // spectators on every step, slightly random gaps
            const per = 6;
            for (let k = 0; k < per; k++) {
              if (r() < 0.12) continue;
              const uu = u + ((k + 0.5) / per - 0.5) * ((u1 - u0) / segs);
              const p = pointAt(uu, side * (lat + TIER_DEPTH * 0.55));
              const bh = 0.95 + r() * 0.25;
              bodies.push({ pos: p.clone().setY(h + bh / 2 + 0.05), yaw: 0, scale: new THREE.Vector3(0.36, bh / 3, 0.36), color: SHIRTS[(r() * SHIRTS.length) | 0] });
              heads.push({ pos: p.clone().setY(h + bh + 0.32), yaw: 0, scale: new THREE.Vector3(0.22, 0.22, 0.22), color: SKINS[(r() * SKINS.length) | 0] });
            }
          }
          // roof slab over the top tiers + a post every few segments
          const roofLat = EDGE + STAND_GAP + TIERS * TIER_DEPTH * 0.55;
          roof.push({ pos: pointAt(u, side * roofLat).setY(TIERS * TIER_RISE + 4.2), yaw, scale: new THREE.Vector3(TIERS * TIER_DEPTH + 2.5, 0.25, segLen), color: new THREE.Color("#1A1820") });
          if (i % 4 === 0) {
            posts.push({ pos: pointAt(u, side * (EDGE + STAND_GAP + TIERS * TIER_DEPTH + 0.4)).setY((TIERS * TIER_RISE + 4.2) / 2), yaw, scale: new THREE.Vector3(0.25, TIERS * TIER_RISE + 4.2, 0.25), color: new THREE.Color("#3A3742") });
          }
        }
      }

      // floodlight towers: two per stadium, behind the stands, angled at the track
      for (const [frac, side] of [[0.25, 1], [0.75, -1]] as [number, number][]) {
        const u = Math.min(0.98, u0 + frac * (u1 - u0));
        const yaw = yawAt(u) + (side === 1 ? -0.55 : 0.55);
        const base = pointAt(u, side * (EDGE + STAND_GAP + TIERS * TIER_DEPTH + 5));
        masts.push({ pos: base.clone().setY(13), yaw: 0, scale: new THREE.Vector3(0.6, 26, 0.6), color: new THREE.Color("#3A3742") });
        lampFrames.push({ pos: base.clone().setY(26.6), yaw, scale: new THREE.Vector3(5.4, 3.4, 0.5), color: new THREE.Color("#1A1820") });
        // 4 × 3 lamp grid on the frame's track-facing side
        const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); // local +z after yaw
        const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        for (let gx = 0; gx < 4; gx++) {
          for (let gy = 0; gy < 3; gy++) {
            const p = base.clone()
              .addScaledVector(right, (gx - 1.5) * 1.2)
              .addScaledVector(fwd, 0.3)
              .setY(25.6 + gy * 1.0);
            lampBanks.push({ pos: p, yaw, scale: new THREE.Vector3(0.95, 0.75, 0.12) });
          }
        }
      }
    });

    return { steps, bodies, heads, roof, posts, masts, lampBanks, lampFrames };
  }, []);

  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  // Low-poly people: identical at seated-crowd size, a fraction of the triangles.
  const capsule = useMemo(() => new THREE.CapsuleGeometry(1, 1, 2, 6), []);
  const sphere = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  const cyl = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 8), []);
  const solid = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.85 }), []);
  const people = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.9 }), []);
  // > 1.0: floodlights are the brightest thing in the scene and bloom strongly.
  const lamps = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color("#F3F6FF").multiplyScalar(6), toneMapped: false }), []);

  return (
    <group>
      <Instances items={parts.steps} geometry={box} material={solid} />
      <Instances items={parts.roof} geometry={box} material={solid} />
      <Instances items={parts.posts} geometry={box} material={solid} />
      <Instances items={parts.masts} geometry={cyl} material={solid} />
      <Instances items={parts.lampFrames} geometry={box} material={solid} />
      <Instances items={parts.lampBanks} geometry={box} material={lamps} />
      <Instances items={parts.bodies} geometry={capsule} material={people} />
      <Instances items={parts.heads} geometry={sphere} material={people} />
    </group>
  );
};

/**
 * End grandstand beyond the finish line, facing the runner, with a scoreboard
 * on top — so the run ends inside a stadium instead of at the edge of the world.
 */
export const EndStand = ({ title, totalKm }: { title: string; totalKm: number }) => {
  const end = pointAt(1);
  const t = new THREE.Vector3();
  curve.getTangentAt(1, t);
  const yaw = yawAt(1) + Math.PI; // face back toward the runner
  const center = end.clone().addScaledVector(t, 34);

  const parts = useMemo(() => {
    const r = rng(303);
    const steps: Placed[] = [];
    const bodies: Placed[] = [];
    const heads: Placed[] = [];
    // local frame: x = across the track, z = away from the runner
    const across = new THREE.Vector3(-t.z, 0, t.x);
    const at = (x: number, z: number) => center.clone().addScaledVector(across, x).addScaledVector(t, z);
    const W = 70;
    for (let tier = 0; tier < 9; tier++) {
      const h = (tier + 1) * TIER_RISE;
      steps.push({ pos: at(0, tier * TIER_DEPTH).setY(h / 2), yaw, scale: new THREE.Vector3(W, h, TIER_DEPTH), color: new THREE.Color(tier % 2 ? "#24212C" : "#2A2733") });
      for (let k = 0; k < 64; k++) {
        if (r() < 0.12) continue;
        const x = -W / 2 + ((k + 0.5) / 64) * W;
        const bh = 0.95 + r() * 0.25;
        const p = at(x, tier * TIER_DEPTH + 0.1);
        bodies.push({ pos: p.clone().setY(h + bh / 2 + 0.05), yaw: 0, scale: new THREE.Vector3(0.36, bh / 3, 0.36), color: SHIRTS[(r() * SHIRTS.length) | 0] });
        heads.push({ pos: p.clone().setY(h + bh + 0.32), yaw: 0, scale: new THREE.Vector3(0.22, 0.22, 0.22), color: SKINS[(r() * SKINS.length) | 0] });
      }
    }
    return { steps, bodies, heads, boardPos: at(0, 9 * TIER_DEPTH + 1).setY(9 * TIER_RISE + 6.5) };
  }, [center.x, center.z]); // eslint-disable-line react-hooks/exhaustive-deps

  const label = `${title} · ${Math.round(totalKm)} KM`;
  const tex = useTextTexture(2048, 640, (ctx, w, h) => {
    ctx.fillStyle = "#0B0910";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#FFB84D";
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = "#FFB84D";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    fitFont(ctx, "FINISHED", '"Anton"', 300, w * 0.8);
    ctx.fillText("FINISHED", w / 2, h * 0.42);
    ctx.fillStyle = "#F4F1EA";
    fitFont(ctx, label, '"Anton"', 130, w * 0.7);
    ctx.fillText(label, w / 2, h * 0.8);
  }, [label]);

  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const capsule = useMemo(() => new THREE.CapsuleGeometry(1, 1, 2, 6), []);
  const sphere = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  const solid = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.85 }), []);
  const people = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.9 }), []);

  return (
    <group>
      <Instances items={parts.steps} geometry={box} material={solid} />
      <Instances items={parts.bodies} geometry={capsule} material={people} />
      <Instances items={parts.heads} geometry={sphere} material={people} />
      {/* yawAt(1) turns local +z toward the runner, so the board's face (+z) looks back down the track */}
      <group position={parts.boardPos.toArray()} rotation-y={yawAt(1)}>
        <mesh>
          <boxGeometry args={[26, 8.4, 0.6]} />
          <meshStandardMaterial color="#141317" />
        </mesh>
        {tex && (
          <mesh position={[0, 0, 0.31]}>
            <planeGeometry args={[25, 7.8]} />
            <meshBasicMaterial map={tex} toneMapped={false} />
          </mesh>
        )}
        {[-11, 11].map((x) => (
          <mesh key={x} position={[x, -8, -0.2]}>
            <boxGeometry args={[0.5, 8, 0.5]} />
            <meshStandardMaterial color="#3A3742" />
          </mesh>
        ))}
      </group>
    </group>
  );
};

export default Stadium;
