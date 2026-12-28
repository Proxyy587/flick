/**
 * The one piece of Flick that runs on a server: it passes feedback on to a private Discord channel.
 * The webhook address lives only in the host's settings (DISCORD_FEEDBACK_WEBHOOK). Anyone who has it can post, so it must never reach the website or the app.
 * Self-contained on purpose: Vercel builds this file on its own. The limits are repeated in src/lib/feedback.ts and a test keeps the two equal.
 */
export const LIMITS = { message: 2000, email: 200, files: 4, bytes: 4_000_000 };
const KINDS: Record<string, { title: string; color: number }> = {
  bug: { title: "Something is broken", color: 0xc7233a }, idea: { title: "Idea", color: 0x2f54ff }, other: { title: "Feedback", color: 0x57544e },
};
/** Pages of the desktop app. The website itself is recognised by its own host name. */
const APP_ORIGINS = ["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"];
const HOOK = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/;

/** What a file really is, from its first bytes. A name or type sent by the browser proves nothing. */
export function sniff(b: Uint8Array): { ext: string; mime: string } | null {
  const at = (o: number, s: string) => [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (b[0] === 0x89 && at(1, "PNG")) return { ext: "png", mime: "image/png" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (at(0, "RIFF") && at(8, "WEBP")) return { ext: "webp", mime: "image/webp" };
  if (at(0, "%PDF-")) return { ext: "pdf", mime: "application/pdf" };
  if (!b.length || b.includes(0)) return null;
  try { new TextDecoder("utf-8", { fatal: true }).decode(b); return { ext: "txt", mime: "text/plain" }; } catch { return null; }
}

/* A light brake on repeats. It is per running copy of this function, so it slows a person down but does not stop an attack: use the host's firewall for that. */
const WINDOW = 10 * 60_000, MAX = 5, seen = new Map<string, number[]>();
export function tooMany(who: string, now: number): boolean {
  for (const [k, t] of seen) if (now - t[t.length - 1]! > WINDOW) seen.delete(k);
  const t = (seen.get(who) ?? []).filter((x) => now - x < WINDOW);
  if (t.length >= MAX) return true;
  seen.set(who, [...t, now]); return false;
}

const oneLine = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "");
/** Stops [text](address) from hiding where a link goes. */
const plain = (s: string) => s.replace(/[[\]]/g, "\\$&");

export async function POST(req: Request): Promise<Response> {
  const origin = req.headers.get("origin") ?? "", app = APP_ORIGINS.includes(origin);
  const reply = (status: number, error?: string) => Response.json(error ? { ok: false, error } : { ok: true }, { status, headers: { "cache-control": "no-store", vary: "origin", ...(app ? { "access-control-allow-origin": origin } : {}) } });
  let host = ""; try { host = new URL(origin).host; } catch { /* no usable origin */ }
  if (!app && (!host || host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host))) return reply(403, "Feedback can only be sent from Flick.");

  const hook = (process.env.DISCORD_FEEDBACK_WEBHOOK ?? "").trim();
  if (!HOOK.test(hook)) return reply(503, "Feedback isn’t switched on yet. Please try again later.");
  if (Number(req.headers.get("content-length") ?? 0) > LIMITS.bytes + 100_000) return reply(413, "Those files are too big together. Remove one and try again.");

  let form: FormData; try { form = await req.formData(); } catch { return reply(400, "That didn’t arrive properly. Please try again."); }
  if (form.get("website")) return reply(200);   // a field people never see: only bots fill it in
  const kind = KINDS[String(form.get("kind"))] ?? KINDS.other!;
  const raw = form.get("message"), message = typeof raw === "string" ? raw.replace(/\r\n/g, "\n").trim() : "", email = oneLine(form.get("email"), LIMITS.email + 1);
  if (!message) return reply(400, "Write a few words first.");
  if (message.length > LIMITS.message) return reply(400, `Keep it under ${LIMITS.message} characters.`);
  if (email && (email.length > LIMITS.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return reply(400, "That email address doesn’t look right.");

  const files = form.getAll("files").filter((f): f is File => typeof f !== "string");
  if (files.length > LIMITS.files) return reply(400, `Attach up to ${LIMITS.files} files.`);
  if (files.reduce((n, f) => n + f.size, 0) > LIMITS.bytes) return reply(413, "Those files are too big together. Remove one and try again.");
  const out = new FormData();
  for (const [i, f] of files.entries()) {
    const bytes = new Uint8Array(await f.arrayBuffer()), type = sniff(bytes);
    if (!type) return reply(400, "Only pictures, PDFs and text files can be attached.");
    const stem = f.name.replace(/\.[^.]*$/, "").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || `file-${i + 1}`;
    out.append(`files[${i}]`, new Blob([bytes], { type: type.mime }), `${stem}.${type.ext}`);
  }
  if (tooMany((req.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "unknown", Date.now())) return reply(429, "That’s a lot of feedback at once, thank you. Please wait ten minutes.");

  // Tags one person, set by the owner. What people write sits in the embed, which can never ping.
  const id = (process.env.DISCORD_FEEDBACK_USER_ID ?? "").trim(), owner = /^\d{17,20}$/.test(id) ? id : "";
  const fields = [["Email", email], ["Tool", oneLine(form.get("tool"), 100)], ["Message shown", oneLine(form.get("error"), 300)], ["Page", oneLine(form.get("page"), 200)], ["Using", oneLine(form.get("system"), 300)]].filter(([, v]) => v).map(([name, v]) => ({ name, value: plain(v!), inline: name !== "Using" && name !== "Message shown" }));
  out.append("payload_json", JSON.stringify({ username: "Flick feedback", ...(owner ? { content: `<@${owner}>` } : {}), allowed_mentions: { parse: [], users: owner ? [owner] : [] }, embeds: [{ title: kind.title, description: plain(message), color: kind.color, fields, timestamp: new Date().toISOString() }] }));
  try {
    const r = await fetch(`${hook}?wait=true`, { method: "POST", body: out, signal: AbortSignal.timeout(15_000) });
    if (r.ok) return reply(200);
    console.error("feedback: Discord answered", r.status);   // never log the address or what was written
    return r.status === 429 ? reply(503, "Too much is arriving right now. Please try again in a minute.") : reply(502, "Your feedback could not be delivered. Please try again later.");
  } catch (e) { console.error("feedback: Discord could not be reached", (e as Error).name); return reply(502, "Your feedback could not be delivered. Please try again later."); }
}
