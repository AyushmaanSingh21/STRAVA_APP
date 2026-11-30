import * as THREE from "three";

/**
 * A runner made of light. The skeleton is posed procedurally each frame on the
 * CPU (18 joints); every point belongs to a bone and is placed on it in the
 * vertex shader, so thousands of points cost one draw call.
 * Local axes: +z is the direction of travel, +y up, +x the runner's left.
 */
const J = {
  head: 0, neck: 1, chest: 2, pelvis: 3,
  hipL: 4, kneeL: 5, ankleL: 6, toeL: 7,
  hipR: 8, kneeR: 9, ankleR: 10, toeR: 11,
  shoL: 12, elbL: 13, handL: 14,
  shoR: 15, elbR: 16, handR: 17,
} as const;
const JOINTS = 18;

/** [from, to, radius at from, radius at to, share of the points] */
const BONES: [number, number, number, number, number][] = [
  [J.head, J.head, 0.105, 0.105, 9],
  [J.neck, J.head, 0.05, 0.05, 2],
  [J.chest, J.neck, 0.13, 0.065, 8],
  [J.pelvis, J.chest, 0.12, 0.15, 15],
  [J.shoL, J.shoR, 0.065, 0.065, 6],
  [J.hipL, J.hipR, 0.1, 0.1, 6],
  [J.hipL, J.kneeL, 0.1, 0.062, 11],
  [J.kneeL, J.ankleL, 0.066, 0.034, 8],
  [J.ankleL, J.toeL, 0.04, 0.026, 4],
  [J.hipR, J.kneeR, 0.1, 0.062, 11],
  [J.kneeR, J.ankleR, 0.066, 0.034, 8],
  [J.ankleR, J.toeR, 0.04, 0.026, 4],
  [J.shoL, J.elbL, 0.052, 0.04, 6],
  [J.elbL, J.handL, 0.04, 0.034, 6],
  [J.shoR, J.elbR, 0.052, 0.04, 6],
  [J.elbR, J.handR, 0.04, 0.034, 6],
];

const THIGH = 0.43;
const SHIN = 0.43;
const FOOT = 0.19;
const UPPER = 0.29;
const FORE = 0.27;
/** Steps per second (about 165 a minute). */
const CADENCE = 2.75;

const pose = (time: number, out: THREE.Vector3[]) => {
  const phase = time * CADENCE * Math.PI;
  const legs = [0, Math.PI].map((shift) => {
    const a = phase + shift;
    const thigh = 0.22 + 0.82 * Math.sin(a);
    const bend = 0.28 + 1.75 * Math.pow((1 + Math.cos(a - 0.3)) / 2, 1.7);
    const shin = thigh - bend;
    const foot = shin + 1.42 + 0.35 * Math.sin(a + 0.4);
    return {
      knee: [-Math.cos(thigh) * THIGH, Math.sin(thigh) * THIGH],
      ankle: [-Math.cos(shin) * SHIN, Math.sin(shin) * SHIN],
      toe: [-Math.cos(foot) * FOOT, Math.sin(foot) * FOOT],
    };
  });
  const lowest = Math.min(
    ...legs.flatMap((l) => [l.knee[0] + l.ankle[0], l.knee[0] + l.ankle[0] + l.toe[0]]),
  );
  // Never let a foot through the track; allow a short flight between steps.
  const hipY = Math.max(0.9 + 0.035 * Math.sin(phase * 2 + 0.6), 0.02 - lowest);
  const lean = 0.17;
  const put = (j: number, x: number, y: number, z: number) => out[j].set(x, y, z);

  put(J.pelvis, 0, hipY, 0);
  legs.forEach((l, i) => {
    const side = i === 0 ? 1 : -1;
    const hz = side * 0.045 * Math.sin(phase);
    const base = i === 0 ? J.hipL : J.hipR;
    const hx = side * 0.095;
    const ky = hipY + l.knee[0];
    const kz = hz + l.knee[1];
    put(base, hx, hipY, hz);
    put(base + 1, hx * 0.95, ky, kz);
    put(base + 2, hx * 0.65, ky + l.ankle[0], kz + l.ankle[1]);
    put(base + 3, hx * 0.65, ky + l.ankle[0] + l.toe[0], kz + l.ankle[1] + l.toe[1]);
  });

  const spineY = (d: number) => hipY + Math.cos(lean) * d;
  const spineZ = (d: number) => Math.sin(lean) * d;
  put(J.chest, 0, spineY(0.34), spineZ(0.34));
  put(J.neck, 0, spineY(0.54), spineZ(0.54));
  put(J.head, 0, spineY(0.73), spineZ(0.73) + 0.035);

  [1, -1].forEach((side, i) => {
    // Arms swing opposite to the leg on the same side.
    const s = -side * Math.sin(phase);
    const base = i === 0 ? J.shoL : J.shoR;
    const sx = side * 0.185;
    const sy = spineY(0.47);
    const sz = spineZ(0.53) + s * 0.04;
    const upper = -0.2 + 0.78 * s;
    const ex = sx + side * 0.07;
    const ey = sy - Math.cos(upper) * UPPER;
    const ez = sz + Math.sin(upper) * UPPER;
    const fore = upper + 1.5 + 0.25 * s;
    put(base, sx, sy, sz);
    put(base + 1, ex, ey, ez);
    put(base + 2, ex - side * 0.1, ey - Math.cos(fore) * FORE, ez + Math.sin(fore) * FORE);
  });
};

