"use client";
import { useMemo, useRef, useState } from "react";
import { baseOf, cleanPath, type Files } from "@gizmobit/tools/src/latex/project";
import type { Heading } from "@gizmobit/tools/src/latex/symbols";
import { SIcon } from "../studio/icons";

interface Node { path: string; name: string; depth: number; dir: boolean }
function tree(paths: string[]): Node[] {
  const out: Node[] = [], dirs = new Set<string>();
  for (const p of [...paths].sort((a, b) => { const A = a.split("/"), B = b.split("/"); for (let i = 0; i < Math.min(A.length, B.length); i++) { if (A[i] !== B[i]) { const aDir = i < A.length - 1, bDir = i < B.length - 1; if (aDir !== bDir) return aDir ? -1 : 1; return A[i]!.localeCompare(B[i]!); } } return A.length - B.length; })) {
    const parts = p.split("/");
    for (let i = 0; i < parts.length - 1; i++) { const d = parts.slice(0, i + 1).join("/"); if (!dirs.has(d)) { dirs.add(d); out.push({ path: d, name: parts[i]!, depth: i, dir: true }); } }
    out.push({ path: p, name: parts[parts.length - 1]!, depth: parts.length - 1, dir: false });
  }
  return out;
}

export interface FilesPanelProps {
  files: Files; current: string; main: string; outline: Heading[]; words: number; errorsByFile: Record<string, number>;
  onOpen(p: string): void; onNew(p: string): boolean; onRename(from: string, to: string): boolean; onDelete(p: string): void; onMain(p: string): void; onUpload(f: File[]): void; onDownload(p: string): void; onGoto(line: number): void;
}
export function FilesPanel(p: FilesPanelProps) {
  const [tab, setTab] = useState<"files" | "outline">("files"), [open, setOpen] = useState<Set<string>>(() => new Set(Object.keys(p.files).flatMap((f) => f.split("/").slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join("/")))));
  const [adding, setAdding] = useState<string | null>(null), [renaming, setRenaming] = useState<string | null>(null), [confirmDel, setConfirmDel] = useState<string | null>(null), [err, setErr] = useState(""), [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const nodes = useMemo(() => {
    return tree(Object.keys(p.files)).filter((n) => { const parts = n.path.split("/"); return parts.slice(0, -1).every((_, i) => open.has(parts.slice(0, i + 1).join("/"))); });
  }, [p.files, open]);
  const toggle = (d: string) => setOpen((s) => { const n = new Set(s); if (n.has(d)) n.delete(d); else n.add(d); return n; });
  const submitNew = (v: string) => { const name = v.trim(); if (!name) { setAdding(null); return; } const path = cleanPath(/\.[a-z0-9]+$/i.test(name) ? name : `${name}.tex`); if (!path) { setErr("That name is not allowed."); return; } if (p.onNew(path)) { setAdding(null); setErr(""); const dir = path.split("/").slice(0, -1); setOpen((s) => new Set([...s, ...dir.map((_, i) => dir.slice(0, i + 1).join("/"))])); } else setErr("A file with that name exists."); };
  const submitRename = (from: string, v: string) => { const to = cleanPath(v.trim()); if (!to) { setErr("That name is not allowed."); return; } if (to === from) { setRenaming(null); return; } if (p.onRename(from, to)) { setRenaming(null); setErr(""); } else setErr("A file with that name exists."); };
  return (
    <aside className="lx-side" aria-label="Project">
      <div className="lx-tabs" role="tablist"><button role="tab" aria-selected={tab === "files"} onClick={() => setTab("files")}>Files</button><button role="tab" aria-selected={tab === "outline"} onClick={() => setTab("outline")}>Outline</button></div>
      {tab === "files" ? (
        <div className="lx-files" data-over={over} onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); p.onUpload([...e.dataTransfer.files]); }}>
          <div className="lx-files-bar">
            <button className="icon-btn" title="New file" aria-label="New file" onClick={() => { setAdding(""); setErr(""); }}><SIcon name="plus" size={16} /></button>
            <button className="icon-btn" title="Add files or a ZIP" aria-label="Upload files" onClick={() => input.current?.click()}><SIcon name="upload" size={16} /></button>
            <input ref={input} type="file" multiple hidden onChange={(e) => { p.onUpload([...(e.target.files ?? [])]); e.target.value = ""; }} />
          </div>
          <ul className="lx-tree" role="tree">
            {adding !== null && <li><input className="lx-name" autoFocus value={adding} placeholder="chapter.tex or folder/file.tex" aria-label="New file name" onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitNew(adding); if (e.key === "Escape") { setAdding(null); setErr(""); } }} onBlur={() => { if (!adding.trim()) { setAdding(null); setErr(""); } }} /></li>}
            {nodes.map((n) => n.dir ? (
              <li key={n.path} role="treeitem" aria-expanded={open.has(n.path)} style={{ paddingLeft: 8 + n.depth * 14 }}><button className="lx-row dir" onClick={() => toggle(n.path)}><span style={{ display: "inline-block", transform: open.has(n.path) ? "rotate(90deg)" : "none" }}><SIcon name="chevron" size={14} /></span><SIcon name="folder" size={15} />{n.name}</button></li>
            ) : (
              <li key={n.path} role="treeitem" aria-selected={n.path === p.current} style={{ paddingLeft: 8 + n.depth * 14 }} data-current={n.path === p.current}>
                {renaming === n.path
                  ? <input className="lx-name" autoFocus defaultValue={n.path} aria-label={`Rename ${n.name}`} onKeyDown={(e) => { if (e.key === "Enter") submitRename(n.path, e.currentTarget.value); if (e.key === "Escape") { setRenaming(null); setErr(""); } }} onBlur={() => { setRenaming(null); }} />
                  : <div className="lx-row-wrap"><button className="lx-row" onClick={() => p.onOpen(n.path)} onDoubleClick={() => setRenaming(n.path)} title={n.path}><SIcon name={/\.(png|jpe?g|gif|svg|pdf|webp)$/i.test(n.name) ? "image" : "file"} size={15} /><span className="lx-fn">{n.name}</span>{n.path === p.main && <i className="lx-main" title="Main file">main</i>}{(p.errorsByFile[n.path] ?? 0) > 0 && <b className="lx-ecount" title="Errors">{p.errorsByFile[n.path]}</b>}</button>
                    <span className="lx-acts">
                      {n.path !== p.main && /\.tex$/i.test(n.name) && <button className="icon-btn" aria-label={`Make ${n.name} the main file`} title="Make this the main file" onClick={() => p.onMain(n.path)}><SIcon name="check" size={14} /></button>}
                      <button className="icon-btn" aria-label={`Rename ${n.name}`} title="Rename" onClick={() => setRenaming(n.path)}><SIcon name="edit" size={14} /></button>
                      <button className="icon-btn" aria-label={`Download ${n.name}`} title="Download" onClick={() => p.onDownload(n.path)}><SIcon name="download" size={14} /></button>
                      {confirmDel === n.path
                        ? <button className="btn btn-sm lx-del" onClick={() => { setConfirmDel(null); p.onDelete(n.path); }} onBlur={() => setConfirmDel(null)} autoFocus>Delete?</button>
                        : <button className="icon-btn danger" aria-label={`Delete ${n.name}`} title="Delete" onClick={() => setConfirmDel(n.path)}><SIcon name="trash" size={14} /></button>}
                    </span></div>}
              </li>
            ))}
          </ul>
          {err && <p className="lx-err" role="alert">{err}</p>}
          <p className="lx-hint">Drop pictures, .bib files or a ZIP here.</p>
        </div>
      ) : (
        <div className="lx-outline">
          {p.outline.length === 0 ? <p className="lx-hint">Add \section{"{…}"} lines and they appear here.</p> : <ul>{p.outline.map((h, i) => <li key={i} style={{ paddingLeft: 8 + Math.max(0, h.level - 1) * 12 }}><button className="lx-row" onClick={() => p.onGoto(h.line)}><span className="lx-fn" data-level={h.level}>{h.title}</span><small>{h.line}</small></button></li>)}</ul>}
          <p className="lx-hint">{baseOf(p.current)} · {p.words.toLocaleString()} words</p>
        </div>
      )}
    </aside>
  );
}
