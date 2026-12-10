import { describe, expect, it } from "vitest";
import { ASK_EVERY_MS, SUPPORT_INITIAL, askDue, onAnswer } from "./support";

const T0 = 1_700_000_000_000;

describe("support nudge schedule", () => {
  it("asks right at the start", () => expect(askDue(SUPPORT_INITIAL, T0)).toBe(true));
  it("then waits an hour after a dismissal", () => {
    const s = onAnswer(SUPPORT_INITIAL, "later", T0);
    expect(askDue(s, T0 + ASK_EVERY_MS - 1)).toBe(false);
    expect(askDue(s, T0 + ASK_EVERY_MS)).toBe(true);
  });
  it("a click means never again", () => {
    const s = onAnswer(SUPPORT_INITIAL, "support", T0);
    expect(askDue(s, T0 + 100 * ASK_EVERY_MS)).toBe(false);
  });
});
