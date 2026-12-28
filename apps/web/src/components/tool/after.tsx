"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ToolDefinition } from "@flick/core";
import { PixelIcon } from "../pixel";
import { getTool, toolIcon } from "@/lib/catalog";
import { setPending } from "@/lib/files";
import { openFeedback, scrubError } from "@/lib/feedback";
import type { Session } from "./use-session";

const answered = new Set<string>();
/** Asked once per tool and visit, in the page's own flow. "Yes" is only thanked: nothing is recorded, because there is nowhere private to record it. */
export function DidItWork({ tool }: { tool: ToolDefinition }) {
  const [said, setSaid] = useState<"" | "yes">(""); if (said) return <p className="tk-ask" role="status">Good to hear. Thanks!</p>;
  if (answered.has(tool.id)) return null;
  return (
    <div className="tk-ask" role="group" aria-label="Did this work for you?"><span>Did this work for you?</span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => { answered.add(tool.id); setSaid("yes"); }}>Yes</button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openFeedback({ tool: tool.name })}>No</button></div>
  );
}

/** Where to go from here. A file result travels along, so nobody has to save it and pick it again. */
export function NextSteps({ s }: { s: Session }) {
  const router = useRouter(), files = s.out?.files ?? [], next = (s.ui.next ?? []).map((id) => getTool(id)).filter((t): t is ToolDefinition => !!t); if (!next.length) return null;
  const takes = (t: ToolDefinition) => files.length > 0 && files.length <= (t.accepts.max ?? 50) && files.every((f) => t.accepts.mime?.some((m) => m === f.mime || (m.endsWith("/") && f.mime.startsWith(m))));
  return (
    <section className="tk-next" aria-label="What next"><h2>What next?</h2><div>{next.map((t) => <Link key={t.id} href={`/tools/${t.id}/`} onClick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || !takes(t)) return; e.preventDefault(); setPending(files.map((f) => ({ name: f.name, type: f.mime, size: f.bytes.length, bytes: f.bytes }))); router.push(`/tools/${t.id}/`);
    }}><span className="ico" data-cat={t.category}><PixelIcon name={toolIcon(t)} /></span><span><b>{t.name}</b><small>{takes(t) ? "Takes this result with it" : t.description}</small></span></Link>)}</div></section>
  );
}

/** Says what went wrong, keeps everything the person entered, and offers to pass it on. */
export function ErrorNote({ s }: { s: Session }) {
  if (!s.err) return null; const e = s.err;
  // A message that points at a spot (a line, then a ^ below it) only lines up in a fixed-width font.
  const at = /^\s*\^\s*$/m.test(e.message) ? e.message.indexOf("\n") : -1;
  const tell = () => openFeedback({ tool: s.tool.name, error: scrubError(e.message, [s.text, ...s.tool.options.filter((f) => f.kind === "text" || f.kind === "textarea").map((f) => String(s.opts[f.key] ?? ""))], s.files.map((f) => f.name)) });
  return <div className="tk-error" role="alert"><PixelIcon name="alert" size={20} /><div><strong>{e.known ? "That didn’t work" : "Something broke on our side"}</strong>{at < 0 ? <p>{e.message}</p> : <><p>{e.message.slice(0, at)}</p><pre className="tk-where">{e.message.slice(at + 1)}</pre></>}<p className="tk-note">{e.known ? "Nothing you entered was lost. Change it and try again." : "Nothing you entered was lost, and nothing left your device."}</p><button type="button" className="btn btn-secondary btn-sm" onClick={tell}>Tell us what happened</button></div></div>;
}
