"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FileInput, Options, ToolDefinition, ToolOutput } from "@flick/core";
import { useApp } from "../app";
import { readFiles, takePending } from "@/lib/files";
import { isCancel, runTool, type Run } from "@/lib/runner";
import { makeStandIn, pageExample, standIn } from "@/lib/example-art";
import { pushRecent } from "@/lib/store";
import { RAN_EVENT } from "@/lib/support";

const textual = (n: string, ty: string) => ty.startsWith("text/") || /json|csv|xml|yaml/.test(ty) || /\.(txt|md|json|csv|tsv|yml|yaml|xml|html|css|js|ts|log|svg|srt|vtt|sbv|ass|ini|toml|env|sql|tex|ics|vcf)$/i.test(n);
/** A run this quick is repeated by itself when an option changes, so nobody has to press the button again. */
const QUICK_MS = 1500, LIVE_MS = 140, DRAW_MS = 450;
export interface RunError { message: string; /** The tool explained itself. Anything else is a fault of ours. */ known: boolean }

const two = (n: number) => String(n).padStart(2, "0"), day = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** {today}, {today-7} and {now} in a starting value, in the person's own time. */
const dated = (t: string) => t.replace(/\{today([+-]\d+)?\}/g, (_, n) => day(new Date(Date.now() + Number(n ?? 0) * 864e5))).replace(/\{now\}/g, () => { const d = new Date(); return `${day(d)} ${two(d.getHours())}:${two(d.getMinutes())}`; });

