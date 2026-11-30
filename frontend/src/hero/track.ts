import * as THREE from "three";

/** Floodlight towers: position of the lamp bank and when it switches on (s). */
export const TOWERS = [
  { pos: new THREE.Vector3(9, 17, -54), at: 0.5 },
  { pos: new THREE.Vector3(14.5, 14, -36), at: 0.95 },
  { pos: new THREE.Vector3(27.5, 13, -26), at: 1.35 },
  { pos: new THREE.Vector3(33, 17, -12), at: 1.7 },
];

/** Brightness of a bank t seconds after the scene starts: strike, dip, hold. */
export const lampLevel = (t: number, at: number) => {
  const x = t - at;
  if (x <= 0) return 0;
  if (x < 0.07) return 0.8;
  if (x < 0.15) return 0.25;
  return Math.min(1, 0.45 + (x - 0.15) * 1.6);
};

/**
 * Ground in one draw call: red track, amber lane lines, infield, and the wet
 * reflections. The reflection is a mirrored-ray lobe per lamp bank, stretched
 * vertically, so there is no second render of the scene.
 */
export const createGround = () => {
  const uniforms = {
    uTravel: { value: 0 },
    uLamps: { value: TOWERS.map((t) => t.pos) },
    uLevels: { value: TOWERS.map(() => 0) },
    uRunner: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform float uTravel, uRunner;
      uniform vec3 uLamps[4];
      uniform float uLevels[4];
      varying vec3 vW;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float stripe(float x, float w) {
        float aa = fwidth(x) + 0.0005;
        return 1.0 - smoothstep(w, w + aa, abs(x));
      }

      void main() {
        const float LANE = 1.22;
        float half_ = LANE * 4.0;
        float dist = length(vW - cameraPosition);
        float inTrack = 1.0 - smoothstep(half_, half_ + 0.04, abs(vW.x));

        // The runner stays put and the ground slides away beneath them.
        vec2 g = vec2(vW.x, vW.z + uTravel);
        float grain = mix(noise(g * 22.0), 0.5, smoothstep(6.0, 22.0, dist));
        float patches = noise(g * vec2(0.9, 0.35));

        vec3 track = vec3(0.30, 0.060, 0.036) * (0.8 + 0.4 * grain);
        vec3 field = vec3(0.007, 0.017, 0.011) * (0.7 + 0.6 * patches);
        vec3 albedo = mix(field, track, inTrack);

        // Lane lines plus a tick every 10 m, which is what shows the speed.
        float lane = abs(fract(vW.x / LANE + 0.5) - 0.5) * LANE;
        float line = stripe(lane, 0.028) * step(abs(vW.x), half_ + 0.05);
        float tick = stripe(mod(g.y, 10.0) - 5.0, 0.05) * inTrack * step(0.36, abs(fract(vW.x / LANE) - 0.5));
        float paint = max(line, tick * 0.85);
        paint *= 1.0 - 0.6 * smoothstep(30.0, 75.0, dist);

        vec3 V = normalize(vW - cameraPosition);
        float ripple = (noise(g * 5.0) - 0.5) * 0.06 * exp(-dist * 0.06);
        vec3 N = normalize(vec3(ripple, 1.0, ripple * 0.6));
        vec3 R = reflect(V, N);
        float fres = 0.12 + 0.88 * pow(1.0 - max(dot(-V, N), 0.0), 3.0);
        float wet = mix(0.18, 0.55 + 0.6 * patches, inTrack);

        vec3 diffuse = vec3(0.0);
        vec3 spec = vec3(0.0);
        vec3 cool = vec3(0.82, 0.89, 1.0);
        for (int i = 0; i < 4; i++) {
          vec3 L = uLamps[i] - vW;
          float d = length(L);
          L /= d;
          diffuse += cool * uLevels[i] * max(L.y, 0.0) * 620.0 / (d * d + 120.0);
          float side = dot(R.xz / max(length(R.xz), 1e-3), vec2(-L.z, L.x) / max(length(L.xz), 1e-3));
          float tall = R.y - L.y;
          spec += cool * uLevels[i] * exp(-side * side * 900.0 - tall * tall * 11.0);
        }

        // The light runner spills amber onto their own lane.
        vec2 rd = vec2(vW.x - 0.61, vW.z * 0.55);
        float spill = uRunner * exp(-dot(rd, rd) * 0.5);

        vec3 col = albedo * (0.10 + diffuse * 0.55);
        col = mix(col, vec3(1.0, 0.72, 0.30) * (0.10 + dot(diffuse, vec3(0.2))), paint * 0.85);
        col += spec * fres * wet * 0.75;
        col += vec3(1.0, 0.60, 0.20) * spill * (0.22 + 0.25 * inTrack);

        vec3 haze = vec3(0.0016, 0.0013, 0.0034);
        col = mix(col, haze, smoothstep(16.0, 70.0, dist));
        col = col / (col + 0.85) * 1.5;
        gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(180, 160).rotateX(-Math.PI / 2), material);
  mesh.position.z = -50;
  mesh.frustumCulled = false;
  return { mesh, uniforms };
};

/** Round soft glow used by every sprite in the hero (drawn once). */
export const glowTexture = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.14, "rgba(255,255,255,0.62)");
  grad.addColorStop(0.42, "rgba(255,255,255,0.14)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
};

/** Masts, lamp grids, halos and faint beams for the four towers. */
export const createTowers = (glow: THREE.Texture) => {
  const group = new THREE.Group();
  const mastMat = new THREE.MeshBasicMaterial({ color: "#0d0c16" });
  const towers = TOWERS.map(({ pos }) => {
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.4, pos.y, 0.4), mastMat);
    mast.position.set(pos.x, pos.y / 2 - 1.2, pos.z - 0.6);
    group.add(mast);

    const bulbs = new Float32Array(5 * 3 * 3);
    let k = 0;
    for (let y = 0; y < 3; y++) {
      for (let x = 0; x < 5; x++) {
        bulbs[k++] = pos.x + (x - 2) * 0.95;
        bulbs[k++] = pos.y + (y - 1) * 0.95;
        bulbs[k++] = pos.z;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(bulbs, 3));
    const lampMat = new THREE.PointsMaterial({
      map: glow, size: 3.0, color: "#f2f6ff", transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    group.add(new THREE.Points(geo, lampMat));

    const haloMat = new THREE.SpriteMaterial({
      map: glow, color: "#8fa6e8", transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.position.copy(pos);
    halo.scale.setScalar(26);
    group.add(halo);
    return { lampMat, haloMat };
  });
  return {
    group,
    setLevels(levels: number[]) {
      towers.forEach((t, i) => {
        t.lampMat.opacity = levels[i];
        t.haloMat.opacity = levels[i] * 0.42;
      });
    },
  };
};
