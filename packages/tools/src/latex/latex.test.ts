import { describe, expect, it } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseLatexLog, unwrapLog } from "./log";
import { cleanPath, detectMain, fromZip, toZip, uniquePath, isTextPath } from "./project";
import { bibKeys, labelsIn, missingFiles, outline, referencedFiles, wordCount } from "./symbols";
import { TEMPLATES } from "./templates";

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");

describe("parseLatexLog", () => {
  it("reads -file-line-error logs: file, line, message", () => {
    const d = parseLatexLog(fx("file-line-error.log"));
    expect(d.filter((x) => x.severity === "error")).toEqual([
      expect.objectContaining({ file: "main.tex", line: 5, message: "Undefined control sequence." }),
      expect.objectContaining({ file: "chap.tex", line: 2, message: "Undefined control sequence." }),
    ]);
  });
  it("reads plain logs and finds the file from the open parentheses", () => {
    const d = parseLatexLog(fx("plain.log")), errs = d.filter((x) => x.severity === "error");
    expect(errs.map((e) => [e.file, e.line])).toEqual([["main.tex", 5], ["chap.tex", 2]]);
    expect(errs[1]!.context).toContain("notinchapter");
  });
  it("lists warnings with the right file and line", () => {
    const w = parseLatexLog(fx("plain.log")).filter((x) => x.severity === "warning");
    expect(w).toEqual(expect.arrayContaining([
      expect.objectContaining({ file: "chap.tex", line: 3, message: expect.stringContaining("Reference `nolabel' on page 1 undefined") }),
      expect.objectContaining({ file: "main.tex", line: 8, message: expect.stringContaining("Citation `nokey'") }),
      expect.objectContaining({ message: expect.stringContaining("Overfull \\hbox") }),
    ]));
  });
  it("returns nothing for a clean log and ignores empty input", () => {
    expect(parseLatexLog("")).toEqual([]);
    expect(parseLatexLog("This is pdfTeX\n(./main.tex\n[1]\n) \nOutput written on main.pdf (1 page).")).toEqual([]);
  });
  it("joins lines wrapped at 79 characters", () => {
    const long = "(" + "./some/deeply/nested/folder/with/a/very/long/name/that/goes/past/the/limit".padEnd(78, "x");
    expect(unwrapLog(`${long.slice(0, 79)}\n.tex\nnext`)[0]).toContain(".tex");
  });
  it("keeps an error without a line number", () => {
    const d = parseLatexLog("! LaTeX Error: File `nofile.sty' not found.\n\nType X to quit\n");
    expect(d[0]).toMatchObject({ severity: "error", line: null, message: "LaTeX Error: File `nofile.sty' not found" });
  });
});

describe("project helpers", () => {
  it("accepts only safe relative paths", () => {
    expect(cleanPath("a/b.tex")).toBe("a/b.tex"); expect(cleanPath("./x.tex")).toBe("x.tex"); expect(cleanPath("a\\b.tex")).toBe("a/b.tex");
    for (const bad of ["", "/etc/passwd", "../x", "a/../../x", "a/", "__MACOSX/x", "a/.DS_Store", "c:evil", "a\0b"]) expect(cleanPath(bad), bad).toBeNull();
  });
  it("finds the main file", () => {
    expect(detectMain({ "a.tex": { text: "\\documentclass{x}" }, "main.tex": { text: "\\documentclass{x}" } })).toBe("main.tex");
    expect(detectMain({ "chap.tex": { text: "hi" }, "paper.tex": { text: "\\documentclass{x}" } })).toBe("paper.tex");
    expect(detectMain({ "x.png": { bytes: new Uint8Array(1) } })).toBeNull();
  });
  it("round-trips a ZIP and refuses hostile entries", () => {
    const files = { "main.tex": { text: "héllo ✓" }, "img/a.png": { bytes: new Uint8Array([137, 80, 78, 71]) } };
    const back = fromZip(toZip(files));
    expect(back["main.tex"]!.text).toBe("héllo ✓"); expect([...back["img/a.png"]!.bytes!]).toEqual([137, 80, 78, 71]);
    const evil = toZip({ "../evil.tex": { text: "x" }, "/abs.tex": { text: "x" }, "ok.tex": { text: "x" }, "__MACOSX/._ok.tex": { text: "x" } });
    expect(Object.keys(fromZip(evil))).toEqual(["ok.tex"]);
    expect(() => fromZip(new Uint8Array([1, 2, 3]))).toThrow(/ZIP/);
  });
  it("strips a single top folder from a ZIP", () => {
    expect(Object.keys(fromZip(toZip({ "proj/main.tex": { text: "x" }, "proj/refs.bib": { text: "y" } }))).sort()).toEqual(["main.tex", "refs.bib"]);
  });
  it("makes names unique and classifies text files", () => {
    expect(uniquePath({ "a.tex": {} }, "a.tex")).toBe("a-2.tex"); expect(uniquePath({}, "a.tex")).toBe("a.tex");
    expect(isTextPath("a.tex")).toBe(true); expect(isTextPath("a.png")).toBe(false); expect(isTextPath("Makefile")).toBe(true);
  });
});