/** Everything a tool page knows and does, without any markup: input, options, running, cancelling, pasting, dropping, the example. */
export function useToolSession(tool: ToolDefinition, preset?: Options) {
  const { toast } = useApp(), ui = tool.ui!;
  const first = useMemo<Options>(() => ({ ...Object.fromEntries(tool.options.map((f) => [f.key, f.default])), ...ui.start, ...preset }), [tool, ui, preset]);
  const [text, setTextState] = useState(""), [files, setFiles] = useState<FileInput[]>([]), [opts, setOpts] = useState<Options>(first);
  const [out, setOut] = useState<ToolOutput | null>(null), [err, setErr] = useState<RunError | null>(null), [note, setNote] = useState<string | null>(null);
  const [running, setRunning] = useState(false), [prog, setProg] = useState(0), [progMsg, setProgMsg] = useState("");
  const [ranWith, setRanWith] = useState<{ text: string; files: FileInput[]; opts: Options; only: number | null; ms: number; sample: boolean } | null>(null);
  const [touched, setTouched] = useState(false), [pageOver, setPageOver] = useState(false);
  const run = useRef<Run | null>(null), seq = useRef(0), filesRef = useRef(files); filesRef.current = files;
  const [cur, setCur] = useState(0);
  const takesText = tool.accepts.text === true && !!ui.input && ui.input.control !== "none", takesFiles = (tool.accepts.mime?.length ?? 0) > 0, live = ui.live === true;
  const min = tool.accepts.min ?? 1, max = tool.accepts.max ?? 50;

  const reset = useCallback(() => { run.current?.cancel(); seq.current++; setRunning(false); setOut(null); setErr(null); }, []);
  /** Required options that are still empty, by label. */
  const missing = useMemo(() => [...(ui.layout === "document" && takesText && !ui.input!.optional && !text.trim() ? [ui.input!.label] : []), ...tool.options.filter((f) => f.ui?.required && (f.ui.control === "details" ? !String(opts[f.key]).includes("|") : !String(opts[f.key] ?? "").trim())).map((f) => f.label)], [tool, ui, opts, takesText, text]);
  /** A document nobody has started shows a finished sample instead of an empty page. */
  const sample = ui.layout === "document" && missing.length > 0 && !touched;
  const canRun = sample || (missing.length === 0 && ((!takesText && !takesFiles) || (takesText && (ui.input!.optional || text.trim() !== "")) || (takesFiles && files.length >= (takesText ? Math.max(1, min) : min))));
  /** While settings change only the picture on screen is worked on; the rest follow on download. */
  const eachOne = ui.each === true && files.length > 1, at = Math.min(cur, Math.max(0, files.length - 1));

  // An emptied number means "use the default", not NaN.
  const cleaned = useCallback((o: Options): Options => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" && !Number.isFinite(v) ? tool.options.find((x) => x.key === k)!.default : v])), [tool]);
  const inputOf = useCallback((t: string, f: FileInput[]) => ({ text: takesText ? t : tool.accepts.text ? "" : undefined, files: takesFiles ? f.map((x) => ({ ...x })) : undefined }), [tool, takesText, takesFiles]);
  /** What a finished sample looks like: the example, over the tool's own defaults for anything the page starts empty. */
  const shown = useMemo<Options>(() => ({ ...Object.fromEntries(tool.options.filter((f) => ui.start && f.key in ui.start).map((f) => [f.key, f.default])), ...tool.example?.options }), [tool, ui]);
  const execute = useCallback(async (t: string, f: FileInput[], o: Options, isSample = false, only: number | null = null) => {
    run.current?.cancel(); const mine = ++seq.current, began = performance.now();
    setRunning(true); setErr(null); setProg(0); setProgMsg("");
    const clean = cleaned(o);
    const r = (run.current = runTool(tool.id, inputOf(t, only === null ? f : [f[only]!]), clean, (p, m) => { if (mine === seq.current) { setProg(p); setProgMsg(m ?? ""); } }));
    try {
      const res = await r.promise; if (mine !== seq.current) return;
      setOut(res); setRanWith({ text: t, files: f, opts: o, only, ms: performance.now() - began, sample: isSample }); setRunning(false); window.dispatchEvent(new Event(RAN_EVENT));
    } catch (e) {
      if (mine !== seq.current) return; setRunning(false); if (isCancel(e)) return;
      setErr({ message: brief((e as Error).message), known: (e as Error).name === "ToolError" }); setOut(null);
    }
  }, [tool, inputOf, cleaned]);

  const fresh = !!ranWith && ranWith.opts === opts && ranWith.files === files && ranWith.only === (eachOne ? at : null) && (!takesText || ranWith.text === text);
  /** Live tools: something changed and the new result is not here yet, so the one on screen must not be copied. */
  const behind = live && !!out && !fresh && !ranWith?.sample;
  const stale = !!out && !running && !fresh && !live;
  const auto = live || (!!ranWith && ranWith.ms < QUICK_MS && (!!out || !!err));
  useEffect(() => {
    if (!auto) return;
    if (!canRun) { if (live && ui.layout !== "document") reset(); return; }
    if (sample ? !!out && !touched : fresh && !!out) return;   // back to an earlier input after an error: the result was cleared, so work it out again
    const h = setTimeout(() => void execute(sample ? (tool.example?.text ?? text) : text, files, sample ? { ...opts, ...shown } : opts, sample, eachOne ? at : null), !out && !text ? 0 : ui.layout === "document" ? DRAW_MS : live ? LIVE_MS : 300);
    return () => clearTimeout(h);
    // `out` and `fresh` follow from the values below; listing them would start the same run twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, canRun, sample, text, files, opts, shown, at, eachOne, execute, reset, live]);

  const textRef = useRef(text); textRef.current = text;
  const setText = (t: string) => { setTouched(true); setTextState(t); if (!t) setNote(null); };
  /** On these pages a file is shown as a file, even when it could be read as text. */
  const keepsFiles = ui.layout === "file" || ui.layout === "visual";
  const addFiles = useCallback(async (list: File[]) => {
    // Reading comes first, so a wrong type never costs the files that are already there.
    const { files: fs, rejected } = await readFiles(list, tool), notes = [...rejected], one = fs[0]; if (!one) { setNote(notes.length ? `${notes.join(". ")}.` : null); return; }
    // Pages that compare two texts keep them in one box with a separator line: a second file goes under the first.
    const cut = /\n(---|===)\n/.exec(ui.input?.placeholder ?? "")?.[1], two = cut && takesText && !keepsFiles && fs.every((f) => textual(f.name, f.type)) ? fs.slice(0, 2) : [];
    if (two.length === 2 || (two.length && textRef.current.trim() && !textRef.current.includes(`\n${cut}\n`))) {
      const all = await Promise.all(two.map(async (f) => (f.blob ? await f.blob.slice(0, 5_000_000).text() : new TextDecoder().decode(f.bytes.slice(0, 5_000_000)))));
      setNote(notes.length ? `${notes.join(". ")}.` : null); setTextState([...(all.length < 2 ? [textRef.current] : []), ...all].map((x) => x.trimEnd()).join(`\n${cut}\n`)); return;
    }
    if (takesText && (!takesFiles || (textual(one.name, one.type) && !keepsFiles))) {
      if (one.size > 5_000_000) notes.push(`${one.name} is large, so only its first 5 MB was loaded`);
      setNote(notes.length ? `${notes.join(". ")}.` : null); setTextState(one.blob ? await one.blob.slice(0, 5_000_000).text() : new TextDecoder().decode(one.bytes.slice(0, 5_000_000))); return;
    }
    const good = fs.filter((f) => fits(f, tool)), bad = fs.filter((f) => !good.includes(f));
    if (bad.length) notes.push(`${listNames(bad.map((f) => f.name))} can’t be used here. This tool takes ${typeNames(tool)}`);
    const room = max === 1 ? 1 : max - filesRef.current.length; if (good.length > room) notes.push(max === 1 ? `One file at a time, so only ${good[0]!.name} was added` : `Up to ${max} files at a time, so ${good.length - room} ${good.length - room === 1 ? "was" : "were"} left out`);
    setNote(notes.length ? `${notes.join(". ")}.` : null); if (!good.length) return;
    setErr(null); setFiles((cur) => (max === 1 ? good.slice(0, 1) : [...cur, ...good].slice(0, max)));
  }, [takesText, takesFiles, keepsFiles, tool, max, ui]);

  const removeFile = (i: number) => { setNote(null); setErr(null); const n = files.filter((_, j) => j !== i); if (n.length < min) reset(); setFiles(n); };
  const moveFile = (from: number, to: number) => { if (from === to || to < 0 || to >= files.length) return; setFiles((cur) => { const n = [...cur], [m] = n.splice(from, 1); n.splice(to, 0, m!); return n; }); };
  /** Back to an empty page, with the settings kept. */
  const again = () => { reset(); setNote(null); setFiles([]); setTextState(""); setRanWith(null); };
  const setOpt = (k: string, v: string | number | boolean) => { setTouched(true); const by = tool.options.find((f) => f.key === k)?.ui?.converts; setOpts((o) => {
    const next = { ...o, [k]: v }; for (const [key, per] of Object.entries(by ?? {})) { const from = per[String(o[k])], to = per[String(v)], n = Number(o[key]); if (from && to && n) next[key] = Math.round((n * to / from) * 10) / 10; } return next; }); };

  const tryExample = async () => {
    const ex = tool.example ?? (standIn(tool) ? {} : null); if (!ex) return; setNote(null);
    try {
      const list = !tool.example ? await makeStandIn(tool) : ex.file && takesFiles ? await Promise.all([ex.file].flat().map((k, i) => pageExample(k, i))) : null;
      if (ex.options || ui.start) { setTouched(true); setOpts((o) => ({ ...o, ...(ui.layout === "document" ? shown : ex.options) })); }
      if (ex.text !== undefined && takesText) { setTouched(true); setTextState(ex.text); }
      if (list) { reset(); const fs = list.slice(0, max).map((f, i) => (list.length > 1 && list[0]!.name === list[1]!.name ? { ...f, name: f.name.replace(/(\.\w+)$/, ` ${i + 1}$1`) } : f)); setFiles(fs); }
    } catch (e) { toast(`Could not load the example: ${(e as Error).message}`); }
  };

  /** Everything at once, for a download, without touching what is on screen. */
  const runAll = async () => { setRunning(true); setProg(0); const r = (run.current = runTool(tool.id, inputOf(text, files), cleaned(opts), (p, m) => { setProg(p); setProgMsg(m ?? ""); })); try { return await r.promise; } catch (e) { if (!isCancel(e)) setErr({ message: (e as Error).message, known: (e as Error).name === "ToolError" }); return null; } finally { setRunning(false); } };
  const go = () => { if (canRun && !running) void execute(sample ? (tool.example?.text ?? text) : text, files, sample ? { ...opts, ...shown } : opts, sample, eachOne ? at : null); };
  /** Tools that shuffle or invent: the same settings, another result. */
  const reroll = tool.options.some((f) => f.key === "seed") ? () => { if (String(opts.seed ?? "").trim()) setOpt("seed", typeof opts.seed === "number" ? Math.floor(Math.random() * 1e6) : String(Math.floor(Math.random() * 1e6))); else go(); } : null;
  const goRef = useRef(go); goRef.current = go;
  const ticks = !!ui.every && !!out && !err; useEffect(() => { if (!ticks) return; const h = setInterval(() => { if (!document.hidden) goRef.current(); }, ui.every! * 1000); return () => clearInterval(h); }, [ticks, ui.every]);
  const addRef = useRef(addFiles); addRef.current = addFiles;

  useEffect(() => {
    pushRecent(tool.id); const p = takePending(), f = p[0];
    if (!f && ui.input?.start) setTextState(dated(ui.input.start));
    if (Object.values(ui.start ?? {}).some((v) => typeof v === "string" && v.includes("{"))) setOpts((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? dated(v) : v])));
    if (f) { if (takesText && textual(f.name, f.type) && !keepsFiles) setTextState(new TextDecoder().decode(f.bytes.slice(0, 5_000_000))); else setFiles(p.slice(0, max)); }
    return () => run.current?.cancel();
  }, [tool, ui, takesText, keepsFiles, max]);

  // Cmd/Ctrl+Enter, and files dropped or pasted anywhere on the page. Anything that handles the event itself calls preventDefault first.
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (!(e.metaKey || e.ctrlKey) || e.key !== "Enter" || e.defaultPrevented || (e.target as Element | null)?.closest?.('[role="dialog"]')) return; e.preventDefault(); if (!e.repeat) goRef.current(); };
    window.addEventListener("keydown", key); if (!takesFiles && !takesText) return () => window.removeEventListener("keydown", key);
    const ext = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files"); let depth = 0;
    const enter = (e: DragEvent) => { if (ext(e)) { depth++; setPageOver(true); } }, leave = (e: DragEvent) => { if (ext(e)) { depth = Math.max(0, depth - 1); if (!depth) setPageOver(false); } }, over = (e: DragEvent) => { if (ext(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => { depth = 0; setPageOver(false); if (e.defaultPrevented || !ext(e)) return; e.preventDefault(); const f = [...(e.dataTransfer?.files ?? [])]; if (f.length) void addRef.current(f); };
    const paste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])], el = e.target as Element | null; if (e.defaultPrevented || !f.length || el?.closest?.('[role="dialog"]')) return;
      if (el?.closest?.("input, textarea, [contenteditable]") && e.clipboardData?.getData("text/plain")) return; e.preventDefault(); void addRef.current(f);
    };
    window.addEventListener("dragenter", enter); window.addEventListener("dragleave", leave); window.addEventListener("dragover", over); window.addEventListener("drop", drop); window.addEventListener("paste", paste);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("dragenter", enter); window.removeEventListener("dragleave", leave); window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); window.removeEventListener("paste", paste); };
  }, [takesFiles, takesText]);

  return { tool, ui, cur: at, setCur, eachOne, runAll, text, setText, files, addFiles, removeFile, moveFile, opts, setOpt, out, err, note, setNote, running, prog, progMsg, stale, behind, sample, sampleShown: !!ranWith?.sample, missing, touched, min, max, takesText, takesFiles, live, canRun, go, reroll, cancel: () => run.current?.cancel(), again, tryExample, pageOver };
}
export type Session = ReturnType<typeof useToolSession>;

