"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { QUALITIES, bitrateFor, clock, fitHeight, fixWebmDuration, recFormats, recordingName, webcamRect, type CamSize, type Corner, type Quality, type RecFormat } from "@flick/tools/src/screenrec/rec-lib";
import { useApp } from "../app";
import { platform } from "@/lib/platform";
import { setPending } from "@/lib/files";

type Phase = "setup" | "countdown" | "recording" | "paused" | "starting" | "done";
interface Result { url: string; bytes: Uint8Array; mime: string; ext: string; ms: number; w: number; h: number }
const LS = "gb:rec:v1";
const defaults = { sys: true, mic: false, cam: false, corner: "bl" as Corner, camSize: "m" as CamSize, quality: "medium" as Quality, fps: 30, cap: 0, count: 3, ext: "" };
const load = () => { try { return { ...defaults, ...JSON.parse(localStorage.getItem(LS) ?? "{}") }; } catch { return defaults; } };
const stopAll = (s?: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());

export function Recorder({ heading, blurb }: { heading?: string; blurb?: string }) {
  const { toast } = useApp(), router = useRouter();
  const [prefs, setPrefs] = useState(defaults), [phase, setPhase] = useState<Phase>("setup"), [count, setCount] = useState(0), [ms, setMs] = useState(0), [error, setError] = useState<string | null>(null), [res, setRes] = useState<Result | null>(null), [name, setName] = useState("");
  const [supported, setSupported] = useState<boolean | null>(null), formats = useMemo<RecFormat[]>(() => (typeof MediaRecorder === "undefined" ? [] : recFormats((m) => MediaRecorder.isTypeSupported(m))), [supported]);
  const live = useRef<{ rec: MediaRecorder; chunks: Blob[]; streams: MediaStream[]; timer: Worker | null; ctx: AudioContext | null; t0: number; paused: number; pausedAt: number; tick: number; fmt: RecFormat; w: number; h: number; stopping: boolean } | null>(null);
  const preview = useRef<HTMLVideoElement>(null), pstream = useRef<MediaStream | null>(null), attempt = useRef(0);

  useEffect(() => { setPrefs(load()); setSupported(!!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder !== "undefined"); }, []);
  useEffect(() => { try { localStorage.setItem(LS, JSON.stringify(prefs)); } catch { /* storage blocked */ } }, [prefs]);
  const set = <K extends keyof typeof defaults>(k: K, v: (typeof defaults)[K]) => setPrefs((p) => ({ ...p, [k]: v }));
  const fmt = formats.find((f) => f.ext === prefs.ext) ?? formats[0];

  const cleanup = useCallback(() => {
    const l = live.current; live.current = null; if (!l) return;
    clearInterval(l.tick); l.timer?.terminate(); for (const s of l.streams) stopAll(s); void l.ctx?.close().catch(() => {});
    pstream.current = null; if (preview.current) preview.current.srcObject = null;
  }, []);
  useEffect(() => () => { cleanup(); }, [cleanup]);
  useEffect(() => { const v = preview.current; if (v && pstream.current && (phase === "countdown" || phase === "recording" || phase === "paused")) { v.srcObject = pstream.current; void v.play().catch(() => {}); } }, [phase]);
  useEffect(() => () => { if (res) URL.revokeObjectURL(res.url); }, [res]);
  useEffect(() => {
    if (phase !== "recording" && phase !== "paused") { document.title = document.title.replace(/^● \d[\d:]* · /, ""); return; }
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; }; addEventListener("beforeunload", warn); return () => removeEventListener("beforeunload", warn);
  }, [phase]);

  const finish = useCallback(() => {
    const l = live.current; if (!l || l.stopping) return; l.stopping = true;
    const dur = (l.pausedAt ? l.pausedAt : performance.now()) - l.t0 - l.paused;
    l.rec.onstop = async () => {
      const { chunks, fmt: f, w, h } = l; cleanup();
      let bytes: Uint8Array = new Uint8Array(await new Blob(chunks).arrayBuffer());
      if (f.ext === "webm") bytes = fixWebmDuration(bytes, dur);
      if (!bytes.length) { setError("Nothing was recorded. Try again and let it run for at least a second."); setPhase("setup"); return; }
      const mime = f.mime.split(";")[0]!, url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
      setRes({ url, bytes, mime, ext: f.ext, ms: dur, w, h }); setName(recordingName(new Date(), f.ext).replace(/\.[^.]+$/, "")); setPhase("done");
    };
    try { if (l.rec.state !== "inactive") l.rec.stop(); else l.rec.onstop?.(new Event("stop")); } catch { l.rec.onstop?.(new Event("stop")); }
  }, [cleanup]);

  const start = async () => {
    setError(null);
    if (!fmt) { setError("This browser cannot record video."); return; }
    setPhase("starting"); const my = ++attempt.current, streams: MediaStream[] = [], stale = () => attempt.current !== my;
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: prefs.fps } }, audio: prefs.sys ? { echoCancellation: false, noiseSuppression: false } : false });
      streams.push(display); if (stale()) { stopAll(display); return; }
      const vt = display.getVideoTracks()[0]!, st = vt.getSettings(), sw = st.width ?? 1280, sh = st.height ?? 720;
      let mic: MediaStream | null = null, cam: MediaStream | null = null;
      if (prefs.mic) { try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); streams.push(mic); } catch { toast("The microphone was blocked, so this recording has no voice."); } }
      if (prefs.cam) { try { cam = await navigator.mediaDevices.getUserMedia({ video: { width: 720, height: 720, facingMode: "user" } }); streams.push(cam); } catch { toast("The camera was blocked, so there is no webcam bubble."); } }

      // picture: record the screen as it is, unless we must draw it ourselves (webcam bubble or a smaller size)
      if (stale()) { for (const s of streams) stopAll(s); return; }
      const out = fitHeight(sw, sh, prefs.cap); let videoTrack: MediaStreamTrack = vt, timer: Worker | null = null;
      if (cam || (prefs.cap && out.h !== sh)) {
        const sv = Object.assign(document.createElement("video"), { muted: true, playsInline: true, srcObject: new MediaStream([vt]) }); await sv.play();
        let cv: HTMLVideoElement | null = null; if (cam) { cv = Object.assign(document.createElement("video"), { muted: true, playsInline: true, srcObject: cam }); await cv.play(); }
        const canvas = document.createElement("canvas"); canvas.width = out.w; canvas.height = out.h; const g = canvas.getContext("2d", { alpha: false })!; g.imageSmoothingQuality = "high";
        const bubble = webcamRect(prefs.corner, prefs.camSize, out.w, out.h);
        const draw = () => {
          g.drawImage(sv, 0, 0, out.w, out.h);
          if (cv && cv.videoWidth) {
            const s = Math.min(cv.videoWidth, cv.videoHeight), sx = (cv.videoWidth - s) / 2, sy = (cv.videoHeight - s) / 2; g.save(); g.beginPath(); g.arc(bubble.x + bubble.d / 2, bubble.y + bubble.d / 2, bubble.d / 2, 0, Math.PI * 2); g.clip();
            g.translate(bubble.x + bubble.d, bubble.y); g.scale(-1, 1); g.drawImage(cv, sx, sy, s, s, 0, 0, bubble.d, bubble.d); g.restore();    // mirrored, like a mirror
            g.beginPath(); g.arc(bubble.x + bubble.d / 2, bubble.y + bubble.d / 2, bubble.d / 2 - 1.5, 0, Math.PI * 2); g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 3; g.stroke();
          }
        };
        draw(); videoTrack = canvas.captureStream(prefs.fps).getVideoTracks()[0]!;
        // A page in the background has its timers slowed down, and the person will be looking at another window. A worker's clock keeps its pace.
        timer = new Worker(URL.createObjectURL(new Blob(["let t;onmessage=e=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),e.data)}"], { type: "text/javascript" })));
        timer.onmessage = draw; timer.postMessage(Math.round(1000 / prefs.fps));
      }

      // sound: computer audio and the microphone, mixed when both are on
      const sources = [display, mic].filter((s): s is MediaStream => !!s && s.getAudioTracks().length > 0); let audio: MediaStreamTrack[] = [], ctx: AudioContext | null = null;
      if (prefs.sys && !display.getAudioTracks().length) toast("No computer audio was shared. In the picker, choose a tab (or a screen) and tick Share audio.");
      if (sources.length === 1) audio = sources[0]!.getAudioTracks();
      else if (sources.length > 1) { ctx = new AudioContext(); const dest = ctx.createMediaStreamDestination(); for (const s of sources) ctx.createMediaStreamSource(s).connect(dest); audio = dest.stream.getAudioTracks(); }

      const stream = new MediaStream([videoTrack, ...audio]);
      const rec = new MediaRecorder(stream, { mimeType: fmt.mime, videoBitsPerSecond: bitrateFor(prefs.quality, out.w, out.h, prefs.fps), audioBitsPerSecond: 128_000 });
      const chunks: Blob[] = []; rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onerror = () => { setError("The recording stopped because of a browser error."); finish(); };
      live.current = { rec, chunks, streams, timer, ctx, t0: 0, paused: 0, pausedAt: 0, tick: 0, fmt, w: out.w, h: out.h, stopping: false };
      vt.addEventListener("ended", () => finish());                                          // the browser's own "Stop sharing" button
      pstream.current = new MediaStream([vt]);

      if (prefs.count > 0) { setPhase("countdown"); for (let n = prefs.count; n > 0; n--) { if (!live.current) return; setCount(n); await new Promise((r) => setTimeout(r, 1000)); } }
      if (!live.current || live.current.stopping) return;
      const l = live.current; l.t0 = performance.now(); rec.start(1000); setMs(0); setPhase("recording");
      l.tick = window.setInterval(() => { const x = live.current; if (!x || x.pausedAt) return; const t = performance.now() - x.t0 - x.paused; setMs(t); document.title = `● ${clock(t)} · ${document.title.replace(/^● \d[\d:]* · /, "")}`; }, 500);
    } catch (e) {
      for (const s of streams) stopAll(s); cleanup(); if (stale()) return; setPhase("setup");
      const n = (e as Error).name; if (n !== "NotAllowedError" || !/dismiss|cancel/i.test((e as Error).message)) setError(n === "NotAllowedError" ? "Permission to share the screen was not given. Press Start recording and choose what to share." : n === "NotFoundError" ? "No screen could be found to share." : `Could not start recording: ${(e as Error).message || n}`);
    }
  };
  const pause = () => { const l = live.current; if (!l) return; if (l.rec.state === "recording") { l.rec.pause(); l.pausedAt = performance.now(); setPhase("paused"); } else if (l.rec.state === "paused") { l.rec.resume(); l.paused += performance.now() - l.pausedAt; l.pausedAt = 0; setPhase("recording"); } };
  const cancelStart = () => { attempt.current++; setPhase("setup"); };
  const cancel = () => { attempt.current++; const l = live.current; if (l) { l.stopping = true; try { l.rec.onstop = null; l.rec.stop(); } catch { /* already stopped */ } } cleanup(); setPhase("setup"); };

  const fileName = `${(name.trim() || "recording").replace(/[\\/:*?"<>|]+/g, "-")}.${res?.ext ?? "webm"}`;
  const save = async () => { if (res) try { await platform.saveFile(fileName, res.mime, res.bytes); } catch { toast("Could not save the file"); } };
  const sendTo = (id: string) => { if (!res) return; setPending([{ name: fileName, type: res.mime, size: res.bytes.length, bytes: res.bytes }]); router.push(`/tools/${id}/`); };
  const again = () => { setRes(null); setPhase("setup"); };

  if (supported === null) return <div className="st st-empty" aria-busy="true" />;
  if (!supported) return (
    <div className="st st-empty"><div className="st-hero"><h1 className="page-title">{heading ?? "Screen Recorder"}</h1>
      <div className="notice err"><div><div style={{ fontWeight: 500 }}>This browser cannot record the screen</div><p className="muted" style={{ marginTop: 4 }}>Screen recording needs a desktop browser such as Chrome, Edge, Firefox or Safari 13 and newer. Phones and some in-app browsers do not allow it. {platform.kind === "desktop" ? "The desktop app’s window cannot record the screen yet: open useflick.site in your browser." : "Open this page in a desktop browser."}</p></div></div></div></div>
  );

  if (phase === "done" && res) return (
    <div className="st st-empty rec-done"><div className="st-hero rec-wide">
      <h1 className="page-title">Your recording</h1>
      <video className="rec-video" src={res.url} controls playsInline aria-label="Recording preview" />
      <p className="muted rec-meta">{clock(res.ms)} · {res.w}×{res.h} · {(res.bytes.length / 1048576).toFixed(1)} MB · {res.ext.toUpperCase()}</p>
      <div className="rec-name"><label className="field"><span className="label">File name</span><div className="row-flex"><input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label="File name" /><span className="muted">.{res.ext}</span></div></label></div>
      <div className="row-flex rec-actions"><button className="btn btn-primary" onClick={() => void save()}>Download</button><button className="btn btn-secondary" onClick={again}>Record again</button></div>
      <div className="rec-next"><span className="muted">Next:</span>
        <button className="btn btn-ghost btn-sm" onClick={() => sendTo("trim-video")}>Trim</button><button className="btn btn-ghost btn-sm" onClick={() => sendTo("video-to-gif")}>Make a GIF</button>
        <button className="btn btn-ghost btn-sm" onClick={() => sendTo("compress-video")}>Compress</button>{res.ext === "webm" && <button className="btn btn-ghost btn-sm" onClick={() => sendTo("video-converter")}>Convert to MP4</button>}</div>
    </div></div>
  );

  const active = phase === "recording" || phase === "paused" || phase === "countdown";
  return (
    <div className="st st-empty rec"><div className="st-hero rec-wide">
      <h1 className="page-title">{heading ?? "Screen Recorder"}</h1>
      <p className="muted">{blurb ?? "Record your screen, a window or a browser tab, with sound and an optional webcam bubble. It is saved on your device: nothing is uploaded, and there is no watermark or time limit."}</p>
      {error && <div className="notice err" role="alert"><div><div style={{ fontWeight: 500 }}>That didn’t work</div><p>{error}</p></div></div>}
      {!active ? (<>
        <div className="card rec-card">
          <fieldset className="rec-grid" disabled={phase === "starting"}>
            <legend className="section-label">Sound</legend>
            <label className="checkrow"><input type="checkbox" checked={prefs.sys} onChange={(e) => set("sys", e.target.checked)} />Computer audio <small className="muted">(tick “Share audio” when your browser asks)</small></label>
            <label className="checkrow"><input type="checkbox" checked={prefs.mic} onChange={(e) => set("mic", e.target.checked)} />Microphone</label>
          </fieldset>
          <fieldset className="rec-grid" disabled={phase === "starting"}>
            <legend className="section-label">Webcam</legend>
            <label className="checkrow"><input type="checkbox" checked={prefs.cam} onChange={(e) => set("cam", e.target.checked)} />Show my face in a bubble</label>
            {prefs.cam && <div className="rec-cam">
              <div className="seg" role="group" aria-label="Bubble position">{([["tl", "Top left"], ["tr", "Top right"], ["bl", "Bottom left"], ["br", "Bottom right"]] as [Corner, string][]).map(([c, n]) => <button key={c} aria-pressed={prefs.corner === c} onClick={() => set("corner", c)}>{n}</button>)}</div>
              <div className="seg" role="group" aria-label="Bubble size">{([["s", "Small"], ["m", "Medium"], ["l", "Large"]] as [CamSize, string][]).map(([c, n]) => <button key={c} aria-pressed={prefs.camSize === c} onClick={() => set("camSize", c)}>{n}</button>)}</div>
            </div>}
          </fieldset>
          <fieldset className="rec-grid" disabled={phase === "starting"}>
            <legend className="section-label">Quality</legend>
            <div className="seg" role="group" aria-label="Quality">{QUALITIES.map((q) => <button key={q.id} aria-pressed={prefs.quality === q.id} title={q.hint} onClick={() => set("quality", q.id)}>{q.label}</button>)}</div>
            <details className="tk-more rec-more"><summary><span>More settings<small>{prefs.fps} fps, {prefs.cap ? `up to ${prefs.cap}p` : "size as shared"}, {fmt?.label}, {prefs.count ? `${prefs.count} second countdown` : "no countdown"}</small></span></summary><div className="rec-selects">
              <label className="ocr-field"><span>Frame rate</span><select className="select" value={prefs.fps} onChange={(e) => set("fps", +e.target.value)}>{[15, 24, 30, 60].map((f) => <option key={f} value={f}>{f} fps</option>)}</select></label>
              <label className="ocr-field"><span>Size</span><select className="select" value={prefs.cap} onChange={(e) => set("cap", +e.target.value)}><option value={0}>As shared</option><option value={1080}>Up to 1080p</option><option value={720}>Up to 720p</option><option value={480}>Up to 480p</option><option value={360}>Up to 360p</option></select></label>
              <label className="ocr-field"><span>Format</span><select className="select" value={fmt?.ext ?? ""} onChange={(e) => set("ext", e.target.value)}>{formats.map((f) => <option key={f.ext} value={f.ext}>{f.label}</option>)}</select></label>
              <label className="ocr-field"><span>Countdown</span><select className="select" value={prefs.count} onChange={(e) => set("count", +e.target.value)}><option value={0}>None</option><option value={3}>3 seconds</option><option value={5}>5 seconds</option></select></label>
            </div></details>
          </fieldset>
          <button className="btn btn-primary rec-start" disabled={phase === "starting" || !fmt} onClick={() => void start()}><span className="rec-dot" aria-hidden="true" />{phase === "starting" ? "Waiting for you to choose…" : "Start recording"}</button>
          {phase === "starting" && <button className="btn btn-ghost btn-sm rec-cancel" onClick={cancelStart}>Cancel</button>}
        </div>
        <p className="ocr-tip">Your browser will ask what to share: the whole screen, one window or one tab. Pick a tab to include its sound reliably.</p>
      </>) : (
        <div className="card rec-live" role="status" aria-live="polite">
          {phase === "countdown" ? <div className="rec-count" aria-label={`Starting in ${count}`}>{count}</div> : <>
            <div className="rec-time"><span className="rec-dot" data-paused={phase === "paused"} aria-hidden="true" /><b className="mono">{clock(ms)}</b><span className="muted">{phase === "paused" ? "Paused" : "Recording"}</span></div>
            <p className="muted">Switch to what you are recording. Come back here, or use your browser’s “Stop sharing” button, to finish.</p></>}
          <video ref={preview} className="rec-preview" muted playsInline aria-label="Live preview" />
          <div className="row-flex rec-actions">
            {phase !== "countdown" && <><button className="btn btn-primary" onClick={finish}>Stop and save</button><button className="btn btn-secondary" onClick={pause}>{phase === "paused" ? "Resume" : "Pause"}</button></>}
            <button className="btn btn-ghost" onClick={cancel}>{phase === "countdown" ? "Cancel" : "Discard"}</button>
          </div>
        </div>
      )}
    </div></div>
  );
}
