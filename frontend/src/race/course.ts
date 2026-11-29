import * as THREE from "three";

/**
 * The course: one long, gently winding track laid out in the XZ plane.
 * Everything in the world (camera, lane lines, gantries, billboards, km
 * markers, crowds) is positioned by a 0..1 parameter along this curve, so
 * "scroll progress" and "distance run" are the same number.
 */

// Control points (x, z). y is always 0 — the track is flat; hills are a later idea.
const CONTROL: [number, number][] = [
  [0, 0], [0, -60], [12, -130], [38, -200], [30, -280], [-6, -350],
  [-40, -420], [-46, -500], [-18, -570], [26, -640], [52, -720],
  [44, -800], [6, -870], [-30, -950], [-36, -1030], [-10, -1100], [0, -1160],
];

export const curve = new THREE.CatmullRomCurve3(
  CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  false,
  "centripetal",
);

export const COURSE_LENGTH = curve.getLength();

/** Course ranges (u) that are stadium (grandstands + floodlights). */
export const STADIUM_ZONES: [number, number][] = [
  [0.0, 0.075],
  [0.9, 1.0],
];
export const inStadium = (u: number) => STADIUM_ZONES.some(([a, b]) => u >= a && u <= b);

/** Track geometry constants (world units ≈ metres). */
export const LANES = 8;
export const LANE_W = 1.22;
export const TRACK_W = LANES * LANE_W;
/** Lateral offset of "our" lane (lane 4) from the centre line. */
export const RUNNER_OFFSET = -0.5 * LANE_W;

const _p = new THREE.Vector3();
const _t = new THREE.Vector3();

/** Point on the course at u (0..1), shifted sideways by `offset` metres (left = negative). */
export const pointAt = (u: number, offset = 0, out = new THREE.Vector3()) => {
  const uu = THREE.MathUtils.clamp(u, 0, 1);
  curve.getPointAt(uu, _p);
  curve.getTangentAt(uu, _t);
  // Right-hand normal in the XZ plane.
  out.set(_p.x - _t.z * offset, 0, _p.z + _t.x * offset);
  return out;
};

/** Unit tangent (direction of travel) at u. */
export const tangentAt = (u: number, out = new THREE.Vector3()) =>
  curve.getTangentAt(THREE.MathUtils.clamp(u, 0, 1), out);

/** Yaw (rotation about Y) that faces along the course at u. */
export const yawAt = (u: number) => {
  tangentAt(u, _t);
  return Math.atan2(-_t.x, -_t.z);
};

/**
 * A flat ribbon following the curve between lateral offsets [left, right].
 * Used for the track surface, lane lines, kerbs and the glowing pace line.
 */
export const ribbonGeometry = (left: number, right: number, segments = 900, y = 0) => {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    pointAt(u, left, a);
    pointAt(u, right, b);
    pos.push(a.x, y, a.z, b.x, y, b.z);
    uv.push(0, u * COURSE_LENGTH, 1, u * COURSE_LENGTH);
    if (i < segments) {
      const k = i * 2;
      // Counter-clockwise seen from above, so the faces (and normals) point up.
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};
