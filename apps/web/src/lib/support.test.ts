import { describe, expect, it } from "vitest";
import { MAX_ASKS, MIN_GAP_MS, SUPPORT_INITIAL, gapFor, onAnswer, onRun, type SupportState } from "./support";

const T0 = 1_700_000_000_000;
const play = (s: SupportState, runs: number, now: number, rnd: () => number) => {
  let shownAt = -1; let st = s;
  for (let i = 0; i < runs; i++) { const r = onRun(st, now, rnd); st = r.state; if (r.show) { shownAt = i + 1; break; } }
  return { st, shownAt };
};

describe("support nudge schedule", () => {
  it("first ask lands between the 4th and 7th run, at random", () => {
    expect(gapFor(0, () => 0)).toBe(4); expect(gapFor(0, () => 0.999)).toBe(7);
    for (const r of [0, 0.3, 0.6, 0.99]) expect(play(SUPPORT_INITIAL, 20, T0, () => r).shownAt).toBe(gapFor(0, () => r));
  });
  it("never asks before the first threshold", () => {
    const { shownAt } = play(SUPPORT_INITIAL, 3, T0, () => 0); expect(shownAt).toBe(-1);
  });
  it("later asks are 12-25 runs apart", () => {
    expect(gapFor(1, () => 0)).toBe(12); expect(gapFor(2, () => 0.999)).toBe(25);
  });
  it("a click means never again", () => {
    const s = onAnswer({ ...SUPPORT_INITIAL, runs: 5, next: 5, shown: 0 }, "support", T0, () => 0);
    expect(s.done).toBe(true); expect(play(s, 500, T0 + 9e9, () => 0).shownAt).toBe(-1);
  });
  it("not now schedules a later ask; after the maximum asks it stops for good", () => {
    let s: SupportState = { ...SUPPORT_INITIAL, runs: 5, next: 5 }; let now = T0;
    for (let i = 0; i < MAX_ASKS; i++) { s = onAnswer(s, "later", now, () => 0); now += MIN_GAP_MS + 1; }
    expect(s.shown).toBe(MAX_ASKS); expect(s.done).toBe(true);
    expect(play(s, 500, now + 9e9, () => 0).shownAt).toBe(-1);
  });
  it("two asks are never closer than ten minutes, even with many runs", () => {
    const s = onAnswer({ ...SUPPORT_INITIAL, runs: 5, next: 5 }, "later", T0, () => 0); // next ask after 12 more runs
    expect(play(s, 40, T0 + 60_000, () => 0).shownAt).toBe(-1);
    expect(play(s, 40, T0 + MIN_GAP_MS + 1, () => 0).shownAt).toBeGreaterThan(0);
  });
});
