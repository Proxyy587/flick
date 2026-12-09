import { describe, expect, it } from "vitest";
import { STARTER_DECKS, answerVariants, buildQueue, cardsFromCsv, checkAnswer, decodeDeck, deckStats, detectSep, encodeDeck, freshMemory, grade, levenshtein, makeQuiz, matchTiles, newCard, nextLabel, norm, parseCards, parseCsv, rng, schedule, shuffle, toCsv, toTsv, type Card, type Memory } from "./study-lib";

const deck = (n: number): Card[] => Array.from({ length: n }, (_, i) => newCard(`term ${i}`, `answer ${i}`));
const NOW = 1_700_000_000_000, DAY = 86_400_000;

describe("import and export", () => {
  it("detects the separator and parses one card per line", () => {
    expect(detectSep("a\tb\nc\td")).toBe("\t"); expect(detectSep("cat - gato\ndog - perro")).toBe(" - "); expect(detectSep("Paris: France")).toBe(":");
    const r = parseCards("cat - gato\n\ndog - perro\nnonsense line\n - empty front\nfish - "); expect(r.cards.map((c) => [c.front, c.back])).toEqual([["cat", "gato"], ["dog", "perro"]]); expect(r.skipped).toBe(3);
    expect(parseCards("a,b,c", ",").cards[0]!.back).toBe("b,c");               // only the first separator splits
  });
  it("exports and re-imports CSV, including commas, quotes and line breaks", () => {
    const cards = [newCard("a, b", 'say "hi"'), newCard("two\nlines", "x", "a hint")], csv = toCsv(cards);
    expect(csv.split("\n")[0]).toBe('"a, b","say ""hi"""'); const back = cardsFromCsv(csv).cards;
    expect(back.map((c) => [c.front, c.back, c.hint])).toEqual([["a, b", 'say "hi"', ""], ["two\nlines", "x", "a hint"]]);
    expect(parseCsv('a,"b\r\nc",d\r\ne,f,g')).toEqual([["a", "b\r\nc", "d"], ["e", "f", "g"]]); expect(cardsFromCsv("onlyone\n,x\n").skipped).toBe(2); expect(toCsv([])).toBe("");
  });
  it("exports TSV with tabs and line breaks flattened", () => { expect(toTsv([newCard("a\tb", "c\nd")])).toBe("a b\tc d\n"); });
});

describe("schedule", () => {
  const m0 = freshMemory(NOW);
  it("good grows 1 day, 3 days, then by the ease", () => {
    const a = schedule(m0, "good", NOW); expect(a.interval).toBe(1); expect(a.due).toBe(NOW + DAY);
    const b = schedule(a, "good", NOW + DAY); expect(b.interval).toBe(3); const c = schedule(b, "good", NOW + 4 * DAY); expect(c.interval).toBe(Math.round(3 * 2.5)); expect(c.reps).toBe(3);
  });
  it("again resets to ten minutes, lowers the ease (never under 1.3) and counts a lapse", () => {
    let m: Memory = { ...m0, interval: 20, reps: 5 }; m = schedule(m, "again", NOW); expect(m.due).toBe(NOW + 600_000); expect(m.reps).toBe(0); expect(m.lapses).toBe(1); expect(m.ease).toBeCloseTo(2.3, 5);
    for (let i = 0; i < 20; i++) m = schedule(m, "again", NOW); expect(m.ease).toBe(1.3);
  });
  it("hard is slower than good and easy is faster, and intervals never shrink on a pass", () => {
    const base: Memory = { ease: 2.5, interval: 10, reps: 4, lapses: 0, due: NOW, last: NOW - DAY };
    const h = schedule(base, "hard", NOW), g = schedule(base, "good", NOW), e = schedule(base, "easy", NOW);
    expect(h.interval).toBeLessThan(g.interval); expect(e.interval).toBeGreaterThan(g.interval); expect(h.interval).toBeGreaterThanOrEqual(10); expect(e.ease).toBeGreaterThan(base.ease); expect(h.ease).toBeLessThan(base.ease);
  });
  it("labels what a grade would mean", () => { const m = freshMemory(NOW); expect(nextLabel(m, "again", NOW)).toBe("10 min"); expect(nextLabel(m, "good", NOW)).toBe("1 day"); expect(nextLabel(m, "easy", NOW)).toBe("4 days"); expect(nextLabel({ ...m, interval: 60, reps: 6 }, "good", NOW)).toMatch(/month/); });
});

