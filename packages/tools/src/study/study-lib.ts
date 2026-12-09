import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";

/** Pure logic for the flashcard and quiz maker: parsing and exporting cards, spaced repetition, answer checking, quiz building, sharing. No DOM, tested in Node. */

export interface Card { id: string; front: string; back: string; hint: string }
export interface Deck { id: string; name: string; cards: Card[]; updated: number }
/** What we remember about one card. `interval` is in days; 0 means it is new or being relearned today. */
export interface Memory { ease: number; interval: number; reps: number; lapses: number; due: number; last: number }
export type Grade = "again" | "hard" | "good" | "easy";

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const newCard = (front = "", back = "", hint = ""): Card => ({ id: uid(), front, back, hint });
const DAY = 86_400_000, MIN = 60_000;

/* ---------- import and export ---------- */
export type Sep = "\t" | " - " | " – " | ":" | ";" | "," | "|";
const SEPS: Sep[] = ["\t", " - ", " – ", "|", ";", ":", ","];
/** Chooses the separator that splits the most lines into exactly two parts, preferring tabs. */
export function detectSep(text: string): Sep {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()); let best: Sep = "\t", bestN = 0;
  for (const s of SEPS) { const n = lines.filter((l) => l.includes(s)).length; if (n > bestN || (n === bestN && n > 0 && s === "\t")) { best = s; bestN = n; } }
  return best;
}
/** One card per line, front and back split at the first separator. Lines with no separator are skipped and counted. */
export function parseCards(text: string, sep: Sep | "auto" = "auto"): { cards: Card[]; skipped: number; sep: Sep } {
  const s = sep === "auto" ? detectSep(text) : sep, cards: Card[] = []; let skipped = 0;
  for (const raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
    if (!raw.trim()) continue; const at = raw.indexOf(s); if (at < 0) { skipped++; continue; }
    const front = raw.slice(0, at).trim(), back = raw.slice(at + s.length).trim(); if (!front || !back) { skipped++; continue; }
    cards.push(newCard(front, back));
  }
  return { cards, skipped, sep: s };
}
const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const toCsv = (cards: Card[]) => cards.map((c) => [c.front, c.back, c.hint].filter((_, i) => i < 2 || c.hint).map(csvCell).join(",")).join("\n") + (cards.length ? "\n" : "");
/** Tab-separated, one card per line: what Anki and Quizlet import. Tabs and line breaks inside a card become spaces. */
export const toTsv = (cards: Card[]) => cards.map((c) => [c.front, c.back].map((v) => v.replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n") + (cards.length ? "\n" : "");
/** RFC 4180-style CSV: quoted cells, doubled quotes and line breaks inside quotes. Returns rows of cells. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"' && cell === "") q = true; else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((c) => c.trim())) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some((c) => c.trim())) rows.push(row); return rows;
}
export function cardsFromCsv(text: string): { cards: Card[]; skipped: number } {
  const cards: Card[] = []; let skipped = 0;
  for (const r of parseCsv(text)) { const [a, b, h] = [r[0]?.trim() ?? "", r[1]?.trim() ?? "", r[2]?.trim() ?? ""]; if (!a || !b) { skipped++; continue; } cards.push(newCard(a, b, h)); }
  return { cards, skipped };
}

/* ---------- spaced repetition ---------- */
export const freshMemory = (now: number): Memory => ({ ease: 2.5, interval: 0, reps: 0, lapses: 0, due: now, last: 0 });
/** A forgiving SM-2 variant. Again: see it again in ten minutes and make it easier to forget next time. Hard, Good, Easy grow the gap by different amounts. */
export function schedule(m: Memory, grade: Grade, now: number): Memory {
  let { ease, interval, reps, lapses } = m;
  if (grade === "again") { lapses++; reps = 0; ease = Math.max(1.3, ease - 0.2); return { ease, interval: 0, reps, lapses, due: now + 10 * MIN, last: now }; }
  if (grade === "hard") { ease = Math.max(1.3, ease - 0.15); interval = reps === 0 ? 1 : Math.max(1, Math.round(interval * 1.2)); }
  else if (grade === "good") interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(interval + 1, Math.round(interval * ease));
  else { ease += 0.15; interval = reps === 0 ? 4 : Math.max(interval + 2, Math.round(interval * ease * 1.3)); }
  return { ease, interval, reps: reps + 1, lapses, due: now + interval * DAY, last: now };
}
/** "10 min", "1 day", "3 days", "2 months": what each grade would mean, shown on the buttons. */
export function nextLabel(m: Memory, grade: Grade, now: number): string {
  const n = schedule(m, grade, now), mins = Math.round((n.due - now) / MIN);
  if (mins < 60) return `${mins} min`; const d = Math.round(n.interval);
  return d < 30 ? `${d} day${d === 1 ? "" : "s"}` : d < 365 ? `${Math.round(d / 30)} month${Math.round(d / 30) === 1 ? "" : "s"}` : `${Math.round((d / 365) * 10) / 10} years`;
}
export interface Queue { due: Card[]; fresh: Card[] }
/** Cards that are due now (oldest due first) and new cards (in deck order, up to `newLimit`). */
export function buildQueue(cards: Card[], mem: Record<string, Memory>, now: number, newLimit = 20): Queue {
  const due = cards.filter((c) => mem[c.id] && mem[c.id]!.last > 0 && mem[c.id]!.due <= now).sort((a, b) => mem[a.id]!.due - mem[b.id]!.due);
  const fresh = cards.filter((c) => !mem[c.id] || mem[c.id]!.last === 0).slice(0, Math.max(0, newLimit));
  return { due, fresh };
}
export interface Stats { total: number; fresh: number; learning: number; mastered: number; due: number }
/** Mastered means the card is already scheduled three weeks or more ahead. */
export function deckStats(cards: Card[], mem: Record<string, Memory>, now: number): Stats {
  let fresh = 0, learning = 0, mastered = 0, due = 0;
  for (const c of cards) { const m = mem[c.id]; if (!m || m.last === 0) { fresh++; continue; } if (m.interval >= 21) mastered++; else learning++; if (m.due <= now) due++; }
  return { total: cards.length, fresh, learning, mastered, due };
}

/* ---------- answers ---------- */
/** Lower case, no accents, no punctuation, single spaces. "Café  au lait!" gives "cafe au lait". */
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0; if (!a) return b.length; if (!b) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length]!;
}
/** The acceptable answers for a card back: "a / b" and "a; b" are alternatives, and "(optional)" text may be left out. */
export function answerVariants(back: string): string[] {
  const out = new Set<string>(), add = (s: string) => { const n = norm(s); if (n) out.add(n); };
  add(back); add(back.replace(/\([^)]*\)/g, ""));
  for (const part of back.split(/\s*[\/;]\s*/)) { add(part); add(part.replace(/\([^)]*\)/g, "")); }
  return [...out];
}
export type Verdict = "correct" | "close" | "wrong";
/** Exact (ignoring case, accents and punctuation) is correct. One or two slips in a longer answer is "close", which the person may accept. */
export function checkAnswer(given: string, back: string): Verdict {
  const g = norm(given); if (!g) return "wrong"; const variants = answerVariants(back);
  if (variants.includes(g)) return "correct";
  for (const v of variants) { const allow = v.length >= 12 ? 2 : v.length >= 5 ? 1 : 0; if (allow && levenshtein(g, v) <= allow) return "close"; }
  return "wrong";
}

