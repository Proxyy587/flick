"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PixelIcon } from "./pixel";
import { formatBytes } from "@/lib/format";
import type { IconName } from "@/lib/pixel-icons";
import { LIMITS, OPEN_EVENT, attach, sendFeedback, systemLine, validEmail, type About, type Draft, type FeedbackKind } from "@/lib/feedback";

const KINDS: { id: FeedbackKind; label: string; icon: IconName; ask: string }[] = [
  { id: "bug", label: "Something broke", icon: "alert", ask: "What did you do, and what happened instead?" },
  { id: "idea", label: "An idea", icon: "wand", ask: "What would you like Flick to do?" },
  { id: "other", label: "Something else", icon: "chat", ask: "What’s on your mind?" },
];
const EMPTY: Draft = { kind: "bug", message: "", email: "", system: true, files: [] };

/** Mounted once in the root layout. Anything can open it with openFeedback(). The draft lives here, so closing by accident loses nothing. */
export function FeedbackHost() {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState<Draft>(EMPTY);
  useEffect(() => { // Opened from a tool: say which one. Opened from anywhere else: a tool from earlier does not stick to it.
    const h = (e: Event) => { const about = (e as CustomEvent<About | undefined>).detail; setDraft((d) => ({ ...d, about, ...(about ? { kind: "bug" as const } : {}) })); setOpen(true); }; window.addEventListener(OPEN_EVENT, h); return () => window.removeEventListener(OPEN_EVENT, h); }, []);
  const close = useCallback(() => setOpen(false), []);
  return open ? <FeedbackDialog draft={draft} setDraft={setDraft} onClose={close} /> : null;
}

