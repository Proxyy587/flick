"use client";
import { useEffect, useRef, useState } from "react";
import { GRID, iconPath, type IconName } from "@/lib/pixel-icons";

export function PixelIcon({ name, size = 24, className, title }: { name: IconName; size?: number; className?: string; title?: string }) {
  return (
    <svg className={`px ${className ?? ""}`} width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path d={iconPath(name)} />
    </svg>
  );
}

/* ---------- mascot "Bit": original 16×16 sprite ---------- */
const row = (inner: string) => `.o${inner}o.`;
const BASE = [
  ".......aa.......", ".......oo.......", "..oooooooooooo..",
  row("cccccccccccc"), row("cwwwwwwwwwwc"), row("cweewwwweewc"), row("cweewwwweewc"),
  row("cwwwwwwwwwwc"), row("cwwwmmmmwwwc"), row("cwwwwwwwwwwc"), row("cccccccccccc"),
  "..oooooooooooo..", "...oo......oo...", "..oooo....oooo..", "................", "................",
];
const patch = (rows: Record<number, string>) => BASE.map((r, i) => rows[i] ?? r);
export const FRAMES = {
  idle: BASE,
  blink: patch({ 5: row("cwwwwwwwwwwc"), 6: row("cweewwwweewc") }),
  happy: patch({ 5: row("cwweewweewwc"), 8: row("cwweeeeeewwc") }),
  workA: patch({ 0: ".......oo.......", 8: row("cwwweeeewwwc") }),
  workB: patch({ 8: row("cwwwwwwwwwwc"), 9: row("cwwweeeewwwc") }),
  error: patch({ 5: row("cwewwwwwwewc"), 6: row("cwwewwwwewwc"), 8: row("cwwwwwwwwwwc"), 9: row("cwwmmmmmmwwc") }),
} as const;
export type SpriteState = "idle" | "working" | "happy" | "error";
const FILL: Record<string, string> = { o: "var(--ink)", c: "var(--accent)", w: "var(--raised)", e: "var(--ink)", m: "var(--ink)", a: "var(--accent-text)" };

function pathFor(rows: readonly string[], ch: string) {
  let d = "";
  rows.forEach((r, y) => { let x = 0; while (x < r.length) { if (r[x] === ch) { let e = x; while (r[e] === ch) e++; d += `M${x} ${y}h${e - x}v1h-${e - x}z`; x = e; } else x++; } });
  return d;
}

export function motionAllowed() {
  if (typeof document === "undefined") return false;
  const pref = document.documentElement.dataset.reducedMotion;
  if (pref === "true") return false;
  if (pref === "false") return true;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function Sprite({ state = "idle", size = 96, label }: { state?: SpriteState; size?: number; label?: string }) {
  const [frame, setFrame] = useState<keyof typeof FRAMES>("idle");
  useEffect(() => {
    if (!motionAllowed()) { setFrame(state === "happy" ? "happy" : state === "error" ? "error" : "idle"); return; }
    if (state === "happy") { setFrame("happy"); return; }
    if (state === "error") { setFrame("error"); return; }
    if (state === "working") { let t = false; const id = setInterval(() => { t = !t; setFrame(t ? "workA" : "workB"); }, 320); return () => clearInterval(id); }
    setFrame("idle");
    const id = setInterval(() => { setFrame("blink"); setTimeout(() => setFrame("idle"), 140); }, 3800);
    return () => clearInterval(id);
  }, [state]);
  const rows = FRAMES[frame];
  return (
    <svg className="px" width={size} height={size} viewBox="0 0 16 16" role="img" aria-label={label ?? "Bit, the Gizmobit mascot"}>
      {["o", "c", "w", "e", "m", "a"].map((ch) => <path key={ch} d={pathFor(rows, ch)} style={{ fill: state === "error" && ch === "e" ? "var(--danger)" : FILL[ch] }} />)}
    </svg>
  );
}

/* ---------- ordered-dither skyline divider (Bayer 4×4, rolling dunes) ---------- */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function Dither({ rows = 12, cell = 8 }: { rows?: number; cell?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const draw = () => {
      const w = c.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = w * dpr; c.height = rows * cell * dpr;
      const g = c.getContext("2d")!; g.scale(dpr, dpr); g.clearRect(0, 0, w, rows * cell);
      const cs = getComputedStyle(c), accent = cs.getPropertyValue("--accent").trim(), ink = cs.getPropertyValue("--ink").trim();
      const cols = Math.ceil(w / cell);
      for (let x = 0; x < cols; x++) {
        const wave = Math.sin(x * 0.13) * 1.6 + Math.sin(x * 0.045 + 1) * 2.4;
        for (let y = 0; y < rows; y++) {
          const v = 1 - (y + wave + 2) / rows;
          if (v > BAYER[(y % 4) * 4 + (x % 4)]! / 16) { g.fillStyle = y + wave < 1.2 ? ink : accent; g.fillRect(x * cell, y * cell, cell, cell); }
        }
      }
    };
    draw();
    const ro = new ResizeObserver(draw); ro.observe(c);
    const mo = new MutationObserver(draw); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)"); mq.addEventListener("change", draw);
    return () => { ro.disconnect(); mo.disconnect(); mq.removeEventListener("change", draw); };
  }, [rows, cell]);
  return <canvas ref={ref} className="dither" style={{ height: rows * cell }} aria-hidden="true" />;
}

export function Progress({ value }: { value: number }) {
  const n = 20, on = Math.round(Math.min(1, Math.max(0, value)) * n);
  return <div className="progress" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>{Array.from({ length: n }, (_, i) => <i key={i} data-on={i < on} />)}</div>;
}
