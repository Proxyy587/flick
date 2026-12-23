"use client";
import { useEffect, useRef, type RefObject } from "react";
import { bayer, reduced } from "./dither";

const R_OUT = 178, R_IN = 102, SPILL = 46;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The part of the wheel that follows your pointer, on a canvas a little larger than the ring.
 *  dither: the lit slice fills with ordered-dither pixels that thin out toward the hub and break off past the rim, leaning to where you point.
 *  dial: a ring of ticks that rise under a needle.
 *  Draws only while something moves; under reduced motion it jumps straight to the end. */
export function WheelInk({ mode, size, n, active, aim, accent, tone }: { mode: "dither" | "dial"; size: number; n: number; active: number; aim: RefObject<number | null>; accent: string; tone: "dark" | "light" }) {
  const cv = useRef<HTMLCanvasElement>(null), st = useRef({ ang: -Math.PI / 2, amt: 0 }), raf = useRef(0), wake = useRef<() => void>(() => {});
  const box = Math.round(size * 1.3);
  useEffect(() => {
    const c = cv.current, g = c?.getContext("2d"); if (!c || !g) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1), k = size / 400, mid = box / 2, step = (2 * Math.PI) / Math.max(1, n), cell = Math.max(3, Math.round(size / 80));
    c.width = box * dpr; c.height = box * dpr; g.scale(dpr, dpr);
    const quiet = tone === "dark" ? "rgb(239 236 230 / 0.2)" : "rgb(28 27 25 / 0.18)";
    const draw = () => {
      const { ang, amt } = st.current; g.clearRect(0, 0, box, box);
      if (mode === "dial") {
        g.lineCap = "round";
        for (let i = 0; i < 96; i++) {
          const a = (i * Math.PI) / 48, q = Math.exp(-((wrap(a - ang) / 0.2) ** 2)) * amt, r1 = (R_OUT - 7) * k, r0 = r1 - (5 + q * 16) * k, lit = q > 0.12;
          g.strokeStyle = lit ? accent : quiet; g.lineWidth = lit ? 2 : 1; g.beginPath(); g.moveTo(mid + Math.cos(a) * r0, mid + Math.sin(a) * r0); g.lineTo(mid + Math.cos(a) * r1, mid + Math.sin(a) * r1); g.stroke();
        }
        if (amt > 0.01) { g.save(); g.translate(mid, mid); g.rotate(ang); g.globalAlpha = amt; g.fillStyle = accent; g.beginPath(); g.moveTo((R_IN + 2) * k, 0); g.lineTo((R_IN - 24) * k, -10 * k); g.lineTo((R_IN - 24) * k, 10 * k); g.fill(); g.restore(); }
        return;
      }
      if (amt < 0.01) return;
      g.fillStyle = accent;
      const cells = Math.ceil(box / cell), half = Math.min(step / 2, 0.95);
      for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
        const u = (i + 0.5) * cell - mid, v = (j + 0.5) * cell - mid, r = Math.hypot(u, v) / k;
        if (r < R_IN - 18 || r > R_OUT + SPILL) continue;
        const d = Math.abs(wrap(Math.atan2(v, u) - ang)); let q: number;
        if (r <= R_OUT) q = 1.3 * Math.exp(-((d / (half * 0.94)) ** 4)) * Math.min(1, (r - R_IN + 26) / 44);
        else { const f = 1 - (r - R_OUT) / SPILL; q = f * 0.95 * Math.exp(-(((d * r) / (16 + 34 * f)) ** 2)); }
        if (q * amt > bayer(i, j)) g.fillRect(i * cell, j * cell, cell, cell);
      }
    };
    const frame = () => {
      raf.current = 0; const s = st.current, e = reduced() ? 1 : 0.28, home = -Math.PI / 2 + active * step;
      // Inside the slice it leans toward the pointer; it never leaves the slice, so what is lit is always what a click picks.
      const lean = active >= 0 && aim.current !== null ? Math.max(-step * 0.12, Math.min(step * 0.12, wrap(aim.current - home))) : 0, target = home + lean, on = active >= 0 ? 1 : 0;
      if (active >= 0) { if (s.amt < 0.03) s.ang = target; const d = wrap(target - s.ang); s.ang += Math.abs(d) < 0.004 ? d : d * e; }
      s.amt += Math.abs(on - s.amt) < 0.01 ? on - s.amt : (on - s.amt) * e;
      draw();
      if (s.amt !== on || (active >= 0 && Math.abs(wrap(target - s.ang)) > 0.004)) raf.current = requestAnimationFrame(frame);
    };
    wake.current = () => { if (!raf.current) raf.current = requestAnimationFrame(frame); };
    draw(); wake.current();
    const el = c.parentElement, move = () => wake.current();
    el?.addEventListener("pointermove", move); el?.addEventListener("pointerleave", move);
    return () => { cancelAnimationFrame(raf.current); raf.current = 0; el?.removeEventListener("pointermove", move); el?.removeEventListener("pointerleave", move); };
  }, [mode, size, box, n, active, aim, accent, tone]);
  return <canvas ref={cv} className="wheel-ink" aria-hidden style={{ width: box, height: box }} />;
}