/** Tools quote what they could not read. A whole page of it helps nobody. */
const brief = (m: string) => m.replace(/(["“])([^"“”]{80,})(["”])/g, (_, a: string, x: string, b: string) => `${a}${x.slice(0, 60).trimEnd()}…${b}`);

const NAMES: Record<string, string> = { "image/jpeg": "JPG", "image/svg+xml": "SVG", "image/x-icon": "ICO", "application/pdf": "PDF", "application/json": "JSON", "text/csv": "CSV", "application/zip": "ZIP" };
const OFFICE: [string, string][] = [["wordprocessing", "DOCX"], ["presentation", "PPTX"], ["spreadsheetml", "XLSX"], ["ms-excel", "XLS"], ["msword", "DOC"], ["ms-powerpoint", "PPT"], ["octet-stream", ""]];
export const typeList = (t: ToolDefinition) => [...new Set((t.accepts.mime ?? []).map((m) => (m === "*/*" ? "any file" : m.endsWith("/") || m.endsWith("/*") ? `${m.split("/")[0]} files` : (NAMES[m] ?? OFFICE.find(([k]) => m.includes(k))?.[1] ?? m.split("/")[1]!.replace(/^x-/, "").toUpperCase()))))].filter(Boolean);
const typeNames = (t: ToolDefinition) => { const n = typeList(t); return n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n.at(-1)}` : n[0] ?? "files"; };
const listNames = (n: string[]) => (n.length > 2 ? `${n[0]}, ${n[1]} and ${n.length - 2} more` : n.join(" and "));
/** Only a type we are sure is wrong is refused here; a file with no type goes to the tool, which looks at its first bytes. */
function fits(f: FileInput, t: ToolDefinition) {
  const m = t.accepts.mime ?? []; if (!f.type || !m.length || m.includes("*/*")) return true;
  return m.some((x) => (x.endsWith("/") ? f.type.startsWith(x) : x.endsWith("/*") ? f.type.startsWith(x.slice(0, -1)) : x === f.type)) || m.some((x) => f.name.toLowerCase().endsWith(`.${x.split("/")[1]!}`));
}
