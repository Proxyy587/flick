import { describe, expect, it } from "vitest";
import { ToolError } from "@gizmobit/core";
import { noopCtx } from "../util";
import { designMoreTools } from "./design";
import { fmt, parseAnyColor, toHex, contrastRatio } from "./design-color";
import { blobRadius, specimenLayout, snapToGrid, clampCss } from "./design";

const run = (id: string, text: string | undefined, opts: Record<string, string | number | boolean> = {}) => {
  const t = designMoreTools.find((x) => x.id === id)!;
  const o = Object.fromEntries(t.options.map((f) => [f.key, f.default]));
  return t.run({ text }, { ...o, ...opts }, noopCtx());
};
const fails = (id: string, text: string | undefined, opts = {}) => expect(run(id, text, opts)).rejects.toBeInstanceOf(ToolError);
const svgIn = (svg: string) => {
  const t = designMoreTools.find((x) => x.id === "svg-viewer")!;
  return t;
};

describe("registry", () => {
  it("has 28 unique, well-formed tools", () => {
    expect(designMoreTools.length).toBe(28);
    expect(new Set(designMoreTools.map((t) => t.id)).size).toBe(28);
    for (const t of designMoreTools) { expect(t.description.length).toBeLessThan(100); expect(t.keywords.length).toBeGreaterThanOrEqual(3); }
  });
});

describe("color maths", () => {
  it("round-trips known colours", () => {
    expect(toHex(parseAnyColor("rgb(255 0 0)"))).toBe("#ff0000");
    expect(toHex(parseAnyColor("hsl(120 100% 25%)"))).toBe("#008000");
    expect(toHex(parseAnyColor("#f00"))).toBe("#ff0000");
    expect(contrastRatio(parseAnyColor("#000"), parseAnyColor("#fff"))).toBeCloseTo(21, 5);
  });
});

describe("color-picker", () => {
  it("converts red to every format", async () => {
    const r = (await run("color-picker", "#ff0000")).text!;
    expect(r).toContain("hsl(0 100% 50%)");
    expect(r).toContain("rgb(255, 0, 0)");
    expect(r).toContain("hsv(0 100% 100%)");
    expect(r).toMatch(/oklch\(62\.8\d?% 0\.25\d+ 29\.\d+\)/);
  });
  it("rejects nonsense", () => fails("color-picker", "not a colour"));
});

describe("palette-generator", () => {
  it("builds a scale with the base at 500", async () => {
    const r = (await run("palette-generator", "#3b82f6")).text!;
    expect(r).toContain("--color-500: #3b82f6;");
    expect(r).toContain("--color-50:");
    expect(r).toContain("--color-950:");
  });
  it("complementary gives the opposite hue", async () => {
    expect((await run("palette-generator", "#ff0000", { mode: "complementary" })).text).toContain("--color-2: #00ffff;");
  });
  it("fails on a bad colour", () => fails("palette-generator", "zzz"));
});

describe("gradient generator", () => {
  it("makes linear, radial and conic", async () => {
    expect((await run("css-gradient-generator", "")).text).toContain("linear-gradient(135deg, #ff6a00, #ee0979)");
    expect((await run("css-gradient-generator", "red, rgb(0 0 255) 60%", { type: "radial" })).text).toContain("radial-gradient(circle at center, red, rgb(0 0 255) 60%)");
    expect((await run("css-gradient-generator", "#000, #fff", { type: "conic", angle: 90 })).text).toContain("conic-gradient(from 90deg at center");
  });
  it("needs two stops and valid colours", async () => {
    await fails("css-gradient-generator", "#fff");
    await fails("css-gradient-generator", "#fff, #12");
  });
});

describe("box-shadow-generator", () => {
  it("single layer", async () => {
    expect((await run("box-shadow-generator", "")).text).toBe("box-shadow: 0 4px 8px 0 rgba(0, 0, 0, 0.2);");
  });
  it("layers double in size", async () => {
    const t = (await run("box-shadow-generator", "", { layers: 3, y: 8, blur: 16 })).text!;
    expect(t.split("\n").length).toBe(3);
    expect(t).toContain("2px");
  });
  it("rejects a bad opacity", () => fails("box-shadow-generator", "", { opacity: 3 }));
});

describe("border-radius-generator", () => {
  it("reduces shorthand", async () => {
    expect((await run("border-radius-generator", "")).text).toBe("border-radius: 16px;");
    expect((await run("border-radius-generator", "", { tl: 10, tr: 20, br: 10, bl: 20 })).text).toBe("border-radius: 10px 20px;");
    expect((await run("border-radius-generator", "", { tl: 1, tr: 2, br: 3, bl: 4, unit: "%" })).text).toBe("border-radius: 1% 2% 3% 4%;");
  });
  it("rejects out of range", () => fails("border-radius-generator", "", { tl: -5 }));
});

