"use client";
import { useEffect, useRef } from "react";

/** Original procedural art: ordered (Bayer 8x8) dither drawn once on a canvas, deterministic, no loop. */
export type SceneKind = "dusk" | "ember" | "sky";
const bayer8 = (() => { let m = [0]; for (let n = 1; n < 8; n *= 2) { const o = n * 2, r: number[] = new Array(o * o); for (let y = 0; y < o; y++) for (let x = 0; x < o; x++) { const q = (y >= n ? 2 : 0) + (x >= n ? 1 : 0), base = m[(y % n) * n + (x % n)]! * 4; r[y * o + x] = base + [0, 2, 3, 1][q]!; } m = r; } return m; })();
const th = (x: number, y: number) => (bayer8[(y & 7) * 8 + (x & 7)]! + 0.5) / 64;

/** Tones from darkest to lightest (four steps, so the ordered dither reads as soft gradients). */
export const SCENES: Record<SceneKind, string[]> = {
  dusk: ["#0f1530", "#1f2d7a", "#5b73e6", "#f4f1ec"],
  sky: ["#2447e8", "#4f78f5", "#a9c4ff", "#f4f1ec"],
  ember: ["#1c1b19", "#4a3a31", "#a8806a", "#f4f1ec"],
};
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const cloud = (u: number, v: number, cx: number, cy: number, w: number) => { const dx = (u - cx) / w, dy = (v - cy) / (w * 0.22); const bumps = 0.55 + 0.25 * Math.sin(dx * 9) + 0.2 * Math.sin(dx * 17 + 1); return Math.max(0, 1 - (dx * dx * 0.9 + dy * dy / Math.max(0.2, bumps))); };

/** Brightness 0..1 for the sky and hills; hills are near-solid steps so the shapes stay readable. */
function value(kind: SceneKind, u: number, v: number, aspect: number) {
  const horizon = 0.76, sx = kind !== "ember" ? 0.74 : 0.26;
  for (let i = 2; i >= 0; i--) {
    const base = horizon + 0.03 + i * 0.075, a = 0.03 + i * 0.012;
    const h = base - a * (Math.sin(u * (3.1 + i * 1.7) + i * 2.3 + (kind === "ember" ? 2 : 0)) + 0.5 * Math.sin(u * (7.3 + i * 2.1) + i));
    if (v > h) return [0.3, 0.18, 0.07][i]! + (v - h) * 0.25 * (i === 2 ? 0 : 1);
  }
  const d = Math.hypot((u - sx) * aspect, v - 0.66), sun = d < 0.06 ? 1.3 : 0, glow = Math.max(0, 1 - d / 0.5) ** 2 * 0.3;
  const sky = 0.1 + Math.max(0, v / horizon) ** 1.5 * 0.74;
  const c = Math.max(cloud(u, v, 0.18, 0.46, 0.13), cloud(u, v, 0.55, 0.62, 0.09), cloud(u, v, 0.9, 0.4, 0.1)) * 0.22;
  return Math.min(1.4, sky + glow + sun + c);
}

export function paintScene(c: HTMLCanvasElement, kind: SceneKind, cell: number) {
  const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
  const cols = Math.ceil(w / cell), rows = Math.ceil(h / cell); c.width = cols; c.height = rows;
  const g = c.getContext("2d"); if (!g) return; const tones = SCENES[kind], aspect = cols / rows;
  const img = g.createImageData(cols, rows), rgb = tones.map((t) => [1, 3, 5].map((i) => parseInt(t.slice(i, i + 2), 16)));
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const f = value(kind, x / cols, y / rows, aspect), lv = Math.max(0, Math.min(3, Math.floor(f * 3 + th(x, y) - 0.5))), p = rgb[lv]!, o = (y * cols + x) * 4;
    img.data[o] = p[0]!; img.data[o + 1] = p[1]!; img.data[o + 2] = p[2]!; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

/** Fills its (positioned) parent. Pixel-snapped via CSS image-rendering. Drawn on mount and on resize, never animated. */
export function Scene({ kind, cell }: { kind: SceneKind; cell?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; let last = 0;
    const draw = () => { const w = c.clientWidth; if (w === last) return; last = w; paintScene(c, kind, cell ?? (w < 640 ? 4 : 6)); };
    draw(); const ro = new ResizeObserver(draw); ro.observe(c); return () => ro.disconnect();
  }, [kind, cell]);
  return <canvas ref={ref} className="l-scene" aria-hidden="true" style={{ background: SCENES[kind][0] }} />;
}

/** A strip of coarse square pixels, dense on one edge and sparse on the other, for the dark band. */
export function EdgeStrip({ side }: { side: "top" | "bottom" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; let last = 0;
    const draw = () => {
      const w = c.clientWidth; if (!w || w === last) return; last = w; const cell = w < 640 ? 8 : 10, cols = Math.ceil(w / cell), rows = 5; c.width = cols; c.height = rows;
      const g = c.getContext("2d"); if (!g) return; g.clearRect(0, 0, cols, rows); g.fillStyle = "#2f54ff";
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const dens = side === "top" ? (rows - y) / rows : (y + 1) / rows; if (hash(x * 7.3 + y * 131.7) < dens * 0.85 - 0.08 + 0.0 * th(x, y)) g.fillRect(x, y, 1, 1); }
    };
    draw(); const ro = new ResizeObserver(draw); ro.observe(c); return () => ro.disconnect();
  }, [side]);
  return <canvas ref={ref} className="l-edge" data-side={side} aria-hidden="true" />;
}

