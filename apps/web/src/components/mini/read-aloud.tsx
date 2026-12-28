"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { speechParts } from "@flick/tools/src/studio-lib";
import { DropZone } from "../dropzone";
import { runTool } from "@/lib/runner";
import { Oops, Range, Section, useIncoming } from "./kit";

const SAMPLE = "Good morning. This is a short example, read by a voice that is already on your device.\n\nPress Next to skip a sentence, or press any sentence to start from there. The words being read are highlighted, so you can follow along.";
/** Uses only voices that live on the device. Browsers also list voices that send your text to a server; those are left out on purpose. */
export function ReadAloud({ heading, blurb }: { heading?: string; blurb?: string }) {
  const [text, setText] = useState(""), [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]), [voice, setVoice] = useState(""), [rate, setRate] = useState(1), [state, setState] = useState<"idle" | "playing" | "paused">("idle"), [at, setAt] = useState(0), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false), [ok, setOk] = useState(true);
  const parts = useMemo(() => speechParts(text), [text]), turn = useRef(0), nowRef = useRef<HTMLElement>(null), keep = useRef<SpeechSynthesisUtterance | null>(null), cfg = useRef({ parts, rate, voice, voices }); cfg.current = { parts, rate, voice, voices };
  useEffect(() => {
    if (!("speechSynthesis" in window)) { setOk(false); return; }
    const read = () => { const l = speechSynthesis.getVoices().filter((v) => v.localService), lang = navigator.language.slice(0, 2); l.sort((a, b) => Number(b.lang.startsWith(lang)) - Number(a.lang.startsWith(lang)) || Number(b.default) - Number(a.default) || a.lang.localeCompare(b.lang)); setVoices(l); setVoice((v) => v || l[0]?.voiceURI || ""); };
    read(); speechSynthesis.addEventListener("voiceschanged", read); return () => { turn.current++; speechSynthesis.cancel(); speechSynthesis.removeEventListener("voiceschanged", read); };
  }, []);
  const say = useCallback((i: number) => {
    const { parts: p, rate: r, voice: v, voices: vs } = cfg.current, my = ++turn.current; speechSynthesis.cancel(); speechSynthesis.resume(); if (i >= p.length) { setState("idle"); setAt(0); return; }
    const u = new SpeechSynthesisUtterance(p[i]!.text), pick = vs.find((x) => x.voiceURI === v); if (pick) { u.voice = pick; u.lang = pick.lang; } u.rate = r; u.onend = () => { if (turn.current === my) say(i + 1); }; u.onerror = (e) => { if (turn.current !== my || e.error === "interrupted" || e.error === "canceled") return; setState("idle"); setError("This voice could not read the text. Try another one."); };
    keep.current = u; setAt(i); setState("playing"); speechSynthesis.speak(u);   // kept in a ref: some browsers drop an utterance nobody holds, and the end never comes
  }, []);
  const halt = () => { turn.current++; speechSynthesis.cancel(); };
  const open = useCallback(async (files: File[]) => { const f = files[0]; if (!f) return; setBusy(true); setError(null); try { const r = await runTool("document-to-text", { files: [{ name: f.name, type: f.type, size: f.size, bytes: new Uint8Array(await f.arrayBuffer()) }] }, {}).promise; halt(); setState("idle"); setAt(0); setText(r.text ?? ""); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }, []);
  useIncoming((f) => void open(f), () => true);
  useEffect(() => { nowRef.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [at]);
  const change = (fn: () => void) => { fn(); if (state === "playing") setTimeout(() => say(at), 0); else if (state === "paused") { halt(); setState("idle"); } };
  const active = state !== "idle", cur = voices.find((v) => v.voiceURI === voice);
  return (
    <div className="st stu"><div className="stu-wrap">
      <header className="stu-head"><div><h1 className="page-title">{heading ?? "Read Aloud"}</h1><p className="muted">{blurb ?? "Listen to text, a PDF or a Word file. Uses the voices on your device, so nothing is sent anywhere."}</p></div></header>
      {!ok || (ok && !voices.length && text && !busy) ? <div className="notice"><div>{ok ? "No on-device voice was found. Add one in your system’s speech settings, then come back." : "This browser cannot read text aloud. Try Chrome, Edge, Firefox or Safari."}</div></div> : null}
      <Oops error={error} onClose={() => setError(null)} />
      <div className="card mini-read">
        {active ? <div className="mini-script" tabIndex={0} aria-label="Text being read">{parts.map((p, i) => { const gap = text.slice(parts[i - 1]?.end ?? 0, p.start), C = i === at ? "mark" : "span"; return <span key={p.start}>{gap}<C ref={i === at ? (nowRef as never) : undefined} onClick={() => say(i)}>{p.text}</C></span>; })}</div>
          : <textarea className="input mini-script" aria-label="Text to read" value={text} placeholder="Type or paste text here" onChange={(e) => { setText(e.target.value); setAt(0); }} />}
        <div className="row-flex">
          {state === "playing" ? <button className="btn btn-primary" onClick={() => { speechSynthesis.pause(); setState("paused"); }}>Pause</button> : <button className="btn btn-primary" disabled={!parts.length || !voices.length || busy} onClick={() => { if (state === "paused") { speechSynthesis.resume(); setState("playing"); } else say(Math.min(at, parts.length - 1)); }}>{state === "paused" ? "Continue" : "Read aloud"}</button>}
          {active && <><button className="btn btn-secondary" disabled={at === 0} onClick={() => say(at - 1)}>Back</button><button className="btn btn-secondary" disabled={at >= parts.length - 1} onClick={() => say(at + 1)}>Next</button><button className="btn btn-ghost" onClick={() => { halt(); setState("idle"); }}>Stop</button><span className="muted bgr-note" role="status">{at + 1} of {parts.length}</span></>}
          {!text && !busy && <button className="btn btn-secondary" onClick={() => setText(SAMPLE)}>Try an example</button>}
        </div>
      </div>
      <div className="mini-two">
        <Section title="Voice">{voices.length > 0 && <label className="ocr-field"><span>Speaker</span><select className="select" aria-label="Voice" value={voice} onChange={(e) => change(() => { cfg.current.voice = e.target.value; setVoice(e.target.value); })}>{voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}</select></label>}<Range label="Speed" value={rate} min={0.5} max={2} step={0.1} suffix="x" onChange={(v) => change(() => { cfg.current.rate = v; setRate(v); })} />{cur && <p className="muted bgr-note">Runs on this device.</p>}</Section>
        {!active && <DropZone compact multiple={false} accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,.html" title={busy ? "Reading the file…" : "Or drop a file"} hint="PDF · Word · PowerPoint · text" onFiles={(f) => void open(f)} />}
      </div>
    </div></div>
  );
}
