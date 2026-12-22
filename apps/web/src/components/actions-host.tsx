"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { detectFile, type FileInput } from "@flick/core";
import { Wheel } from "./wheel";
import { ActionSheet } from "./sheets";
import { formatBytes } from "@/lib/format";
import { kindFromDetected, kindFromMime, kindIcon, outputHint, customWheelFor, wheelFor, type Kind, type QuickAction, type WheelSpec } from "@/lib/actions";
import { FILES_EVENT, readFiles, stashDropped } from "@/lib/files";
import { getTool } from "@/lib/catalog";
import { fitsWheel, toolMove, TOOL_MOVE } from "@/lib/wheel-moves";
import { desktop } from "@/lib/platform";
import { wheelLookStore, wheelSize } from "@/lib/store";
import { errMsg, readHostFile, takePending } from "@/lib/desktop";

interface Api { offer: (files: File[] | FileInput[], actionId?: string, at?: { x: number; y: number }) => void; busy: boolean }
const Ctx = createContext<Api>({ offer() {}, busy: false });
export const useActions = () => useContext(Ctx);

interface Session { files: FileInput[]; kind: Kind; sub?: QuickAction; at?: { x: number; y: number } }
const fromFileInput = (f: File | FileInput): f is FileInput => (f as FileInput).bytes instanceof Uint8Array; // not `"bytes" in f`: Blob.bytes() exists in new browsers
const accepts = (toolId: string | undefined, kind: Kind) => { const t = toolId ? getTool(toolId) : undefined; if (!t) return false; if (kind === "other") return (t.accepts.mime ?? []).includes("*/*"); return true; };

