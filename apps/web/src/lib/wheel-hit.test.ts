import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hitWheel, satPos } from "./wheel-hit";
import { wheelFor, type Kind } from "./actions";

const at = (deg: number, r: number) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)] as const;

describe("hitWheel", () => {
  for (const size of [240, 320, 360]) for (const n of [2, 3, 5, 7, 9]) it(`finds every slice (${n} moves, ${size}px)`, () => {
    for (let a = 0; a < 360; a += 3) {
      const [x, y] = at(a, size * 0.38), h = hitWheel(x, y, size, n, [], -1);
      expect(h.i).toBe(Math.floor(((a + 180 / n) % 360) / (360 / n)));
    }
  });
  it("knows the centre from outside", () => {
    expect(hitWheel(0, 0, 320, 7, [], 2).zone).toBe("hub");
    expect(hitWheel(400, 0, 320, 7, [], 2)).toMatchObject({ i: -1, zone: "outside" });
  });
  it("reaches every satellite without losing the slice on the way, along a straight path", () => {
    for (const [n, count] of [[2, 3], [6, 3], [7, 3], [8, 3], [7, 2]] as const) for (let cur = 0; cur < n; cur++) {   // real menus have three choices
      const size = 320, k = size / 400, subs = Array.from({ length: n }, (_, i) => (i === cur ? count : 0));
      satPos(cur, n, count).forEach((p, j) => {
        const to = [p.x * k, p.y * k] as const, mid = at((cur * 360) / n, size * 0.38);
        for (let t = 0; t <= 1.001; t += 0.05) {
          const h = hitWheel(mid[0] + (to[0] - mid[0]) * t, mid[1] + (to[1] - mid[1]) * t, size, n, subs, cur);
          expect(h.i, `n=${n} count=${count} cur=${cur} j=${j} t=${t.toFixed(2)}`).toBe(cur);
        }
        expect(hitWheel(to[0], to[1], size, n, subs, cur)).toMatchObject({ s: j, zone: "sat" });
      });
    }
  });
});

it("no wheel menu is bigger than the three the fan is laid out for", () => {
  for (const k of ["image", "pdf", "json", "csv", "text", "zip", "other"] as Kind[]) for (const a of wheelFor(k, 1).actions) expect(a.menu?.length ?? 0).toBeLessThanOrEqual(3);
});

describe("desktop accepts every move the wheel can send", () => {
  it("files.rs lists each id", () => {
    const rs = readFileSync(new URL("../../../desktop/src-tauri/src/files.rs", import.meta.url), "utf8");
    const list = rs.slice(rs.indexOf("pub const ACTIONS"), rs.indexOf("];", rs.indexOf("pub const ACTIONS")));
    const kinds: Kind[] = ["image", "pdf", "json", "csv", "text", "zip", "other"];
    const ids = kinds.flatMap((k) => [...wheelFor(k, 1).actions, ...wheelFor(k, 3).actions]).flatMap((a) => [a, ...(a.menu ?? [])]).filter((a) => a.mode !== "menu").map((a) => a.id);
    for (const id of ids) expect(list, id).toContain(`"${id}"`);
  });
});
