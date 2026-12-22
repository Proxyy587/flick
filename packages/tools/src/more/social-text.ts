import { ToolError } from "@flick/core";

// ---------- length rules ----------

const LINK_RE = /(?:https?:\/\/|www\.)[^\s]+/gi;
export const cpLen = (s: string) => [...s].length;
export function graphemeLen(s: string): number {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    let n = 0;
    for (const _ of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)) n++;
    return n;
  }
  return cpLen(s);
}
const EMOJI_RE = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\u20E3/u;
/** X counts every link as 23 and weights most non-Latin characters and emoji as 2. */
export function xWeightedLen(s: string, linkLen = 23): number {
  let total = 0;
  const body = s.replace(LINK_RE, () => "\u0001");
  // X counts one emoji as 2, however many code points it is built from (families, flags, skin tones).
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(body)) if (EMOJI_RE.test(segment)) total += 2; else for (const ch of segment) {
    const c = ch.codePointAt(0)!;
    if (c === 1) { total += linkLen; continue; }
    total += c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247) ? 1 : 2;
  }
  return total;
}
/** Mastodon counts each link as 23 characters. */
export function mastodonLen(s: string): number {
  const links = (s.match(LINK_RE) ?? []).length;
  return cpLen(s.replace(LINK_RE, "")) + links * 23;
}

const GSM7 = new Set([..."@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"]);
const GSM7_EXT = new Set([..."^{}\\[~]|€\f"]);
export interface SmsInfo { encoding: "GSM-7" | "Unicode"; units: number; segments: number; perSegment: number }
export function smsInfo(s: string): SmsInfo {
  let gsm = true, units = 0;
  for (const ch of s) {
    if (GSM7.has(ch)) units += 1; else if (GSM7_EXT.has(ch)) units += 2; else { gsm = false; break; }
  }
  if (gsm) {
    const segments = units === 0 ? 0 : units <= 160 ? 1 : Math.ceil(units / 153);
    return { encoding: "GSM-7", units, segments, perSegment: units <= 160 ? 160 : 153 };
  }
  units = s.length; // UTF-16 code units
  return { encoding: "Unicode", units, segments: units === 0 ? 0 : units <= 70 ? 1 : Math.ceil(units / 67), perSegment: units <= 70 ? 70 : 67 };
}

export interface Limit { group: string; name: string; limit: number; count: (s: string) => number; note?: string }
export const LIMITS: Limit[] = [
  { group: "X", name: "X post", limit: 280, count: (s) => xWeightedLen(s), note: "links = 23, emoji and most non-Latin = 2" },
  { group: "X", name: "X post (Premium)", limit: 25000, count: (s) => xWeightedLen(s), note: "same counting as a normal post" },
  { group: "X", name: "X bio", limit: 160, count: (s) => cpLen(s) },
  { group: "Instagram", name: "Instagram caption", limit: 2200, count: cpLen },
  { group: "Instagram", name: "Instagram bio", limit: 150, count: cpLen },
  { group: "LinkedIn", name: "LinkedIn post", limit: 3000, count: cpLen },
  { group: "LinkedIn", name: "LinkedIn headline", limit: 220, count: cpLen },
  { group: "TikTok", name: "TikTok caption", limit: 4000, count: cpLen },
  { group: "YouTube", name: "YouTube title", limit: 100, count: cpLen },
  { group: "YouTube", name: "YouTube description", limit: 5000, count: cpLen },
  { group: "Other", name: "Threads post", limit: 500, count: graphemeLen },
  { group: "Other", name: "Bluesky post", limit: 300, count: graphemeLen, note: "counted in graphemes" },
  { group: "Other", name: "Mastodon post", limit: 500, count: mastodonLen, note: "links = 23" },
  { group: "SEO", name: "SEO page title", limit: 60, count: cpLen, note: "search engines cut by pixel width, about 60" },
  { group: "SEO", name: "SEO meta description", limit: 160, count: cpLen, note: "about 155-160 before it is cut" },
];