function FeedbackDialog({ draft, setDraft, onClose }: { draft: Draft; setDraft: React.Dispatch<React.SetStateAction<Draft>>; onClose: () => void }) {
  const [phase, setPhase] = useState<"write" | "sending" | "sent">("write"), [err, setErr] = useState<{ text: string; at?: "message" | "email" } | null>(null), [over, setOver] = useState(false), [adding, setAdding] = useState(false), [system, setSystem] = useState("");
  const box = useRef<HTMLDivElement>(null), msg = useRef<HTMLTextAreaElement>(null), mail = useRef<HTMLInputElement>(null), pick = useRef<HTMLInputElement>(null), trap = useRef<HTMLInputElement>(null), done = useRef<HTMLButtonElement>(null), busy = useRef(false);
  const kind = KINDS.find((k) => k.id === draft.kind)!, left = LIMITS.message - draft.message.length, replied = useRef(false);
  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  // Focus goes in, stays in, and returns to where it was.
  useEffect(() => { const from = document.activeElement as HTMLElement | null; msg.current?.focus(); void systemLine().then(setSystem); return () => from?.focus?.({ preventScroll: true }); }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); return; }
      if (e.key !== "Tab" || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>("button:not([disabled]), textarea, input:not([tabindex='-1']):not([type='file'])")].filter((n) => n.offsetParent), first = all[0], last = all[all.length - 1], on = document.activeElement;
      if (!box.current.contains(on)) { e.preventDefault(); first?.focus(); } else if (e.shiftKey && on === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && on === last) { e.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", h, true); return () => window.removeEventListener("keydown", h, true);
  }, [onClose]);
  useEffect(() => { if (phase === "sent") done.current?.focus(); }, [phase]);

  const add = async (list: File[]) => {
    if (!list.length || busy.current) return;
    busy.current = true; setAdding(true); setErr(null);
    try { const r = await attach(draft.files, list); set({ files: r.files }); if (r.error) setErr({ text: r.error }); } finally { busy.current = false; setAdding(false); }
  };
  const remove = (id: number) => { const a = draft.files.find((f) => f.id === id); if (a?.preview) URL.revokeObjectURL(a.preview); set({ files: draft.files.filter((f) => f.id !== id) }); msg.current?.focus(); };
  const send = async () => {
    if (busy.current) return;
    if (!draft.message.trim()) { setErr({ text: "Write a few words first.", at: "message" }); msg.current?.focus(); return; }
    if (draft.email.trim() && !validEmail(draft.email.trim())) { setErr({ text: "That email address doesn’t look right.", at: "email" }); mail.current?.focus(); return; }
    busy.current = true; setErr(null); setPhase("sending");
    try {
      await sendFeedback(draft, trap.current?.value ?? ""); replied.current = !!draft.email.trim();
      draft.files.forEach((f) => f.preview && URL.revokeObjectURL(f.preview)); setDraft({ ...EMPTY, email: draft.email }); setPhase("sent");
    } catch (e) { setErr({ text: (e as Error).message }); setPhase("write"); } finally { busy.current = false; }
  };
  const hold = (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); };   // or the page behind would take the file

  return (
    <div className="scrim fb-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onDragEnter={hold} onDragOver={(e) => { hold(e); if (phase === "write") setOver(true); }} onDragLeave={(e) => { hold(e); if (!box.current?.contains(e.relatedTarget as Node | null)) setOver(false); }} onDrop={(e) => { hold(e); setOver(false); if (phase === "write") void add([...e.dataTransfer.files]); }}>
      <div className="dialog fb" role="dialog" aria-modal="true" aria-labelledby="fb-t" ref={box} data-over={over || undefined}
        onPaste={(e) => { e.stopPropagation(); const f = [...e.clipboardData.files]; if (f.length && phase === "write") { e.preventDefault(); void add(f); } }}>
        <header className="fb-head"><h2 id="fb-t">{phase === "sent" ? "Got it, thank you" : "Send feedback"}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><PixelIcon name="x" size={18} /></button></header>
        {phase === "sent" ? (
          <div className="fb-sent" role="status">
            <span className="fb-tick"><PixelIcon name="check" size={36} /></span>
            <p>{replied.current ? "Your feedback was sent. If we need to know more, we’ll write to your email." : "Your feedback was sent to the people who make Flick."}</p>
            <button type="button" className="btn btn-primary" ref={done} onClick={onClose}>Done</button>
          </div>
        ) : (
          <form className="fb-form" noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <div className="fb-body">
              <div className="fb-kinds" role="group" aria-label="What is it about?">{KINDS.map((k) => <button key={k.id} type="button" aria-pressed={draft.kind === k.id} onClick={() => set({ kind: k.id })}><PixelIcon name={k.icon} size={20} />{k.label}</button>)}</div>
              <div className="field"><div className="fb-label"><label className="label" htmlFor="fb-m">{kind.ask}</label>{left < 200 && <span className="fb-left">{left} left</span>}</div>
                <textarea id="fb-m" ref={msg} className="textarea" rows={5} maxLength={LIMITS.message} value={draft.message} aria-invalid={err?.at === "message" || undefined} aria-describedby={err?.at === "message" ? "fb-e" : undefined} onChange={(e) => { set({ message: e.target.value }); if (err?.at === "message") setErr(null); }} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); void send(); } }} /></div>
              <div className="field"><span className="label" id="fb-f">Pictures or files <span className="fb-opt">optional</span></span>
                <div className="fb-files" role="group" aria-labelledby="fb-f">
                  {draft.files.map((a) => <div key={a.id} className="fb-file" data-pic={a.preview ? "" : undefined} title={`${a.file.name}, ${formatBytes(a.file.size)}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {a.preview ? <img src={a.preview} alt={a.file.name} /> : <><PixelIcon name="file" size={20} /><span>{a.file.name}</span></>}
                    <button type="button" aria-label={`Remove ${a.file.name}`} onClick={() => remove(a.id)}><PixelIcon name="x" size={12} /></button></div>)}
                  {draft.files.length < LIMITS.files && <button type="button" className="fb-add" disabled={adding} data-wide={draft.files.length ? undefined : ""} onClick={() => pick.current?.click()}><PixelIcon name="plus" size={20} /><span>{adding ? "Adding…" : draft.files.length ? "Add" : "Choose, drop or paste a screenshot"}</span></button>}
                </div>
                <input ref={pick} type="file" hidden multiple accept="image/*,.pdf,.txt,.log,.md,.csv,.json,.xml,.yaml,.yml" aria-label="Attach files" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void add(f); }} /></div>
              <div className="field"><label className="label" htmlFor="fb-mail">Your email <span className="fb-opt">optional, only if you’d like a reply</span></label>
                <input id="fb-mail" ref={mail} className="input" type="email" inputMode="email" autoComplete="email" maxLength={LIMITS.email} placeholder="you@example.com" value={draft.email} aria-invalid={err?.at === "email" || undefined} aria-describedby={err?.at === "email" ? "fb-e" : undefined} onChange={(e) => { set({ email: e.target.value }); if (err?.at === "email") setErr(null); }} /></div>
              {draft.about && <div className="fb-about"><div><span>About <b>{draft.about.tool}</b></span>{draft.about.error && <small>The tool said: {draft.about.error}</small>}<small>Your file, its name and what you typed are not included.</small></div><button type="button" className="icon-btn" aria-label="Leave this out" title="Leave this out" onClick={() => set({ about: undefined })}><PixelIcon name="x" size={16} /></button></div>}
              <div className="fb-sys"><div><span id="fb-s">Include this page and your system</span><small>{system}</small></div><button type="button" role="switch" className="switch" aria-checked={draft.system} aria-labelledby="fb-s" onClick={() => set({ system: !draft.system })} /></div>
              <input ref={trap} className="fb-trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            </div>
            <footer className="fb-foot">
              {err && <div className="notice err" role="alert" id="fb-e"><PixelIcon name="alert" size={18} /><span>{err.text}</span></div>}
              <p>What you add here is sent to Flick’s private Discord channel. Files you use in tools still stay on your device.</p>
              <div className="fb-act"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={phase === "sending" || adding}>{phase === "sending" ? "Sending…" : "Send feedback"}</button></div>
            </footer>
          </form>
        )}
      </div>
    </div>
  );
}
