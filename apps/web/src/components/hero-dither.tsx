"use client";
import { useEffect, useRef, useState } from "react";
import { DitherShader } from "@/lib/dither";

/** Echoes of the file window ripple slowly outward across the hero panel: the product's own shape (a window you flick) drawn as a dither.
 *  The field measures distance to a rounded box (the demo window), so the rings follow its outline and thin out with distance. */
const FIELD = /* glsl */ `
float heroBox(vec2 q, vec2 h) {
  vec2 d = abs(q) - h;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float field(vec2 uv, vec2 res, float t) {
  float aspect = res.x / res.y;
  vec2 q = (uv - heroWinC) * vec2(aspect, 1.0);
  vec2 h = heroWinH * vec2(aspect, 1.0);
  float d = heroBox(q, h);
  if (d <= 0.0) return 0.0;
  float k = d * 15.0 - t * 0.12;
  float w = 1.0 - abs(fract(k) - 0.5) * 2.0;
  float ring = smoothstep(0.3, 1.0, w);
  float fade = exp(-d * 3.2);
  float grain = 0.8 + 0.2 * snoise(q * 4.0 + vec2(0.0, t * 0.04));
  return clamp(ring * fade * grain * 1.1, 0.0, 1.0);
}
`;
/** The panel is brand blue in both themes, so these are literal on purpose: paper, a mid blue, a near-white. */
const PALETTE = ["#2447e8", "#7f9cff", "#eef2ff"] as const;

export function HeroDither() {
  const root = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState<{ c: [number, number]; h: [number, number] }>({ c: [0.5, 0.5], h: [0.42, 0.42] });
  useEffect(() => {
    const panel = root.current?.parentElement, demo = panel?.querySelector<HTMLElement>(".l-demo-wrap");
    if (!panel || !demo) return;
    const measure = () => {   // offset* ignores the panel's scroll-in scale, so the rings stay locked to the window
      const PW = panel.offsetWidth, PH = panel.offsetHeight; if (!PW || !PH) return;
      setWin({ c: [(demo.offsetLeft + demo.offsetWidth / 2) / PW, 1 - (demo.offsetTop + demo.offsetHeight / 2) / PH], h: [demo.offsetWidth / 2 / PW, demo.offsetHeight / 2 / PH] });
    };
    measure(); const ro = new ResizeObserver(measure); ro.observe(panel); ro.observe(demo); return () => ro.disconnect();
  }, []);
  return (
    <div ref={root} className="l-dither-fill" aria-hidden="true">
      <DitherShader field={FIELD} uniforms={{ heroWinC: win.c, heroWinH: win.h }} palette={PALETTE} levels={17} cell={5} stillTime={2.5}
        fallback={<div style={{ position: "absolute", inset: 0, background: "#2447e8" }} />} className="absolute inset-0" />
    </div>
  );
}
