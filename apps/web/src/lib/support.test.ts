import { describe, expect, it } from "vitest";
import { MAX_WAIT_MS, STEP_MS, SUPPORT_INITIAL, askDue, onAnswer, waitAfter } from "./support";

const T0 = 1_700_000_000_000;

describe("support nudge schedule", () => {
  it("asks right at the start", () => expect(askDue(SUPPORT_INITIAL, T0)).toBe(true));
  it("waits 15, 30, 45 minutes, then caps at an hour", () => {
    expect([1, 2, 3, 4, 9].map(waitAfter)).toEqual([STEP_MS, 2 * STEP_MS, 3 * STEP_MS, MAX_WAIT_MS, MAX_WAIT_MS]);
  });
  it("each dismissal lengthens the wait", () => {
    let s = onAnswer(SUPPORT_INITIAL, "later", T0);
    expect(askDue(s, T0 + STEP_MS - 1)).toBe(false);
    expect(askDue(s, T0 + STEP_MS)).toBe(true);
    s = onAnswer(s, "later", T0 + STEP_MS);
    expect(askDue(s, T0 + 2 * STEP_MS)).toBe(false);
    expect(askDue(s, T0 + 3 * STEP_MS)).toBe(true);
  });
  it("a click means never again", () => {
    const s = onAnswer(SUPPORT_INITIAL, "support", T0);
    expect(askDue(s, T0 + 100 * MAX_WAIT_MS)).toBe(false);
  });
});