describe("queue and stats", () => {
  it("lists due cards oldest first and caps new cards", () => {
    const cards = deck(6), mem: Record<string, Memory> = {
      [cards[0]!.id]: { ...freshMemory(NOW), last: NOW - 3 * DAY, due: NOW - 2 * DAY, interval: 1 }, [cards[1]!.id]: { ...freshMemory(NOW), last: NOW - 3 * DAY, due: NOW - 5 * DAY, interval: 1 }, [cards[2]!.id]: { ...freshMemory(NOW), last: NOW - DAY, due: NOW + 2 * DAY, interval: 3 } };
    const q = buildQueue(cards, mem, NOW, 2); expect(q.due.map((c) => c.id)).toEqual([cards[1]!.id, cards[0]!.id]); expect(q.fresh.map((c) => c.id)).toEqual([cards[3]!.id, cards[4]!.id]);
    expect(buildQueue(cards, mem, NOW, 0).fresh).toEqual([]);
    expect(deckStats(cards, { ...mem, [cards[2]!.id]: { ...mem[cards[2]!.id]!, interval: 30 } }, NOW)).toEqual({ total: 6, fresh: 3, learning: 2, mastered: 1, due: 2 });
  });
});

describe("answers", () => {
  it("normalises case, accents and punctuation", () => { expect(norm("  Café  au-lait! ")).toBe("cafe au lait"); expect(norm("¿Cómo estás?")).toBe("como estas"); expect(levenshtein("kitten", "sitting")).toBe(3); expect(levenshtein("", "ab")).toBe(2); });
  it("accepts alternatives and optional text, and calls near misses close", () => {
    expect(answerVariants("amigo / amiga")).toEqual(expect.arrayContaining(["amigo", "amiga"])); expect(answerVariants("the (big) house")).toEqual(expect.arrayContaining(["the big house", "the house"]));
    expect(checkAnswer("AMIGA", "amigo / amiga")).toBe("correct"); expect(checkAnswer("cafe", "Café")).toBe("correct"); expect(checkAnswer("Thiruvananthapurm", "Thiruvananthapuram")).toBe("close");
    expect(checkAnswer("cat", "cot")).toBe("wrong");                          // too short to forgive a slip
    expect(checkAnswer("", "x")).toBe("wrong"); expect(checkAnswer("paris", "Paris")).toBe("correct");
  });
});

