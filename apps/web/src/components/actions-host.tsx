"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { detectFile, type FileInput } from "@gizmobit/core";
import { Wheel } from "./wheel";
import { ActionSheet } from "./sheets";
import { PixelIcon } from "./pixel";
import { kindFromDetected, kindFromMime, wheelFor, type Kind, type QuickAction, type WheelSpec } from "@/lib/actions";
import { readFiles } from "@/lib/files";
import { getTool } from "@/lib/catalog";
import { desktop } from "@/lib/platform";
import { errMsg, readHostFile, takePending } from "@/lib/desktop";

interface Api { offer: (files: File[] | FileInput[], actionId?: string) => void; busy: boolean }
const Ctx = createContext<Api>({ offer() {}, busy: false });
export const useActions = () => useContext(Ctx);

interface Session { files: FileInput[]; kind: Kind; sub?: QuickAction }
const fromFileInput = (f: File | FileInput): f is FileInput => (f as FileInput).bytes instanceof Uint8Array; // not `"bytes" in f`: Blob.bytes() exists in new browsers
const accepts = (toolId: string | undefined, kind: Kind) => { const t = toolId ? getTool(toolId) : undefined; if (!t) return false; if (kind === "other") return (t.accepts.mime ?? []).includes("*/*"); return true; };

/** Global file handling: drag a file over the window and a wheel of actions opens at the cursor. */
export function ActionsHost({ children }: { children: ReactNode }) {
  const [drag, setDrag] = useState<{ x: number; y: number; kind: Kind; count: number } | null>(null);
  const [session, setSession] = useState<Session | null>(null), [sheet, setSheet] = useState<{ action: QuickAction; files: FileInput[] } | null>(null);
  const [active, setActive] = useState(-1), [busy, setBusy] = useState(false), [note, setNote] = useState<string | null>(null);
  const depth = useRef(0);

  const open = useCallback(async (list: File[] | FileInput[], actionId?: string) => {
    setBusy(true);
    try {
      const files = list.length && fromFileInput(list[0]!) ? (list as FileInput[]) : (await readFiles(list as File[])).files;
      if (!files.length) { setNote("That file couldn’t be read."); return null; }
      const d = detectFile(files[0]!.name, files[0]!.type, files[0]!.bytes);
      const s: Session = { files, kind: files.length > 1 && files.some((f) => detectFile(f.name, f.type, f.bytes).kind !== d.kind) ? "other" : kindFromDetected(d.kind) };
      const direct = actionId && actionId !== "wheel" ? wheelFor(s.kind, s.files.length).actions.flatMap((a) => [a, ...(a.menu ?? [])]).find((a) => a.id === actionId) : undefined;
      if (direct && direct.mode !== "menu") { setSession(null); setSheet({ action: direct, files }); return s; }   // e.g. a Finder "Compress" entry goes straight to the editor
      setSession(s); setActive(-1); return s;
    } finally { setBusy(false); }
  }, []);

  const run = useCallback((action: QuickAction, s: Session) => {
    if (action.mode === "menu") { setSession({ ...s, sub: action }); setActive(-1); return; }
    if (!accepts(action.tool, s.kind) && s.kind === "other") { setNote(`${action.label} can’t work on this kind of file.`); return; }
    setSession(null); setDrag(null); setSheet({ action, files: s.files });
  }, []);

  // ---- window-level drag: the wheel appears wherever a file is dragged
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    const enter = (e: DragEvent) => { if (!hasFiles(e)) return; depth.current++; const it = e.dataTransfer!.items[0]; setDrag((d) => d ?? { x: Math.min(innerWidth - 220, Math.max(220, e.clientX)), y: Math.min(innerHeight - 220, Math.max(220, e.clientY)), kind: it ? kindFromMime(it.type) : "other", count: e.dataTransfer!.items.length }); };
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const leave = (e: DragEvent) => { if (!hasFiles(e)) return; depth.current = Math.max(0, depth.current - 1); if (depth.current === 0) { setDrag(null); setActive(-1); } };
    const drop = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current = 0; const files = [...e.dataTransfer!.files]; setDrag(null); if (files.length) void open(files); };
    window.addEventListener("dragenter", enter); window.addEventListener("dragover", over); window.addEventListener("dragleave", leave); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragover", over); window.removeEventListener("dragleave", leave); window.removeEventListener("drop", drop); };
  }, [open]);

  // ---- desktop: files arrive from the dock, Finder actions, "Open with" or the command line. The host queues them; we pull.
  useEffect(() => {
    const t = desktop(); if (!t) return;
    let un: (() => void) | undefined, stop = false;
    const pull = async () => { for (const d of await takePending()) { if (stop) return; try { const files = await Promise.all(d.paths.map(readHostFile)); await open(files, d.action ?? undefined); } catch (e) { setNote(errMsg(e)); } } };
    void pull(); void t.event.listen("files-pending", () => void pull()).then((f) => { un = f; });
    return () => { stop = true; un?.(); };
  }, [open]);

  const spec: WheelSpec | null = useMemo(() => {
    if (session?.sub) return { kind: session.kind, center: "CONVERT", actions: session.sub.menu! };
    if (session) return wheelFor(session.kind, session.files.length);
    if (drag) return wheelFor(drag.kind, drag.count);
    return null;
  }, [session, drag]);

  // ---- keyboard on the wheel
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
  const api = useMemo<Api>(() => ({ offer: (f, a) => void open(f, a), busy }), [open, busy]);
  const showing = !!spec && (!!drag || !!session);
  const pos = session ? { x: innerWidth / 2, y: innerHeight / 2 } : drag ? { x: drag.x, y: drag.y } : { x: 0, y: 0 };
  const size = typeof innerWidth !== "undefined" ? Math.min(400, innerWidth - 24) : 380;

  return (
    <Ctx.Provider value={api}>
      {children}
      {showing && spec && (
        <div className="wheel-layer" onMouseDown={(e) => { if (e.target === e.currentTarget) { setSession(null); setDrag(null); } }} role="presentation">
          <div className="wheel-pos" style={{ left: pos.x, top: pos.y }}>
            <Wheel items={spec.actions} center={spec.center} active={active} onActive={setActive} size={size}
              hint={session ? `${session.files.length} file${session.files.length > 1 ? "s" : ""} ready` : "drop on a move"}
              back={session?.sub ? () => setSession({ ...session, sub: undefined }) : undefined}
              onPick={(i) => session && run(spec.actions[i]!, session)}
              onDropOn={async (i, e) => {
                const files = [...e.dataTransfer.files]; setDrag(null); depth.current = 0; if (!files.length) return;
                const s = await open(files); if (!s) return;
                const real = wheelFor(s.kind, s.files.length), want = spec.actions[i]!;
                const match = real.actions.find((a) => a.id === want.id); // same move still exists for the real file type?
                if (match) run(match, s);
              }} />
          </div>
          <div className="tip" role="status">{drag ? "Drop on a move, or anywhere to choose" : session?.files[0]?.name ?? ""} · Esc to close</div>
        </div>
      )}
      {sheet && <ActionSheet key={sheet.action.id + sheet.files[0]?.name} action={sheet.action} files={sheet.files} onClose={() => setSheet(null)} onChain={chain} />}
      {note && <div className="toasts"><div className="toast" role="status">{note}</div></div>}
    </Ctx.Provider>
  );
}
