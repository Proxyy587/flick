"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { detectFile, type FileInput } from "@flick/core";
import { useRouter } from "next/navigation";
import { Wheel } from "./wheel";
import { WheelFind } from "./wheel-find";
import { ActionSheet } from "./sheets";
import { AskCard, NoteCard, SystemPanel } from "./system-panel";
import { formatBytes } from "@/lib/format";
import { allMoves, kindFromMime, kindIcon, kindOfFile, outputHint, customWheelFor, satellitesOf, wheelFor, type Kind, type QuickAction, type WheelKind, type WheelSpec } from "@/lib/actions";
import { SYSTEM_MOVES, customSystemWheel } from "@/lib/system-wheel";
import { clipboardFile, hideWheel, newPassword, openTool, runNative, useSystemMoves } from "@/lib/native";
import { FILES_EVENT, readFiles, stashDropped } from "@/lib/files";
import { getTool } from "@/lib/catalog";
import { fitsWheel, toolMove, TOOL_MOVE } from "@/lib/wheel-moves";
import { desktop, detectOS } from "@/lib/platform";
import { wheelLookStore, wheelSize } from "@/lib/store";
import { errMsg, readHostFile, takePending } from "@/lib/desktop";

interface Api { offer: (files: File[] | FileInput[], actionId?: string, at?: { x: number; y: number }) => void; busy: boolean }
const Ctx = createContext<Api>({ offer() {}, busy: false });
export const useActions = () => useContext(Ctx);

/** `files` is empty only on the system wheel. */
interface Session { files: FileInput[]; kind: WheelKind; sub?: QuickAction; at?: { x: number; y: number } }
const fromFileInput = (f: File | FileInput): f is FileInput => (f as FileInput).bytes instanceof Uint8Array; // not `"bytes" in f`: Blob.bytes() exists in new browsers
const accepts = (toolId: string | undefined, kind: WheelKind) => { const t = toolId ? getTool(toolId) : undefined; if (!t) return false; if (kind === "other") return (t.accepts.mime ?? []).includes("*/*"); return true; };

