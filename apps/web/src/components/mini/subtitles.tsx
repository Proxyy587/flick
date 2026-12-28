"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { cuesAt, drawCaptions, type SubStyle } from "@flick/tools/src/more/media-c-lib";
import { fmtTime, parseSubtitles, type Cue } from "@flick/tools/src/more/tranche1-lib";
import { parseTime } from "@flick/tools/src/more/media-b-math";
import { DropZone } from "../dropzone";
import { useApp } from "../app";
import { SIcon } from "../studio/icons";
import { platform } from "@/lib/platform";
import { Hero, Oops, Range, Section, Swatches, saveBlob, stem, useIncoming } from "./kit";

const isSub = (f: File) => /\.(srt|vtt)$/i.test(f.name), FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
const clock = (ms: number) => fmtTime(ms, ".").replace(/^00:/, "").slice(0, -1);
/** Time box: free typing, checked when you leave it. */
function Time({ ms, label, onSet }: { ms: number; label: string; onSet: (ms: number) => void }) {
  const [t, setT] = useState(clock(ms)); useEffect(() => setT(clock(ms)), [ms]);
  const done = () => { try { const v = parseTime(t); if (v === null) throw 0; onSet(Math.round(v * 1000)); setT(clock(v * 1000)); } catch { setT(clock(ms)); } };
  return <input className="input mono" aria-label={label} value={t} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") done(); }} />;
}
export function SubtitleEditor({ heading, blurb }: { heading?: string; blurb?: string }) {
  const { toast } = useApp(), [vid, setVid] = useState<{ file: File; url: string } | null>(null), [cues, setCues] = useState<(Cue & { id: number })[]>([]), [error, setError] = useState<string | null>(null), [style, setStyle] = useState<SubStyle>({ size: 6, color: "#ffffff", back: "box", place: "bottom", font: FONT });
  const [prog, setProg] = useState<number | null>(null), [now, setNow] = useState(0), video = useRef<HTMLVideoElement>(null), layer = useRef<HTMLCanvasElement>(null), stop = useRef<AbortController | null>(null), ids = useRef(1), url = useRef<string | null>(null);
  const add = useCallback(async (files: File[]) => {
    setError(null); const v = files.find((f) => f.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name)), s = files.find(isSub); if (!v && !s) { setError("Drop a video, or a subtitle file ending in .srt or .vtt."); return; }
    if (v) { if (url.current) URL.revokeObjectURL(url.current); url.current = URL.createObjectURL(v); setVid({ file: v, url: url.current }); }
    if (s) try { setCues(parseSubtitles(await s.text()).map((c) => ({ ...c, id: ids.current++ }))); } catch (e) { setError((e as Error).message); }
  }, []);
  useIncoming((f) => void add(f), (f) => f.type.startsWith("video/") || isSub(f));
  useEffect(() => () => { stop.current?.abort(); if (url.current) URL.revokeObjectURL(url.current); }, []);
  useEffect(() => {
    let id = 0; const tick = () => { const v = video.current, c = layer.current; if (v && c && v.videoWidth) { if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; } const g = c.getContext("2d")!; g.clearRect(0, 0, c.width, c.height); drawCaptions(g as never, c.width, c.height, v.currentTime * 1000, cues, style); setNow(Math.floor(v.currentTime * 10) * 100); } id = requestAnimationFrame(tick); };
    tick(); return () => cancelAnimationFrame(id);
  }, [cues, style, vid]);
  const set = (id: number, d: Partial<Cue>) => setCues((a) => a.map((c) => (c.id === id ? { ...c, ...d } : c)).sort((x, y) => x.start - y.start));
  const insert = () => { const at = Math.round((video.current?.currentTime ?? 0) * 1000), after = cues.find((c) => c.start > at); setCues((a) => [...a, { id: ids.current++, start: at, end: Math.min(at + 2500, after ? Math.max(at + 300, after.start) : Infinity), text: "" }].sort((x, y) => x.start - y.start)); };
  const run = async () => {
    if (!vid) return; const list = cues.filter((c) => c.text.trim()); video.current?.pause(); setError(null); setProg(0); const ac = new AbortController(); stop.current = ac;
    try { const { burnCaptions } = await import("@flick/tools/src/more/media-b"), r = await burnCaptions({ name: vid.file.name, type: vid.file.type, size: vid.file.size, bytes: new Uint8Array(await vid.file.arrayBuffer()) }, list, style, "auto", { signal: ac.signal, onProgress: (f) => setProg(f) }), f = r.files[0]!; await platform.saveFile(f.name, f.mime, f.bytes); toast("Saved with subtitles"); }
    catch (e) { if ((e as Error).name !== "AbortError") setError((e as Error).message); } finally { setProg(null); stop.current = null; }
  };
  const saveSrt = () => saveBlob(`${stem(vid?.file.name ?? "subtitles")}.srt`, new Blob([cues.map((c, i) => `${i + 1}\n${fmtTime(c.start, ",")} --> ${fmtTime(c.end, ",")}\n${c.text}\n`).join("\n")], { type: "application/x-subrip" }));
  if (!vid) return <Hero title={heading ?? "Burn In Subtitles"} error={error} blurb={blurb ?? "Put captions into the picture, so they show in every app. Drop the video, with its .srt or .vtt file if you have one."}><DropZone accept="video/*,.srt,.vtt" title="Drop a video" hint="MP4 · MOV · WebM, plus SRT or VTT" onFiles={(f) => void add(f)} />{cues.length > 0 && <p className="ocr-tip">{cues.length} subtitles are ready. Now drop the video.</p>}</Hero>;
  const live = cuesAt(cues, now), ready = cues.some((c) => c.text.trim());
  return (
    <div className="st bgr mini">
      <Oops error={error} onClose={() => setError(null)} />
      {prog !== null && <div className="ocr-note" role="status"><span>Recording in real time. Keep this window in front.</span><div className="progress" aria-hidden="true"><i style={{ width: `${Math.round(prog * 100)}%` }} /></div><small>{Math.round(prog * 100)}%</small><button className="btn btn-ghost btn-sm" onClick={() => stop.current?.abort()}>Cancel</button></div>}
      <div className="bgr-body mini-body">
        <section className="bgr-view" aria-label="Video"><div className="bgr-stage"><div className="mini-film"><video ref={video} src={vid.url} controls playsInline onError={() => setError("This video cannot be played here. Try MP4 with H.264, or WebM.")} /><canvas ref={layer} aria-hidden="true" /></div></div>
          <div className="mini-cues"><div className="bgr-vbar"><b>{cues.length ? `${cues.length} subtitle${cues.length === 1 ? "" : "s"}` : "Subtitles"}</b><span className="ocr-sp" /><label className="btn btn-ghost btn-sm">Load .srt or .vtt<input type="file" hidden accept=".srt,.vtt" onChange={(e) => { void add([...(e.target.files ?? [])]); e.target.value = ""; }} /></label><button className="btn btn-secondary btn-sm" onClick={insert}><SIcon name="plus" />Add at {clock(now)}</button></div>
            {!cues.length && <p className="muted bgr-note mini-pad">Play to a spot and press Add, or load a subtitle file.</p>}
            <ol>{cues.map((c, i) => <li key={c.id} data-live={live.some((x) => x.start === c.start && x.text === c.text) || undefined}><button className="icon-btn" aria-label={`Play from subtitle ${i + 1}`} onClick={() => { if (video.current) video.current.currentTime = c.start / 1000 + 0.01; }}><SIcon name="play" /></button><Time label={`Subtitle ${i + 1} start`} ms={c.start} onSet={(v) => set(c.id, { start: v, end: Math.max(c.end, v + 200) })} /><Time label={`Subtitle ${i + 1} end`} ms={c.end} onSet={(v) => set(c.id, { end: Math.max(v, c.start + 200) })} /><textarea className="input" aria-label={`Subtitle ${i + 1} text`} rows={1} value={c.text} placeholder="What is said" onChange={(e) => set(c.id, { text: e.target.value })} /><button className="icon-btn" aria-label={`Delete subtitle ${i + 1}`} onClick={() => setCues((a) => a.filter((x) => x.id !== c.id))}><SIcon name="trash" /></button></li>)}</ol></div>
        </section>
        <aside className="bgr-side" aria-label="Options">
          <Section title="Look"><Swatches value={style.color} onChange={(color) => setStyle({ ...style, color })} /><Range label="Size" value={style.size} min={3} max={12} step={0.5} onChange={(size) => setStyle({ ...style, size })} />
            <div className="seg" role="group" aria-label="Background">{(["box", "outline"] as const).map((b) => <button key={b} aria-pressed={style.back === b} onClick={() => setStyle({ ...style, back: b })}>{b === "box" ? "Box" : "Outline"}</button>)}</div><div className="seg" role="group" aria-label="Position">{(["bottom", "top"] as const).map((b) => <button key={b} aria-pressed={style.place === b} onClick={() => setStyle({ ...style, place: b })}>{b === "bottom" ? "Bottom" : "Top"}</button>)}</div></Section>
          <Section title="Keep it" hint="It is recorded as it plays, so it takes as long as the video."><button className="btn btn-primary" disabled={!ready || prog !== null} onClick={() => void run()}>Download video</button><button className="btn btn-secondary btn-sm" disabled={!ready} onClick={() => void saveSrt().catch(() => toast("Could not save the file"))}>Download only the .srt</button><button className="btn btn-ghost btn-sm" disabled={prog !== null} onClick={() => { setVid(null); setCues([]); }}>Start over</button></Section>
        </aside>
      </div>
    </div>
  );
}
