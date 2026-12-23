import { describe, expect, it } from "vitest";
import { allMoves, arrange, kindOfNames, wheelFor, type Kind } from "./actions";
import { findMoves, fitsWheel, homeKind, MAX_MOVES, toolMove } from "./wheel-moves";
import { getTool, tools } from "./catalog";
import { runEach } from "./run-each";

const KINDS: Kind[] = ["image", "pdf", "video", "audio", "office", "json", "csv", "text", "zip", "other"];

describe("built-in moves", () => {
  it("point at tools that exist and take that kind of file", () => {
    for (const k of KINDS) for (const n of [1, 3]) for (const a of allMoves(wheelFor(k, n).actions).filter((x) => x.mode !== "menu" && x.mode !== "system")) {
      const t = getTool(a.tool!);
      expect(t, a.tool).toBeDefined();
      for (const o of Object.keys(a.options ?? {})) expect(t!.options.map((f) => f.key), `${a.tool} ${o}`).toContain(o);
    }
  });
});

describe("your own moves", () => {
  it("only offers tools that can take the file", () => {
    for (const k of KINDS) for (const t of tools.filter((t) => fitsWheel(t, k))) expect(t.accepts.text || (t.accepts.mime?.length ?? 0) > 0, t.id).toBeTruthy();
    expect(findMoves("watermark", "image", new Set()).length).toBeGreaterThan(0);
    expect(findMoves("watermark", "pdf", new Set()).every((t) => t.accepts.mime!.some((m) => m === "application/pdf" || m === "*/*"))).toBe(true);
    expect(findMoves("", "image", new Set())).toEqual([]);
  });
  it("appear after the built-ins, can be reordered, and never pass nine", () => {
    const ids = tools.filter((t) => fitsWheel(t, "image")).map((t) => t.id).slice(0, 8);
    const spec = arrange(wheelFor("image", 1), { hidden: [], order: {}, added: { image: ids } });
    expect(spec.actions).toHaveLength(MAX_MOVES);
    const first = arrange(wheelFor("image", 1), { hidden: [], order: { image: [`tool:${ids[0]}`] }, added: { image: [ids[0]!] } });
    expect(first.actions[0]!.tool).toBe(ids[0]);
  });
  it("ignores a saved tool that no longer exists", () => {
    expect(arrange(wheelFor("pdf", 1), { hidden: [], order: {}, added: { pdf: ["gone-tool"] } }).actions).toHaveLength(wheelFor("pdf", 1).actions.length);
    expect(toolMove("gone-tool", "pdf")).toBeUndefined();
  });
  it("picks a home wheel for a tool page", () => {
    expect(homeKind(getTool("image-converter")!)).toBe("image");
    expect(homeKind(getTool("password-generator")!)).toBeUndefined();   // takes no file at all
  });
});

describe("several files", () => {
  it("three photos get the image wheel, a mix does not", () => {
    expect(kindOfNames(["a.jpg", "b.PNG", "c.webp"])).toBe("image");
    expect(kindOfNames(["a.jpg", "b.pdf"])).toBe("other");
    expect(kindOfNames([])).toBe("other");
  });
  it("runs a one-file tool once per file and keeps going past a bad one", async () => {
    const f = (name: string) => ({ name, type: "text/plain", size: 1, bytes: new Uint8Array(1) });
    const r = await runEach([f("a.json"), f("bad.json"), f("a.json")], ".csv", async (x) => { if (x.name === "bad.json") throw new Error("not JSON"); return { text: "x" }; });
    expect(r.files!.map((x) => x.name)).toEqual(["a.csv", "a (2).csv"]);
    expect(r.meta).toEqual({ "could not process": "bad.json" });
    await expect(runEach([f("bad.json")], ".csv", async () => { throw new Error("nope"); })).rejects.toThrow("bad.json: nope");
  });
});
