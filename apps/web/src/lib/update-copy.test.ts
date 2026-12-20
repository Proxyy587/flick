import { describe, expect, it } from "vitest";
import { updateCopy } from "../lib/update-copy";

describe("update popup copy", () => {
  it("asks first for a big update and says it restarts", () => {
    const c = updateCopy({ version: "0.2.0", current: "0.1.2", big: true });
    expect(c.title).toMatch(/big update/); expect(c.body).toMatch(/asking first/); expect(c.cta).toBe("Update now");
  });
  it("is short for a small update", () => {
    const c = updateCopy({ version: "0.1.3", current: "0.1.2", big: false });
    expect(c.title).toMatch(/0\.1\.3 is ready/); expect(c.cta).toBe("Update and restart");
  });
});
