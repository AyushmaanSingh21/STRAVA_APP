import * as THREE from "three";

/**
 * The run becomes the line: a light trail that leaves the runner's heels,
 * follows the lane, lifts off the track and draws a GPS route in the night.
 */

/** Street-grid loop in route space (x right, y up), not anyone's real run. */
const ROUTE: [number, number][] = [
  [0, 0], [0.5, 0.9], [0.1, 1.7], [0.6, 2.2], [0.5, 3.1], [1.3, 3.4], [1.5, 4.3],
  [2.6, 4.5], [3.3, 4.1], [4.3, 4.4], [5.4, 4.2], [6.0, 4.6], [7.1, 4.3], [7.3, 3.5],
  [8.2, 3.2], [8.0, 2.4], [7.1, 2.2], [6.9, 1.5], [5.9, 1.6], [5.3, 2.3], [4.4, 2.1],
  [4.2, 1.3], [3.2, 1.1], [2.7, 1.8], [2.0, 1.5],
];

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Wide screens draw it in the open sky on the right; phones behind the runner. */
const buildCurve = (portrait: boolean) => {
  const o = portrait ? V(3.7, 1.9, -15) : V(7.6, 3.5, -15);
  const sx = portrait ? 0.58 : 0.8;
  const sy = portrait ? 0.56 : 0.72;
  // A smooth sweep off the track, then crisp street corners in the sky.
  const sweep = new THREE.CatmullRomCurve3(
    [
      V(0.61, 0.1, -0.35),
      V(0.62, 0.06, -3),
      V(1.0, 0.1, -6),
      V(portrait ? 1.9 : 2.5, 0.35, -9.5),
      V(portrait ? 2.8 : 4.9, portrait ? 0.8 : 1.3, -13),
      V(portrait ? 3.4 : 6.8, portrait ? 1.4 : 2.5, -14.8),
    ],
    false,
    "centripetal",
  );
  return new THREE.CatmullRomCurve3(
    [
      ...sweep.getSpacedPoints(40),
      ...ROUTE.map(([x, y]) => V(o.x + x * sx, o.y + y * sy, o.z)),
    ],
    false,
    "catmullrom",
    0.18,
  );
};

export const createTrail = (glow: THREE.Texture) => {
  let layout: boolean | null = null;
  let curve = buildCurve(false);
  const uniforms = { uDraw: { value: 0 }, uTime: { value: 0 }, uFade: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying float vU;
      varying float vRim;
      void main() {
        vU = uv.x;
        // Unit tube: thin it per distance so the line keeps an even weight.
        vec4 c = modelViewMatrix * vec4(position - normal, 1.0);
        vec3 p = position - normal + normal * (0.008 + 0.0019 * -c.z);
        vec3 n = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vRim = abs(dot(n, normalize(mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform float uDraw, uTime, uFade;
      varying float vU, vRim;
      void main() {
        if (vU > uDraw) discard;
        float pulse = pow(0.5 + 0.5 * cos((vU * 5.0 - uTime * 0.45) * 6.2832), 14.0);
        float tip = exp(-(uDraw - vU) * 60.0);
        vec3 c = mix(vec3(1.0, 0.55, 0.14), vec3(1.0, 0.9, 0.7), clamp(pulse * 0.8 + tip, 0.0, 1.0));
        float a = (0.72 + 0.5 * pulse + tip) * (0.35 + 0.65 * vRim) * smoothstep(0.0, 0.015, vU);
        gl_FragColor = vec4(c, a * uFade);
      }`,
  });
  const tube = new THREE.Mesh(new THREE.BufferGeometry(), material);
  tube.frustumCulled = false;

  const headMat = new THREE.SpriteMaterial({
    map: glow, color: "#ffcf8a", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const head = new THREE.Sprite(headMat);
  head.scale.setScalar(1.1);

  const group = new THREE.Group();
  group.add(tube, head);
  return {
    group,
    setPortrait(portrait: boolean) {
      if (layout === portrait) return;
      layout = portrait;
      curve = buildCurve(portrait);
      tube.geometry.dispose();
      tube.geometry = new THREE.TubeGeometry(curve, 420, 1, 5, false);
    },
    update(time: number, draw: number, fade: number) {
      uniforms.uTime.value = time;
      uniforms.uDraw.value = draw;
      uniforms.uFade.value = fade;
      curve.getPointAt(Math.min(1, Math.max(0, draw)), head.position);
      headMat.opacity = draw > 0.01 ? fade * (0.75 + 0.25 * Math.sin(time * 5)) : 0;
    },
  };
};
