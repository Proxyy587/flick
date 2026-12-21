"use client";
import { useEffect, useRef, useState } from "react";
import { Wheel, SAT_R, SAT_D, satPos } from "./wheel";
import { PixelIcon } from "./pixel";
import { kindFromMime, kindIcon, outputHint, customWheelFor, type Kind } from "@/lib/actions";
import { applyTheme, wheelLookStore, wheelSize } from "@/lib/store";
import { basename } from "@/lib/desktop";
import { desktop } from "@/lib/platform";

type DragPayload = { paths: string[]; position: { x: number; y: number } };


/** The screen-edge dock. A thin tab until a file is dragged onto it; then it opens the wheel and the drop picks the move. */
export function Dock() {
  const [open, setOpen] = useState(false), [kind, setKind] = useState<Kind>("other"), [count, setCount] = useState(1), [active, setActive] = useState(-1);
  const paths = useRef<string[]>([]), wheelBox = useRef<HTMLDivElement>(null), actionsRef = useRef<ReturnType<typeof customWheelFor>["actions"]>([]);
  const spec = customWheelFor(kind, count); actionsRef.current = spec.actions;

  const SIZE = wheelSize(wheelLookStore.use());
  const [sub, setSub] = useState(-1), live = useRef({ active: -1, sub: -1 });
  const choose = (a: number, sb: number) => { live.current = { active: a, sub: sb }; setActive(a); setSub(sb); };
  /** `p` is in CSS pixels from the window's top-left. Returns the ring slice and (if the pointer is on a satellite) the satellite. Moving from a slice out toward its
   *  satellites keeps that slice lit, so the choices never vanish on the way. */
  const hitTest = (p: { x: number; y: number }) => {
    const r = wheelBox.current?.getBoundingClientRect(); if (!r) return { i: -1, s: -1 };
    const k = r.width / 400, x = p.x - (r.left + r.width / 2), y = p.y - (r.top + r.height / 2), dist = Math.hypot(x, y), cur = live.current.active;
    const subs = cur >= 0 ? actionsRef.current[cur]?.menu : undefined;
    if (subs) { const sp = satPos(cur, actionsRef.current.length, subs.length); for (let j = 0; j < sp.length; j++) if (Math.hypot(x - sp[j]!.x * k, y - sp[j]!.y * k) <= (SAT_D + 6) * k) return { i: cur, s: j }; }
    const n = actionsRef.current.length, span = 360 / n; let a = (Math.atan2(y, x) * 180) / Math.PI + 90 + span / 2; a = ((a % 360) + 360) % 360;
    const idx = Math.min(n - 1, Math.floor(a / span));
    if (dist < r.width * 0.24) return { i: -1, s: -1 };                                        // the hub is a dead zone
    if (dist > r.width * 0.5) return subs && dist < (SAT_R + SAT_D + 10) * k && idx === cur ? { i: cur, s: -1 } : { i: -1, s: -1 };   // outside the ring: keep the lit slice on its way to the satellites
    return { i: idx, s: -1 };
  };
  const target = () => {
    const { active: a, sub: sb } = live.current, mv = a >= 0 ? actionsRef.current[a] : undefined;
    if (!mv) return "wheel";
    if (sb >= 0 && mv.menu?.[sb]) return mv.menu[sb]!.id;
    return mv.mode !== "menu" ? mv.id : "wheel";                                                // released on Convert itself: the app opens the full wheel
  };
  const driven = useRef(false);
  const shrink = () => { driven.current = false; setOpen(false); choose(-1, -1); void desktop()?.core.invoke("dock_expand", { expanded: false }); };

  useEffect(() => {
    applyTheme(); document.documentElement.dataset.ready = "1";
    const t = desktop(); if (!t) return;
    const subs: Promise<() => void>[] = [
      // The host says a Shift-drag started and what is being dragged, so the wheel is up before the OS reports the drag entering.
      t.event.listen<string[]>("dock-begin", (e) => { paths.current = e.payload ?? []; setKind(paths.current.length > 1 ? "other" : kindFromMime("", basename(paths.current[0] ?? ""))); setCount(Math.max(1, paths.current.length)); choose(-1, -1); driven.current = paths.current.length > 0; setOpen(true); }),   // Windows/Linux have no list of dragged files: there the OS drop events do the work
      // Shift-drag: the host reports the pointer and the release, so picking a move does not depend on OS drag events reaching this window.
      t.event.listen<{ x: number; y: number }>("dock-cursor", (e) => { if (!driven.current) return; const h = hitTest(e.payload); if (h.i !== live.current.active || h.s !== live.current.sub) choose(h.i, h.s); }),
      t.event.listen("dock-release", () => { if (!driven.current) return; const act = target(); if (paths.current.length) void t.core.invoke("open_files", { paths: paths.current, action: act }); shrink(); }),
      t.event.listen<DragPayload>("tauri://drag-enter", (e) => { if (driven.current) return; paths.current = e.payload.paths; setKind(paths.current.length > 1 ? "other" : kindFromMime("", basename(paths.current[0] ?? ""))); setCount(paths.current.length); setOpen(true); void t.core.invoke("dock_expand", { expanded: true }); }),
      t.event.listen<DragPayload>("tauri://drag-over", (e) => { if (driven.current) return; const dpr = window.devicePixelRatio || 1, h = hitTest({ x: e.payload.position.x / dpr, y: e.payload.position.y / dpr }); choose(h.i, h.s); }),
      t.event.listen<DragPayload>("tauri://drag-drop", (e) => {
        if (driven.current) return;
        const dpr = window.devicePixelRatio || 1, h = hitTest({ x: e.payload.position.x / dpr, y: e.payload.position.y / dpr }); choose(h.i, h.s);
        void t.core.invoke("open_files", { paths: e.payload.paths, action: target() }); shrink();
      }),
      t.event.listen("tauri://drag-leave", () => { if (!driven.current) shrink(); }),
    ];
    return () => { subs.forEach((s) => void s.then((f) => f())); };
    /* eslint-disable-next-line */
  }, []);

  if (!open) return <div className="dock-tab" aria-label="Flick dock: drop a file here"><PixelIcon name="upload" size={12} /></div>;
  return (
    <div className="dock-open" role="presentation">
      <div ref={wheelBox} className="dock-wheel" style={{ ["--dock-size" as string]: `${SIZE}px` }}><Wheel items={spec.actions} center={spec.center} active={active} onActive={() => {}} onPick={() => {}} size={SIZE} subs={(i) => spec.actions[i]?.menu} activeSub={sub} hint="drop on a move" dragging preview={{ icon: kindIcon(kind), name: count > 1 ? `${count} files` : basename(paths.current[0] ?? "") }} outName={(i) => { const a = spec.actions[i]; return a ? outputHint(a, kind, basename(paths.current[0] ?? "")) : undefined; }} /></div>
    </div>
  );
}
