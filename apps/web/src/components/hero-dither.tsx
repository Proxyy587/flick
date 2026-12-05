"use client";
import { useEffect, useRef, useState } from "react";
import { DitherShader } from "@/lib/dither";

/** Echoes of the file window ripple outward across the hero, on the page itself: the product's own shape (a window you flick) drawn as a dither.
 *  The field measures distance to the demo window, so the rings follow its outline and thin out with distance. Everything above the window is
 *  cleared so the headline sits on clean ground. Colours come from the theme tokens, so it follows light and dark. */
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
  float k = d * 9.0 - t * 0.1;
  float w = 1.0 - abs(fract(k) - 0.5) * 2.0;
  float ring = smoothstep(0.25, 1.0, w);
  float fade = exp(-d * 2.6);
  float above = smoothstep(0.0, 0.07, uv.y - (heroWinC.y + heroWinH.y));
  float grain = 0.8 + 0.2 * snoise(q * 3.0 + vec2(0.0, t * 0.04));
  return clamp(ring * fade * grain * (1.0 - above) * 0.7, 0.0, 1.0);
}
`;
const PALETTE = ["transparent", "blue"] as const;

/** Position of el inside ancestor from layout offsets, which ignore transforms (the window scales in on scroll). */
function offsetIn(el: HTMLElement, ancestor: HTMLElement) {
  let x = 0, y = 0, cur: HTMLElement | null = el;
  while (cur && cur !== ancestor) { x += cur.offsetLeft; y += cur.offsetTop; cur = cur.offsetParent as HTMLElement | null; }
  return { x, y };
}

export function HeroDither() {
  const root = useRef<HTMLDivElement>(null);
  const [win, setWin] = useState<{ c: [number, number]; h: [number, number] }>({ c: [0.5, 0.35], h: [0.4, 0.3] });
  useEffect(() => {
    const hero = root.current?.parentElement, demo = hero?.querySelector<HTMLElement>(".l-demo-wrap");
    if (!hero || !demo) return;
    const measure = () => {
      const PW = hero.offsetWidth, PH = hero.offsetHeight; if (!PW || !PH) return;
      const o = offsetIn(demo, hero), w = demo.offsetWidth, h = demo.offsetHeight;
      setWin({ c: [(o.x + w / 2) / PW, 1 - (o.y + h / 2) / PH], h: [w / 2 / PW, h / 2 / PH] });
    };
    measure(); const ro = new ResizeObserver(measure); ro.observe(hero); ro.observe(demo); return () => ro.disconnect();
  }, []);
  return (
    <div ref={root} className="l-dither-fill" aria-hidden="true">
      <DitherShader field={FIELD} uniforms={{ heroWinC: win.c, heroWinH: win.h }} palette={PALETTE} cell={4} stillTime={2.5} className="absolute inset-0" />
    </div>
  );
}
