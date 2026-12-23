"use client";
import { useEffect, useId, useRef, useState } from "react";
import { GRID, iconPath, type IconName } from "@/lib/pixel-icons";
import { WheelInk } from "./wheel-ink";
import { LogoMark } from "./logo";
import { PixelIcon } from "./pixel";
import { WHEEL_ICONS, pixelOf, type MoveIcon } from "@/lib/wheel-icons";
import { onColor, wheelLookStore } from "@/lib/store";
import { SAT_D, satPos } from "@/lib/wheel-hit";
import { tick, pick, success } from "@/lib/haptics";

export interface WheelItem { id: string; label: string; icon: MoveIcon; menu?: WheelItem[] }
/* Satellites: when a slice has choices of its own (Convert: JPG, PNG, WebP) they float just outside the ring, beside that slice. */
export interface WheelPreview { src?: string; icon?: MoveIcon; logo?: boolean; name?: string; size?: string }

const R_OUT = 178, R_IN = 102, RC = 13, C = 200, ICON = 34;
const rad = (d: number) => (d * Math.PI) / 180;
const f = (n: number) => Math.round(n * 100) / 100;

/** A long label breaks at the space nearest its middle, so its tag stays snug. */
function twoLines(s: string) {
  if (s.length < 11 || !s.includes(" ")) return s;
  let at = -1; for (let i = 0; i < s.length; i++) if (s[i] === " " && (at < 0 || Math.abs(i - s.length / 2) < Math.abs(at - s.length / 2))) at = i;
  return <>{s.slice(0, at)}<br />{s.slice(at + 1)}</>;
}

/** Annular sector with rounded corners and a constant-width gap `gap` to its neighbours (the sides are offset lines, not radial ones). */
function wedge(mid: number, span: number, gap: number) {
  const h = gap / 2, th0 = rad(mid - span / 2), th1 = rad(mid + span / 2);
  const u0 = [Math.cos(th0), Math.sin(th0)], n0 = [-Math.sin(th0), Math.cos(th0)];   // side at the lower angle; n points into the wedge
  const u1 = [Math.cos(th1), Math.sin(th1)], n1 = [Math.sin(th1), -Math.cos(th1)];   // side at the upper angle
  const corner = (u: number[], n: number[], D: number, R: number) => {
    const off = h + RC, s = Math.sqrt(D * D - off * off), cx = s * u[0]! + off * n[0]!, cy = s * u[1]! + off * n[1]!;
    return { side: [s * u[0]! + h * n[0]!, s * u[1]! + h * n[1]!], arc: [(cx * R) / D, (cy * R) / D] };
  };
  const o0 = corner(u0, n0, R_OUT - RC, R_OUT), o1 = corner(u1, n1, R_OUT - RC, R_OUT);
  const i0 = corner(u0, n0, R_IN + RC, R_IN), i1 = corner(u1, n1, R_IN + RC, R_IN);
  const P = (p: number[]) => `${f(C + p[0]!)} ${f(C + p[1]!)}`;
  const large = span > 180 ? 1 : 0;
  return `M${P(i0.side)}L${P(o0.side)}A${RC} ${RC} 0 0 1 ${P(o0.arc)}A${R_OUT} ${R_OUT} 0 ${large} 1 ${P(o1.arc)}A${RC} ${RC} 0 0 1 ${P(o1.side)}L${P(i1.side)}A${RC} ${RC} 0 0 1 ${P(i1.arc)}A${R_IN} ${R_IN} 0 ${large} 0 ${P(i0.arc)}A${RC} ${RC} 0 0 1 ${P(i0.side)}Z`;
}
/** Invisible hit area with no gaps, so moving between slices never drops the highlight. */
function sector(a0: number, a1: number) {
  const p = (r: number, d: number) => `${f(C + r * Math.cos(rad(d)))} ${f(C + r * Math.sin(rad(d)))}`, large = a1 - a0 > 180 ? 1 : 0;
  return `M${p(R_IN - 6, a0)}L${p(R_OUT + 6, a0)}A${R_OUT + 6} ${R_OUT + 6} 0 ${large} 1 ${p(R_OUT + 6, a1)}L${p(R_IN - 6, a1)}A${R_IN - 6} ${R_IN - 6} 0 ${large} 0 ${p(R_IN - 6, a0)}Z`;
}

