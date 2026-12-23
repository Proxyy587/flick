"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { allMoves, type QuickAction, type WheelKind } from "@/lib/actions";
import { CATEGORY_META, tools } from "@/lib/catalog";
import { searchPopular } from "@/lib/popular";
import { fitsWheel, toolMove } from "@/lib/wheel-moves";
import { STUDIO_IDS } from "@/lib/seo/pages";
import { WHEEL_ICONS, pixelOf, type MoveIcon } from "@/lib/wheel-icons";
import { PixelIcon } from "./pixel";

/** Search from the wheel: its own moves first (whichever group they hide in), then every Flick tool that can take what you have. */
export function WheelFind({ start, actions, kind, count, onPick, onTool, onClose }: { start: string; actions: QuickAction[]; kind: WheelKind; count: number; onPick: (a: QuickAction) => void; onTool: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState(start), [sel, setSel] = useState(0), box = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null);
  useEffect(() => { const el = box.current; el?.focus(); el?.setSelectionRange(el.value.length, el.value.length); }, []);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    const moves = actions.flatMap((g) => allMoves([g]).filter((a) => !a.menu && a.id !== "all-tools").map((a) => ({ key: a.id, label: a.label, icon: a.icon, hint: g === a ? "" : g.label, go: () => onPick(a) })));
    const hit = s ? moves.filter((m) => m.label.toLowerCase().includes(s) || m.hint.toLowerCase().startsWith(s)).sort((a, b) => Number(b.label.toLowerCase().startsWith(s)) - Number(a.label.toLowerCase().startsWith(s))) : moves.slice(0, 8);
    const found = s ? searchPopular(tools, q, 40).filter((t) => kind === "system" || fitsWheel(t, kind, count)).slice(0, 12).map((t) => {
      const m = kind !== "system" && !STUDIO_IDS.has(t.id) ? toolMove(t.id, kind) : undefined;
      return { key: `t-${t.id}`, label: t.name, icon: (t.category === "security" ? "lock" : CATEGORY_META[t.category].icon) as MoveIcon, hint: CATEGORY_META[t.category].name, go: () => (m ? onPick(m) : onTool(t.id)) };
    }) : [];
    return [...hit, ...found];
  }, [q, actions, kind, count, onPick, onTool]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [sel]);
  const key = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((x) => Math.min(rows.length - 1, x + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((x) => Math.max(0, x - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); rows[sel]?.go(); }
    else if (e.key === "Escape" || (e.key === "Backspace" && !q)) { e.preventDefault(); onClose(); }
  };
  return (
    <div className="wheel-find" role="dialog" aria-label="Search the wheel" onKeyDown={key}>
      <input ref={box} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search moves and tools" aria-label="Search moves and tools" role="combobox" aria-expanded="true" aria-controls="wheel-found" autoComplete="off" spellCheck={false} />
      {rows.length ? <ul id="wheel-found" role="listbox" aria-label="Results" ref={list}>{rows.map((r, i) => (
        <li key={r.key} role="presentation"><button type="button" role="option" aria-selected={i === sel} tabIndex={-1} onMouseMove={() => setSel(i)} onClick={r.go}>
          {WHEEL_ICONS[r.icon] ? <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path d={WHEEL_ICONS[r.icon]} /></svg> : <PixelIcon name={pixelOf(r.icon)} size={18} />}<span>{r.label}</span><small>{r.hint}</small></button></li>))}</ul>
        : <p>{kind === "system" ? "Nothing matches that." : "No move for this kind of file matches that."}</p>}
    </div>
  );
}