/* ---------- quizzes ---------- */
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function shuffle<T>(a: T[], r: () => number = Math.random): T[] { const c = a.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [c[i], c[j]] = [c[j]!, c[i]!]; } return c; }

export type QType = "choice" | "type" | "tf";
export interface Question { id: string; cardId: string; type: QType; prompt: string; answer: string; options?: string[]; statement?: string; truth?: boolean; hint?: string; reversed: boolean }
export interface QuizOptions { count: number; types: QType[]; direction: "front" | "back" | "both"; onlyIds?: string[] }
/** Builds a quiz from a deck. Choice questions need at least four cards with different answers; otherwise they fall back to typing. */
export function makeQuiz(cards: Card[], o: QuizOptions, r: () => number = Math.random): Question[] {
  const pool = (o.onlyIds ? cards.filter((c) => o.onlyIds!.includes(c.id)) : cards).filter((c) => c.front.trim() && c.back.trim());
  const picks = shuffle(pool, r).slice(0, Math.max(1, Math.min(o.count, pool.length))), types = o.types.length ? o.types : (["choice"] as QType[]);
  return picks.map((c, i) => {
    const reversed = o.direction === "back" ? true : o.direction === "both" ? r() < 0.5 : false, q = reversed ? c.back : c.front, a = reversed ? c.front : c.back;
    const others = [...new Set(cards.filter((x) => x.id !== c.id).map((x) => (reversed ? x.front : x.back)).filter((v) => v.trim() && norm(v) !== norm(a)))];
    let type = types[Math.floor(r() * types.length)]!;
    if (type === "choice" && others.length < 3) type = types.includes("type") ? "type" : others.length ? "tf" : "type";
    if (type === "tf" && !others.length) type = "type";
    const base = { id: `${c.id}-${i}`, cardId: c.id, prompt: q, answer: a, hint: c.hint || undefined, reversed };
    if (type === "choice") return { ...base, type, options: shuffle([a, ...shuffle(others, r).slice(0, 3)], r) };
    if (type === "tf") { const truth = r() < 0.5; return { ...base, type, statement: truth ? a : shuffle(others, r)[0]!, truth }; }
    return { ...base, type };
  });
}
/** Whether an answer to a question is right. Typed answers may be "close", which the caller decides about. */
export function grade(q: Question, given: string | boolean): Verdict {
  if (q.type === "tf") return given === q.truth ? "correct" : "wrong";
  if (q.type === "choice") return norm(String(given)) === norm(q.answer) ? "correct" : "wrong";
  return checkAnswer(String(given), q.answer);
}

