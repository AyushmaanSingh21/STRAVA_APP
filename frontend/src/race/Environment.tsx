import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { TRACK_W, inStadium, pointAt, yawAt } from "./course";

/** Deterministic PRNG so the world is identical on every visit. */
export const rng = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

export const EDGE = TRACK_W / 2 + 0.6; // outer edge of the kerbs

/** Facade texture: dark wall with a grid of warm, randomly lit windows. */
const useWindowTexture = () =>
  useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#1B1A24";
    g.fillRect(0, 0, 64, 128);
    const r = rng(7);
    for (let y = 6; y < 124; y += 10) {
      for (let x = 5; x < 60; x += 11) {
        const lit = r() > 0.55;
        g.fillStyle = lit ? (r() > 0.85 ? "#9BE36D" : "#F2C982") : "#2A2935";
        g.fillRect(x, y, 6, 5);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    return t;
  }, []);

export type Placed = { pos: THREE.Vector3; yaw: number; scale: THREE.Vector3; color?: THREE.Color };

/** One InstancedMesh for many copies of the same geometry/material. */
/** One InstancedMesh for a set of copies, with a real bounding sphere. */
const InstanceChunk = ({
  items, geometry, material,
}: { items: Placed[]; geometry: THREE.BufferGeometry; material: THREE.Material }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current!;
    const o = new THREE.Object3D();
    items.forEach((it, i) => {
      o.position.copy(it.pos);
      o.rotation.set(0, it.yaw, 0);
      o.scale.copy(it.scale);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (it.color) m.setColorAt(i, it.color);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    // Bounds over all instances, so three.js can skip the whole chunk when it
    // is behind the camera or beyond the far plane.
    m.computeBoundingSphere();
  }, [items]);
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} />;
};

/** Chunk length along the course (the course runs roughly along -z). */
const CHUNK = 150;

/**
 * Many copies of one mesh, split into ~150 m chunks along the course so the
 * GPU only draws what is near/in front of the runner (one draw call per
 * visible chunk). Without this, everything on the whole course was drawn
 * every frame.
 */
export const Instances = ({
  items, geometry, material,
}: { items: Placed[]; geometry: THREE.BufferGeometry; material: THREE.Material }) => {
  const chunks = useMemo(() => {
    const map = new Map<number, Placed[]>();
    for (const it of items) {
      const k = Math.floor(it.pos.z / CHUNK);
      const list = map.get(k);
      if (list) list.push(it);
      else map.set(k, [it]);
    }
    return [...map.values()];
  }, [items]);
  return (
    <>
      {chunks.map((c, i) => (
        <InstanceChunk key={i} items={c} geometry={geometry} material={material} />
      ))}
    </>
  );
};

/** Scatter along both sides of the course between lateral distances [near, far]. */
const scatter = (count: number, near: number, far: number, seed: number, jitterU = 1) => {
  const r = rng(seed);
  const out: { u: number; side: number; dist: number }[] = [];
  for (let i = 0; i < count; i++) {
    const u = (i + r() * jitterU) / count;
    const side = r() > 0.5 ? 1 : -1;
    out.push({ u, side, dist: near + r() * (far - near) });
  }
  return out;
};

const Buildings = () => {
  const tex = useWindowTexture();
  const items = useMemo<Placed[]>(() => {
    const r = rng(42);
    return scatter(260, 38, 120, 11).map(({ u, side, dist }) => {
      const h = 14 + r() * 46;
      const w = 10 + r() * 14;
      return {
        pos: pointAt(u, side * dist).setY(h / 2),
        yaw: yawAt(u) + (r() - 0.5) * 0.3,
        scale: new THREE.Vector3(w, h, 8 + r() * 10),
      };
    });
  }, []);
  const geo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const mat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.9, roughness: 1 }),
    [tex],
  );
  return <Instances items={items} geometry={geo} material={mat} />;
};

/**
 * Two species, both instanced: layered PINES (3 stacked cones, darker,
 * cooler greens) and round BROADLEAF trees (a cluster of 3 crowns, warmer
 * greens). Per-tree colour jitter keeps the canopy from looking cloned.
 */