/** Global file handling. The wheel opens only in the desktop floating window (dock, right-click, shortcut). In the app and on the web, drops go to Home. */
export function ActionsHost({ children }: { children: ReactNode }) {
  const [drag, setDrag] = useState<{ x: number; y: number; kind: Kind; count: number } | null>(null);
  const [session, setSession] = useState<Session | null>(null), [sheet, setSheet] = useState<{ action: QuickAction; files: FileInput[] } | null>(null);
  const [active, setActive] = useState(-1), [busy, setBusy] = useState(false), [note, setNote] = useState<string | null>(null), [empty, setEmpty] = useState(false);
  const depth = useRef(0);

  const open = useCallback(async (list: File[] | FileInput[], actionId?: string, at?: { x: number; y: number }) => {
    setBusy(true); setEmpty(false);
    try {
      const files = list.length && fromFileInput(list[0]!) ? (list as FileInput[]) : (await readFiles(list as File[])).files;
      if (!files.length) { setNote("That file couldn’t be read."); return null; }
      const d = detectFile(files[0]!.name, files[0]!.type, files[0]!.bytes);
      const s: Session = { at, files, kind: files.length > 1 && files.some((f) => detectFile(f.name, f.type, f.bytes).kind !== d.kind) ? "other" : kindFromDetected(d.kind) };
      const listed = actionId && actionId !== "wheel" ? [...customWheelFor(s.kind, s.files.length).actions, ...wheelFor(s.kind, s.files.length).actions].flatMap((a) => [a, ...(a.menu ?? [])]).find((a) => a.id === actionId) : undefined;
      // A tool the user added: honour it even if this window has not caught up with the setting yet.
      const own = actionId?.startsWith(TOOL_MOVE) ? actionId.slice(TOOL_MOVE.length) : "", t = own ? getTool(own) : undefined;
      const direct = listed ?? (t && fitsWheel(t, s.kind, s.files.length) ? toolMove(own, s.kind) : undefined);
      if (direct && direct.mode !== "menu") { setSession(null); setSheet({ action: direct, files }); return s; }   // e.g. a Finder "Compress" entry goes straight to the editor
      setSession(s); setActive(-1); return s;
    } finally { setBusy(false); }
  }, []);

  const run = useCallback((action: QuickAction, s: Session) => {
    if (action.mode === "menu") { setSession({ ...s, sub: action }); setActive(-1); return; }
    if (!accepts(action.tool, s.kind) && s.kind === "other") { setNote(`${action.label} can’t work on this kind of file.`); return; }
    setSession(null); setDrag(null); setSheet({ action, files: s.files });
  }, []);

  const inEditor = typeof location !== "undefined" && location.pathname.startsWith("/editor");
  // ---- window-level drag.
  // The wheel belongs to the desktop launcher (dock, right-click, shortcut) and lives in its own floating window. Inside the app, a drag shows the
  // pointer pill and the upload card with an "Open with" list instead. Files dropped outside a drop card are handed to Home (never opened by the browser).
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    if (!inEditor) {
      const drop = (e: DragEvent) => {
        if (!hasFiles(e) || e.defaultPrevented) return; e.preventDefault();
        const files = [...e.dataTransfer!.files]; if (!files.length) return;
        if (location.pathname.startsWith("/home")) window.dispatchEvent(new CustomEvent(FILES_EVENT, { detail: files }));
        else { stashDropped(files); location.assign("/home/"); }
      };
      window.addEventListener("dragover", over); window.addEventListener("drop", drop);
      return () => { window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
    }
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; depth.current++; const it = e.dataTransfer!.items[0]; setDrag((d) => d ?? { x: Math.min(innerWidth - 220, Math.max(220, e.clientX)), y: Math.min(innerHeight - 220, Math.max(220, e.clientY)), kind: it ? kindFromMime(it.type) : "other", count: e.dataTransfer!.items.length }); };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (depth.current === 0) { setDrag(null); setActive(-1); } };
    const drop = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current = 0; const files = [...e.dataTransfer!.files]; setDrag(null); if (files.length) void open(files); };
    window.addEventListener("dragenter", enter); window.addEventListener("dragover", over); window.addEventListener("dragleave", leave); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragover", over); window.removeEventListener("dragleave", leave); window.removeEventListener("drop", drop); };
  }, [open, inEditor]);

  // ---- desktop: files arrive from the dock, Finder actions, "Open with" or the command line. The host queues them; we pull.
  useEffect(() => {
    const t = desktop(); if (!t || !inEditor) return;   // only the floating editor window takes delivered files
    let un: (() => void) | undefined, stop = false;
    const pull = async () => { for (const d of await takePending()) { if (stop) return; try { const files = await Promise.all(d.paths.map(readHostFile)); await open(files, d.action ?? undefined); } catch (e) { setNote(errMsg(e)); } } };
    void pull(); void t.event.listen("files-pending", () => void pull()).then((f) => { un = f; });
    return () => { stop = true; un?.(); };
  }, [open, inEditor]);

  // ---- the global shortcut always opens the wheel. With nothing selected it opens empty and asks for a file.
  const choose = useCallback(() => {
    const t = desktop(), input = Object.assign(document.createElement("input"), { type: "file", multiple: true });
    let done = false;
    const giveUp = () => { if (done) return; done = true; setEmpty(false); void t?.core.invoke("hide_editor"); };
    input.onchange = () => { done = true; const f = [...(input.files ?? [])]; if (f.length) void open(f); else giveUp(); };
    input.addEventListener("cancel", giveUp);
    void t?.core.invoke("editor_layout", { mode: "sheet" });   // a "wheel" window closes itself when the file panel takes focus
    input.click();
  }, [open]);
  useEffect(() => {
    if (!inEditor) return;
    const on = () => { setSession(null); setSheet(null); setDrag(null); setActive(-1); setEmpty(true); };
    window.addEventListener("flick:wheel-empty", on);
    let un: (() => void) | undefined; void desktop()?.event.listen("wheel-empty", on).then((f) => { un = f; });
    return () => { window.removeEventListener("flick:wheel-empty", on); un?.(); };
  }, [inEditor]);

  const spec: WheelSpec | null = useMemo(() => {
    if (empty && !session && !drag) return { kind: "other", center: "ANY FILE", actions: customWheelFor("other", 1).actions };
    if (session?.sub) return { kind: session.kind, center: "CONVERT", actions: session.sub.menu! };
    if (session) return customWheelFor(session.kind, session.files.length);
    if (drag) return customWheelFor(drag.kind, drag.count);
    return null;
  }, [session, drag, empty]);

  // ---- floating editor: resize between wheel and sheet, hide when finished, and report what is on screen
  const prevMode = useRef<string | null>(null);
  useEffect(() => {
    if (!inEditor) return;
    const t = desktop(); if (!t) return;
    const mode = sheet ? "sheet" : session ? "wheel" : empty ? "empty" : null;   // "empty" does not close on focus loss, so a file can be dragged onto it
    if (mode && mode !== prevMode.current) { void t.core.invoke("editor_layout", { mode }); void t.core.invoke("debug_report", { msg: `editor ${mode}: ${sheet ? sheet.action.id : !session ? "empty wheel" : `${session.kind} wheel with ${spec?.actions.length ?? 0} moves, ${session!.files.length} file(s)`}` }); }
    if (!mode && prevMode.current) { void t.core.invoke("hide_editor"); void t.core.invoke("debug_report", { msg: "editor closed" }); }
    prevMode.current = mode;
  }, [inEditor, sheet, session, empty, spec]);


  // ---- keyboard on the wheel
  useEffect(() => {
    if (!empty || session) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); setEmpty(false); void desktop()?.core.invoke("hide_editor"); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(); }
    };
    window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true);
  }, [empty, session, choose]);
  useEffect(() => {
    if (!session) return;
    const h = (e: KeyboardEvent) => {
      const n = spec?.actions.length ?? 0;
      if (e.key === "Escape") { e.stopPropagation(); if (session.sub) setSession({ ...session, sub: undefined }); else setSession(null); }
      else if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) { e.preventDefault(); run(spec!.actions[Number(e.key) - 1]!, session); }
      else if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % n); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? n - 1 : a - 1)); }
      else if (e.key === "Enter" && active >= 0) { e.preventDefault(); run(spec!.actions[active]!, session); }
    };
    window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true);
  }, [session, spec, active, run]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 3200); return () => clearTimeout(t); }, [note]);

  const chain = useCallback((files: FileInput[]) => { setSheet(null); void open(files); }, [open]);
  const api = useMemo<Api>(() => ({ offer: (f, a, at) => void open(f, a, at), busy }), [open, busy]);
  const previewUrl = useMemo(() => { const f = session?.files[0]; return f && session?.kind === "image" ? URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: f.type })) : undefined; }, [session?.files, session?.kind]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const preview = useMemo(() => {
    if (session) { const n = session.files.length, f = session.files[0]!; return { src: previewUrl, icon: kindIcon(session.kind), name: n > 1 ? `${n} files` : f.name, size: formatBytes(session.files.reduce((s, x) => s + x.size, 0)) }; }
    if (drag) return { icon: kindIcon(drag.kind), name: drag.count > 1 ? `${drag.count} files` : undefined };
    return undefined;
  }, [session, drag, previewUrl]);
  const wheelPx = wheelSize(wheelLookStore.use());
  const size = typeof innerWidth !== "undefined" ? Math.min(wheelPx, innerWidth - 24) : 330;
  const showing = !!spec && (!!drag || !!session || empty);
  const pos = session ? (session.at ? { x: Math.min(innerWidth - size / 2 - 8, Math.max(size / 2 + 8, session.at.x)), y: Math.min(innerHeight - size / 2 - 8, Math.max(size / 2 + 8, session.at.y)) } : { x: innerWidth / 2, y: innerHeight / 2 }) : drag ? { x: drag.x, y: drag.y } : { x: 0, y: 0 };

  return (
    <Ctx.Provider value={api}>
      {children}
      {showing && spec && (
        <div className="wheel-layer" onMouseDown={(e) => { if (e.target === e.currentTarget) { setSession(null); setDrag(null); if (empty) { setEmpty(false); void desktop()?.core.invoke("hide_editor"); } } }} role="presentation">
          <div className="wheel-pos" style={{ left: pos.x, top: pos.y }}>
            <Wheel items={spec.actions} center={spec.center} active={active} onActive={setActive} size={size}
              hint={session ? `${session.files.length} file${session.files.length > 1 ? "s" : ""} ready` : empty && !drag ? "choose a file" : "drop on a move"}
              preview={preview} dragging={!!drag && !session} outName={(i) => { const a = spec.actions[i]; return a ? outputHint(a, session?.kind ?? drag?.kind ?? "other", session?.files[0]?.name) : undefined; }}
              subs={(i) => (session?.sub ? undefined : spec.actions[i]?.menu)} onPickSub={(i, j) => { const m = spec.actions[i]?.menu?.[j]; if (m && session) run(m, session); }} activeSub={-1}
              back={session?.sub ? () => setSession({ ...session, sub: undefined }) : undefined}
              onPick={(i) => { if (session) run(spec.actions[i]!, session); else if (empty) choose(); }}
              onDropOn={async (i, e) => {
                const files = [...e.dataTransfer.files]; setDrag(null); depth.current = 0; if (!files.length) return;
                const s = await open(files); if (!s) return;
                const real = customWheelFor(s.kind, s.files.length), want = spec.actions[i]!;
                const match = real.actions.find((a) => a.id === want.id); // same move still exists for the real file type?
                if (match) run(match, s);
              }} />
          </div>
          <div className="tip" role="status">{drag ? "Drop on a move, or anywhere to choose" : empty ? "Nothing selected. Choose or drop a file" : session?.files[0]?.name ?? ""} · Esc to close</div>
        </div>
      )}
      {sheet && <ActionSheet key={sheet.action.id + sheet.files[0]?.name} action={sheet.action} files={sheet.files} onClose={() => setSheet(null)} onChain={chain} />}
      {note && <div className="toasts"><div className="toast" role="status">{note}</div></div>}
    </Ctx.Provider>
  );
}
