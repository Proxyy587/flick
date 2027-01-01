"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Detected, ToolDefinition } from "@flick/core";
import { toolIcon } from "@/lib/catalog";
import { searchForFile, starters } from "@/lib/file-search";
import { PixelIcon } from "./pixel";

/** Shown under a dropped file: one search bar that asks what to do with it, a few common jobs, and the long list only on request. */
export function FileAsk({ matches, det, many, reading, onPick }: { matches: ToolDefinition[]; det: Detected; many: boolean; reading: boolean; onPick: (t: ToolDefinition) => void }) {
  const [q, setQ] = useState(""), [sel, setSel] = useState(0), [all, setAll] = useState(false);
  const input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  const typed = q.trim() !== "";
  const first = useMemo(() => starters(matches, det.kind), [matches, det.kind]);
  const found = useMemo(() => (q.trim() ? searchForFile(matches, q, det.kind) : all ? matches : []), [matches, q, all, det.kind]);
  useEffect(() => { if (matchMedia("(pointer: fine)").matches) input.current?.focus(); }, []);   // on a phone the keyboard would cover the file
  useEffect(() => setSel(0), [q, all]);
  useEffect(() => { if (sel) list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [sel]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.max(0, Math.min(found.length - 1, s + 1))); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === "Enter" && found[sel]) { e.preventDefault(); onPick(found[sel]); }
    else if (e.key === "Escape" && (q || all)) { e.preventDefault(); e.stopPropagation(); setQ(""); setAll(false); }
  };
  const ask = many ? "What do you want to do with these?" : "What do you want to do with it?";
  return (
    <div className="file-ask">
      <label className="finder-input">
        <PixelIcon name="search" size={18} />
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={ask} aria-label={ask} autoComplete="off" spellCheck={false}
          role="combobox" aria-expanded={found.length > 0} aria-controls="file-ask-list" aria-activedescendant={found[sel] ? `fa-${found[sel].id}` : undefined} />
      </label>
      {reading ? <p className="muted file-ask-note" role="status">Reading…</p> : !typed && !all ? (
        <div className="quick">
          {first.map((t) => <button type="button" key={t.id} onClick={() => onPick(t)}><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} size={14} /></span>{t.name}</button>)}
          {matches.length > first.length && <button type="button" className="file-ask-all" onClick={() => { setAll(true); input.current?.focus(); }}>See all {matches.length}</button>}
        </div>
      ) : null}
      {!reading && typed && found.length === 0 && <p className="muted file-ask-note" role="status">Nothing for this file matches “{q.trim()}”. Try one word, like “compress” or “convert”.</p>}
      <div className="matches" id="file-ask-list" role="listbox" aria-label="Tools for this file" ref={list}>
        {!reading && found.map((t, i) => <button type="button" key={t.id} id={`fa-${t.id}`} role="option" aria-selected={i === sel} tabIndex={-1} className="tool-row" onMouseMove={() => setSel(i)} onClick={() => onPick(t)}><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} /></span><div className="grow"><h3>{t.name}</h3><p>{t.description}</p></div><PixelIcon name="chevron" size={18} /></button>)}
      </div>
    </div>
  );
}