const Trees = () => {
  const { cones, blobs, trunks } = useMemo(() => {
    const r = rng(9);
    const cones: Placed[] = [];
    const blobs: Placed[] = [];
    const trunks: Placed[] = [];
    const pineGreens = ["#1F3A2A", "#24412E", "#1B3326", "#2A4733"].map((c) => new THREE.Color(c));
    const leafGreens = ["#3B5A33", "#465F37", "#4F6B3A", "#35522F"].map((c) => new THREE.Color(c));
    const jitter = (c: THREE.Color) => c.clone().offsetHSL((r() - 0.5) * 0.03, (r() - 0.5) * 0.08, (r() - 0.5) * 0.05);
    scatter(460, EDGE + 11, 36, 23).forEach(({ u, side, dist }) => {
      if (inStadium(u) && dist < 30) return; // grandstands stand here
      const p = pointAt(u, side * dist);
      if (r() < 0.55) {
        // pine: three cones narrowing upward
        const h = 6 + r() * 4;
        const w = 1.6 + r() * 0.9;
        const col = jitter(pineGreens[(r() * pineGreens.length) | 0]);
        for (let t = 0; t < 3; t++) {
          const tw = w * (1 - t * 0.27);
          const th = h * 0.42;
          cones.push({ pos: p.clone().setY(1.4 + t * h * 0.24 + th / 2), yaw: r() * 6.28, scale: new THREE.Vector3(tw, th, tw), color: col });
        }
        trunks.push({ pos: p.clone().setY(0.8), yaw: 0, scale: new THREE.Vector3(0.28, 1.6, 0.28) });
      } else {
        // broadleaf: a main crown + two offset smaller ones
        const s = 1.7 + r() * 1.6;
        const col = jitter(leafGreens[(r() * leafGreens.length) | 0]);
        const top = 2.2 + s * 1.2;
        blobs.push({ pos: p.clone().setY(top), yaw: r() * 6.28, scale: new THREE.Vector3(s, s * 1.1, s), color: col });
        for (let k = 0; k < 2; k++) {
          const ang = r() * Math.PI * 2;
          const off = new THREE.Vector3(Math.cos(ang) * s * 0.7, -s * 0.25 + r() * s * 0.3, Math.sin(ang) * s * 0.7);
          const ss = s * (0.55 + r() * 0.2);
          blobs.push({ pos: p.clone().setY(top).add(off), yaw: r() * 6.28, scale: new THREE.Vector3(ss, ss, ss), color: jitter(col) });
        }
        trunks.push({ pos: p.clone().setY(1.2), yaw: 0, scale: new THREE.Vector3(0.34, 2.4, 0.34) });
      }
    });
    return { cones, blobs, trunks };
  }, []);
  const coneGeo = useMemo(() => new THREE.ConeGeometry(1, 1, 7), []);
  const blobGeo = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.7, 1, 1, 6), []);
  const leafMat = useMemo(() => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 }), []);
  const trunkMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3A2A1E", roughness: 1 }), []);
  return (
    <>
      <Instances items={cones} geometry={coneGeo} material={leafMat} />
      <Instances items={blobs} geometry={blobGeo} material={leafMat} />
      <Instances items={trunks} geometry={trunkGeo} material={trunkMat} />
    </>
  );
};

/** Spots to keep clear (billboards), as course position + side. */
export type Keepout = { u: number; side: number };