/** Flick's action dial. A ring of moves around the file: the lit slice glides to wherever you point (it overshoots a little and settles),
 *  the icon under it leans toward the pointer, and the centre names the move. Works with a mouse, a dragged file (drop on a slice) and the
 *  keyboard (arrows, Enter). The look is a setting: a solid disc with hairlines, or "orbit" with free-floating buttons.
 *  `preview` fills the hub; `dragging` + `outName` show the output filename pill next to the cursor while a file is over a slice. */
export function Wheel({ items, center, active, onActive, onPick, onDropOn, size = 380, hint, back, preview, dragging, outName, subs, onPickSub, activeSub = -1, onActiveSub }: {
  items: WheelItem[]; center: string; active: number; onActive: (i: number) => void; onPick: (i: number) => void;
  onDropOn?: (i: number, e: React.DragEvent) => void; size?: number; hint?: string; back?: () => void;
  preview?: WheelPreview; dragging?: boolean; outName?: (i: number) => string | undefined;
  subs?: (i: number) => WheelItem[] | undefined; onPickSub?: (i: number, j: number) => void; activeSub?: number; onActiveSub?: (j: number) => void;
}) {
  const n = items.length, step = 360 / n, look = wheelLookStore.use(), gid = useId().replace(/:/g, "");
  const style = look.style, orbit = style === "orbit", petals = style === "petals", halo = style === "halo", drawer = style === "drawer", dial = style === "dial", inked = dial || style === "dither";
  const aim = useRef<number | null>(null);   // the pointer's angle, for the styles that follow it
  const [sysDark, setSysDark] = useState(true);
  useEffect(() => { const m = matchMedia("(prefers-color-scheme: dark)"); setSysDark(m.matches); const h = () => setSysDark(m.matches); m.addEventListener("change", h); return () => m.removeEventListener("change", h); }, []);
  const tone = look.tone === "auto" ? (sysDark ? "dark" : "light") : look.tone;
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
  /** The lit icon leans up to 6px toward the pointer, like a magnet. */
  const lean = (e: { clientX: number; clientY: number }) => {
    const el = root.current, r = el?.getBoundingClientRect(); if (!el || !r || active < 0) return;
    const k = r.width / 400, rm = (R_OUT + R_IN) / 2, a = rad(-90 + active * step);
    const dx = e.clientX - (r.left + r.width / 2 + rm * k * Math.cos(a)), dy = e.clientY - (r.top + r.height / 2 + rm * k * Math.sin(a));
    const d = Math.hypot(dx, dy) || 1, m = Math.min(6, d / 6);
    el.style.setProperty("--mx", `${f((dx / d) * m)}px`); el.style.setProperty("--my", `${f((dy / d) * m)}px`);
  };
  /** A soft light under the pointer, inside the glass. */
  const glow = (e: { clientX: number; clientY: number }) => { const el = root.current, r = el?.getBoundingClientRect(); if (!el || !r) return; el.style.setProperty("--gx", `${f(((e.clientX - r.left) / r.width) * 100)}%`); el.style.setProperty("--gy", `${f(((e.clientY - r.top) / r.height) * 100)}%`); };
  /** Selection follows the pointer's angle on every move, not only when it crosses a slice edge, so the lit slice is always the one under the cursor. */
  const select = (e: { clientX: number; clientY: number }) => {
    const r = root.current?.getBoundingClientRect(); if (!r || n < 1) return;
    const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2), dist = Math.hypot(x, y) / r.width;
    aim.current = dist > 0.2 ? Math.atan2(y, x) : null;
    if (dist < 0.24 || dist > 0.5) return;                                    // the hub and the space outside keep the current slice
    const idx = Math.min(n - 1, Math.floor((((Math.atan2(y, x) * 180) / Math.PI + 90 + step / 2) % 360 + 360) % 360 / step));
    if (idx !== active) { tick(); onActive(idx); }
  };
  const pillText = dragging && active >= 0 ? outName?.(active) : undefined;
  const subList = active >= 0 ? subs?.(active) : undefined, sp = subList ? satPos(active, n, subList.length) : [], k = size / 400;
  const cap = subList && activeSub >= 0 ? subList[activeSub]?.label ?? "" : active >= 0 ? items[active]?.label ?? center : center;
  const rm = (R_OUT + R_IN) / 2;
  return (
    <div ref={root} className="wheel" data-style={style} data-material={look.material} data-tone={tone} data-dragging={dragging ? "true" : "false"}
      style={{ width: size, height: size, ["--w-accent" as string]: look.accent, ["--w-on-accent" as string]: onColor(look.accent) }} role="menu" aria-label="Actions for this file"
      onPointerMove={(e) => { select(e); lean(e); glow(e); }} onPointerLeave={() => { aim.current = null; root.current?.style.setProperty("--mx", "0px"); root.current?.style.setProperty("--my", "0px"); }}>
      <div className="wheel-glass" aria-hidden />
      {inked && <WheelInk mode={dial ? "dial" : "dither"} size={size} n={n} active={active} aim={aim} accent={look.accent} tone={tone} />}
      <svg viewBox="0 0 400 400" width={size} height={size} role="presentation">
        {(style === "ring" || style === "dither") && <g className="wheel-lines" aria-hidden>{items.map((it, i) => { const a = rad(-90 + i * step + step / 2); return n > 1 ? <line key={it.id} x1={f(C + (R_IN + 6) * Math.cos(a))} y1={f(C + (R_IN + 6) * Math.sin(a))} x2={f(C + (R_OUT - 6) * Math.cos(a))} y2={f(C + (R_OUT - 6) * Math.sin(a))} /> : null; })}</g>}
        {halo && <g className="wheel-ticks" aria-hidden>{Array.from({ length: 60 }, (_, i) => { const a = rad(i * 6), r1 = R_OUT - (i % 5 === 0 ? 9 : 5); return <line key={i} x1={f(C + r1 * Math.cos(a))} y1={f(C + r1 * Math.sin(a))} x2={f(C + (R_OUT - 1) * Math.cos(a))} y2={f(C + (R_OUT - 1) * Math.sin(a))} />; })}</g>}
        {!drawer && !inked && <g className="wheel-hl" data-on={active >= 0} data-snap={snap} style={{ ["--rot" as string]: `${turns.current.angle}deg` }}>
          {orbit ? <circle cx={C} cy={C - rm} r={ICON * 0.95} />
            : halo ? <path className="wheel-arc" d={`M${f(C + (R_OUT - 3) * Math.cos(rad(-90 - Math.min(step, 70) * 0.4)))} ${f(C + (R_OUT - 3) * Math.sin(rad(-90 - Math.min(step, 70) * 0.4)))}A${R_OUT - 3} ${R_OUT - 3} 0 0 1 ${f(C + (R_OUT - 3) * Math.cos(rad(-90 + Math.min(step, 70) * 0.4)))} ${f(C + (R_OUT - 3) * Math.sin(rad(-90 + Math.min(step, 70) * 0.4)))}`} />
            : <path d={wedge(-90, Math.min(step, 110), petals ? 7 : 2)} />}
        </g>}
        <g key={center + n} className="wheel-level">
          {items.map((it, i) => {
            const mid = -90 + i * step, on = i === active, ang = rad(mid), ix = C + rm * Math.cos(ang), iy = C + rm * Math.sin(ang);
            return (
              <g key={it.id} className="wheel-petal" data-active={on} role="menuitem" tabIndex={0} aria-label={it.label} style={{ ["--i" as string]: i, ["--dx" as string]: `${f(Math.cos(ang) * 14)}px`, ["--dy" as string]: `${f(Math.sin(ang) * 14)}px` }}
                onPointerEnter={() => { if (i !== active) tick(); onActive(i); }} onClick={() => { pick(); onPick(i); }} onFocus={() => onActive(i)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); onPick(i); } }}
                onDragEnter={(e) => { e.preventDefault(); if (i !== active) tick(); onActive(i); trackPill(e); }} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; onActive(i); trackPill(e); }}
                onDrop={(e) => { e.preventDefault(); e.stopPropagation(); pick(); onDropOn?.(i, e); }}>
                {orbit && <circle className="wheel-face" cx={f(ix)} cy={f(iy)} r={ICON * 0.8} style={on ? { opacity: 0 } : undefined} />}
                {petals && <path className="wheel-face" d={wedge(mid, Math.min(step, 110), 7)} style={on ? { opacity: 0 } : undefined} />}
                {drawer && <path className="wheel-face wheel-slide" d={wedge(mid, Math.min(step, 110), 4)} />}
                <path className="wheel-hit" d={sector(mid - step / 2, mid + step / 2)} />
                <g className="wheel-content" transform={`translate(${f(ix - ICON / 2)} ${f(iy - ICON / 2)})`}>
                  <g className={drawer ? "wheel-slide" : undefined}><g className="wheel-lift">{WHEEL_ICONS[it.icon] ? <svg className="wheel-ico line" width={ICON} height={ICON} viewBox="0 0 24 24"><path d={WHEEL_ICONS[it.icon]} /></svg> : <svg className="wheel-ico" width={ICON} height={ICON} viewBox={`0 0 ${GRID} ${GRID}`}><path d={iconPath(pixelOf(it.icon))} /></svg>}</g></g>
                </g>
              </g>
            );
          })}
        </g>
      </svg>
      {dial && !subList?.length && <div className="wheel-labels" aria-hidden>{items.map((it, i) => { const a = rad(-90 + i * step), c = Math.cos(a), r = (R_OUT + 12) * k; return <span key={it.id} data-on={i === active} style={{ left: `calc(50% + ${f(c * r)}px)`, top: `calc(50% + ${f(Math.sin(a) * (r + 6))}px)`, transform: `translate(${c > 0.2 ? 0 : c < -0.2 ? -100 : -50}%, -50%)`, textAlign: c > 0.2 ? "left" : c < -0.2 ? "right" : "center" }}>{twoLines(it.label)}</span>; })}</div>}
      {subList && <div className="wheel-sats" key={`${active}-${subList.length}`}>{subList.map((it, j) => (
        <button key={it.id} type="button" className="wheel-sat" data-on={activeSub === j} aria-label={it.label} title={it.label}
          style={{ left: `calc(50% + ${f(sp[j]!.x * k)}px)`, top: `calc(50% + ${f(sp[j]!.y * k)}px)`, width: SAT_D * 2 * k, height: SAT_D * 2 * k, ["--j" as string]: j }}
          onPointerEnter={() => { if (activeSub !== j) tick(); onActiveSub?.(j); }} onClick={() => { pick(); onPickSub?.(active, j); }}>
          {it.label.length > 4 && WHEEL_ICONS[it.icon] ? <svg className="wheel-ico line" width={SAT_D * k} height={SAT_D * k} viewBox="0 0 24 24"><path d={WHEEL_ICONS[it.icon]} /></svg> : <span className="sat-label">{it.label}</span>}</button>))}</div>}
      <div className="wheel-hub" data-img={!!preview?.src} data-back={!!back} onClick={back}>
        {preview?.src && /* eslint-disable-next-line @next/next/no-img-element */ <img src={preview.src} alt="" draggable={false} />}
        {!preview?.src && !back && (
          <div className="hub-body">
            {preview?.logo ? <LogoMark size={34} /> : WHEEL_ICONS[preview?.icon ?? "file"] ? <svg className="wheel-ico line hub-ico" width={32} height={32} viewBox="0 0 24 24"><path d={WHEEL_ICONS[preview?.icon ?? "file"]} /></svg> : <PixelIcon name={pixelOf(preview?.icon ?? "file")} size={30} />}
            {preview?.name && <span className="hub-name">{preview.name}</span>}
            {preview?.size && <span className="hub-size">{preview.size}</span>}
          </div>
        )}
        <div className="hub-cap"><span key={cap} className="hub-label" data-lit={active >= 0}>{cap}</span>{(active >= 0 ? center : hint) && <small>{active >= 0 ? center : hint}</small>}</div>
        {back && <button type="button" className="hub-back" onClick={(e) => { e.stopPropagation(); back(); }} aria-label="Back"><PixelIcon name="chevron" size={14} />Back</button>}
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
      <div className="pdisc-face">{preview?.src ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={preview.src} alt="" /> : <PixelIcon name={pixelOf(preview?.icon ?? "file")} size={40} />}</div>
      <svg className="ring" viewBox="0 0 132 132" aria-hidden><circle className="ring-track" cx="66" cy="66" r={r} /><circle className="ring-fill" cx="66" cy="66" r={r} strokeDasharray={len} strokeDashoffset={len * (1 - (done ? 1 : Math.min(1, Math.max(0.02, value))))} /></svg>
      <svg className="pdisc-check" viewBox="0 0 56 56" aria-hidden><path d="M12 29l11 11 21-23" /></svg>
    </div>
  );
}