/** A file thumbnail that resolves from a coarse 1-bit dither into the real image, once. */
export function ResolveThumb({ src, size = 72 }: { src: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; const g = c.getContext("2d"); if (!g) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.reducedMotion === "true";
    const dpr = Math.min(2, devicePixelRatio || 1), S = size * dpr; c.width = S; c.height = S; let dead = false; const timers: number[] = [];
    const img = new Image(); img.onload = () => {
      if (dead) return;
      const full = () => { g.imageSmoothingEnabled = true; g.clearRect(0, 0, S, S); const r = Math.max(S / img.width, S / img.height), w = img.width * r, h = img.height * r; g.drawImage(img, (S - w) / 2, (S - h) / 2, w, h); };
      if (reduced) { full(); return; }
      const step = (n: number) => { // n = cell size in canvas px; mono dither for the first steps, colour-quantised after
        const t = document.createElement("canvas"), k = Math.max(4, Math.round(S / n)); t.width = k; t.height = k; const tg = t.getContext("2d"); if (!tg) return;
        const r = Math.max(k / img.width, k / img.height), w = img.width * r, h = img.height * r; tg.drawImage(img, (k - w) / 2, (k - h) / 2, w, h);
        const d = tg.getImageData(0, 0, k, k); const mono = n >= S / 14;
        for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) { const o = (y * k + x) * 4, l = (d.data[o]! * 0.3 + d.data[o + 1]! * 0.59 + d.data[o + 2]! * 0.11) / 255, on = l > th(x, y);
          if (mono) { const v = on ? 244 : 28; d.data[o] = v; d.data[o + 1] = v - (on ? 3 : 1); d.data[o + 2] = v - (on ? 8 : 2); }
          else for (let q = 0; q < 3; q++) { const ch = d.data[o + q]! / 255; d.data[o + q] = (Math.floor(ch * 3 + th(x, y)) / 3) * 255; } }
        tg.putImageData(d, 0, 0); g.imageSmoothingEnabled = false; g.clearRect(0, 0, S, S); g.drawImage(t, 0, 0, S, S);
      };
      [S / 9, S / 16, S / 28, S / 48].forEach((n, i) => timers.push(window.setTimeout(() => !dead && step(n), i * 150)));
      timers.push(window.setTimeout(() => !dead && full(), 4 * 150 + 40));
    }; img.src = src;
    return () => { dead = true; timers.forEach(clearTimeout); };
  }, [src, size]);
  return <canvas ref={ref} className="fi-thumb" style={{ width: size, height: size }} aria-hidden="true" />;
}

/** One sparse, quiet rule of square pixels: dense in the middle, fading to nothing at both ends. Drawn once, ink colour from the page. */
export function PixelRule() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; let last = 0;
    const draw = () => {
      const w = c.clientWidth; if (!w || w === last) return; last = w; const cell = 8, cols = Math.ceil(w / cell), rows = 3; c.width = cols; c.height = rows;
      const g = c.getContext("2d"); if (!g) return; g.clearRect(0, 0, cols, rows); g.fillStyle = getComputedStyle(c).color;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const edge = Math.sin((x / cols) * Math.PI) ** 1.5, dens = edge * (1 - y / rows) * 0.55; if (hash(x * 3.7 + y * 91.3) < dens) g.fillRect(x, y, 1, 1); }
    };
    draw(); const ro = new ResizeObserver(draw); ro.observe(c); return () => ro.disconnect();
  }, []);
  return <canvas ref={ref} className="l-rule" aria-hidden="true" />;
}

/** Pixels that rise from the bottom edge and thin out upward (ordered by a hash, drawn once). Colour comes from the element's CSS colour. */
export function PixelField() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return; let last = 0;
    const draw = () => {
      const w = c.clientWidth, h = c.clientHeight; if (!w || !h || w === last) return; last = w; const cell = 8, cols = Math.ceil(w / cell), rows = Math.ceil(h / cell); c.width = cols; c.height = rows;
      const g = c.getContext("2d"); if (!g) return; g.clearRect(0, 0, cols, rows); g.fillStyle = getComputedStyle(c).color;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const up = (y + 1) / rows, mid = 1 - Math.abs(x / cols - 0.5) * 1.1, d = up ** 2.2 * mid; if (hash(x * 5.3 + y * 77.9) < d * 0.9) g.fillRect(x, y, 1, 1); }
    };
    draw(); const ro = new ResizeObserver(draw); ro.observe(c); return () => ro.disconnect();
  }, []);
  return <canvas ref={ref} className="spec-field" aria-hidden="true" />;
}
