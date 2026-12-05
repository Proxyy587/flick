"use client";
import { useEffect, useRef } from "react";
import { type IconName } from "@/lib/pixel-icons";
import { PixelIcon } from "./pixel";
import { tick, pick, success } from "@/lib/haptics";

export interface WheelItem { id: string; label: string; icon: IconName }
export interface WheelPreview { src?: string; icon?: IconName; name?: string; size?: string }

const R_OUT = 190, R_IN = 102, GAP = 8, RC = 14, C = 200;
const rad = (d: number) => (d * Math.PI) / 180;
const f = (n: number) => Math.round(n * 100) / 100;

/** Annular sector with rounded corners and a constant-width gap to its neighbours (the sides are offset lines, not radial ones). */
function petal(mid: number, span: number) {
  const h = GAP / 2, th0 = rad(mid - span / 2), th1 = rad(mid + span / 2);
  const u0 = [Math.cos(th0), Math.sin(th0)], n0 = [-Math.sin(th0), Math.cos(th0)];   // side at the lower angle; n points into the petal
  const u1 = [Math.cos(th1), Math.sin(th1)], n1 = [Math.sin(th1), -Math.cos(th1)];   // side at the upper angle
  const corner = (u: number[], n: number[], D: number, R: number, outer: boolean) => {
    const off = h + RC, s = Math.sqrt(D * D - off * off), cx = s * u[0]! + off * n[0]!, cy = s * u[1]! + off * n[1]!;
    return { side: [s * u[0]! + h * n[0]!, s * u[1]! + h * n[1]!], arc: [(cx * R) / D, (cy * R) / D], outer };
  };
  const o0 = corner(u0, n0, R_OUT - RC, R_OUT, true), o1 = corner(u1, n1, R_OUT - RC, R_OUT, true);
  const i0 = corner(u0, n0, R_IN + RC, R_IN, false), i1 = corner(u1, n1, R_IN + RC, R_IN, false);
  const P = (p: number[]) => `${f(C + p[0]!)} ${f(C + p[1]!)}`;
  const large = span > 180 ? 1 : 0;
  return `M${P(i0.side)}L${P(o0.side)}A${RC} ${RC} 0 0 1 ${P(o0.arc)}A${R_OUT} ${R_OUT} 0 ${large} 1 ${P(o1.arc)}A${RC} ${RC} 0 0 1 ${P(o1.side)}L${P(i1.side)}A${RC} ${RC} 0 0 1 ${P(i1.arc)}A${R_IN} ${R_IN} 0 ${large} 0 ${P(i0.arc)}A${RC} ${RC} 0 0 1 ${P(i0.side)}Z`;
}
/** Invisible hit area with no gaps, so moving between petals never drops the highlight. */
function sector(a0: number, a1: number) {
  const p = (r: number, d: number) => `${f(C + r * Math.cos(rad(d)))} ${f(C + r * Math.sin(rad(d)))}`, large = a1 - a0 > 180 ? 1 : 0;
  return `M${p(R_IN - 6, a0)}L${p(R_OUT + 6, a0)}A${R_OUT + 6} ${R_OUT + 6} 0 ${large} 1 ${p(R_OUT + 6, a1)}L${p(R_IN - 6, a1)}A${R_IN - 6} ${R_IN - 6} 0 ${large} 0 ${p(R_IN - 6, a0)}Z`;
}

/** Radial action menu in the style of a macOS HUD. Works with a mouse, a dragged file (drop on a petal) and the keyboard (1-9, arrows, Enter).
 *  `preview` fills the hub; `dragging` + `outName` show the output filename pill next to the cursor while a file is over a petal. */
