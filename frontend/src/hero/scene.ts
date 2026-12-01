import * as THREE from "three";
import { createCrowd } from "./crowd";
import { createRunner } from "./runner";
import { createTrail } from "./trail";
import { TOWERS, createGround, createTowers, glowTexture, lampLevel } from "./track";

/**
 * Landing hero: a stadium track at night, in plain three.js (no React per
 * frame, no post-processing, no HDR, no shadow maps) so it stays cheap on
 * integrated graphics. Everything bright is an additive sprite or point.
 */
export type HeroScene = {
  start(): void;
  stop(): void;
  captureFrame(): HTMLCanvasElement;
  resize(width: number, height: number): void;
  /** 0 at the top of the page, 1 once the hero has scrolled away. */
  setScroll(progress: number): void;
  /** -1..1 on both axes. */
  setPointer(x: number, y: number): void;
  /** Sprint down the track; resolves when the move is done. */
  launch(): Promise<void>;
  /** Undo a launch (coming back from the Strava page). */
  reset(): void;
  dispose(): void;
};

type Options = {
  canvas: HTMLCanvasElement;
  /** Skip the switch-on sequence (late arrival, or rendering the still). */
  lit?: boolean;
  compact?: boolean;
  onFirstFrame?: () => void;
  /** The device cannot keep up even at reduced resolution. */
  onTooSlow?: () => void;
};

const LAUNCH_MS = 480;

export const createHeroScene = ({ canvas, lit, compact, onFirstFrame, onTooSlow }: Options): HeroScene => {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor("#05040b");
  const maxDpr = Math.min(window.devicePixelRatio || 1, compact ? 1.5 : 1.25);
  renderer.setPixelRatio(maxDpr);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 220);
  const glow = glowTexture();
  const ground = createGround();
  const towers = createTowers(glow);
  const crowd = createCrowd(compact ? 1800 : 4200);
  const runner = createRunner(compact ? 4200 : 8500);
  runner.points.position.x = 0.61; // centre of a lane
  scene.add(ground.mesh, crowd.points, towers.group, runner.points);
  const trail = createTrail(glow);
  scene.add(trail.group);

  const look = new THREE.Vector3();
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let scroll = 0;
  let scrollTarget = 0;
  let launchAt = 0;
  let launchDone: (() => void) | null = null;
  let portrait = false;
  let t = lit ? 10 : 0;
  let last = 0;
  let raf = 0;
  let drawn = false;
  let size = { w: 0, h: 0 };
  let samples: number[] = [];
  let reduced = false;

  // Judge on a median so one hitch (or a busy page load) proves nothing.
  const govern = (ms: number) => {
    if (t < 3 || launchAt) return;
    samples.push(ms);
    if (samples.length < 90) return;
    const median = samples.sort((a, b) => a - b)[45];
    samples = [];
    if (median < 30) return;
    if (!reduced) {
      reduced = true;
      renderer.setPixelRatio(Math.min(maxDpr, 0.75));
      resize(size.w, size.h);
    } else if (median > 45) {
      onTooSlow?.();
    }
  };

  const resize = (w: number, h: number) => {
    if (!w || !h) return;
    size = { w, h };
    renderer.setSize(w, h, false);
    const px = (h / 900) * renderer.getPixelRatio();
    crowd.uniforms.uScale.value = px;
    runner.uniforms.uScale.value = px;
    camera.aspect = w / h;
    portrait = camera.aspect < 0.85;
    trail.setPortrait(portrait);
    camera.fov = portrait ? 46 : 38;
    // Slide the picture so the action clears the headline: right on wide
    // screens, down on phones.
    if (portrait) camera.setViewOffset(w, h, 0, -h * 0.13, w, h);
    else camera.setViewOffset(w, h, -w * 0.15, 0, w, h);
    camera.updateProjectionMatrix();
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (last) govern(now - last);
    const dt = Math.min((now - (last || now)) / 1000, 0.05);
    last = now;
    t += dt;

    const levels = TOWERS.map((tw) => lampLevel(t, tw.at));
    ground.uniforms.uLevels.value = levels;
    towers.setLevels(levels);

    crowd.uniforms.uTime.value = t;
    crowd.uniforms.uWake.value = Math.min(1, Math.max(0, (t - 0.7) / 1.8));

    const arrive = Math.min(1, Math.max(0, (t - 1.1) / 1.5));
    runner.uniforms.uIn.value = arrive;
    ground.uniforms.uRunner.value = arrive;

    let rush = 0;
    if (launchAt) {
      const p = Math.min((now - launchAt) / LAUNCH_MS, 1);
      rush = p * p * p;
      if (p === 1 && launchDone) {
        launchDone();
        launchDone = null;
      }
    }
    runner.uniforms.uRush.value = rush;
    runner.update(t);
    // Draw the route once, over about five seconds, then let it keep pulsing.
    const d = Math.min(1, Math.max(0, (t - 2.2) / 5));
    trail.update(t, d * (2 - d), 1 - rush);
    ground.uniforms.uTravel.value += dt * (5.4 + rush * 26);

    const ease = 1 - Math.exp(-dt / 0.28);
    pointer.x += (pointer.tx - pointer.x) * ease;
    pointer.y += (pointer.ty - pointer.y) * ease;
    scroll += (scrollTarget - scroll) * (1 - Math.exp(-dt / 0.16));

    const dolly = scroll * 5.5 + rush * 13;
    camera.position.set(
      (portrait ? -2.0 : -3.3) + pointer.x * 0.35 + scroll * 1.6 + rush * 1.6,
      1.25 - pointer.y * 0.14 + scroll * 0.9,
      (portrait ? 7.6 : 5.0) - dolly,
    );
    look.set(0.6 + pointer.x * 0.12, 1.35 + scroll * 0.7, -dolly);
    camera.lookAt(look);

    renderer.render(scene, camera);
    if (!drawn) {
      drawn = true;
      onFirstFrame?.();
    }
  };

  return {
    start() {
      if (raf) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    },
    captureFrame() {
      // Copy from the drawing buffer in the same task as this render.
      renderer.render(scene, camera);
      return canvas;
    },
    resize,
    setScroll(p) {
      scrollTarget = p;
    },
    setPointer(x, y) {
      pointer.tx = x;
      pointer.ty = y;
    },
    launch() {
      launchAt = performance.now();
      return new Promise<void>((done) => {
        launchDone = done;
      });
    },
    reset() {
      launchAt = 0;
      launchDone = null;
    },
    dispose() {
      cancelAnimationFrame(raf);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.Material | undefined)?.dispose?.();
      });
      glow.dispose();
      renderer.dispose();
    },
  };
};