describe("contrast-checker", () => {
  it("black on white is 21", async () => {
    const r = await run("contrast-checker", "");
    expect(r.meta!.Ratio).toBe("21.00:1");
    expect(r.text).toContain("Normal text, AAA (7)    Pass");
  });
  it("grey on white fails AA text", async () => {
    const r = await run("contrast-checker", "", { fg: "#999999" });
    expect(r.meta!["AA text"]).toBe("Fail");
  });
  it("bad colour fails", () => fails("contrast-checker", "", { fg: "nope" }));
});

describe("type-scale-generator", () => {
  it("major third from 16px", async () => {
    const t = (await run("type-scale-generator", "")).text!;
    expect(t).toContain("--step-0: 1rem;");
    expect(t).toContain("--step-1: 1.25rem;");
    expect(t).toContain("--step--1: 0.8rem;");
  });
  it("rejects ratio 1", () => fails("type-scale-generator", "", { custom: 0, ratio: "1" }));
});

describe("font-pairing", () => {
  it("filters by style and name", async () => {
    const r = await run("font-pairing", "", { mood: "technical" });
    expect(r.text).toContain("JetBrains Mono");
    expect(r.text).not.toContain("Playfair");
    expect((await run("font-pairing", "inter")).text).toContain("--font-body:");
  });
  it("fails when nothing matches", () => fails("font-pairing", "zzzzqq"));
});

describe("font-preview", () => {
  it("lays out a specimen (pure part)", () => {
    const l = specimenLayout("Hello", [48, 24]);
    expect(l.lines.length).toBe(5);
    expect(l.lines[4]!.y).toBeGreaterThan(l.lines[3]!.y);
    expect(l.height).toBeGreaterThan(l.lines[4]!.y);
  });
  it("rejects a non-font file and a missing file", async () => {
    const t = designMoreTools.find((x) => x.id === "font-preview")!;
    await expect(t.run({}, { sample: "x", width: 1200 }, noopCtx())).rejects.toBeInstanceOf(ToolError);
    await expect(t.run({ files: [{ name: "a.png", type: "image/png", size: 1, bytes: new Uint8Array(1) }] }, { sample: "x", width: 1200 }, noopCtx())).rejects.toBeInstanceOf(ToolError);
  });
});