/** A grid of pairs for the matching game: each card appears once as a term and once as a definition, shuffled together. */
export interface Tile { id: string; cardId: string; text: string; side: "front" | "back" }
export function matchTiles(cards: Card[], pairs: number, r: () => number = Math.random): Tile[] {
  const picks = shuffle(cards.filter((c) => c.front.trim() && c.back.trim()), r).slice(0, pairs);
  return shuffle(picks.flatMap((c) => [{ id: `${c.id}f`, cardId: c.id, text: c.front, side: "front" as const }, { id: `${c.id}b`, cardId: c.id, text: c.back, side: "back" as const }]), r);
}

/* ---------- sharing ---------- */
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const SHARE_LIMIT = 9000;
/** A deck as compact text for a link: [name, [front, back, hint]...], compressed. Returns null if it would be too long for a link. */
export function encodeDeck(d: { name: string; cards: Card[] }): string | null {
  const body = JSON.stringify([d.name, ...d.cards.map((c) => (c.hint ? [c.front, c.back, c.hint] : [c.front, c.back]))]), s = b64(deflateSync(strToU8(body), { level: 9 }));
  return s.length <= SHARE_LIMIT ? s : null;
}
export function decodeDeck(s: string): { name: string; cards: Card[] } | null {
  try {
    const j = JSON.parse(strFromU8(inflateSync(unb64(s.trim())))); if (!Array.isArray(j) || typeof j[0] !== "string") return null;
    const cards = j.slice(1).filter((x: unknown): x is string[] => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string" && !!x[0].trim() && !!x[1].trim()).slice(0, 2000).map((x) => newCard(x[0]!.slice(0, 2000), x[1]!.slice(0, 2000), typeof x[2] === "string" ? x[2].slice(0, 500) : ""));
    return { name: j[0].slice(0, 120) || "Shared deck", cards };
  } catch { return null; }
}

export const STARTER_DECKS: { name: string; pairs: [string, string][] }[] = [
  { name: "Indian states and capitals", pairs: [["Andhra Pradesh", "Amaravati"], ["Arunachal Pradesh", "Itanagar"], ["Assam", "Dispur"], ["Bihar", "Patna"], ["Chhattisgarh", "Raipur"], ["Goa", "Panaji"], ["Gujarat", "Gandhinagar"], ["Haryana", "Chandigarh"], ["Himachal Pradesh", "Shimla"], ["Jharkhand", "Ranchi"], ["Karnataka", "Bengaluru"], ["Kerala", "Thiruvananthapuram"], ["Madhya Pradesh", "Bhopal"], ["Maharashtra", "Mumbai"], ["Manipur", "Imphal"], ["Meghalaya", "Shillong"], ["Mizoram", "Aizawl"], ["Nagaland", "Kohima"], ["Odisha", "Bhubaneswar"], ["Punjab", "Chandigarh"], ["Rajasthan", "Jaipur"], ["Sikkim", "Gangtok"], ["Tamil Nadu", "Chennai"], ["Telangana", "Hyderabad"], ["Tripura", "Agartala"], ["Uttar Pradesh", "Lucknow"], ["Uttarakhand", "Dehradun"], ["West Bengal", "Kolkata"]] },
  { name: "World capitals", pairs: [["France", "Paris"], ["Japan", "Tokyo"], ["Brazil", "Brasília"], ["Canada", "Ottawa"], ["Australia", "Canberra"], ["Egypt", "Cairo"], ["Kenya", "Nairobi"], ["Argentina", "Buenos Aires"], ["Turkey", "Ankara"], ["Thailand", "Bangkok"], ["Germany", "Berlin"], ["Italy", "Rome"], ["Spain", "Madrid"], ["Nigeria", "Abuja"], ["Peru", "Lima"], ["Norway", "Oslo"], ["Poland", "Warsaw"], ["Vietnam", "Hanoi"], ["South Korea", "Seoul"], ["New Zealand", "Wellington"]] },
  { name: "Spanish basics", pairs: [["hello", "hola"], ["goodbye", "adiós"], ["please", "por favor"], ["thank you", "gracias"], ["yes", "sí"], ["no", "no"], ["water", "agua"], ["bread", "pan"], ["house", "casa"], ["friend", "amigo / amiga"], ["good morning", "buenos días"], ["how are you?", "¿cómo estás?"], ["I do not understand", "no entiendo"], ["where is the bathroom?", "¿dónde está el baño?"], ["one", "uno"], ["two", "dos"], ["three", "tres"], ["red", "rojo"], ["blue", "azul"], ["green", "verde"]] },
];
