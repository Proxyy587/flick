"use client";
import { useEffect, useRef, useState } from "react";
import { Wheel } from "./wheel";
import { PixelIcon } from "./pixel";
import { kindFromMime, kindIcon, outputHint, customWheelFor, type Kind } from "@/lib/actions";
import { applyTheme } from "@/lib/store";
import { basename } from "@/lib/desktop";
import { desktop } from "@/lib/platform";

type DragPayload = { paths: string[]; position: { x: number; y: number } };
const SIZE = 340;

/** The screen-edge dock. A thin tab until a file is dragged onto it; then it opens the wheel and the drop picks the move. */
export function Dock() {
  const [open, setOpen] = useState(false), [kind, setKind] = useState<Kind>("other"), [count, setCount] = useState(1), [active, setActive] = useState(-1);
  const paths = useRef<string[]>([]), wheelBox = useRef<HTMLDivElement>(null), actionsRef = useRef<ReturnType<typeof customWheelFor>["actions"]>([]);
  const spec = customWheelFor(kind, count); actionsRef.current = spec.actions;

  const hitTest = (p: { x: number; y: number }) => {
    const r = wheelBox.current?.getBoundingClientRect(); if (!r) return -1;
    const dpr = window.devicePixelRatio || 1, x = p.x / dpr - (r.left + r.width / 2), y = p.y / dpr - (r.top + r.height / 2), dist = Math.hypot(x, y);
    if (dist < r.width * 0.24 || dist > r.width * 0.5) return -1;            // centre hub or outside the ring
    const n = actionsRef.current.length, span = 360 / n; let a = (Math.atan2(y, x) * 180) / Math.PI + 90 + span / 2; a = ((a % 360) + 360) % 360;
    return Math.min(n - 1, Math.floor(a / span));
  };
  const shrink = () => { setOpen(false); setActive(-1); void desktop()?.core.invoke("dock_expand", { expanded: false }); };

  useEffect(() => {
    applyTheme(); document.documentElement.dataset.ready = "1";
    const t = desktop(); if (!t) return;
    const subs: Promise<() => void>[] = [
      // The host says a Shift-drag started and what is being dragged, so the wheel is up before the OS reports the drag entering.
      t.event.listen<string[]>("dock-begin", (e) => { paths.current = e.payload ?? []; setKind(paths.current.length > 1 ? "other" : kindFromMime("", basename(paths.current[0] ?? ""))); setCount(Math.max(1, paths.current.length)); setActive(-1); setOpen(true); }),
      t.event.listen<DragPayload>("tauri://drag-enter", (e) => { paths.current = e.payload.paths; setKind(paths.current.length > 1 ? "other" : kindFromMime("", basename(paths.current[0] ?? ""))); setCount(paths.current.length); setOpen(true); void t.core.invoke("dock_expand", { expanded: true }); }),
      t.event.listen<DragPayload>("tauri://drag-over", (e) => setActive(hitTest(e.payload.position))),
      t.event.listen<DragPayload>("tauri://drag-drop", (e) => {
        const i = hitTest(e.payload.position), picked = i >= 0 ? actionsRef.current[i] : undefined;
        const direct = picked && picked.mode !== "menu" ? picked.id : "wheel";      // dropped between moves, or on Convert: let the main window show the wheel
        void t.core.invoke("open_files", { paths: e.payload.paths, action: direct }); shrink();
      }),
      t.event.listen("tauri://drag-leave", () => shrink()),
    ];
    return () => { subs.forEach((s) => void s.then((f) => f())); };
    /* eslint-disable-next-line */
  }, []);

  if (!open) return <div className="dock-tab" aria-label="Flick dock: drop a file here"><PixelIcon name="upload" size={12} /></div>;
  return (
    <div className="dock-open" role="presentation">
      <div ref={wheelBox} className="dock-wheel"><Wheel items={spec.actions} center={spec.center} active={active} onActive={setActive} onPick={() => {}} size={SIZE} hint="drop on a move" dragging preview={{ icon: kindIcon(kind), name: count > 1 ? `${count} files` : basename(paths.current[0] ?? "") }} outName={(i) => { const a = spec.actions[i]; return a ? outputHint(a, kind, basename(paths.current[0] ?? "")) : undefined; }} /></div>
    </div>
  );
}