export function characterTable(text: string): { table: string; over: string[] } {
  const rows = LIMITS.map((l) => ({ l, used: l.count(text) }));
  const nameW = Math.max(...rows.map((r) => r.l.name.length));
  const lines = [`${"Where".padEnd(nameW)}  ${"Used".padStart(6)}  ${"Limit".padStart(6)}  ${"Left".padStart(7)}`];
  const over: string[] = [];
  for (const { l, used } of rows) {
    const left = l.limit - used;
    if (left < 0) over.push(l.name);
    lines.push(`${l.name.padEnd(nameW)}  ${String(used).padStart(6)}  ${String(l.limit).padStart(6)}  ${String(left).padStart(7)}${left < 0 ? "  OVER" : ""}${l.note ? `   (${l.note})` : ""}`);
  }
  const sms = smsInfo(text);
  lines.push("", `SMS (${sms.encoding}): ${sms.units} units, ${sms.segments} message${sms.segments === 1 ? "" : "s"} (${sms.perSegment} per message${sms.segments > 1 ? ", part-messages are shorter" : ""})`);
  lines.push(`Text: ${cpLen(text)} characters, ${(text.trim().match(/\S+/g) ?? []).length} words, ${text ? text.split(/\r\n|\r|\n/).length : 0} lines`);
  return { table: lines.join("\n"), over };
}

// ---------- hashtags ----------

