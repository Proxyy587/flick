"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolDefinition } from "@flick/core";
import { PixelIcon } from "./pixel";
import { toolIcon } from "@/lib/catalog";

/** A rotating accordion: the tools sit on a vertical cylinder. The one facing you is open (name, what it does, Open); the rest curve away above and
 *  below. Drag, use the arrows or the keys, or click any row to turn it to the front. Positions are written straight to the elements (no React render
 *  per frame) and the spring stops when it settles, so a resting drum costs nothing. Without JavaScript it is a plain list. */
const BASE = 62, EXTRA = 56, PITCH = BASE + 6, ANG = 25, SHOW = 2.7, RAD = (ANG * Math.PI) / 180, R = PITCH / RAD;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function MostUsedDrum({ items }: { items: ToolDefinition[] }) {
  const n = items.length;
  const root = useRef<HTMLDivElement>(null), els = useRef<(HTMLAnchorElement | null)[]>([]);
  const s = useRef({ pos: 0, target: 0, vel: 0, raf: 0, shown: 0, drag: null as null | { id: number; y: number; t: number; v: number; moved: boolean; touch: boolean } });
  const wasDrag = useRef(false), reduced = useRef(false);
  const [active, setActive] = useState(0), [ready, setReady] = useState(false);
  const wrap = useCallback((d: number) => ((((d + n / 2) % n) + n) % n) - n / 2, [n]);

  const paint = useCallback(() => {
    const st = s.current;
    for (let i = 0; i < n; i++) {
      const el = els.current[i]; if (!el) continue;
      const d = wrap(i - st.pos), a = Math.abs(d);
      if (a > SHOW) { if (el.dataset.off !== "1") { el.dataset.off = "1"; el.style.opacity = "0"; el.style.pointerEvents = "none"; el.tabIndex = -1; } continue; }
      if (el.dataset.off === "1") { el.dataset.off = "0"; el.style.pointerEvents = ""; el.tabIndex = 0; }
      const th = d * RAD, y = R * Math.sin(th) + (EXTRA / 2) * clamp(d, -1, 1), h = BASE + EXTRA * Math.max(0, 1 - a), open = Math.max(0, 1 - a * 1.5);
      el.style.height = `${h.toFixed(1)}px`;
      el.style.transform = `translate3d(0, calc(-50% + ${y.toFixed(1)}px), 0) rotateX(${(-d * ANG * 0.85).toFixed(2)}deg) scale(${(0.84 + 0.16 * Math.cos(th)).toFixed(3)})`;
      el.style.opacity = "1"; /* the mask fades the edges; partial opacity would fail contrast checks */
      el.style.zIndex = String(Math.round(100 - a * 10));
      el.style.setProperty("--open", open.toFixed(3));
    }
    const near = (((Math.round(st.pos) % n) + n) % n);
    if (near !== st.shown) { st.shown = near; setActive(near); }
  }, [n, wrap]);

  const tick = useCallback(() => {
    const st = s.current, dx = st.target - st.pos;
    st.vel = (st.vel + dx * 0.13) * 0.76; st.pos += st.vel;
    if (Math.abs(dx) < 0.0015 && Math.abs(st.vel) < 0.0015) { st.pos = st.target; st.vel = 0; st.raf = 0; paint(); return; }
    paint(); st.raf = requestAnimationFrame(tick);
  }, [paint]);
  const go = useCallback((t: number) => {
    const st = s.current; st.target = t;
    if (reduced.current) { st.pos = t; st.vel = 0; paint(); return; }
    if (!st.raf) st.raf = requestAnimationFrame(tick);
  }, [paint, tick]);
  /** Turn so item `i` faces front, the short way round. */
  const turnTo = useCallback((i: number) => { const base = Math.round(s.current.target); go(base + wrap(i - base)); }, [go, wrap]);
  const step = useCallback((k: number) => go(Math.round(s.current.target) + k), [go]);

  useEffect(() => {
    reduced.current = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.reducedMotion === "true";
    setReady(true); paint();
    return () => { if (s.current.raf) cancelAnimationFrame(s.current.raf); s.current.raf = 0; };
  }, [paint]);

  // Dragging: a mouse or pen drags up and down; a finger swipes sideways so the page can still scroll.
  const down = (e: React.PointerEvent) => { if (e.button !== 0) return; s.current.drag = { id: e.pointerId, y: e.pointerType === "touch" ? e.clientX : e.clientY, t: e.timeStamp, v: 0, moved: false, touch: e.pointerType === "touch" }; wasDrag.current = false; };
  const move = (e: React.PointerEvent) => {
    const st = s.current, d = st.drag; if (!d || d.id !== e.pointerId) return;
    const cur = d.touch ? e.clientX : e.clientY, dy = cur - d.y;
    if (!d.moved) { if (Math.abs(dy) < 5) return; d.moved = true; wasDrag.current = true; root.current?.setPointerCapture(e.pointerId); root.current?.setAttribute("data-drag", ""); if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; } }
    const dt = Math.max(1, e.timeStamp - d.t); d.v = 0.7 * d.v + 0.3 * (-dy / PITCH / dt); d.y = cur; d.t = e.timeStamp;
    st.pos -= dy / PITCH; st.target = st.pos; st.vel = 0; paint();
  };
  const up = (e: React.PointerEvent) => {
    const st = s.current, d = st.drag; if (!d || d.id !== e.pointerId) return; st.drag = null; root.current?.removeAttribute("data-drag");
    if (d.moved) { go(Math.round(st.pos + clamp(d.v * 220, -3, 3))); setTimeout(() => { wasDrag.current = false; }, 0); }
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); step(1); (els.current[(s.current.shown + 1) % n])?.focus({ preventScroll: true }); }
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); step(-1); (els.current[(s.current.shown + n - 1) % n])?.focus({ preventScroll: true }); }
  };

  return (
    <div className="drum-wrap">
      <div ref={root} className="drum" data-ready={ready ? "" : undefined} role="list" aria-label="Most used tools" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
        {items.map((t, i) => (
          <Link key={t.id} ref={(el) => { els.current[i] = el; }} role="listitem" href={`/tools/${t.id}/`} className="drum-item" data-front={i === active ? "" : undefined} aria-current={i === active ? "true" : undefined}
            onClick={(e) => { if (wasDrag.current) { e.preventDefault(); return; } if (ready && i !== active) { e.preventDefault(); turnTo(i); } }} draggable={false}>
            <span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} /></span>
            <span className="drum-main"><b>{t.name}</b><span className="drum-d">{t.description}</span></span>
            <span className="drum-go" aria-hidden="true"><PixelIcon name="chevron" size={16} /></span>
          </Link>
        ))}
      </div>
      <div className="drum-ctl">
        <button type="button" onClick={() => step(-1)} aria-label="Previous tool"><PixelIcon name="chevron" size={16} /></button>
        <span aria-hidden="true">{active + 1}<i>/</i>{n}</span>
        <button type="button" onClick={() => step(1)} aria-label="Next tool"><PixelIcon name="chevron" size={16} /></button>
      </div>
    </div>
  );
}
