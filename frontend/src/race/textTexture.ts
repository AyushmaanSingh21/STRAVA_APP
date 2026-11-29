import { useEffect, useState } from "react";
import * as THREE from "three";

/**
 * In-world text drawn ONCE into a canvas texture (site fonts included), instead
 * of live DOM elements re-projected every frame. Waits for the web fonts so
 * the first draw isn't in a fallback face.
 */
const FONTS = ['400 100px "Anton"', '400 100px "Condiment"', '700 100px "JetBrains Mono"', '500 100px "JetBrains Mono"'];
let fontsReady: Promise<unknown> | null = null;
const whenFontsReady = () =>
  (fontsReady ??= Promise.all(FONTS.map((f) => document.fonts.load(f))).catch(() => undefined));

export const useTextTexture = (
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  deps: unknown[],
) => {
  const [tex, setTex] = useState<THREE.CanvasTexture | null>(null);
  useEffect(() => {
    let alive = true;
    let made: THREE.CanvasTexture | null = null;
    whenFontsReady().then(() => {
      if (!alive) return;
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d")!;
      draw(ctx, width, height);
      made = new THREE.CanvasTexture(c);
      made.colorSpace = THREE.SRGBColorSpace;
      made.anisotropy = 8;
      setTex(made);
    });
    return () => {
      alive = false;
      made?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return tex;
};

/** Fit a single line of text into maxWidth by shrinking the font size. */
export const fitFont = (ctx: CanvasRenderingContext2D, text: string, family: string, start: number, maxWidth: number) => {
  let size = start;
  ctx.font = `${size}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && size > 10) {
    size -= 4;
    ctx.font = `${size}px ${family}`;
  }
  return size;
};

/** Greedy word-wrap into at most `maxLines` lines. */
export const wrapLines = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number) => {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxWidth) line = next;
    else {
      if (line) lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
};
