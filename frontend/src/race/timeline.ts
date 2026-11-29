import * as THREE from "three";
import { TRACK_W, pointAt } from "./course";
import type { Chapter } from "./chapters";

/**
 * Scroll → race mapping.
 *
 * The runner's position is LINEAR in scroll (u = p · END_U): the run always
 * moves at exactly the speed you scroll, with no stops and no speed changes.
 * Each chapter's card is a pure function of how close the runner is to its
 * billboard: it fades/rises in on approach, stays while passing, and eases
 * out behind — at whatever speed you're scrolling. Scrubbing back replays it.
 */

/** The camera never runs past this, so there is always track ahead to look at. */
export const END_U = 0.985;

/** Billboard placement (shared by the 3D board and the camera's glance). */
export const BOARD_LATERAL = TRACK_W / 2 + 6.5;
export const boardU = (c: Chapter) => Math.max(0, c.u - 0.012);
export const boardPosition = (c: Chapter, out = new THREE.Vector3()) =>
  pointAt(boardU(c), c.side * BOARD_LATERAL, out).setY(5.2);

/** Card window relative to the board, in course units (u). */
const IN_START = -0.075; // starts appearing
const IN_FULL = -0.045; // fully shown
const OUT_START = 0.0; // passing the board: start leaving
const OUT_END = 0.022; // gone

const smoother = (e0: number, e1: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10); // smootherstep: zero velocity AND acceleration at the ends
};

let boards: number[] = [];

export const buildTimeline = (chapters: Chapter[]) => {
  boards = chapters.map(boardU);
};

export type RaceSample = { u: number; focus: number; stop: number | null; lastStop: number };

/** Where the runner is, and which card is showing, for scroll progress p. */
export const sampleRace = (p: number): RaceSample => {
  const u = THREE.MathUtils.clamp(p, 0, 1) * END_U;
  let stop: number | null = null;
  let focus = 0;
  let lastStop = 0;
  boards.forEach((b, i) => {
    const d = u - b;
    if (d >= IN_START) lastStop = i;
    const f = smoother(IN_START, IN_FULL, d) * (1 - smoother(OUT_START, OUT_END, d));
    if (f > focus) { focus = f; stop = i; }
  });
  return { u, focus, stop, lastStop };
};

/** Scroll position (0..1) where a chapter's card is fully shown — for jump links. */
export const stopProgress = (index: number) =>
  boards[index] === undefined ? 0 : THREE.MathUtils.clamp((boards[index] - 0.02) / END_U, 0, 1);