const DIRTY = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" viewBox="0 0 24 12" width="48" height="24" onload="alert(1)">
<!-- hi --><metadata>junk</metadata><script>alert(1)</script><g id="unused" inkscape:label="x"><a href="javascript:alert(1)"><rect width="10" height="5" onclick="x()" fill="red"/></a><image href="https://evil.example/x.png"/></g>
<path d="M 10.12345 20.98765 L 0.5000 -3.14159 Z"/><foreignObject><div>x</div></foreignObject></svg>`;

describe("svg tools", () => {
  it("viewer strips scripts, handlers and external refs", async () => {
    const r = await run("svg-viewer", DIRTY);
    const out = new TextDecoder().decode(r.files![0]!.bytes);
    expect(out).not.toMatch(/script|onload|onclick|javascript|evil|foreignObject|DOCTYPE|ENTITY/i);
    expect(out).toContain("<rect");
    expect(r.files![0]!.name).toBe("image-safe.svg");
    expect(r.meta!.Removed).toBeGreaterThan(3);
  });
  it("viewer reports clean SVGs as clean", async () => {
    expect((await run("svg-viewer", '<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>')).text).toContain("Nothing risky");
  });
  it("viewer catches entity-obfuscated javascript URLs", async () => {
    const r = await run("svg-viewer", '<svg><a href="jav&#x61;script:alert(1)"><rect/></a></svg>');
    expect(new TextDecoder().decode(r.files![0]!.bytes)).not.toMatch(/javascript/i);
  });
  it("viewer and others reject non-SVG and empty input", async () => {
    for (const id of ["svg-viewer", "svg-optimizer", "svg-inspector"]) { await fails(id, "<html></html>"); await fails(id, ""); }
  });
  it("optimizer minifies and drops editor data", async () => {
    const r = await run("svg-optimizer", DIRTY.replace(/<script>.*?<\/script>/, ""));
    const t = r.text!;
    expect(t).not.toMatch(/inkscape|metadata|<!--|DOCTYPE|<\?xml|id="unused"/);
    expect(t).toContain('d="M10.12 20.99L.5-3.14Z"');
    expect(t.length).toBeLessThan(DIRTY.length);
    expect(r.files![0]!.name).toBe("image.min.svg");
  });
  it("optimizer keeps referenced ids", async () => {
    const t = (await run("svg-optimizer", '<svg><defs><linearGradient id="g"/></defs><rect fill="url(#g)"/><circle id="z"/></svg>')).text!;
    expect(t).toContain('id="g"');
    expect(t).not.toContain('id="z"');
    expect(t).toContain("<linearGradient");
  });
  it("inspector reads facts", async () => {
    const r = await run("svg-inspector", DIRTY);
    expect(r.text).toContain("viewBox  0 0 24 12");
    expect(r.text).toContain("Rendered size  48 x 24");
    expect(r.text).toContain("rect: 1");
    expect(r.text).toContain("Risky parts found");
    expect(r.text).toContain("https://evil.example/x.png");
  });
  it("inspector derives size from viewBox", async () => {
    expect((await run("svg-inspector", '<svg viewBox="0 0 100 50"></svg>')).meta!.Size).toBe("100 x 50");
  });
});

describe("spacing-scale-generator", () => {
  it("4px linear scale in rem", async () => {
    const t = (await run("spacing-scale-generator", "")).text!;
    expect(t).toContain("--space-1: 0.25rem; /* 4px */");
    expect(t).toContain("--space-0-5: 0.125rem;");
  });
  it("rejects bad base", () => fails("spacing-scale-generator", "", { base: 0 }));
});

describe("text-shadow-generator", () => {
  it("styles", async () => {
    expect((await run("text-shadow-generator", "", { style: "neo-brutal" })).text).toBe("text-shadow: 4px 4px 0 rgb(0, 0, 0);");
    expect((await run("text-shadow-generator", "", { style: "3d", size: 3 })).text!.split(", ").filter((s) => s.includes("0 rgb")).length).toBe(3);
    expect((await run("text-shadow-generator", "", { style: "glow", color: "#0ff" })).text).toContain("0 0 1px");
  });
  it("rejects unknown style", () => fails("text-shadow-generator", "", { style: "bogus" }));
});

describe("glass, neumorphism, neo-brutalism", () => {
  it("glass has blur and webkit prefix", async () => {
    const t = (await run("glassmorphism-generator", "")).text!;
    expect(t).toContain("backdrop-filter: blur(12px) saturate(140%);");
    expect(t).toContain("-webkit-backdrop-filter");
    expect(t).toContain("background: rgba(255, 255, 255, 0.25);");
  });
  it("neumorphism raised and pressed", async () => {
    expect((await run("neumorphism-generator", "")).text).toContain("box-shadow: 8px 8px 16px");
    expect((await run("neumorphism-generator", "", { shape: "pressed" })).text).toContain("inset 8px 8px 16px");
    expect((await run("neumorphism-generator", "")).text).toContain("-8px -8px 16px");
  });
  it("neo-brutalism has hard shadow and hover", async () => {
    const t = (await run("neo-brutalism-generator", "")).text!;
    expect(t).toContain("box-shadow: 6px 6px 0 #000000;");
    expect(t).toContain(".card:hover");
    expect(t).toContain("color: #000000;");
  });
  it("fail on bad colours or ranges", async () => {
    await fails("glassmorphism-generator", "", { tint: "x" });
    await fails("neumorphism-generator", "", { intensity: 2 });
    await fails("neo-brutalism-generator", "", { bw: 99 });
  });
});

describe("css-button-generator", () => {
  it("all styles include hover and focus", async () => {
    for (const style of ["solid", "outline", "soft", "neo-brutal"]) {
      const t = (await run("css-button-generator", "", { style })).text!;
      expect(t).toContain(".btn:hover");
      expect(t).toContain(".btn:focus-visible");
    }
    expect((await run("css-button-generator", "", { style: "neo-brutal" })).text).toContain("box-shadow: 4px 4px 0 #000000;");
    expect((await run("css-button-generator", "", { style: "solid", color: "#ffffff" })).text).toContain("color: #000000;");
  });
  it("rejects unknown style", () => fails("css-button-generator", "", { style: "x" }));
});

describe("css-blob-generator", () => {
  it("is seedable and bounded", async () => {
    expect(blobRadius(7)).toBe(blobRadius(7));
    expect(blobRadius(7)).not.toBe(blobRadius(8));
    for (const n of blobRadius(3).match(/\d+/g)!.map(Number)) { expect(n).toBeGreaterThanOrEqual(30); expect(n).toBeLessThanOrEqual(70); }
    const t = (await run("css-blob-generator", "", { seed: 5 })).text!;
    expect(t).toContain("width: 240px;");
    expect(t).toMatch(/border-radius: (\d+% ){3}\d+% \/ (\d+% ){3}\d+%;/);
  });
  it("rejects huge size", () => fails("css-blob-generator", "", { size: 99999 }));
});

describe("css-noise-generator", () => {
  it("makes a decodable data URI", async () => {
    const t = (await run("css-noise-generator", "")).text!;
    const m = t.match(/url\("data:image\/svg\+xml,([^"]+)"\)/)!;
    const svg = decodeURIComponent(m[1]!);
    expect(svg).toContain("feTurbulence");
    expect(svg).toContain("baseFrequency='0.8'");
  });
  it("rejects bad strength", () => fails("css-noise-generator", "", { opacity: 0 }));
});

describe("clamp tools", () => {
  it("known-answer clamp", async () => {
    expect(clampCss(16, 32, 320, 1280, 16).css).toBe("clamp(1rem, 0.6667rem + 1.6667vw, 2rem)");
    expect((await run("css-clamp-generator", "")).text).toBe("font-size: clamp(1rem, 0.6667rem + 1.6667vw, 2rem);");
    expect((await run("css-clamp-generator", "", { prop: "padding" })).text).toMatch(/^padding: /);
    expect(clampCss(20, 20, 320, 1280, 16).css).toBe("1.25rem");
  });
  it("rejects reversed widths", () => fails("css-clamp-generator", "", { minVw: 1280, maxVw: 320 }));
  it("responsive font table", async () => {
    const t = (await run("responsive-font-calculator", "")).text!;
    expect(t).toContain("font-size: clamp(");
    expect(t).toContain("320px screen  ->  18px");
    expect(t).toContain("1920px screen  ->  40px");
    expect(t).toContain("line-height: 1.3;");
  });
});

describe("px-rem-em-converter", () => {
  it("converts", async () => {
    expect((await run("px-rem-em-converter", "24px")).text).toBe("24px = 24px = 1.5rem = 1.5em = 18pt");
    expect((await run("px-rem-em-converter", "2rem, 12pt", { root: 10 })).text).toContain("2rem = 20px");
    expect((await run("px-rem-em-converter", "12pt")).text).toContain("= 16px");
  });
  it("rejects junk and empty", async () => { await fails("px-rem-em-converter", "abc"); await fails("px-rem-em-converter", ""); });
});

describe("viewport-unit-calculator", () => {
  it("converts both ways", async () => {
    const t = (await run("viewport-unit-calculator", "50vw 10vmin 720px")).text!;
    expect(t).toContain("50vw = 720px");
    expect(t).toContain("10vmin = 90px");
    expect(t).toContain("720px = 50vw = 80vh");
  });
  it("rejects junk", () => fails("viewport-unit-calculator", "50em"));
});

describe("pixel-grid-calculator", () => {
  it("snaps", async () => {
    expect(snapToGrid(13, 8, "nearest")).toBe(16);
    expect((await run("pixel-grid-calculator", "13 20 150")).text).toBe("13 -> 16  (+3)\n20 -> 24  (+4)\n150 -> 152  (+2)");
    expect((await run("pixel-grid-calculator", "17", { mode: "down" })).text).toBe("17 -> 16  (-1)");
    expect((await run("pixel-grid-calculator", "16", { mode: "up" })).text).toBe("16 -> 16  (+0)");
  });
  it("rejects non-numbers", () => fails("pixel-grid-calculator", "a b"));
});

describe("golden-ratio-calculator", () => {
  it("splits 100", async () => {
    const t = (await run("golden-ratio-calculator", "100")).text!;
    expect(t).toContain("Longer  61.8034");
    expect(t).toContain("Shorter 38.1966");
    expect(t).toContain("+1  161.803");
  });
  it("from the longer part", async () => {
    expect((await run("golden-ratio-calculator", "100", { as: "long", scale: false })).text).toContain("Whole   161.8034");
    expect((await run("golden-ratio-calculator", "100", { as: "short", scale: false })).text).toContain("Longer  161.8034");
  });
  it("rejects zero", () => fails("golden-ratio-calculator", "0"));
});

describe("css-pattern-generator", () => {
  it("each pattern yields css", async () => {
    for (const kind of ["dots", "grid", "lines", "stripes", "checker", "zigzag"]) {
      const t = (await run("css-pattern-generator", "", { kind })).text!;
      expect(t).toContain("background-color: #f8fafc;");
      expect(t).toContain("background-image:");
    }
    expect((await run("css-pattern-generator", "", { kind: "dots" })).text).toContain("radial-gradient(circle, #94a3b8 2px, transparent 2px)");
  });
  it("rejects unknown pattern", () => fails("css-pattern-generator", "", { kind: "x" }));
});

describe("dpi-print-size", () => {
  it("pixels to print size", async () => {
    const t = (await run("dpi-print-size", "3000x2000")).text!;
    expect(t).toContain("10 in = 25.4 cm");
    expect(t).toContain("6.667 in = 16.93 cm");
  });
  it("inches to pixels", async () => {
    const t = (await run("dpi-print-size", "4x6", { unit: "in" })).text!;
    expect(t).toContain("width  1200 px");
    expect(t).toContain("height 1800 px");
  });
  it("rejects bad input", async () => { await fails("dpi-print-size", "big"); await fails("dpi-print-size", "0x10"); });
});
void svgIn; void fmt;
