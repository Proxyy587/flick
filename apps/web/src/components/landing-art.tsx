"use client";
import { useEffect, useRef } from "react";

/** Original procedural art: an ordered-dither (Bayer) field drawn on a canvas. Two pieces only, so the page never repeats an image. */
export type ArtKind = "horizon" | "waves";
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const PALETTE: Record<ArtKind, { base: string; dot: string; glow: string }> = {
  horizon: { base: "#1d34d8", dot: "#7d93ff", glow: "#c9d3ff" },
  waves: { base: "#b9461a", dot: "#ff9a5c", glow: "#ffe0b8" },
};
const field = (kind: ArtKind, u: number, v: number) => {
  if (kind === "horizon") { // a low sun and layered dune bands
    const d = Math.hypot((u - 0.62) * 1.7, v - 0.78), sun = Math.max(0, 1 - d * 2.2);
    const dunes = 0.5 + 0.5 * Math.sin(v * 22 + Math.sin(u * 5 + v * 3) * 1.8);
    return Math.min(1, sun * 0.9 + dunes * 0.22 * v + (1 - v) * (1 - v) * 0.55 + v * 0.12);
  }
  const w = Math.sin(u * 9 + Math.sin(v * 4.5) * 2.4) * 0.5 + Math.sin(v * 13 - u * 3) * 0.25;
  return Math.max(0, Math.min(1, 0.42 + w * 0.5 + (u - 0.5) * 0.25 - (v - 0.5) * 0.15));
};

export function paintArt(c: HTMLCanvasElement, kind: ArtKind, cell = 7) {
  const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
  const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell); c.width = cols; c.height = rows;
  const g = c.getContext("2d"); if (!g) return; const p = PALETTE[kind];
  g.fillStyle = p.base; g.fillRect(0, 0, cols, rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const f = field(kind, x / cols, y / rows), t = (BAYER[(y % 4) * 4 + (x % 4)]! + 0.5) / 16;
    if (f > t) { g.fillStyle = f > 0.78 && f * 0.9 > t ? p.glow : p.dot; g.fillRect(x, y, 1, 1); }
  }
}

/** Fills its (positioned) parent. Pixel-snapped via CSS image-rendering. */
export function ArtCanvas({ kind, cell }: { kind: ArtKind; cell?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; const draw = () => paintArt(c, kind, cell ?? (innerWidth < 640 ? 5 : 7));
    draw(); const ro = new ResizeObserver(draw); ro.observe(c); return () => ro.disconnect();
  }, [kind, cell]);
  return <canvas ref={ref} className="art" aria-hidden="true" style={{ background: PALETTE[kind].base }} />;
}
export const artBase = (k: ArtKind) => PALETTE[k].base;
