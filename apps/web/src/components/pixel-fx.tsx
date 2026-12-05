"use client";
import { useEffect, useRef } from "react";
import { motionAllowed } from "./pixel";

const BAYER8 = (() => { const m = [[0, 2], [3, 1]]; let b = m; for (let n = 0; n < 2; n++) { const s = b.length; const nb: number[][] = Array.from({ length: s * 2 }, () => Array(s * 2).fill(0)); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const v = b[y]![x]! * 4; nb[y]![x] = v; nb[y]![x + s] = v + 2; nb[y + s]![x] = v + 3; nb[y + s]![x + s] = v + 1; } b = nb; } return b.map((r) => r.map((v) => (v + 0.5) / 64)); })();
const css = (el: Element, v: string) => getComputedStyle(el).getPropertyValue(v).trim();

/** Draws `src` as chunky pixels. progress 0 → coarse 1-bit dither, 1 → the real picture. */
export function PixelatedImage({ src, progress, className, width = 320, height = 200, alt = "" }: { src: string; progress: number; className?: string; width?: number; height?: number; alt?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), img = useRef<HTMLImageElement | null>(null);
  const draw = (p: number) => {
    const c = ref.current, im = img.current; if (!c || !im || !im.complete || !im.naturalWidth) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1); c.width = width * dpr; c.height = height * dpr;
    const g = c.getContext("2d")!; g.imageSmoothingEnabled = false;
    const ar = im.naturalWidth / im.naturalHeight; let dw = width, dh = width / ar; if (dh < height) { dh = height; dw = height * ar; }
    const dx = (width - dw) / 2, dy = (height - dh) / 2;
    if (p >= 0.995) { g.imageSmoothingEnabled = true; g.drawImage(im, dx * dpr, dy * dpr, dw * dpr, dh * dpr); return; }
    const cell = Math.max(2, Math.round(26 * (1 - p) ** 1.4 + 2)), cols = Math.ceil(width / cell), rows = Math.ceil(height / cell);
    const t = document.createElement("canvas"); t.width = cols; t.height = rows; const tg = t.getContext("2d", { willReadFrequently: true })!;
    tg.drawImage(im, dx / cell, dy / cell, dw / cell, dh / cell); const d = tg.getImageData(0, 0, cols, rows).data;
    const paper = css(c, "--raised") || "#fff", ink = css(c, "--ink") || "#000";
    g.fillStyle = paper; g.fillRect(0, 0, c.width, c.height);
    const levels = p < 0.34 ? 1 : p < 0.7 ? 4 : 9;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 4, th = BAYER8[y % 8]![x % 8]!;
      if (levels === 1) { const l = (0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!) / 255; if (l < th * 0.9 + 0.05) { g.fillStyle = ink; g.fillRect(x * cell * dpr, y * cell * dpr, (cell - (cell > 6 ? 1 : 0)) * dpr, (cell - (cell > 6 ? 1 : 0)) * dpr); } }
      else { const q = (v: number) => Math.round(Math.min(1, Math.max(0, v / 255 + (th - 0.5) / levels)) * levels) / levels * 255; g.fillStyle = `rgb(${q(d[i]!)},${q(d[i + 1]!)},${q(d[i + 2]!)})`; g.fillRect(x * cell * dpr, y * cell * dpr, cell * dpr, cell * dpr); }
    }
  };
  useEffect(() => { const im = new Image(); im.onload = () => { img.current = im; draw(progress); }; im.src = src; /* eslint-disable-next-line */ }, [src]);
  useEffect(() => { draw(progress); /* eslint-disable-next-line */ }, [progress, width, height]);
  return <canvas ref={ref} className={className} style={{ width, height, borderRadius: "var(--r-4)", display: "block", maxWidth: "100%" }} role="img" aria-label={alt || "Preview"} />;
}

/** Progress bar whose leading edge dissolves into the empty track, like the upload card reference. */
export function PixelBar({ value, height = 12 }: { value: number; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, w = c.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1), cell = 4;
    c.width = w * dpr; c.height = height * dpr; const g = c.getContext("2d")!; g.scale(dpr, dpr);
    const ink = css(c, "--ink"), track = css(c, "--control"), cols = Math.floor(w / cell), rows = Math.floor(height / cell), edge = value * cols;
    for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
      const th = BAYER8[y % 8]![(x) % 8]!, k = (edge - x) / 10; // 10-cell dissolve band
      const on = k >= 1 ? true : k <= 0 ? false : k > th;
      g.fillStyle = on ? ink : track; g.fillRect(x * cell, y * cell, cell - 1, cell - 1);
    }
  }, [value, height]);
  return <canvas ref={ref} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} style={{ width: "100%", height, display: "block" }} />;
}

/** Dot-matrix field. While a file is dragged over it, dots swell and scatter around the pointer. */
export function PixelField({ active, point, className }: { active: boolean; point: { x: number; y: number } | null; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), state = useRef({ active, point, t: 0 });
  state.current.active = active; state.current.point = point;
  useEffect(() => {
    const c = ref.current!, cell = 14; let raf = 0, strength = 0, w = 0, h = 0;
    const size = () => { w = c.clientWidth; h = c.clientHeight; const dpr = Math.min(2, window.devicePixelRatio || 1); c.width = w * dpr; c.height = h * dpr; c.getContext("2d")!.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); const ro = new ResizeObserver(() => { size(); frame(); }); ro.observe(c);
    const rnd = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
    function frame() {
      const s = state.current, g = c.getContext("2d")!; const ink = css(c, "--ink"), faint = css(c, "--edge");
      strength += ((s.active ? 1 : 0) - strength) * (motionAllowed() ? 0.14 : 1); s.t += 0.02;
      g.clearRect(0, 0, w, h);
      const px = s.point?.x ?? w / 2, py = s.point?.y ?? h / 2;
      for (let y = cell / 2; y < h; y += cell) for (let x = cell / 2; x < w; x += cell) {
        const d = Math.hypot(x - px, y - py), reach = 150 * strength, r0 = rnd(x, y);
        let r = 1.2; g.fillStyle = faint;
        if (strength > 0.02 && d < reach) { const f = 1 - d / reach; if (r0 < f * 1.15) { r = 1.5 + f * 3.2 * (0.6 + r0 * 0.7); g.fillStyle = ink; } }
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      if (strength > 0.02 || s.active) raf = requestAnimationFrame(frame);
    }
    frame(); const loop = setInterval(() => { if (state.current.active && !raf) frame(); }, 60);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); clearInterval(loop); };
  }, []);
  useEffect(() => { const c = ref.current; if (c) requestAnimationFrame(() => c.dispatchEvent(new Event("redraw"))); }, [active]);
  return <canvas ref={ref} className={className} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", borderRadius: "inherit" }} aria-hidden="true" />;
}
