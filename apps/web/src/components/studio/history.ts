import { useCallback, useRef, useState } from "react";

/** Undo/redo for any immutable value. `set` records a step; `live` changes the value without recording (use while dragging) and `settle` records the whole drag as one step. */
export function useHistory<T>(initial: T, limit = 200) {
  const [present, setPresent] = useState<T>(initial);
  const past = useRef<T[]>([]), future = useRef<T[]>([]), gesture = useRef<{ start: T } | null>(null), cur = useRef<T>(initial);
  const [, bump] = useState(0), rerender = () => bump((n) => n + 1);
  const apply = (v: T) => { cur.current = v; setPresent(v); };
  const push = (v: T) => { past.current.push(v); if (past.current.length > limit) past.current.shift(); future.current = []; };
  const set = useCallback((next: T | ((p: T) => T)) => {
    const v = typeof next === "function" ? (next as (p: T) => T)(cur.current) : next;
    const g = gesture.current; gesture.current = null;
    const base = g ? g.start : cur.current;
    if (v === base) { apply(base); rerender(); return; }
    push(base); apply(v); rerender();
  }, []);
  const live = useCallback((next: T | ((p: T) => T)) => {
    const v = typeof next === "function" ? (next as (p: T) => T)(cur.current) : next;
    if (!gesture.current) gesture.current = { start: cur.current };
    apply(v);
  }, []);
  const settle = useCallback(() => {
    const g = gesture.current; gesture.current = null;
    if (g && g.start !== cur.current) { push(g.start); rerender(); }
  }, []);
  const undo = useCallback(() => {
    if (gesture.current) { apply(gesture.current.start); gesture.current = null; return; }
    const p = past.current.pop(); if (p === undefined) return;
    future.current.push(cur.current); apply(p); rerender();
  }, []);
  const redo = useCallback(() => {
    const f = future.current.pop(); if (f === undefined) return;
    past.current.push(cur.current); apply(f); rerender();
  }, []);
  const reset = useCallback((v: T) => { past.current = []; future.current = []; gesture.current = null; apply(v); rerender(); }, []);
  return { value: present, set, live, settle, undo, redo, reset, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}
