"use client";
import { useEffect, useRef, useState } from "react";
import { Wheel } from "./wheel";
import { hitWheel, type Hit } from "@/lib/wheel-hit";
import { PixelIcon } from "./pixel";
import { kindFromMime, kindIcon, outputHint, customWheelFor, type Kind } from "@/lib/actions";
import { applyTheme, wheelLookStore, wheelSize } from "@/lib/store";
import { basename } from "@/lib/desktop";
import { desktop } from "@/lib/platform";
import { tick } from "@/lib/haptics";

type DragPayload = { paths: string[]; position: { x: number; y: number } };


/** The screen-edge dock. A thin tab until a file is dragged onto it; then it opens the wheel and the drop picks the move. */
export function Dock() {
  const [open, setOpen] = useState(false), [kind, setKind] = useState<Kind>("other"), [count, setCount] = useState(1), [active, setActive] = useState(-1);
  const paths = useRef<string[]>([]), wheelBox = useRef<HTMLDivElement>(null), actionsRef = useRef<ReturnType<typeof customWheelFor>["actions"]>([]);
  const spec = customWheelFor(kind, count); actionsRef.current = spec.actions;

  const SIZE = wheelSize(wheelLookStore.use());
  const [sub, setSub] = useState(-1), live = useRef({ active: -1, sub: -1 });
  const choose = (a: number, sb: number) => { live.current = { active: a, sub: sb }; setActive(a); setSub(sb); };
  /** `p` is in CSS pixels from the window's top-left. */
  const hitTest = (p: { x: number; y: number }): Hit => {
    const r = wheelBox.current?.getBoundingClientRect(); if (!r) return { i: -1, s: -1, zone: "outside" };
    return hitWheel(p.x - (r.left + r.width / 2), p.y - (r.top + r.height / 2), r.width, actionsRef.current.length, actionsRef.current.map((a) => a.menu?.length ?? 0), live.current.active);
  };
  const zone = useRef<Hit["zone"]>("outside");
  const point = (p: { x: number; y: number }) => {
    const h = hitTest(p); zone.current = h.zone;
    if (h.i !== live.current.active || h.s !== live.current.sub) { if (h.i >= 0) tick(); choose(h.i, h.s); }
  };
  /** What letting go here means. `null`: dropped off the wheel, so do nothing at all. */
  const target = () => {
    const { active: a, sub: sb } = live.current, mv = a >= 0 ? actionsRef.current[a] : undefined;
    if (!mv) return zone.current === "hub" ? "wheel" : null;
    if (sb >= 0 && mv.menu?.[sb]) return mv.menu[sb]!.id;
    return mv.mode !== "menu" ? mv.id : "wheel";                                                // released on Convert itself: the app opens the full wheel
  };
  const run = (files: string[]) => { const act = target(); if (act && files.length) void desktop()?.core.invoke("open_files", { paths: files, action: act }); };
  const driven = useRef(false);
  const shrink = () => { driven.current = false; zone.current = "outside"; setOpen(false); choose(-1, -1); void desktop()?.core.invoke("dock_expand", { expanded: false }); };

  useEffect(() => {
    applyTheme(); document.documentElement.dataset.ready = "1";
    const t = desktop(); if (!t) return;
    const subs: Promise<() => void>[] = [
      // The host says a Shift-drag started and what is being dragged, so the wheel is up before the OS reports the drag entering.
      t.event.listen<string[]>("dock-begin", (e) => { paths.current = e.payload ?? []; setKind(paths.current.length > 1 ? "other" : kindFromMime("", basename(paths.current[0] ?? ""))); setCount(Math.max(1, paths.current.length)); choose(-1, -1); driven.current = paths.current.length > 0; setOpen(true); }),   // Windows/Linux have no list of dragged files: there the OS drop events do the work
      // Shift-drag: the host reports the pointer and the release, so picking a move does not depend on OS drag events reaching this window.
      t.event.listen<{ x: number; y: number }>("dock-cursor", (e) => { if (driven.current) point(e.payload); }),
      t.event.listen("dock-release", () => { if (!driven.current) return; run(paths.current); shrink(); }),
      t.event.listen<DragPayload>("tauri://drag-enter", (e) => { if (driven.current) return; paths.current = e.payload.paths; setKind(paths.current.length > 1 ? "other" : kindFromMime("", basename(paths.current[0] ?? ""))); setCount(paths.current.length); setOpen(true); void t.core.invoke("dock_expand", { expanded: true }); }),
      t.event.listen<DragPayload>("tauri://drag-over", (e) => { if (driven.current) return; const dpr = window.devicePixelRatio || 1; point({ x: e.payload.position.x / dpr, y: e.payload.position.y / dpr }); }),
      t.event.listen<DragPayload>("tauri://drag-drop", (e) => {
        if (driven.current) return;
        const dpr = window.devicePixelRatio || 1; point({ x: e.payload.position.x / dpr, y: e.payload.position.y / dpr });
        run(e.payload.paths); shrink();
      }),
      t.event.listen("tauri://drag-leave", () => { if (!driven.current) shrink(); }),
    ];
    return () => { subs.forEach((s) => void s.then((f) => f())); };
    /* eslint-disable-next-line */
  }, []);

  if (!open) return <div className="dock-tab" aria-label="Flick dock: drop a file here"><PixelIcon name="upload" size={12} /></div>;
  return (
    <div className="dock-open" role="presentation">
      <div ref={wheelBox} className="dock-wheel" style={{ ["--dock-size" as string]: `${SIZE}px` }}><Wheel items={spec.actions} center={spec.center} active={active} onActive={() => {}} onPick={() => {}} size={SIZE} subs={(i) => spec.actions[i]?.menu} activeSub={sub} hint={count > 1 ? "drop on a move" : "drop on a move, or away to cancel"} dragging preview={{ icon: kindIcon(kind), name: count > 1 ? `${count} files` : basename(paths.current[0] ?? "") }} outName={(i) => { const a = spec.actions[i]; return a ? outputHint(a, kind, basename(paths.current[0] ?? "")) : undefined; }} /></div>
    </div>
  );
}