export function Wheel({ items, center, active, onActive, onPick, onDropOn, size = 380, hint, back, preview, dragging, outName }: {
  items: WheelItem[]; center: string; active: number; onActive: (i: number) => void; onPick: (i: number) => void;
  onDropOn?: (i: number, e: React.DragEvent) => void; size?: number; hint?: string; back?: () => void;
  preview?: WheelPreview; dragging?: boolean; outName?: (i: number) => string | undefined;
}) {
  const n = items.length, step = 360 / n, span = Math.min(step, 70);
  const root = useRef<HTMLDivElement>(null), pill = useRef<HTMLDivElement>(null);
  const turns = useRef({ angle: 0, prev: -1 });
  // Continuous angle: always take the short way round, and snap (no travel) when the highlight appears from nothing.
  const snap = active >= 0 && turns.current.prev < 0;
  if (active >= 0) {
    const target = active * step; let d = (target - turns.current.angle) % 360; if (d > 180) d -= 360; if (d < -180) d += 360;
    if (snap) turns.current.angle = target; else turns.current.angle += d;
  }
  turns.current.prev = active;
  const trackPill = (e: React.DragEvent) => {
    const r = root.current?.getBoundingClientRect(); if (!r || !pill.current) return;
    pill.current.style.setProperty("--px", `${Math.round(e.clientX - r.left + 16)}px`); pill.current.style.setProperty("--py", `${Math.round(e.clientY - r.top + 18)}px`);
  };
  const pillText = dragging && active >= 0 ? outName?.(active) : undefined;
  return (
    <div ref={root} className="wheel" data-dragging={dragging ? "true" : "false"} style={{ width: size, height: size }} role="menu" aria-label="Actions for this file">
      <div className="wheel-glass" aria-hidden />
      <svg viewBox="0 0 400 400" width={size} height={size} role="presentation">
        <g className="wheel-hl" data-on={active >= 0} data-snap={snap} style={{ ["--rot" as string]: `${turns.current.angle}deg` }}><path d={petal(-90, span)} /></g>
        <g key={center + n} className="wheel-level">
          {items.map((it, i) => {
            const mid = -90 + i * step, on = i === active, ang = rad(mid), rm = (R_OUT + R_IN) / 2 + 2, ix = C + rm * Math.cos(ang), iy = C + rm * Math.sin(ang);
            return (
              <g key={it.id} className="wheel-petal" data-active={on} role="menuitem" tabIndex={0} aria-label={it.label} style={{ ["--i" as string]: i }}
                onPointerEnter={() => { if (i !== active) tick(); onActive(i); }} onClick={() => { pick(); onPick(i); }} onFocus={() => onActive(i)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); onPick(i); } }}
                onDragEnter={(e) => { e.preventDefault(); if (i !== active) tick(); onActive(i); trackPill(e); }} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; onActive(i); trackPill(e); }}
                onDrop={(e) => { e.preventDefault(); e.stopPropagation(); pick(); onDropOn?.(i, e); }}>
                <path className="wheel-face" d={petal(mid, span)} style={on ? { opacity: 0 } : undefined} />
                <path className="wheel-hit" d={sector(mid - step / 2, mid + step / 2)} />
                <g className="wheel-content">
                  <text x={f(ix)} y={f(iy + 5)} textAnchor="middle" className="wheel-label">{it.label}</text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="wheel-hub" data-img={!!preview?.src}>
        {preview?.src && /* eslint-disable-next-line @next/next/no-img-element */ <img src={preview.src} alt="" draggable={false} />}
        {!preview?.src && (
          <div className="hub-body">
            <PixelIcon name={preview?.icon ?? "file"} size={30} />
            {preview?.name && <span className="hub-name">{preview.name}</span>}
            {preview?.size && <span className="hub-size">{preview.size}</span>}
          </div>
        )}
        <div className="hub-cap"><span>{center}</span>{hint && <small>{hint}</small>}</div>
        {back && <button type="button" className="hub-back" onClick={back} aria-label="Back"><PixelIcon name="chevron" size={14} />Back</button>}
      </div>
      <div ref={pill} className="wheel-pill" data-on={!!pillText} aria-hidden><i>+</i>{pillText}</div>
    </div>
  );
}

/** Hub-sized progress disc: a determinate ring around the file, a check morph when done. Used while an action runs. */
export function ProgressDisc({ value, done, preview }: { value: number; done?: boolean; preview?: WheelPreview }) {
  const r = 62, len = 2 * Math.PI * r;
  useEffect(() => { if (done) success(); }, [done]);
  return (
    <div className="pdisc" data-done={!!done} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((done ? 1 : value) * 100)} aria-label="Progress">
      <div className="pdisc-face">{preview?.src ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={preview.src} alt="" /> : <PixelIcon name={preview?.icon ?? "file"} size={40} />}</div>
      <svg className="ring" viewBox="0 0 132 132" aria-hidden><circle className="ring-track" cx="66" cy="66" r={r} /><circle className="ring-fill" cx="66" cy="66" r={r} strokeDasharray={len} strokeDashoffset={len * (1 - (done ? 1 : Math.min(1, Math.max(0.02, value))))} /></svg>
      <svg className="pdisc-check" viewBox="0 0 56 56" aria-hidden><path d="M12 29l11 11 21-23" /></svg>
    </div>
  );
}
