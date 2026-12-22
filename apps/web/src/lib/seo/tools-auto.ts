import type { ToolDefinition } from "@flick/core";
import type { PageCopy } from "./types";

/** Copy for tools that have no hand-written page. Built only from what the tool definition really says, so it can never promise more than the tool does. */
const MIME_LABEL = (m: string) => (m === "*/*" ? "any file" : m.endsWith("/") ? `${m.slice(0, -1)} files` : m.split("/")[1]!.replace(/^x-/, "").toUpperCase() + " files");
const cut = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1).replace(/[\s,;:.-]+\S*$/, "") + ".");
const first = <T,>(xs: T[], ok: (x: T) => boolean) => xs.find(ok) ?? xs[xs.length - 1]!;
const sentence = (s: string) => (/[.!?]$/.test(s) ? s : s + ".");

function accepts(t: ToolDefinition): string {
  const parts: string[] = [];
  if (t.accepts.text) parts.push("text you type or paste");
  if (t.accepts.mime?.length) parts.push([...new Set(t.accepts.mime.map(MIME_LABEL))].slice(0, 4).join(", "));
  return parts.join(" or ") || "your input";
}

export function autoToolSeo(t: ToolDefinition, siblings: ToolDefinition[]): PageCopy {
  const name = t.name, lower = name.toLowerCase(), desc = sentence(t.description), files = !!t.accepts.mime?.length;
  const title = first([`${name}: Free Online Tool`, `${name} Online`, name], (s) => s.length <= 60);
  const d = first([`${name}. ${desc} Free, private, on your device.`, `${name}. ${desc} Free and private.`, `${name}. ${desc}`, desc], (s) => s.length <= 155);
  const opts = t.options.slice(0, 3).map((o) => o.label.replace(/\s*\(.*\)$/, "").toLowerCase());
  const i = siblings.findIndex((s) => s.id === t.id), rel = [...siblings.slice(i + 1), ...siblings.slice(0, Math.max(0, i))].slice(0, 4).map((s) => s.id);
  const steps = [
    files ? "Drop your file onto the tool, or choose it from your device." : "Type or paste your input into the box.",
    ...(opts.length ? [`Set the options you need: ${opts.join(", ")}.`] : ["There are no settings to choose."]),
    "Run the tool and read the result.",
    "Download the result, or copy it if it is text.",
  ];
  const faq: [string, string][] = [
    [`Is my ${files ? "file" : "input"} uploaded anywhere?`, `No. ${name} runs in your browser or the desktop app, so your ${files ? "files" : "text"} stay on your device.`],
    ["Do I need an account?", "No. There is no sign-up, and the tool is free to use."],
    [`What can I use with ${name}?`, `It works with ${accepts(t)}.`],
    t.needsBrowser
      ? ["Which browsers does it need?", "It uses graphics, audio or video features built into modern browsers, so use a recent Chrome, Edge, Firefox or Safari, or the desktop app."]
      : files ? ["Is there a file size limit?", "There is no fixed limit, but very large files depend on how much memory your device has."] : ["Is there a size limit?", "There is no fixed limit for typed or pasted text, but very large inputs depend on your device's memory."],
  ];
  return {
    keyword: lower, more: [...new Set([...t.keywords, `${lower} online`, `free ${lower}`])].slice(0, 6),
    title, desc: cut(d, 155), h1: `${name} online`,
    intro: `${desc} ${name} runs on your device, so nothing is sent to a server. ${opts.length ? "Choose your options, run it" : "Run it"}, then download or copy the result.`,
    steps: steps.slice(0, 5), faq, related: rel,
  };
}