export const createRunner = (count: number) => {
  const total = BONES.reduce((s, b) => s + b[4], 0);
  const bone = new Float32Array(count * 2);
  const along = new Float32Array(count * 4); // t, radius, angle, seed
  const dir = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  let k = 0;
  BONES.forEach(([a, b, ra, rb, share], bi) => {
    const n = bi === BONES.length - 1 ? count - k : Math.round((share / total) * count);
    for (let i = 0; i < n && k < count; i++, k++) {
      const t = Math.random();
      // Mostly on the surface, so limbs read as solid shapes rather than fog.
      const r = (ra + (rb - ra) * t) * (0.72 + 0.28 * Math.sqrt(Math.random()));
      bone.set([a, b], k * 2);
      along.set([t, r, Math.random() * Math.PI * 2, Math.random()], k * 4);
      v.randomDirection();
      dir.set([v.x, v.y * 1.18, v.z], k * 3);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(dir, 3));
  geo.setAttribute("bone", new THREE.BufferAttribute(bone, 2));
  geo.setAttribute("along", new THREE.BufferAttribute(along, 4));

  const joints = Array.from({ length: JOINTS }, () => new THREE.Vector3());
  const uniforms = {
    uJ: { value: joints },
    uTime: { value: 0 },
    uScale: { value: 1 },
    uIn: { value: 0 },
    uRush: { value: 0 },
  };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec2 bone;
        attribute vec4 along;
        uniform vec3 uJ[${JOINTS}];
        uniform float uTime, uScale, uIn, uRush;
        varying float vA, vHot;
        void main() {
          vec3 A = uJ[int(bone.x + 0.5)];
          vec3 B = uJ[int(bone.y + 0.5)];
          vec3 p;
          if (bone.x == bone.y) {
            p = A + position * along.y;
          } else {
            vec3 d = normalize(B - A);
            vec3 s = normalize(cross(d, abs(d.x) > 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
            vec3 q = cross(d, s);
            p = mix(A, B, along.x) + (s * cos(along.z) + q * sin(along.z)) * along.y;
          }

          // A share of the points keeps shaking loose and streaming behind.
          float shed = step(0.84, along.w);
          float life = fract(uTime * (0.7 + along.w) + along.w * 61.0);
          float drift = shed * life;
          p.z -= drift * (0.9 + 1.5 * fract(along.w * 17.0)) * (1.0 + uRush * 4.0);
          p.x += drift * sin(along.z * 3.0 + uTime) * 0.14;
          p.y += drift * (sin(along.w * 91.0) * 0.2 + 0.05);

          // Assemble from scattered points as the lights come up.
          float arrive = smoothstep(along.w * 0.5, along.w * 0.5 + 0.5, uIn);
          p += (1.0 - arrive) * (position * 1.6 + vec3(0.0, 0.5, -2.5));

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float spark = step(0.965, fract(along.w * 23.0));
          vHot = spark;
          vA = arrive * mix(0.62, 0.85 * (1.0 - life), shed);
          gl_PointSize = uScale * mix(17.0, 30.0, spark) * (1.0 - 0.35 * drift) / -mv.z;
        }`,
      fragmentShader: `
        varying float vA, vHot;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = max(exp(-d * d * 4.0) - 0.018, 0.0);
          vec3 c = mix(vec3(1.0, 0.58, 0.16), vec3(1.0, 0.93, 0.78), vHot);
          gl_FragColor = vec4(c, a * vA);
        }`,
    }),
  );
  points.frustumCulled = false;
  return {
    points,
    uniforms,
    update(time: number) {
      pose(time, joints);
      uniforms.uTime.value = time;
    },
  };
};
