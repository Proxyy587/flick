"use client";
import { desktop, detectOS } from "./platform";

/** Same numbers as api/feedback.ts (a test compares them). `bytes` stays under the 4.5 MB a Vercel function accepts. */
export const LIMITS = { message: 2000, email: 200, files: 4, bytes: 4_000_000 };
export type FeedbackKind = "bug" | "idea" | "other";
export interface Attachment { id: number; file: File; preview?: string }
/** Which tool it is about and what it said. Shown in the form before anything is sent, and can be taken out there. */
export interface About { tool: string; error?: string }
export interface Draft { kind: FeedbackKind; message: string; email: string; system: boolean; files: Attachment[]; about?: About }

/** The app has no server of its own, so it uses the website's. The address is the final one: useflick.site redirects to www, and a redirect would be blocked. */
const APP_URL = "https://www.useflick.site/api/feedback/";
export const OPEN_EVENT = "gb:feedback";
export const openFeedback = (about?: About) => window.dispatchEvent(new CustomEvent<About | undefined>(OPEN_EVENT, { detail: about }));

/**
 * An error message without anything the person typed or the names of their files. Tools quote both ("Line 3 (Coffee): ...", "cv.pdf could not be read").
 * Quoted text goes, and so does every word that also appears in what they gave the tool. It takes out too much rather than too little.
 */
export function scrubError(message: string, theirs: string[], fileNames: string[]): string {
  let s = message; const mine = theirs.filter(Boolean).join("\n").toLowerCase();
  for (const n of [...fileNames].sort((a, b) => b.length - a.length)) for (const x of [n, n.replace(/\.[^.]+$/, "")]) if (x) s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "gu"), "[file]");
  s = s.replace(/"[^"]*"|“[^”]*”|‘[^’]*’|`[^`]*`|«[^»]*»|\([^()]*\)/g, "[hidden]");
  if (mine) s = s.replace(/[^\s[\]]+/g, (w) => { const core = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").toLowerCase(); return core && mine.includes(core) ? w.replace(new RegExp(core.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "[hidden]") : w; });
  return s.replace(/(\[hidden\])(\s*\[hidden\])+/g, "$1").slice(0, 300);
}

export const validEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= LIMITS.email;

/** Browser name and version, without the rest of the user agent string. */
export function browserName(ua: string): string {
  for (const [name, re] of [["Edge", /Edg\/(\d+)/], ["Opera", /OPR\/(\d+)/], ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/], ["Chrome", /(?:Chrome|CriOS)\/(\d+)/], ["Safari", /Version\/(\d+).*Safari/]] as const) { const m = re.exec(ua); if (m) return `${name} ${m[1]}`; }
  return "Unknown browser";
}
export async function systemLine(): Promise<string> {
  const os = { mac: "macOS", windows: "Windows", linux: "Linux" }[detectOS()], phone = /iPhone|iPad/.test(navigator.userAgent) ? "iOS" : /Android/.test(navigator.userAgent) ? "Android" : null, d = desktop();
  const where = d ? `Desktop app ${await d.core.invoke<string>("plugin:app|version").catch(() => "")}`.trim() : `Website, ${browserName(navigator.userAgent)}`;
  return `${where}, ${phone ?? os}, ${innerWidth}×${innerHeight}`;
}

const TEXT = /\.(txt|log|md|csv|json|xml|ya?ml)$/i;
export const isPicture = (f: File) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(f.name);
const canvasBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));

/** Redraws a picture so it is small enough to send. Redrawing also drops hidden data such as where a photo was taken. */
async function shrink(f: File): Promise<File> {
  let bmp: ImageBitmap; try { bmp = await createImageBitmap(f); } catch { throw new Error(`“${f.name}” could not be read as a picture.`); }
  const stem = f.name.replace(/\.[^.]+$/, "") || "picture", room = LIMITS.bytes / LIMITS.files - 20_000;
  try {
    for (const edge of [2200, 1600, 1100, 700]) {
      const k = Math.min(1, edge / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
      const g = c.getContext("2d")!; g.drawImage(bmp, 0, 0, c.width, c.height);
      const png = f.type === "image/png" ? await canvasBlob(c, "image/png") : null; if (png && png.size <= room) return new File([png], `${stem}.png`, { type: "image/png" });
      g.globalCompositeOperation = "destination-over"; g.fillStyle = "white"; g.fillRect(0, 0, c.width, c.height);   // JPEG has no transparency
      for (const q of [0.88, 0.72]) { const jpg = await canvasBlob(c, "image/jpeg", q); if (jpg && jpg.size <= room) return new File([jpg], `${stem}.jpg`, { type: "image/jpeg" }); }
    }
  } finally { bmp.close(); }
  throw new Error(`“${f.name}” is too big to send.`);
}

let nextId = 1;
/** Turns picked, dropped or pasted files into attachments. `error` says what was left out. */
export async function attach(have: Attachment[], picked: File[]): Promise<{ files: Attachment[]; error: string | null }> {
  const files = [...have]; let error: string | null = null;
  for (const f of picked) {
    if (files.length >= LIMITS.files) { error = `You can attach up to ${LIMITS.files} files.`; break; }
    try {
      const pic = isPicture(f); if (!pic && !TEXT.test(f.name) && !/\.pdf$/i.test(f.name)) throw new Error(`“${f.name}” can’t be attached. Pictures, PDFs and text files work.`);
      if (!f.size) throw new Error(`“${f.name}” is empty.`);
      const file = pic ? await shrink(f) : f;
      if (files.reduce((n, a) => n + a.file.size, file.size) > LIMITS.bytes) throw new Error(`“${f.name}” doesn’t fit. All files together can be 4 MB.`);
      files.push({ id: nextId++, file, preview: pic ? URL.createObjectURL(file) : undefined });
    } catch (e) { error = (e as Error).message; }
  }
  return { files, error };
}

export async function sendFeedback(d: Draft, trap: string): Promise<void> {
  const form = new FormData();
  form.set("kind", d.kind); form.set("message", d.message.trim()); form.set("email", d.email.trim()); form.set("website", trap);
  if (d.about) { form.set("tool", d.about.tool); if (d.about.error) form.set("error", d.about.error); }
  if (d.system) { form.set("page", location.pathname); form.set("system", await systemLine()); }
  for (const a of d.files) form.append("files", a.file, a.file.name);
  let r: Response; try { r = await fetch(desktop() ? APP_URL : "/api/feedback/", { method: "POST", body: form, signal: AbortSignal.timeout(45_000) }); }
  catch { throw new Error(navigator.onLine === false ? "You’re offline. Connect to the internet and send again." : "Flick could not be reached. Check your connection and send again."); }
  const body = (await r.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
  if (!r.ok || !body?.ok) throw new Error(body?.error ?? "Your feedback could not be sent. Please try again later.");
}
