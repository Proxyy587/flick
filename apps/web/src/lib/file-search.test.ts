import { describe, expect, it } from "vitest";
import { detectFile, type DetectedKind } from "@flick/core";
import { liteRegistry as registry } from "@flick/tools/src/lite";
import { searchForFile, starters, STARTERS } from "./file-search";

const head: Record<string, string> = { "a.png": "\x89PNG\r\n\x1a\n\0\0\0\rIHDR", "a.pdf": "%PDF-1.7\n", "a.mp4": "\0\0\0\x18ftypmp42", "a.mp3": "ID3\x03\0\0\0\0\0\0", "a.csv": "a,b\n1,2\n", "a.json": '{"a":1}', "a.txt": "hello there" };
const open = (name: string) => { const det = detectFile(name, "", Uint8Array.from(head[name]!, (c) => c.charCodeAt(0))); return { det, tools: registry.forFile(det) }; };
const top = (name: string, q: string) => searchForFile(open(name).tools, q, open(name).det.kind).map((t) => t.id);

describe("search for a dropped file", () => {
  it.each([["a.png", "make it smaller", "image-compressor"], ["a.png", "reduce size", "image-compressor"], ["a.png", "remove the background", "background-remover"], ["a.png", "convert to jpg", "png-to-jpg"],
    ["a.pdf", "shrink this pdf", "pdf-compress"], ["a.pdf", "turn into word", "pdf-to-word"], ["a.pdf", "combine", "pdf-merge"], ["a.pdf", "sign", "pdf-sign"],
    ["a.mp4", "cut", "trim-video"], ["a.mp4", "make smaller", "compress-video"], ["a.mp3", "cut", "audio-trimmer"], ["a.csv", "to json", "csv-to-json"]])("%s: %s finds %s", (f, q, id) => { expect(top(f, q).slice(0, 3)).toContain(id); });
  it("offers only tools that open the file", () => { const { tools } = open("a.pdf"); for (const t of searchForFile(tools, "convert", "pdf")) expect(tools).toContain(t); });
  it("puts the usual tool before its special cases", () => { expect(top("a.png", "make it smaller")[0]).toBe("image-compressor"); expect(top("a.pdf", "make it smaller")[0]).toBe("pdf-compress"); });
  it("finds nothing for nonsense", () => { expect(top("a.png", "zzzz")).toEqual([]); });
  it("starts with a few jobs, and every listed one exists and opens that file", () => {
    for (const f of Object.keys(head)) { const { det, tools } = open(f); expect(starters(tools, det.kind).length, f).toBeGreaterThan(1); expect(starters(tools, det.kind).length).toBeLessThanOrEqual(4);
      for (const id of STARTERS[det.kind as DetectedKind] ?? []) expect(tools.map((t) => t.id), `${f} ${id}`).toContain(id); }
  });
});