describe("quizzes", () => {
  it("shuffles without losing items and is repeatable with a seed", () => { const a = [1, 2, 3, 4, 5, 6]; expect(shuffle(a, rng(7)).sort()).toEqual(a); expect(shuffle(a, rng(7))).toEqual(shuffle(a, rng(7))); expect(a).toEqual([1, 2, 3, 4, 5, 6]); });
  it("builds choice questions with the right answer and three different distractors", () => {
    const cards = deck(10), qs = makeQuiz(cards, { count: 5, types: ["choice"], direction: "front" }, rng(1)); expect(qs).toHaveLength(5);
    for (const q of qs) { expect(q.type).toBe("choice"); expect(q.options).toHaveLength(4); expect(new Set(q.options).size).toBe(4); expect(q.options).toContain(q.answer); expect(q.prompt).toMatch(/^term/); expect(grade(q, q.answer)).toBe("correct"); expect(grade(q, "nope")).toBe("wrong"); }
    expect(new Set(qs.map((q) => q.cardId)).size).toBe(5);
  });
  it("reverses on request, mixes both directions, and limits to chosen cards", () => {
    const cards = deck(8), rev = makeQuiz(cards, { count: 3, types: ["type"], direction: "back" }, rng(2)); for (const q of rev) { expect(q.prompt).toMatch(/^answer/); expect(q.answer).toMatch(/^term/); expect(q.reversed).toBe(true); }
    const both = makeQuiz(cards, { count: 8, types: ["type"], direction: "both" }, rng(3)); expect(new Set(both.map((q) => q.reversed)).size).toBe(2);
    expect(makeQuiz(cards, { count: 9, types: ["type"], direction: "front", onlyIds: [cards[0]!.id, cards[1]!.id] }).map((q) => q.cardId).sort()).toEqual([cards[0]!.id, cards[1]!.id].sort());
  });
  it("falls back to typing when a deck is too small for choices, and handles true or false", () => {
    const two = deck(2); expect(makeQuiz(two, { count: 2, types: ["choice"], direction: "front" }, rng(4)).every((q) => q.type === "tf")).toBe(true);
    expect(makeQuiz(two, { count: 2, types: ["choice", "type"], direction: "front" }, rng(4)).every((q) => q.type === "type")).toBe(true);
    expect(makeQuiz(deck(1), { count: 3, types: ["choice"], direction: "front" })[0]!.type).toBe("type");
    const tf = makeQuiz(deck(6), { count: 6, types: ["tf"], direction: "front" }, rng(5)); for (const q of tf) { expect(q.type).toBe("tf"); expect(grade(q, q.truth!)).toBe("correct"); expect(grade(q, !q.truth)).toBe("wrong"); if (!q.truth) expect(q.statement).not.toBe(q.answer); }
    expect(makeQuiz([], { count: 3, types: ["type"], direction: "front" })).toEqual([]);
  });
  it("does not offer a distractor that equals the answer, even in another spelling", () => {
    const cards = [newCard("a", "Paris"), newCard("b", "paris!"), newCard("c", "Rome"), newCard("d", "Oslo"), newCard("e", "Lima"), newCard("f", "Cairo")];
    for (const q of makeQuiz(cards, { count: 6, types: ["choice"], direction: "front" }, rng(9))) expect(q.options!.filter((o) => norm(o) === norm(q.answer))).toHaveLength(1);
  });
  it("builds matching tiles: every card twice, front and back", () => { const t = matchTiles(deck(10), 6, rng(1)); expect(t).toHaveLength(12); for (const id of new Set(t.map((x) => x.cardId))) expect(t.filter((x) => x.cardId === id).map((x) => x.side).sort()).toEqual(["back", "front"]); });
});

describe("sharing", () => {
  it("round-trips a deck through a link and rejects junk", () => {
    const d = { name: "Mixed ₹ — हिन्दी", cards: [newCard("नमस्ते", "hello"), newCard("q", "a", "hint")] }, s = encodeDeck(d)!;
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/); const back = decodeDeck(s)!; expect(back.name).toBe(d.name); expect(back.cards.map((c) => [c.front, c.back, c.hint])).toEqual([["नमस्ते", "hello", ""], ["q", "a", "hint"]]);
    expect(decodeDeck("not a deck")).toBeNull(); expect(decodeDeck("")).toBeNull();
    const huge = { name: "big", cards: Array.from({ length: 3000 }, (_, i) => newCard(`front ${i} ${Math.random()}`, `back ${i} ${Math.random()}`)) }; expect(encodeDeck(huge)).toBeNull();
  });
});

describe("starter decks", () => { it("have unique fronts, no blanks and enough cards for a quiz", () => { for (const d of STARTER_DECKS) { expect(d.pairs.length).toBeGreaterThanOrEqual(20); expect(new Set(d.pairs.map((p) => p[0])).size).toBe(d.pairs.length); for (const [a, b] of d.pairs) { expect(a.trim()).toBeTruthy(); expect(b.trim()).toBeTruthy(); } } expect(STARTER_DECKS[0]!.pairs).toHaveLength(28); }); });
