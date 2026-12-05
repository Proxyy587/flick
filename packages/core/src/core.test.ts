import { describe, expect, it } from "vitest";
import { detectFile, Registry, searchTools, type ToolDefinition } from "./index";

const enc = (s: string) => new TextEncoder().encode(s);
const tool = (o: Partial<ToolDefinition> & { id: string; name: string }): ToolDefinition => ({
  description: "", category: "developer", keywords: [], accepts: { text: true }, options: [], processing: "local",
  run: async () => ({}), ...o,
});

describe("detectFile", () => {
  it("sniffs PNG by magic bytes, ignoring a wrong extension", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
    const d = detectFile("photo.txt", "text/plain", png);
    expect(d.kind).toBe("png");
    expect(d.mismatch).toBe(true);
  });
  it("detects PDF, JSON, CSV, SVG", () => {
    expect(detectFile("a.pdf", "application/pdf", enc("%PDF-1.7 ...")).kind).toBe("pdf");
    expect(detectFile("a.json", "application/json", enc('{"a":1}')).kind).toBe("json");
    expect(detectFile("a.csv", "text/csv", enc("a,b\n1,2\n3,4")).kind).toBe("csv");
    expect(detectFile("a.svg", "image/svg+xml", enc('<svg xmlns="x"></svg>')).kind).toBe("svg");
  });
  it("treats invalid JSON-looking text as text, binary junk as unknown", () => {
    expect(detectFile("a.json", "", enc("{not json")).kind).toBe("text");
    expect(detectFile("x.bin", "", new Uint8Array([0, 1, 2, 3, 0, 0, 9])).kind).toBe("unknown");
  });
  it("handles empty input", () => {
    expect(detectFile("e.txt", "text/plain", new Uint8Array()).kind).toBe("text");
  });
});

describe("Registry + search", () => {
  const r = new Registry().register(
    tool({ id: "json-formatter", name: "JSON Formatter", keywords: ["pretty", "validate"] }),
    tool({ id: "base64", name: "Base64 Encoder", keywords: ["encode"], description: "Encode text" }),
  );
  it("rejects duplicates and bad ids", () => {
    expect(() => r.register(tool({ id: "base64", name: "x" }))).toThrow(/Duplicate/);
    expect(() => r.register(tool({ id: "Bad_ID", name: "x" }))).toThrow(/Invalid/);
  });
  it("ranks name matches over keyword matches", () => {
    expect(searchTools(r.all(), "json")[0]?.id).toBe("json-formatter");
    expect(searchTools(r.all(), "pretty")[0]?.id).toBe("json-formatter");
    expect(searchTools(r.all(), "zzz")).toEqual([]);
    expect(searchTools(r.all(), "")).toEqual([]);
  });
  it("only offers tools that accept the detected file", () => {
    const rr = new Registry().register(tool({ id: "pdf-merge", name: "Merge", accepts: { mime: ["application/pdf"] } }));
    expect(rr.forFile({ kind: "pdf", mime: "application/pdf", mismatch: false })).toHaveLength(1);
    expect(rr.forFile({ kind: "png", mime: "image/png", mismatch: false })).toHaveLength(0);
    const any = new Registry().register(tool({ id: "any-file", name: "Any", accepts: { mime: ["*/*"] } }), tool({ id: "txt", name: "T", accepts: { text: true } }));
    expect(any.forFile({ kind: "png", mime: "image/png", mismatch: false }).map((t) => t.id)).toEqual(["any-file"]);
    expect(any.forFile({ kind: "json", mime: "application/json", mismatch: false }).map((t) => t.id)).toEqual(["any-file", "txt"]);
  });
});