/** Street lamps on both kerbs. None stand between the runner and a billboard. */
const Lamps = ({ keepout }: { keepout: Keepout[] }) => {
  const { poles, heads, puddles } = useMemo(() => {
    const poles: Placed[] = [];
    const heads: Placed[] = [];
    const puddles: Placed[] = [];
    const N = 70;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N;
      const side = i % 2 === 0 ? 1 : -1;
      if (keepout.some((k) => k.side === side && Math.abs(k.u - u) < 0.024)) continue;
      const p = pointAt(u, side * (EDGE + 2.2));
      poles.push({ pos: p.clone().setY(3.5), yaw: 0, scale: new THREE.Vector3(0.09, 7, 0.09) });
      heads.push({ pos: pointAt(u, side * (EDGE + 1.2)).setY(7), yaw: 0, scale: new THREE.Vector3(0.38, 0.38, 0.38) });
      // Wet-track reflection: a warm streak on the surface beneath the lamp,
      // stretched along the track the way light smears on wet synthetic.
      puddles.push({ pos: pointAt(u, side * (EDGE - 1.4)).setY(0.035), yaw: yawAt(u), scale: new THREE.Vector3(2.4, 1, 11) });
    }
    return { poles, heads, puddles };
  }, [keepout]);
  const poleGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 6), []);
  const headGeo = useMemo(() => new THREE.SphereGeometry(1, 12, 8), []);
  const poleMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2B2B33", roughness: 0.6 }), []);
  // > 1.0 so the bloom pass picks the bulbs up as real light sources.
  const headMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color("#FFE7B0").multiplyScalar(4), toneMapped: false }), []);
  const puddleGeo = useMemo(() => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), []);
  const puddleMat = useMemo(() => {
    // Soft elongated glow: bright core fading to nothing (additive, no depth write).
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 256;
    const g = c.getContext("2d")!;
    const grad = g.createRadialGradient(32, 128, 0, 32, 128, 128);
    grad.addColorStop(0, "rgba(255,214,150,0.85)");
    grad.addColorStop(0.35, "rgba(255,190,120,0.28)");
    grad.addColorStop(1, "rgba(255,170,90,0)");
    g.setTransform(0.25, 0, 0, 1, 24, 0); // squash horizontally → long streak
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.75 });
  }, []);
  return (
    <>
      <Instances items={poles} geometry={poleGeo} material={poleMat} />
      <Instances items={heads} geometry={headGeo} material={headMat} />
      <Instances items={puddles} geometry={puddleGeo} material={puddleMat} />
    </>
  );
};

/** Spectators behind orange/white barriers, clustered in stretches along the course. */
const Crowds = () => {
  const { bodies, heads, barriers } = useMemo(() => {
    const r = rng(5);
    const shirts = ["#E4572E", "#F2A541", "#3D7DD8", "#8E7BE8", "#2FB67C", "#F4F1EA", "#C9E265", "#D64A7A"].map((c) => new THREE.Color(c));
    const skins = ["#8D5524", "#C68642", "#E0AC69", "#5C3A21", "#A0522D"].map((c) => new THREE.Color(c));
    const bodies: Placed[] = [];
    const heads: Placed[] = [];
    const barriers: Placed[] = [];
    // 18 stretches of crowd, each ~24 m long, alternating sides with some both-sides.
    for (let s = 0; s < 18; s++) {
      const u0 = 0.015 + s * 0.055;
      if (inStadium(u0) || inStadium(u0 + 0.02)) continue; // the stands are the crowd here
      const sides = s % 3 === 0 ? [1, -1] : [s % 2 === 0 ? 1 : -1];
      for (const side of sides) {
        for (let i = 0; i < 26; i++) {
          const u = u0 + (i / 26) * 0.02;
          const row = i % 2;
          const p = pointAt(u, side * (EDGE + 1.6 + row * 0.9 + r() * 0.3));
          const h = 1.0 + r() * 0.35;
          bodies.push({ pos: p.clone().setY(h / 2 + 0.15), yaw: 0, scale: new THREE.Vector3(0.42, h / 3, 0.42), color: shirts[(r() * shirts.length) | 0] });
          heads.push({ pos: p.clone().setY(h + 0.42), yaw: 0, scale: new THREE.Vector3(0.26, 0.26, 0.26), color: skins[(r() * skins.length) | 0] });
        }
        for (let i = 0; i < 10; i++) {
          const u = u0 + (i / 10) * 0.02;
          barriers.push({
            pos: pointAt(u, side * (EDGE + 0.9)).setY(0.5),
            yaw: yawAt(u),
            scale: new THREE.Vector3(0.12, 1, 2.3),
            color: new THREE.Color(i % 2 === 0 ? "#E4572E" : "#EDEBE4"),
          });
        }
      }
    }
    return { bodies, heads, barriers };
  }, []);
  const bodyGeo = useMemo(() => new THREE.CapsuleGeometry(1, 1, 3, 8), []);
  const headGeo = useMemo(() => new THREE.SphereGeometry(1, 10, 8), []);
  const boxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.9 }), []);
  return (
    <>
      <Instances items={bodies} geometry={bodyGeo} material={mat} />
      <Instances items={heads} geometry={headGeo} material={mat} />
      <Instances items={barriers} geometry={boxGeo} material={mat} />
    </>
  );
};

const Environment = ({ keepout = [] }: { keepout?: Keepout[] }) => (
  <group>
    <Buildings />
    <Trees />
    <Lamps keepout={keepout} />
    <Crowds />
  </group>
);

export default Environment;