/** Global file handling. The wheel opens only in the desktop floating window (dock, right-click, shortcut). In the app and on the web, drops go to Home. */
export function ActionsHost({ children }: { children: ReactNode }) {
  const [drag, setDrag] = useState<{ x: number; y: number; kind: Kind; count: number } | null>(null);
  const [session, setSession] = useState<Session | null>(null), [sheet, setSheet] = useState<{ action: QuickAction; files: FileInput[] } | null>(null);
  const [active, setActive] = useState(-1), [busy, setBusy] = useState(false), [sub, setSub] = useState(-1), [note, setNote] = useState<string | null>(null);
  const [panel, setPanel] = useState<{ id: string; files: FileInput[] } | null>(null), [ask, setAsk] = useState<string | null>(null), [told, setTold] = useState<{ text: string; bad?: boolean } | null>(null), [find, setFind] = useState<string | null>(null);
  const router = useRouter(), can = useSystemMoves();
  const depth = useRef(0);

  const open = useCallback(async (list: File[] | FileInput[], actionId?: string, at?: { x: number; y: number }) => {
    setBusy(true); setPanel(null); setAsk(null); setTold(null); setFind(null);
    try {
      const files = list.length && fromFileInput(list[0]!) ? (list as FileInput[]) : (await readFiles(list as File[])).files;
      if (!files.length) { setNote("That file couldn’t be read."); return null; }
      const kinds = new Set(files.map((f) => kindOfFile(f.name, detectFile(f.name, f.type, f.bytes).kind))), kind: Kind = kinds.size === 1 ? [...kinds][0]! : "other";
      const s: Session = { at, files, kind }, mine = customWheelFor(kind, files.length).actions, every = [...allMoves(mine), ...allMoves(wheelFor(kind, files.length).actions)];
      if (actionId?.startsWith("open:")) { const sub = mine.find((a) => a.id === actionId.slice(5) && a.menu); setSession({ ...s, sub }); setActive(-1); return s; }   // dropped on a group: open it
      const listed = actionId && actionId !== "wheel" ? every.find((a) => a.id === actionId) : undefined;
      // A tool the user added: honour it even if this window has not caught up with the setting yet.
      const own = actionId?.startsWith(TOOL_MOVE) ? actionId.slice(TOOL_MOVE.length) : "", t = own ? getTool(own) : undefined;
      const direct = listed ?? (t && fitsWheel(t, kind, files.length) ? toolMove(own, kind) : undefined);
      if (direct && direct.mode !== "menu") { start.current(direct, s); return s; }   // e.g. a Finder "Compress" entry goes straight to the editor
      setSession(s); setActive(-1); return s;
    } finally { setBusy(false); }
  }, []);

  /** Do a move. Everything a slice can lead to goes through here. */
  const run = useCallback((action: QuickAction, s: Session) => {
    setFind(null);
    if (action.mode === "menu") { setSession({ ...s, sub: action }); setActive(-1); return; }
    const done = () => { setSession(null); setDrag(null); };
    if (action.mode === "system") {
      const m = SYSTEM_MOVES[action.id]; if (!m) return;
      if (action.id === "choose-file") { choose.current(); return; }
      if (action.id === "all-tools") { setFind(""); return; }
      if (m.mode === "panel" && !m.nowOn?.includes(detectOS())) { done(); setPanel({ id: action.id, files: s.files }); return; }
      if (m.mode === "ask") { done(); setAsk(action.id); return; }
      if (m.mode === "tool") { done(); void (action.id === "clip-read" ? clipboardFile() : Promise.resolve(null)).then((f) => openTool(m.tool!, f ? [f] : [], router)).catch((e) => setTold({ text: errMsg(e), bad: true })); return; }
      if (m.mode === "text") {
        done();
        void clipboardFile().then((f) => { if (!f) { setTold({ text: "Copy some text first, then try again.", bad: true }); return; } setSheet({ action: { ...action, tool: m.tool, mode: action.id === "clip-case" ? "sheet" : "instant", sheet: "options", options: m.options }, files: [f] }); }).catch((e) => setTold({ text: errMsg(e), bad: true }));
        return;
      }
      done(); void (action.id === "clip-password" ? newPassword().then((text) => runNative(action.id, { text })) : runNative(action.id)).then((text) => setTold(text ? { text } : null)).catch((e) => setTold({ text: errMsg(e), bad: true }));
      return;
    }
    if (action.mode === "studio") { done(); void openTool(action.tool!, s.files, router).catch((e) => setTold({ text: errMsg(e), bad: true })); return; }
    if (!accepts(action.tool, s.kind) && s.kind === "other") { setNote(`${action.label} can’t work on this kind of file.`); return; }
    done(); setSheet({ action, files: s.files });
  }, [router]);
  const start = useRef(run); start.current = run;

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

  // ---- nothing selected: the system wheel. It can still ask for a file.
  const pickFile = useCallback(() => {
    const t = desktop(), input = Object.assign(document.createElement("input"), { type: "file", multiple: true });
    let done = false;
    const giveUp = () => { if (done) return; done = true; setSession(null); };
    input.onchange = () => { done = true; const f = [...(input.files ?? [])]; if (f.length) void open(f); else giveUp(); };
    input.addEventListener("cancel", giveUp);
    void t?.core.invoke("editor_layout", { mode: "sheet" });   // a "wheel" window closes itself when the file panel takes focus
    input.click();
  }, [open]);
  const choose = useRef(pickFile); choose.current = pickFile;
  useEffect(() => {
    if (!inEditor) return;
    const on = () => { setSheet(null); setDrag(null); setPanel(null); setAsk(null); setTold(null); setFind(null); setActive(-1); setSession({ files: [], kind: "system" }); };
    window.addEventListener("flick:system-wheel", on);
    let un: (() => void) | undefined; void desktop()?.event.listen("system-wheel", on).then((f) => { un = f; });
    // The window hides itself when you click elsewhere: forget what was open, so the next one starts clean.
    let un2: (() => void) | undefined; void desktop()?.event.listen("wheel-hidden", () => { setSession(null); setFind(null); }).then((f) => { un2 = f; });
    return () => { window.removeEventListener("flick:system-wheel", on); un?.(); un2?.(); };
  }, [inEditor]);

  const spec: WheelSpec | null = useMemo(() => {
    if (session?.sub) return { kind: session.kind, center: session.sub.label.toUpperCase(), actions: session.sub.menu! };
    if (session?.kind === "system") return customSystemWheel(detectOS(), can);
    if (session) return customWheelFor(session.kind as Kind, session.files.length);
    if (drag) return customWheelFor(drag.kind, drag.count);
    return null;
  }, [session, drag, can]);

  // ---- floating editor: resize between wheel and sheet, hide when finished, and report what is on screen
  const prevMode = useRef<string | null>(null);
  useEffect(() => {
    if (!inEditor) return;
    const t = desktop(); if (!t) return;
    const mode = sheet || panel ? "sheet" : ask || told?.bad ? "card" : told ? "note" : session ? "wheel" : null;
    if (mode && mode !== prevMode.current) { void t.core.invoke("editor_layout", { mode }); void t.core.invoke("debug_report", { msg: `editor ${mode}: ${sheet ? sheet.action.id : panel ? panel.id : ask ?? told?.text ?? `${session!.kind} wheel with ${spec?.actions.length ?? 0} moves, ${session!.files.length} file(s)`}` }); }
    if (!mode && prevMode.current) { void hideWheel(); void t.core.invoke("debug_report", { msg: "editor closed" }); }
    prevMode.current = mode;
  }, [inEditor, sheet, panel, ask, told, session, spec]);


  // ---- keyboard on the wheel
  useEffect(() => {
    if (!session || find !== null) return;
    const h = (e: KeyboardEvent) => {
      const n = spec?.actions.length ?? 0;
      if (e.key === "Escape") { e.stopPropagation(); if (session.sub) setSession({ ...session, sub: undefined }); else setSession(null); }
      else if (/^[1-9]$/.test(e.key) && Number(e.key) <= n) { e.preventDefault(); run(spec!.actions[Number(e.key) - 1]!, session); }
      else if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % n); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a <= 0 ? n - 1 : a - 1)); }
      else if (e.key === "Enter" && active >= 0) { e.preventDefault(); run(spec!.actions[active]!, session); }
      else if (e.key === "Backspace" && session.sub) { e.preventDefault(); setSession({ ...session, sub: undefined }); setActive(-1); }
      else if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); setFind(e.key); }   // start typing to search
    };
    window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true);
  }, [session, spec, active, run, find]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 3200); return () => clearTimeout(t); }, [note]);

  const chain = useCallback((files: FileInput[]) => { setSheet(null); void open(files); }, [open]);
  const api = useMemo<Api>(() => ({ offer: (f, a, at) => void open(f, a, at), busy }), [open, busy]);
  const previewUrl = useMemo(() => { const f = session?.files[0]; return f && session?.kind === "image" ? URL.createObjectURL(new Blob([f.bytes as BlobPart], { type: f.type })) : undefined; }, [session?.files, session?.kind]);
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);
  const preview = useMemo(() => {
    if (session?.kind === "system") return { logo: true };
    if (session) { const n = session.files.length, f = session.files[0]!; return { src: previewUrl, icon: kindIcon(session.kind as Kind), name: n > 1 ? `${n} files` : f.name, size: formatBytes(session.files.reduce((s, x) => s + x.size, 0)) }; }
    if (drag) return { icon: kindIcon(drag.kind), name: drag.count > 1 ? `${drag.count} files` : undefined };
    return undefined;
  }, [session, drag, previewUrl]);
  const wheelPx = wheelSize(wheelLookStore.use());
  const size = typeof innerWidth !== "undefined" ? Math.min(wheelPx, innerWidth - 24) : 330;
  const showing = !!spec && (!!drag || !!session), sys = session?.kind === "system", home = sys ? customSystemWheel(detectOS(), can) : session ? customWheelFor(session.kind as Kind, session.files.length) : null;
  const pos = session ? (session.at ? { x: Math.min(innerWidth - size / 2 - 8, Math.max(size / 2 + 8, session.at.x)), y: Math.min(innerHeight - size / 2 - 8, Math.max(size / 2 + 8, session.at.y)) } : { x: innerWidth / 2, y: innerHeight / 2 }) : drag ? { x: drag.x, y: drag.y } : { x: 0, y: 0 };

  return (
    <Ctx.Provider value={api}>
      {children}
      {showing && spec && (
        <div className="wheel-layer" onMouseDown={(e) => { if (e.target === e.currentTarget) { setSession(null); setDrag(null); setFind(null); } }} role="presentation">
          <div className="wheel-pos" style={{ left: pos.x, top: pos.y }}>
            {find !== null && session && home ? <WheelFind start={find} actions={home.actions} kind={session.kind} count={session.files.length} onPick={(a) => run(a, session)} onTool={(id) => { const f = session.files; setSession(null); setFind(null); void openTool(id, f, router); }} onClose={() => setFind(null)} />
            : <Wheel items={spec.actions} center={spec.center} active={active} onActive={(i) => { setActive(i); setSub(-1); }} size={size}
              hint={sys && !session?.sub ? "type to search" : session ? (session.sub ? undefined : `${session.files.length} file${session.files.length > 1 ? "s" : ""} ready`) : "drop on a move"}
              preview={preview} dragging={!!drag && !session} outName={(i) => { const a = spec.actions[i]; return a ? outputHint(a, (session?.kind ?? drag?.kind ?? "other") as Kind, session?.files[0]?.name) : undefined; }}
              subs={(i) => (session?.sub ? undefined : satellitesOf(spec.actions[i]))} onPickSub={(i, j) => { const m = spec.actions[i]?.menu?.[j]; if (m && session) run(m, session); }} activeSub={sub} onActiveSub={setSub}
              back={session?.sub ? () => { setSession({ ...session, sub: undefined }); setActive(-1); } : undefined}
              onPick={(i) => { if (session) run(spec.actions[i]!, session); }}
              onDropOn={async (i, e) => {
                const files = [...e.dataTransfer.files]; setDrag(null); depth.current = 0; if (!files.length) return;
                const s = await open(files); if (!s) return;
                const real = customWheelFor(s.kind as Kind, s.files.length), want = spec.actions[i]!;
                const match = real.actions.find((a) => a.id === want.id); // same move still exists for the real file type?
                if (match) run(match, s);
              }} />}
          </div>
          <div className="tip" role="status">{drag ? "Drop on a move, or anywhere to choose" : session?.files[0]?.name ?? "Type to search"} · Esc to {session?.sub ? "go back" : "close"}</div>
        </div>
      )}
      {sheet && <ActionSheet key={sheet.action.id + sheet.files[0]?.name} action={sheet.action} files={sheet.files} onClose={() => setSheet(null)} onChain={chain} />}
      {panel && <SystemPanel key={panel.id} id={panel.id} files={panel.files} onClose={() => setPanel(null)} />}
      {ask && <AskCard id={ask} onClose={() => setAsk(null)} onDone={(text) => { setAsk(null); setTold(text ? { text } : null); }} />}
      {told && <NoteCard text={told.text} bad={told.bad} onClose={() => setTold(null)} />}
      {note && <div className="toasts"><div className="toast" role="status">{note}</div></div>}
    </Ctx.Provider>
  );
}
