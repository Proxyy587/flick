import { describe, expect, it } from "vitest";
import { toAccelerator } from "../lib/accelerator";

const k = (o: Partial<KeyboardEvent>) => ({ key: "", code: "", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...o });
describe("toAccelerator", () => {
  it("builds the default shortcut", () => expect(toAccelerator(k({ key: " ", code: "Space", metaKey: true, shiftKey: true }))).toBe("Super+Shift+Space"));
  it("maps letters, digits and function keys", () => {
    expect(toAccelerator(k({ key: "k", code: "KeyK", ctrlKey: true, altKey: true }))).toBe("Control+Alt+K");
    expect(toAccelerator(k({ key: "1", code: "Digit1", metaKey: true }))).toBe("Super+1");
    expect(toAccelerator(k({ key: "F5", code: "F5", ctrlKey: true }))).toBe("Control+F5");
  });
  it("needs a modifier and a real key", () => {
    expect(toAccelerator(k({ key: "k", code: "KeyK" }))).toBeNull();
    expect(toAccelerator(k({ key: "Shift", code: "ShiftLeft", shiftKey: true }))).toBeNull();
    expect(toAccelerator(k({ key: "Dead", code: "IntlRo", ctrlKey: true }))).toBeNull();
  });
});
