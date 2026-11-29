import * as THREE from "three";
import { TRACK_W, pointAt } from "./course";
import type { Chapter } from "./chapters";

/**
 * Scroll → race mapping with PIT STOPS.
 *
 * The scroll (p, 0..1) is split into alternating segments:
 *   RUN   – the runner moves along the course (u changes, focus = 0)
 *   STOP  – the runner holds at a billboard (u fixed) while `focus` rises
 *           0→1, holds, and falls back to 0: the camera turns to the board
 *           and its card is presented.
 * Everything is a pure function of p, so scrolling backwards replays it in
 * reverse and nothing can get stuck half-animated.
 */

/** Scroll share of one pit stop, relative to running the whole course (=1). */
const STOP_WEIGHT = 0.11;
/** Where the camera parks: this far (in u) before the chapter's gantry. */
const STOP_BEFORE = 0.03;
/** The camera never runs past this, so there is always track ahead to look at. */
export const END_U = 0.985;

/** Billboard placement (shared by the 3D board and the camera's look target). */
export const BOARD_LATERAL = TRACK_W / 2 + 6.5;
export const boardU = (c: Chapter) => Math.max(0, c.u - 0.012);
export const boardPosition = (c: Chapter, out = new THREE.Vector3()) =>
  pointAt(boardU(c), c.side * BOARD_LATERAL, out).setY(5.2);

type Seg = { p0: number; p1: number; u0: number; u1: number; stop: number | null };

let segs: Seg[] = [];

export const buildTimeline = (chapters: Chapter[]) => {
  const stops = chapters.map((c) => Math.max(0.004, c.u - STOP_BEFORE));
  const raw: Omit<Seg, "p0" | "p1">[] = [];
  let u = 0;
  stops.forEach((s, i) => {
    if (s > u) raw.push({ u0: u, u1: s, stop: null });
    raw.push({ u0: s, u1: s, stop: i });
    u = s;
  });
  raw.push({ u0: u, u1: END_U, stop: null });

  const weight = (r: Omit<Seg, "p0" | "p1">) => (r.stop === null ? r.u1 - r.u0 : STOP_WEIGHT);
  const total = raw.reduce((s, r) => s + weight(r), 0);
  let p = 0;
  segs = raw.map((r) => {
    const p0 = p;
    p += weight(r) / total;
    return { ...r, p0, p1: p };
  });
  segs[segs.length - 1].p1 = 1;
};

/** Smooth 0→1→0 envelope across a pit stop: ease in, hold, ease out. */
const envelope = (t: number) => {
  const ease = (x: number) => x * x * (3 - 2 * x);
  if (t < 0.3) return ease(t / 0.3);
  if (t > 0.78) return ease((1 - t) / 0.22);
  return 1;
};

export type RaceSample = { u: number; focus: number; stop: number | null; lastStop: number };

/** Where the runner is for scroll progress p. */
export const sampleRace = (p: number): RaceSample => {
  if (!segs.length) return { u: p * END_U, focus: 0, stop: null, lastStop: 0 };
  const pp = THREE.MathUtils.clamp(p, 0, 1);
  let lastStop = 0;
  for (const s of segs) {
    if (s.stop !== null && pp >= s.p0) lastStop = s.stop;
    if (pp <= s.p1) {
      const t = s.p1 > s.p0 ? (pp - s.p0) / (s.p1 - s.p0) : 0;
      if (s.stop !== null) return { u: s.u0, focus: envelope(t), stop: s.stop, lastStop };
      // Runs ease out of / into each stop so the camera never jolts.
      const e = t * t * (3 - 2 * t);
      return { u: s.u0 + (s.u1 - s.u0) * (0.25 * t + 0.75 * e), focus: 0, stop: null, lastStop };
    }
  }
  return { u: END_U, focus: 0, stop: null, lastStop };
};

/** Scroll position (0..1) of a chapter's pit stop peak — for jump links. */
export const stopProgress = (index: number) => {
  const s = segs.find((g) => g.stop === index);
  return s ? s.p0 + (s.p1 - s.p0) * 0.5 : 0;
};