describe("symbols", () => {
  it("builds an outline, skipping comments", () => {
    expect(outline("\\section{A}\n% \\section{no}\n\\subsection*{B \\emph{x}}\n\\chapter{C}").map((h) => [h.title, h.level, h.line])).toEqual([["A", 2, 1], ["B x", 3, 3], ["C", 1, 4]]);
  });
  it("finds labels, bib keys and referenced files", () => {
    expect(labelsIn("\\label{a} \\label{b} \\label{a}")).toEqual(["a", "b"]);
    expect(bibKeys("@book{k1,\n title={T One},\n author={A. B.}\n}\n@article{k2, title = \"Two\"}\n@comment{x}")).toEqual([{ key: "k1", title: "T One", author: "A. B." }, { key: "k2", title: "Two", author: undefined }]);
    expect(referencedFiles("\\input{a}\n% \\input{no}\n\\includegraphics[width=1cm]{img/p}\\bibliography{r1,r2}\\addbibresource{x.bib}").map((r) => r.name)).toEqual(["a", "img/p", "r1", "r2", "x.bib"]);
  });
  it("reports missing files, honouring extensions and folders", () => {
    const files = { "main.tex": 1, "chap/a.tex": 1, "img/p.png": 1 };
    expect(missingFiles(files, { "main.tex": "\\input{chap/a}\\input{chap/b}\\includegraphics{img/p}\\includegraphics{img/q}\\bibliography{refs}" }).map((m) => m.name)).toEqual(["chap/b", "img/q", "refs"]);
  });
  it("counts words without commands or maths", () => {
    expect(wordCount("\\section{Hello} Hello $x^2$ world, it's \\emph{fine}. % comment words\n\\begin{equation}a+b\\end{equation}")).toBe(5);
  });
});

const hasTex = (() => { try { return spawnSync("pdflatex", ["--version"]).status === 0 || existsSync("/Library/TeX/texbin/pdflatex"); } catch { return false; } })();
describe.skipIf(!hasTex)("templates compile with a real TeX installation", () => {
  const bin = existsSync("/Library/TeX/texbin/pdflatex") ? "/Library/TeX/texbin/" : "";
  for (const t of TEMPLATES) {
    it(`${t.name} compiles without errors`, () => {
      const dir = mkdtempSync(join(tmpdir(), "flick-tpl-"));
      for (const [p, f] of Object.entries(t.files)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), f.text ?? ""); }
      const run = () => spawnSync(`${bin}pdflatex`, ["-interaction=nonstopmode", "-file-line-error", "-no-shell-escape", t.main], { cwd: dir, encoding: "utf8", timeout: 120_000 });
      if (t.files["refs.bib"]) { run(); spawnSync(`${bin}bibtex`, [t.main.replace(/\.tex$/, "")], { cwd: dir }); run(); }
      const r = run(), log = readFileSync(join(dir, t.main.replace(/\.tex$/, ".log")), "utf8");
      const errs = parseLatexLog(log, t.main).filter((d) => d.severity === "error");
      expect(errs, r.stdout.slice(-600)).toEqual([]);
      expect(existsSync(join(dir, t.main.replace(/\.tex$/, ".pdf")))).toBe(true);
      void execFileSync;
    }, 130_000);
  }
});