export interface TagOpts { style: "camel" | "lower"; stripAccents: boolean; max: number }
export function formatHashtags(input: string, o: TagOpts): { tags: string[]; skipped: string[] } {
  const chunks = /[\n,;]/.test(input) ? input.split(/[\n,;]+/) : input.includes("#") ? input.split(/(?=#)/) : input.split(/\s+/);
  const tags: string[] = [], skipped: string[] = [], seen = new Set<string>();
  for (const chunk of chunks) {
    // a chunk like "#a #b" on one line (mixed input) is split further at each #
    const parts = chunk.includes("#") ? chunk.split(/(?=#)/) : [chunk];
    for (const part of parts) {
      let t = part.trim();
      if (!t) continue;
      if (o.stripAccents) t = t.normalize("NFD").replace(/\p{M}/gu, "");
      const words = t.split(/[^\p{L}\p{M}\p{N}_]+/u).filter(Boolean);
      if (!words.length) continue;
      const body = words.map((w) => o.style === "lower" ? w.toLowerCase() : w[0]!.toUpperCase() + w.slice(1)).join("");
      if (/^\d+$/.test(body)) { skipped.push(`#${body} (numbers only)`); continue; }
      const key = body.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      tags.push(`#${body}`);
    }
  }
  if (o.max > 0 && tags.length > o.max) {
    skipped.push(...tags.slice(o.max).map((t) => `${t} (over the ${o.max} limit)`));
    tags.length = o.max;
  }
  return { tags, skipped };
}

// ---------- line breaks and captions ----------

export const BLANK_CHARS: Record<string, string> = { braille: "⠀", filler: "ㅤ", dot: "." };
/** Put an invisible character on every empty line so apps that trim blank lines keep them. */
export function keepBlankLines(text: string, ch: string, collapse: boolean): string {
  let lines = text.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/[ \t]+$/, ""));
  if (collapse) lines = lines.filter((l, i) => !(l === "" && lines[i - 1] === "" ));
  return lines.map((l) => (l === "" ? ch : l)).join("\n");
}

// A hashtag needs a letter ("#1" is just a number) and keeps vowel signs, as in Hindi.
const TAG = "#(?![\\p{N}_]+(?![\\p{L}\\p{M}]))[\\p{L}\\p{M}\\p{N}_]+";
const TAG_RE = new RegExp(`(^|\\s)${TAG}`, "gu");
export interface CaptionOpts { blank: "braille" | "dot" | "none"; hashtags: "keep" | "end"; maxTags: number }
export function formatCaption(text: string, o: CaptionOpts): { text: string; tags: number; warnings: string[] } {
  const warnings: string[] = [];
  let body = text.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  const found = (body.match(new RegExp(TAG, "gu")) ?? []);
  const uniqueTags = [...found.reduce((m, t) => m.has(t.toLowerCase()) ? m : m.set(t.toLowerCase(), t), new Map<string, string>()).values()];
  let tagBlock = "";
  if (o.hashtags === "end") {
    body = body.replace(TAG_RE, "$1").replace(/[ \t]{2,}/g, " ").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
    // The limit only warns: silently deleting someone's hashtags would be worse.
    tagBlock = uniqueTags.join(" ");
  }
  const tagCount = o.hashtags === "end" ? uniqueTags.length : found.length;
  if (o.maxTags > 0 && tagCount > o.maxTags) warnings.push(`${tagCount} hashtags is more than ${o.maxTags}.`);
  const joined = tagBlock ? `${body}\n\n${tagBlock}` : body;
  const ch = o.blank === "none" ? "" : o.blank === "dot" ? "." : "⠀";
  const out = ch ? keepBlankLines(joined, ch, false) : joined;
  if (cpLen(out) > 2200) warnings.push(`The caption is ${cpLen(out)} characters; Instagram allows 2,200.`);
  return { text: out, tags: tagCount, warnings };
}

// ---------- thread splitting ----------

export const THREAD_PLATFORMS: Record<string, { name: string; limit: number; count: (s: string) => number }> = {
  x: { name: "X", limit: 280, count: (s) => xWeightedLen(s) },
  threads: { name: "Threads", limit: 500, count: graphemeLen },
  bluesky: { name: "Bluesky", limit: 300, count: graphemeLen },
  mastodon: { name: "Mastodon", limit: 500, count: mastodonLen },
};

interface Unit { text: string; sep: string }
function toUnits(text: string): Unit[] {
  const units: Unit[] = [];
  const paras = text.replace(/\r\n?/g, "\n").trim().split(/\n\s*\n/);
  paras.forEach((p, pi) => {
    const sentences = p.trim().split(/(?<=[.!?…])\s+(?=\S)/u).map((x) => x.trim()).filter(Boolean);
    sentences.forEach((s, si) => units.push({ text: s, sep: si === 0 ? (pi === 0 ? "" : "\n\n") : " " }));
  });
  return units;
}

function pack(units: Unit[], budget: number, count: (s: string) => number): string[] {
  const posts: string[] = [];
  let cur = "";
  const flush = () => { if (cur.trim()) posts.push(cur.trim()); cur = ""; };
  const addPiece = (piece: string, sep: string) => {
    if (count(piece) <= budget) {
      if (cur && count(cur + sep + piece) <= budget) cur += sep + piece; else { flush(); cur = piece; }
      return;
    }
    // too long for one post: break at words, then at characters
    flush();
    let part = "";
    for (const w of piece.split(/\s+/)) {
      if (count(w) > budget) {
        if (part) { posts.push(part); part = ""; }
        let chunk = "";
        for (const ch of w) { if (chunk && count(chunk + ch) > budget) { posts.push(chunk); chunk = ch; } else chunk += ch; }
        part = chunk;
        continue;
      }
      const t = part ? `${part} ${w}` : w;
      if (count(t) <= budget) part = t; else { posts.push(part); part = w; }
    }
    cur = part;
  };
  for (const u of units) addPiece(u.text, u.sep || " ");
  flush();
  return posts;
}

export function splitThread(text: string, platform: string, numbering: "suffix" | "prefix" | "none"): string[] {
  const p = THREAD_PLATFORMS[platform];
  if (!p) throw new ToolError("Pick a platform from the list.");
  if (!text.trim()) throw new ToolError("Add the text you want to split first.");
  const units = toUnits(text);
  if (p.count(text.trim()) <= p.limit) return [text.trim()];
  if (numbering === "none") return pack(units, p.limit, p.count);
  let digits = 1, posts: string[] = [];
  for (let guard = 0; guard < 6; guard++) {
    const tag = `${"9".repeat(digits)}/${"9".repeat(digits)}`;
    posts = pack(units, p.limit - p.count(` ${tag}`) , p.count);
    const need = String(posts.length).length;
    if (need <= digits) break;
    digits = need;
  }
  const n = posts.length;
  return posts.map((t, i) => (numbering === "prefix" ? `${i + 1}/${n} ${t}` : `${t} ${i + 1}/${n}`));
}
