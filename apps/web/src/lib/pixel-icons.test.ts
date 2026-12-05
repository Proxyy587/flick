import { describe, expect, it } from "vitest";
import { GRID, ICONS, iconPath, type IconName } from "./pixel-icons";

describe("pixel icons", () => {
  for (const [name, rows] of Object.entries(ICONS)) {
    it(`${name} is a ${GRID}×${GRID} grid of . and #`, () => {
      expect(rows).toHaveLength(GRID);
      for (const r of rows) { expect(r).toHaveLength(GRID); expect(r).toMatch(/^[.#]+$/); }
      expect(iconPath(name as IconName).length).toBeGreaterThan(10);
    });
  }
});
