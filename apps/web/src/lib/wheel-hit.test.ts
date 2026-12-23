import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hitWheel, satPos } from "./wheel-hit";
import { allMoves, satellitesOf, wheelFor, type Kind } from "./actions";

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
    for (const [n, count] of [[2, 3], [6, 3], [6, 4], [7, 3], [8, 3], [8, 4], [9, 4], [7, 2], [8, 2]] as const) for (let cur = 0; cur < n; cur++) {   // groups of up to four fan out; bigger ones open a level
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

const ALL: Kind[] = ["image", "pdf", "video", "audio", "office", "json", "csv", "text", "zip", "other"];
it("at most nine slices on every level, and only groups of four or fewer fan out", () => {
  for (const k of ALL) for (const n of [1, 3]) {
    const list = wheelFor(k, n).actions; expect(list.length, k).toBeLessThanOrEqual(9);
    for (const a of allMoves(list)) { expect(a.menu?.length ?? 1, `${k} ${a.id}`).toBeGreaterThan(0); expect(a.menu?.length ?? 0, `${k} ${a.id}`).toBeLessThanOrEqual(9); expect(satellitesOf(a)?.length ?? 0).toBeLessThanOrEqual(4); }
    const ids = allMoves(list).map((a) => a.id); expect(new Set(ids).size, `${k} has a move twice`).toBe(ids.length);
  }
});

describe("desktop accepts every move the wheel can send", () => {
  it("files.rs lists each id", () => {
    const rs = readFileSync(new URL("../../../desktop/src-tauri/src/files.rs", import.meta.url), "utf8");
    const list = rs.slice(rs.indexOf("pub const ACTIONS"), rs.indexOf("];", rs.indexOf("pub const ACTIONS")));
    const moves = ALL.flatMap((k) => allMoves([...wheelFor(k, 1).actions, ...wheelFor(k, 3).actions])).filter((a) => a.mode !== "menu");
    for (const a of moves) expect(list, a.id).toContain(`"${a.id}"`);
    // A web page can open Flick with a link. Nothing that runs by itself may be started that way ("compress" is checked by file type instead).
    const instant = rs.slice(rs.indexOf("pub const INSTANT_ACTIONS"), rs.indexOf("];", rs.indexOf("pub const INSTANT_ACTIONS")));
    for (const a of moves) if ((a.mode === "instant" || a.mode === "system") && a.id !== "compress") expect(instant, a.id).toContain(`"${a.id}"`);
  });
});
