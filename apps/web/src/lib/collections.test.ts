import { expect, it } from "vitest";
import { COLLECTIONS } from "./collections";
import { getTool } from "./catalog";

it("every collection lists real tools, once each", () => {
  for (const c of COLLECTIONS) {
    for (const id of c.tools) expect(getTool(id), `${c.id}: ${id}`).toBeDefined();
    expect(new Set(c.tools).size).toBe(c.tools.length);
  }
});
