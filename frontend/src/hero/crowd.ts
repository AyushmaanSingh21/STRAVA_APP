import * as THREE from "three";

/**
 * The stands, as phone torches: a bowl of points in one draw call. Each has
 * its own twinkle; a few fire as camera flashes. They wake in a wave as the
 * floodlights come on.
 */
export const createCrowd = (count: number) => {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    // Ellipse of raked seating around the track; denser near the front rows.
    const a = Math.random() * Math.PI * 2;
    const row = Math.pow(Math.random(), 1.35);
    const aisle = Math.abs(((a * 11) / Math.PI) % 1) < 0.07 ? 0.5 : 0;
    const rx = 37 + row * 15;
    const rz = 62 + row * 15;
    pos[i * 3] = Math.sin(a + aisle * 0.05) * rx;
    pos[i * 3 + 1] = 1.6 + row * 8.5 + Math.random() * 0.35;
    pos[i * 3 + 2] = -26 - Math.cos(a + aisle * 0.05) * rz;
    seed[i * 2] = Math.random();
    seed[i * 2 + 1] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("seed", new THREE.BufferAttribute(seed, 2));
  const uniforms = { uTime: { value: 0 }, uWake: { value: 0 }, uScale: { value: 1 } };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec2 seed;
        uniform float uTime, uWake, uScale;
        varying float vA;
        varying vec3 vC;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * (0.5 + seed.x) + seed.y * 40.0) * 0.12;
          p.y += sin(uTime * (0.8 + seed.y) + seed.x * 40.0) * 0.07;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;

          float awake = smoothstep(seed.y, seed.y + 0.12, uWake * 1.12);
          float torch = step(0.62, seed.x) * (0.45 + 0.55 * sin(uTime * (0.6 + seed.y * 1.6) + seed.x * 60.0));
          float flash = step(0.9, seed.y) * pow(max(0.0, sin(uTime * (0.25 + seed.x * 0.4) + seed.x * 80.0)), 160.0);
          vA = awake * (0.13 + max(torch, 0.0) * 0.55 + flash * 1.6);
          vC = mix(vec3(0.62, 0.64, 0.95), vec3(1.0, 0.86, 0.66), step(0.5, fract(seed.x * 7.0)));
          gl_PointSize = uScale * (1.0 + torch * 0.5 + flash * 3.0) * 190.0 / -mv.z;
        }`,
      fragmentShader: `
        varying float vA;
        varying vec3 vC;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = exp(-d * d * 5.0) - 0.0067;
          gl_FragColor = vec4(vC, max(a, 0.0) * vA);
        }`,
    }),
  );
  points.frustumCulled = false;
  return { points, uniforms };
};
