"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { clock, fixWebmDuration, recordingName } from "@flick/tools/src/screenrec/rec-lib";
import { decodeAudio, writeWav } from "@flick/tools/src/more/media-a-wav";
import { useApp } from "../app";
import { platform } from "@/lib/platform";
import { setPending } from "@/lib/files";
import { Oops } from "./kit";

const TYPES = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"], BARS = 64;
interface Take { bytes: Uint8Array; mime: string; ext: string; url: string; ms: number }
export function VoiceRecorder({ heading, blurb }: { heading?: string; blurb?: string }) {
  const { toast } = useApp(), router = useRouter(), [phase, setPhase] = useState<"ready" | "asking" | "live" | "paused" | "done">("ready"), [ms, setMs] = useState(0), [take, setTake] = useState<Take | null>(null), [error, setError] = useState<string | null>(null), [calm, setCalm] = useState(true), [name, setName] = useState("");
  const live = useRef<{ rec: MediaRecorder; stream: MediaStream; ctx: AudioContext; an: AnalyserNode; chunks: Blob[]; t0: number; lost: number; pausedAt: number; raf: number } | null>(null), meter = useRef<HTMLCanvasElement>(null), levels = useRef<number[]>([]), gone = useRef(false);
  const release = useCallback(() => { const l = live.current; live.current = null; if (!l) return; cancelAnimationFrame(l.raf); l.stream.getTracks().forEach((t) => t.stop()); void l.ctx.close().catch(() => {}); }, []);
  useEffect(() => { gone.current = false; return () => { gone.current = true; const l = live.current; if (l && l.rec.state !== "inactive") { l.rec.onstop = null; l.rec.stop(); } release(); }; }, [release]);
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url); }, [take]);
  useEffect(() => { if (phase !== "live" && phase !== "paused") return; const w = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener("beforeunload", w); return () => removeEventListener("beforeunload", w); }, [phase]);
  const draw = () => {
    const l = live.current, c = meter.current; if (!l) return; l.raf = requestAnimationFrame(draw); if (l.pausedAt) return; const t = performance.now() - l.t0 - l.lost; setMs(Math.floor(t / 100) * 100);
    const d = new Float32Array(l.an.fftSize); l.an.getFloatTimeDomainData(d); const v = Math.min(1, Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length) * 5), want = Math.floor(t / 60); while (levels.current.length < want) levels.current.push(v); if (!c) return;
    const r = Math.min(2, devicePixelRatio), w = c.clientWidth * r, h = c.clientHeight * r; if (c.width !== w) { c.width = w; c.height = h; } const g = c.getContext("2d")!, tail = levels.current.slice(-BARS), step = w / BARS, dot = Math.max(2, Math.floor(step * 0.6)), rows = Math.floor(h / 2 / (dot + 2 * r)); g.clearRect(0, 0, w, h); g.fillStyle = getComputedStyle(c).color;
    // Dots stacked out from the middle, like the rest of Flick's pixel art.
    tail.forEach((n, i) => { const x = (BARS - tail.length + i) * step, up = Math.round(n * rows); for (let k = 0; k <= up; k++) { const y = k * (dot + 2 * r); g.fillRect(x, h / 2 - y - dot / 2, dot, dot); if (k) g.fillRect(x, h / 2 + y - dot / 2, dot, dot); } });
  };
  const start = async () => {
    setError(null); setPhase("asking"); let stream: MediaStream | undefined, ctx: AudioContext | undefined;
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new Error("This browser cannot record sound. Try a recent Chrome, Edge, Firefox or Safari.");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: calm, echoCancellation: calm, autoGainControl: calm } }); if (gone.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      const mime = TYPES.find((t) => MediaRecorder.isTypeSupported(t)), ac = (ctx = new AudioContext()), an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(stream).connect(an); await ac.resume(); if (gone.current) { stream.getTracks().forEach((t) => t.stop()); void ac.close().catch(() => {}); return; }
      const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 128_000 }), chunks: Blob[] = []; rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = async () => { const l = live.current, dur = l ? (l.pausedAt || performance.now()) - l.t0 - l.lost : 0; release(); let bytes: Uint8Array = new Uint8Array(await new Blob(chunks).arrayBuffer()); const type = (rec.mimeType || mime || "audio/webm").split(";")[0]!, ext = type === "audio/mp4" ? "m4a" : type === "audio/ogg" ? "ogg" : "webm"; if (ext === "webm") bytes = fixWebmDuration(bytes, dur); if (gone.current) return; if (!bytes.length) { setError("Nothing was recorded. Let it run for at least a second."); setPhase("ready"); return; } setTake({ bytes, mime: type, ext, ms: dur, url: URL.createObjectURL(new Blob([bytes as BlobPart], { type })) }); setName(recordingName(new Date(), ext).replace(/\.[^.]+$/, "")); setPhase("done"); };
      stream.getAudioTracks()[0]!.addEventListener("ended", () => { if (rec.state !== "inactive") rec.stop(); });   // the microphone was unplugged
      levels.current = []; live.current = { rec, stream, ctx: ac, an, chunks, t0: performance.now(), lost: 0, pausedAt: 0, raf: 0 }; rec.start(1000); setMs(0); setPhase("live"); draw();
    } catch (e) { stream?.getTracks().forEach((t) => t.stop()); if (!live.current) void ctx?.close().catch(() => {}); release(); setPhase("ready"); const n = (e as Error).name; setError(n === "NotAllowedError" ? "The microphone is blocked. Allow it for Flick in your browser or system privacy settings, then press Record again." : n === "NotFoundError" ? "No microphone was found." : (e as Error).message || "The microphone could not start."); }
  };
  const pause = () => { const l = live.current; if (!l) return; if (l.pausedAt) { l.lost += performance.now() - l.pausedAt; l.pausedAt = 0; l.rec.resume(); setPhase("live"); } else { l.pausedAt = performance.now(); l.rec.pause(); setPhase("paused"); } };
  const file = `${(name.trim() || "recording").replace(/[\\/:*?"<>|]+/g, "-")}`;
  const save = async (wav = false) => { if (!take) return; try { if (wav) await platform.saveFile(`${file}.wav`, "audio/wav", writeWav(await decodeAudio(take.bytes, "The recording"), 16)); else await platform.saveFile(`${file}.${take.ext}`, take.mime, take.bytes); } catch (e) { toast((e as Error).message || "Could not save the file"); } };
  const send = (id: string) => { if (!take) return; setPending([{ name: `${file}.${take.ext}`, type: take.mime, size: take.bytes.length, bytes: take.bytes }]); router.push(`/tools/${id}/`); };
  const on = phase === "live" || phase === "paused";
  return (
    <div className="st st-empty"><div className="st-hero">
      <h1 className="page-title">{heading ?? "Voice Recorder"}</h1><p className="muted">{blurb ?? "Record your microphone. The recording stays on your device until you save it."}</p>
      <div className="card mini-rec">
        {phase === "done" && take ? <>
          <audio controls src={take.url} aria-label="Your recording" /><p className="muted rec-meta">{clock(take.ms)} · {(take.bytes.length / 1048576).toFixed(1)} MB · {take.ext.toUpperCase()}</p>
          <label className="field"><span className="label">File name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <div className="row-flex"><button className="btn btn-primary" onClick={() => void save()}>Download</button><button className="btn btn-secondary" onClick={() => void save(true)}>Download as WAV</button><button className="btn btn-ghost" onClick={() => { setTake(null); setMs(0); setPhase("ready"); }}>Record again</button></div>
          <div className="rec-next"><span className="muted">Next:</span><button className="btn btn-ghost btn-sm" onClick={() => send("audio-cleaner")}>Clean up</button><button className="btn btn-ghost btn-sm" onClick={() => send("audio-trimmer")}>Trim</button><button className="btn btn-ghost btn-sm" onClick={() => send("remove-silence-audio")}>Remove silence</button></div>
        </> : <>
          <canvas ref={meter} className="mini-meter" aria-hidden="true" data-on={on || undefined} />
          <div className="rec-time mono" role="timer" aria-label="Recorded time">{on && <span className="rec-dot" data-paused={phase === "paused"} />}{clock(ms)}</div>
          <div className="row-flex">{on ? <><button className="btn btn-primary" onClick={() => { const r = live.current?.rec; if (r && r.state !== "inactive") r.stop(); }}>Finish</button><button className="btn btn-secondary" onClick={pause}>{phase === "paused" ? "Continue" : "Pause"}</button></> : <button className="btn btn-primary rec-start" disabled={phase === "asking"} onClick={() => void start()}><span className="rec-dot" />{phase === "asking" ? "Waiting for the microphone…" : "Record"}</button>}</div>
          {!on && <label className="checkrow"><input type="checkbox" checked={calm} onChange={(e) => setCalm(e.target.checked)} />Reduce background noise (turn off for music)</label>}
        </>}
      </div>
      <Oops error={error} />
    </div></div>
  );
}
