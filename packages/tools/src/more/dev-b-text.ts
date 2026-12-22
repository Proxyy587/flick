import { ToolError, type ToolOutput } from "@flick/core";
import { parseCsv } from "../developer";
import { defineTool, getText, needText, optB, optN, optS } from "../util";

const sel = (key: string, label: string, def: string, opts: [string, string][]) =>
  ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) }) as const;

/* ================= .gitignore ================= */

export const GITIGNORE: Record<string, { name: string; body: string }> = {
  node: { name: "Node", body: "node_modules/\nnpm-debug.log*\nyarn-debug.log*\nyarn-error.log*\npnpm-debug.log*\n.pnpm-store/\n.yarn/cache\n.npm\n.eslintcache\n*.tsbuildinfo\ndist/\nbuild/\ncoverage/\n.env\n.env.local\n.env.*.local\n*.log\n*.tgz" },
  python: { name: "Python", body: "__pycache__/\n*.py[cod]\n*$py.class\n*.so\n.Python\nbuild/\ndist/\n*.egg-info/\n.eggs/\n.venv/\nvenv/\nenv/\n.env\n.pytest_cache/\n.mypy_cache/\n.ruff_cache/\n.tox/\n.coverage\nhtmlcov/\n.ipynb_checkpoints/" },
  go: { name: "Go", body: "*.exe\n*.exe~\n*.dll\n*.so\n*.dylib\n*.test\n*.out\ncoverage.txt\nvendor/\ngo.work\n.env" },
  rust: { name: "Rust", body: "target/\n**/*.rs.bk\n*.pdb\n# Keep Cargo.lock for binaries; remove this line for libraries\n# Cargo.lock" },
  nextjs: { name: "Next.js", body: ".next/\nout/\nnext-env.d.ts\n.vercel\n.env*.local\n*.tsbuildinfo\nnode_modules/\n.turbo/" },
  java: { name: "Java", body: "*.class\n*.jar\n*.war\n*.ear\n*.log\ntarget/\nbuild/\n.gradle/\nout/\nhs_err_pid*" },
  vscode: { name: "VS Code", body: ".vscode/*\n!.vscode/settings.json\n!.vscode/tasks.json\n!.vscode/launch.json\n!.vscode/extensions.json\n*.code-workspace" },
  jetbrains: { name: "JetBrains IDEs", body: ".idea/\n*.iml\n*.iws\n*.ipr\nout/" },
  vim: { name: "Vim", body: "*.swp\n*.swo\n*~\n.netrwhist\nSession.vim\ntags" },
  macos: { name: "macOS", body: ".DS_Store\n.AppleDouble\n.LSOverride\n._*\n.Spotlight-V100\n.Trashes" },
  windows: { name: "Windows", body: "Thumbs.db\nehthumbs.db\nDesktop.ini\n$RECYCLE.BIN/\n*.lnk" },
  linux: { name: "Linux", body: "*~\n.directory\n.fuse_hidden*\n.Trash-*\n.nfs*" },
};
export function buildGitignore(keys: string[], extra = ""): string {
  const parts = keys.map((k) => `# ${GITIGNORE[k]!.name}\n${GITIGNORE[k]!.body}`);
  if (extra.trim()) parts.push(`# Custom\n${extra.trim()}`);
  return parts.join("\n\n") + "\n";
}
export const gitignoreGenerator = defineTool({
  id: "gitignore-generator", name: "Gitignore Generator", category: "developer",
  description: "Combine .gitignore rules for languages, editors and operating systems.",
  keywords: ["gitignore", "git", "ignore", "node", "python", "rust", "nextjs", "template"],
  accepts: { text: true }, processing: "local",
  options: Object.entries(GITIGNORE).map(([key, g]) => ({ kind: "boolean" as const, key, label: g.name, default: ["node", "vscode", "macos"].includes(key) })),
  async run(input, o) {
    const keys = Object.keys(GITIGNORE).filter((k) => optB(o, k));
    if (!keys.length) throw new ToolError("Tick at least one language, editor or system.");
    return { text: buildGitignore(keys, getText(input)), meta: { sections: keys.length } };
  },
});

/* ================= Conventional commit ================= */

const COMMIT_TYPES: [string, string][] = [
  ["feat", "feat: a new feature"], ["fix", "fix: a bug fix"], ["docs", "docs: documentation only"], ["style", "style: formatting, no code change"],
  ["refactor", "refactor: code change that is not a fix or feature"], ["perf", "perf: performance improvement"], ["test", "test: add or fix tests"],
  ["build", "build: build system or dependencies"], ["ci", "ci: CI configuration"], ["chore", "chore: other maintenance"], ["revert", "revert: undo an earlier commit"],
];
export function buildCommit(o: { type: string; scope: string; breaking: boolean; breakingNote: string; footer: string; text: string }): string {
  const lines = o.text.replace(/\r\n?/g, "\n").split("\n");
  const subject = (lines.shift() ?? "").trim().replace(/\.$/, "");
  if (!subject) throw new ToolError("Write a short description on the first line, then the longer body below it.");
  const scope = o.scope.trim().replace(/\s+/g, "-");
  let msg = `${o.type}${scope ? `(${scope})` : ""}${o.breaking ? "!" : ""}: ${subject}`;
  const body = lines.join("\n").trim();
  if (body) msg += `\n\n${body}`;
  const foot: string[] = [];
  if (o.breaking && o.breakingNote.trim()) foot.push(`BREAKING CHANGE: ${o.breakingNote.trim()}`);
  if (o.footer.trim()) foot.push(o.footer.trim());
  if (foot.length) msg += `\n\n${foot.join("\n")}`;
  return msg;
}
export const conventionalCommitBuilder = defineTool({
  id: "conventional-commit-builder", name: "Conventional Commit Builder", category: "developer",
  description: "Write a well-formed Conventional Commits message.",
  keywords: ["commit", "conventional", "git", "message", "feat", "fix", "changelog"],
  accepts: { text: true }, processing: "local",
  options: [
    sel("type", "Type", "feat", COMMIT_TYPES),
    { kind: "text", key: "scope", label: "Scope (optional)", default: "", placeholder: "api" },
    { kind: "boolean", key: "breaking", label: "Breaking change", default: false },
    { kind: "text", key: "breakingNote", label: "What breaks (for breaking changes)", default: "" },
    { kind: "text", key: "footer", label: "Footer (optional)", default: "", placeholder: "Closes #123" },
  ],
  async run(input, o) {
    const text = buildCommit({ type: optS(o, "type"), scope: optS(o, "scope"), breaking: optB(o, "breaking"), breakingNote: optS(o, "breakingNote"), footer: optS(o, "footer"), text: needText(input, "a short description on the first line") });
    const first = text.split("\n")[0]!;
    return { text, meta: { "first line": `${first.length} chars`, ...(first.length > 72 ? { warning: "first line is over 72 characters" } : {}) } };
  },
});

/* ================= Branch name ================= */

export function slugify(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
export function branchName(description: string, ticket: string, prefix: string, maxLen: number): string {
  const t = ticket.trim().replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  const d = slugify(description);
  if (!d && !t) throw new ToolError(description.trim() ? "Branch names here use English letters and digits. Write the description in those, or add a ticket." : "Add a short description (or a ticket) first.");
  let name = [t, d].filter(Boolean).join("-");
  if (maxLen > 0 && name.length > maxLen) name = name.slice(0, maxLen).replace(/-+$/, "");
  return prefix === "none" ? name : `${prefix}/${name}`;
}
export const gitBranchNameGenerator = defineTool({
  id: "git-branch-name-generator", name: "Git Branch Name Generator", category: "developer",
  description: "Make a clean branch name from a ticket and a description.",
  keywords: ["git", "branch", "name", "ticket", "jira", "slug"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "ticket", label: "Ticket (optional)", default: "", placeholder: "PROJ-123" },
    sel("prefix", "Prefix", "feature", [["feature", "feature/"], ["fix", "fix/"], ["bugfix", "bugfix/"], ["hotfix", "hotfix/"], ["chore", "chore/"], ["docs", "docs/"], ["none", "No prefix"]]),
    { kind: "number", key: "maxLen", label: "Longest name (0 = no limit)", default: 60, min: 0, max: 200 },
  ],
  async run(input, o) {
    const text = branchName(getText(input).split("\n")[0] ?? "", optS(o, "ticket"), optS(o, "prefix"), optN(o, "maxLen"));
    return { text, meta: { length: text.length } };
  },
});

/* ================= SemVer ================= */

export interface SemVer { major: number; minor: number; patch: number; pre: (string | number)[]; build: string[] }
const ID = "(?:0|[1-9]\\d*|\\d*[a-zA-Z-][0-9a-zA-Z-]*)";
const SV = new RegExp(`^[v=\\s]*(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-(${ID}(?:\\.${ID})*))?(?:\\+([0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*))?\\s*$`);
export function parseSemver(s: string): SemVer | null {
  const m = SV.exec(s);
  if (!m) return null;
  return {
    major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]),
    pre: m[4] ? m[4].split(".").map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : [],
    build: m[5] ? m[5].split(".") : [],
  };
}
export const mustSemver = (s: string): SemVer => {
  const v = parseSemver(s);
  if (!v) throw new ToolError(`"${s.trim()}" is not a semantic version. Use MAJOR.MINOR.PATCH, like 1.4.2 or 2.0.0-beta.1.`);
  return v;
};
export const fmtSemver = (v: SemVer) => `${v.major}.${v.minor}.${v.patch}${v.pre.length ? "-" + v.pre.join(".") : ""}${v.build.length ? "+" + v.build.join(".") : ""}`;
const cmpNum = (a: number, b: number) => (a < b ? -1 : a > b ? 1 : 0);
export function cmpSemver(a: SemVer, b: SemVer): number {
  const c = cmpNum(a.major, b.major) || cmpNum(a.minor, b.minor) || cmpNum(a.patch, b.patch);
  if (c) return c;
  if (!a.pre.length || !b.pre.length) return a.pre.length === b.pre.length ? 0 : a.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return cmpNum(x, y);
    if (typeof x === "number") return -1;
    if (typeof y === "number") return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

export type BumpKind = "major" | "minor" | "patch" | "premajor" | "preminor" | "prepatch" | "prerelease";
export function bumpSemver(v0: SemVer, kind: BumpKind, preid = ""): SemVer {
  const v: SemVer = { ...v0, pre: [...v0.pre], build: [] };
  const fresh = (): (string | number)[] => (preid ? [preid, 0] : [0]);
  switch (kind) {
    case "major": if (v.minor !== 0 || v.patch !== 0 || !v.pre.length) v.major++; v.minor = 0; v.patch = 0; v.pre = []; break;
    case "minor": if (v.patch !== 0 || !v.pre.length) v.minor++; v.patch = 0; v.pre = []; break;
    case "patch": if (!v.pre.length) v.patch++; v.pre = []; break;
    case "premajor": v.major++; v.minor = 0; v.patch = 0; v.pre = fresh(); break;
    case "preminor": v.minor++; v.patch = 0; v.pre = fresh(); break;
    case "prepatch": v.patch++; v.pre = fresh(); break;
    case "prerelease": {
      if (!v.pre.length) { v.patch++; v.pre = fresh(); break; }
      if (preid && v.pre[0] !== preid) { v.pre = fresh(); break; }
      const last = v.pre[v.pre.length - 1];
      if (typeof last === "number") v.pre[v.pre.length - 1] = last + 1;
      else v.pre.push(0);
    }
  }
  return v;
}

interface Comp { op: ">=" | ">" | "<" | "<=" | "="; v: SemVer }
const V = (major: number, minor: number, patch: number, pre: (string | number)[] = []): SemVer => ({ major, minor, patch, pre, build: [] });
const NEVER: Comp = { op: "<", v: V(0, 0, 0) };
interface Partial { M: number | null; m: number | null; p: number | null; pre: (string | number)[] }
function parsePartial(s: string): Partial {
  const m = /^[v=]*([xX*]|\d+)(?:\.([xX*]|\d+)(?:\.([xX*]|\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?)?)?$/.exec(s);
  if (!m) throw new ToolError(`"${s}" is not a version or range piece I can read. Try forms like 1.2.3, ^1.2, ~1.2.3, >=1.0.0 or 1.x.`);
  const n = (x: string | undefined) => (x === undefined || /[xX*]/.test(x) ? null : Number(x));
  const M = n(m[1]);
  const mi = M === null ? null : n(m[2]);
  const p = mi === null ? null : n(m[3]);
  return { M, m: mi, p, pre: p !== null && m[4] ? m[4].split(".").map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : [] };
}
function desugar(op: string, str: string): Comp[] {
  const { M, m, p, pre } = parsePartial(str);
  const ge = (a: number, b: number, c: number, pr: (string | number)[] = []): Comp => ({ op: ">=", v: V(a, b, c, pr) });
  const lt = (a: number, b: number, c: number): Comp => ({ op: "<", v: V(a, b, c) });
  if (op === "^") {
    if (M === null) return [];
    if (m === null) return [ge(M, 0, 0), lt(M + 1, 0, 0)];
    if (p === null) return M > 0 ? [ge(M, m, 0), lt(M + 1, 0, 0)] : [ge(0, m, 0), lt(0, m + 1, 0)];
    if (M > 0) return [ge(M, m, p, pre), lt(M + 1, 0, 0)];
    if (m > 0) return [ge(0, m, p, pre), lt(0, m + 1, 0)];
    return [ge(0, 0, p, pre), lt(0, 0, p + 1)];
  }
  if (op === "~") {
    if (M === null) return [];
    if (m === null) return [ge(M, 0, 0), lt(M + 1, 0, 0)];
    return [ge(M, m, p ?? 0, pre), lt(M, m + 1, 0)];
  }
  if (op === "" || op === "=") {
    if (M === null) return [];
    if (m === null) return [ge(M, 0, 0), lt(M + 1, 0, 0)];
    if (p === null) return [ge(M, m, 0), lt(M, m + 1, 0)];
    return [{ op: "=", v: V(M, m, p, pre) }];
  }
  if (op === ">") {
    if (M === null) return [NEVER];
    if (m === null) return [ge(M + 1, 0, 0)];
    if (p === null) return [ge(M, m + 1, 0)];
    return [{ op: ">", v: V(M, m, p, pre) }];
  }
  if (op === ">=") {
    if (M === null) return [];
    return [ge(M, m ?? 0, p ?? 0, pre)];
  }
  if (op === "<") {
    if (M === null) return [NEVER];
    return [lt(M, m ?? 0, p ?? 0)];
  }
  // <=
  if (M === null) return [];
  if (m === null) return [lt(M + 1, 0, 0)];
  if (p === null) return [lt(M, m + 1, 0)];
  return [{ op: "<=", v: V(M, m, p, pre) }];
}
export function parseRange(range: string): Comp[][] {
  return range.split("||").map((part) => {
    const t = part.trim();
    if (!t) return [];
    const h = /^(\S+)\s+-\s+(\S+)$/.exec(t);
    if (h) return [...desugar(">=", h[1]!), ...desugar("<=", h[2]!)];
    return t.replace(/(>=|<=|>|<|=|\^|~)\s+/g, "$1").split(/\s+/).flatMap((tok) => {
      const m = /^(>=|<=|>|<|=|\^|~)?(.+)$/.exec(tok)!;
      return desugar(m[1] ?? "", m[2]!);
    });
  });
}
const test = (v: SemVer, c: Comp) => {
  const r = cmpSemver(v, c.v);
  return c.op === ">=" ? r >= 0 : c.op === ">" ? r > 0 : c.op === "<" ? r < 0 : c.op === "<=" ? r <= 0 : r === 0;
};
export function satisfies(version: string, range: string): boolean {
  const v = mustSemver(version);
  return parseRange(range).some((set) => {
    if (!set.every((c) => test(v, c))) return false;
    if (!v.pre.length) return true;
    return set.some((c) => c.v.pre.length > 0 && c.v.major === v.major && c.v.minor === v.minor && c.v.patch === v.patch);
  });
}

export const semverCalculator = defineTool({
  id: "semver-calculator", name: "SemVer Calculator", category: "developer",
  description: "Compare, sort and bump semantic versions, or check them against a range.",
  keywords: ["semver", "version", "compare", "bump", "range", "caret", "tilde", "npm"],
  accepts: { text: true }, processing: "local",
  options: [
    sel("mode", "What to do", "compare", [["compare", "Compare two versions"], ["bump", "Bump a version"], ["satisfies", "Check a version against a range"], ["sort", "Sort a list of versions"]]),
    sel("bump", "Bump type (for Bump)", "patch", ["major", "minor", "patch", "premajor", "preminor", "prepatch", "prerelease"].map((x) => [x, x] as [string, string])),
    { kind: "text", key: "preid", label: "Pre-release name (for pre bumps)", default: "", placeholder: "beta" },
  ],
  async run(input, o): Promise<ToolOutput> {
    const text = needText(input, "a version");
    const mode = optS(o, "mode");
    if (mode === "compare") {
      const t = text.trim().split(/[\s,]+/);
      if (t.length !== 2) throw new ToolError("Give exactly two versions, like 1.2.3 and 1.10.0.");
      const a = mustSemver(t[0]!), b = mustSemver(t[1]!);
      const c = cmpSemver(a, b);
      return { text: `${fmtSemver(a)} ${c < 0 ? "<" : c > 0 ? ">" : "="} ${fmtSemver(b)}`, meta: { result: c < 0 ? "first is older" : c > 0 ? "first is newer" : "same precedence" } };
    }
    if (mode === "bump") {
      const v = mustSemver(text.trim().split(/\s+/)[0]!);
      const preid = optS(o, "preid").trim();
      if (preid && !/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/.test(preid)) throw new ToolError("A pre-release name can only use letters, digits, hyphens and dots, like beta or rc.");
      return { text: fmtSemver(bumpSemver(v, optS(o, "bump") as BumpKind, preid)) };
    }
    if (mode === "sort") {
      const vs = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => ({ l, v: mustSemver(l) }));
      return { text: vs.sort((a, b) => cmpSemver(a.v, b.v)).map((x) => x.l).join("\n"), meta: { versions: vs.length } };
    }
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) throw new ToolError("Put the version on the first line and the range on the second, like ^1.2.0.");
    const range = lines.slice(1).join(" ");
    const ok = satisfies(lines[0]!, range);
    return { text: `${lines[0]} ${ok ? "satisfies" : "does not satisfy"} ${range}`, meta: { satisfies: ok ? "yes" : "no" } };
  },
});

export const semverParser = defineTool({
  id: "semver-parser", name: "SemVer Parser", category: "developer",
  description: "Split a semantic version into major, minor, patch, pre-release and build.",
  keywords: ["semver", "version", "parse", "major", "minor", "patch", "prerelease"],
  accepts: { text: true }, options: [], processing: "local",
  async run(input) {
    const lines = needText(input, "a version").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const blocks = lines.map((l) => {
      const v = parseSemver(l);
      if (!v) {
        if (lines.length === 1) mustSemver(l);
        return `${l}\n  not a valid semantic version`;
      }
      return `${fmtSemver(v)}\n  major: ${v.major}\n  minor: ${v.minor}\n  patch: ${v.patch}\n  prerelease: ${v.pre.join(".") || "(none)"}\n  build: ${v.build.join(".") || "(none)"}`;
    });
    return { text: blocks.join("\n\n") };
  },
});

/* ================= GitHub URL parser ================= */

export interface GhParts { owner: string; repo: string; kind: string; ref: string; path: string; number: string }
export function parseGithubUrl(raw: string): GhParts {
  let s = raw.trim();
  const out: GhParts = { owner: "", repo: "", kind: "repository", ref: "", path: "", number: "" };
  const bad = () => new ToolError(`"${raw.trim()}" is not a GitHub link I can read. Try https://github.com/owner/repo or owner/repo.`);
  let rest: string[];
  const ssh = /^(?:ssh:\/\/)?git@github\.com[:/](.+)$/.exec(s);
  const rawHost = /^(?:https?:\/\/)?raw\.githubusercontent\.com\/(.+)$/i.exec(s);
  if (ssh) rest = ssh[1]!.split("/");
  else if (rawHost) {
    const p = rawHost[1]!.split("/");
    if (p.length < 3) throw bad();
    out.owner = p[0]!; out.repo = p[1]!; out.kind = "file"; out.ref = p[2]!; out.path = p.slice(3).join("/");
    if (p[2] === "refs" && (p[3] === "heads" || p[3] === "tags")) { out.ref = p[4] ?? ""; out.path = p.slice(5).join("/"); }
    return finish(out, bad);
  } else if (/^(?:https?:\/\/)?(?:www\.)?github\.com\//i.test(s)) {
    s = s.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "").replace(/[?#].*$/, "");
    rest = s.split("/");
  } else if (/^[\w.-]+\/[\w.-]+$/.test(s)) rest = s.split("/");
  else throw bad();
  rest = rest.filter((x, i) => x || i > 1);
  if (rest.length < 2 || !rest[0] || !rest[1]) throw bad();
  out.owner = rest[0]!;
  out.repo = rest[1]!;
  const [kind, a, ...tail] = rest.slice(2);
  if (kind === "tree" || kind === "blob" || kind === "blame" || kind === "commits" || kind === "raw") {
    out.kind = kind === "tree" ? "folder" : kind === "commits" ? "commit history" : "file";
    out.ref = a ?? "";
    out.path = tail.join("/");
  } else if (kind === "pull" || kind === "issues") { out.kind = kind === "pull" ? "pull request" : "issue"; out.number = a ?? ""; }
  else if (kind === "commit") { out.kind = "commit"; out.ref = a ?? ""; }
  else if (kind === "releases" && a === "tag") { out.kind = "release"; out.ref = tail.join("/"); }
  else if (kind) { out.kind = kind; out.path = [a, ...tail].filter(Boolean).join("/"); }
  return finish(out, bad);
}
function finish(out: GhParts, bad: () => ToolError): GhParts {
  out.repo = out.repo.replace(/\.git$/, "");
  if (!/^[\w.-]+$/.test(out.owner) || !/^[\w.-]+$/.test(out.repo) || !out.repo) throw bad();
  return out;
}
export function githubLinks(p: GhParts): string[] {
  const base = `https://github.com/${p.owner}/${p.repo}`;
  const ref = p.ref || "HEAD";
  const lines = [
    `Web: ${base}`,
    `Clone (HTTPS): ${base}.git`,
    `Clone (SSH): git@github.com:${p.owner}/${p.repo}.git`,
    `Zip: ${base}/archive/${ref}.zip`,
    `Tarball: ${base}/archive/${ref}.tar.gz`,
    `API: https://api.github.com/repos/${p.owner}/${p.repo}`,
  ];
  if (p.kind === "file" && p.ref && p.path) {
    lines.push(`Raw file: https://raw.githubusercontent.com/${p.owner}/${p.repo}/${p.ref}/${p.path}`);
    lines.push(`File page: ${base}/blob/${p.ref}/${p.path}`);
  }
  if (p.kind === "folder" && p.ref) lines.push(`Folder page: ${base}/tree/${p.ref}${p.path ? "/" + p.path : ""}`);
  return lines;
}
export const githubUrlParser = defineTool({
  id: "github-url-parser", name: "GitHub URL Parser", category: "developer",
  description: "Split a GitHub link into owner, repo, branch and path, and build raw, clone and zip links.",
  keywords: ["github", "url", "parse", "owner", "repo", "branch", "raw", "clone", "zip"],
  accepts: { text: true }, options: [], processing: "local",
  async run(input) {
    const blocks = needText(input, "a GitHub link").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const p = parseGithubUrl(l);
      return [`Owner: ${p.owner}`, `Repo: ${p.repo}`, `Points to: ${p.kind}`, ...(p.ref ? [`Branch / tag / commit: ${p.ref}`] : []), ...(p.path ? [`Path: ${p.path}`] : []), ...(p.number ? [`Number: ${p.number}`] : []), ...githubLinks(p)].join("\n");
    });
    return { text: blocks.join("\n\n") };
  },
});

/* ================= SQL ================= */

export type Dialect = "postgres" | "mysql" | "sqlite" | "mssql";
export function quoteIdent(id: string, d: Dialect): string {
  if (d === "mysql") return "`" + id.replace(/`/g, "``") + "`";
  if (d === "mssql") return "[" + id.replace(/]/g, "]]") + "]";
  return '"' + id.replace(/"/g, '""') + '"';
}
export function sqlValue(v: string, d: Dialect, emptyAsNull: boolean): string {
  if (/^null$/i.test(v.trim()) || (emptyAsNull && v === "")) return "NULL";
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(v.trim())) return v.trim();
  if (/^(true|false)$/i.test(v.trim())) {
    const t = v.trim().toLowerCase() === "true";
    return d === "mssql" ? (t ? "1" : "0") : t ? "TRUE" : "FALSE";
  }
  let s = v.replace(/'/g, "''");
  if (d === "mysql") s = s.replace(/\\/g, "\\\\");
  return (d === "mssql" && /[^\x00-\x7f]/.test(v) ? "N" : "") + `'${s}'`;
}
export function sqlInsert(text: string, table: string, d: Dialect, batch: number, emptyAsNull: boolean, delim: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const delimiter = delim === "auto"
    ? first.includes("\t") ? "\t" : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : first.includes("|") && !first.includes(",") ? "|" : ","
    : delim === "tab" ? "\t" : delim === "semicolon" ? ";" : delim === "pipe" ? "|" : ",";
  const rows = parseCsv(text, delimiter);
  if (rows.length < 2) throw new ToolError("Paste a header row with column names, then at least one row of values.");
  const cols = rows[0]!.map((c) => c.trim());
  if (cols.some((c) => !c)) throw new ToolError("The first row must name every column. One of the names is empty.");
  const bad = rows.findIndex((r) => r.length !== cols.length);
  if (bad > 0) throw new ToolError(`Row ${bad + 1} has ${rows[bad]!.length} values but there are ${cols.length} columns.`);
  const tbl = (table.trim() || "my_table").split(".").map((p) => quoteIdent(p, d)).join(".");
  const size = Math.max(1, Math.min(d === "mssql" ? 1000 : 100000, Math.floor(batch) || 1));
  const head = `INSERT INTO ${tbl} (${cols.map((c) => quoteIdent(c, d)).join(", ")}) VALUES\n`;
  const vals = rows.slice(1).map((r) => `  (${r.map((v) => sqlValue(v, d, emptyAsNull)).join(", ")})`);
  const out: string[] = [];
  for (let i = 0; i < vals.length; i += size) out.push(head + vals.slice(i, i + size).join(",\n") + ";");
  return out.join("\n\n");
}
export const sqlInsertGenerator = defineTool({
  id: "sql-insert-generator", name: "SQL INSERT Generator", category: "developer", alsoIn: ["data"],
  description: "Turn pasted rows (CSV or tab-separated, with a header) into INSERT statements.",
  keywords: ["sql", "insert", "csv", "postgres", "mysql", "sqlite", "sql server", "batch"],
  accepts: { text: true, mime: ["text/csv", "text/tab-separated-values"] }, processing: "local",
  options: [
    sel("dialect", "Database", "postgres", [["postgres", "PostgreSQL"], ["mysql", "MySQL"], ["sqlite", "SQLite"], ["mssql", "SQL Server"]]),
    { kind: "text", key: "table", label: "Table name", default: "my_table" },
    { kind: "number", key: "batch", label: "Rows per INSERT", default: 100, min: 1, max: 100000 },
    sel("delimiter", "Columns are separated by", "auto", [["auto", "Detect"], ["comma", "Comma"], ["tab", "Tab"], ["semicolon", "Semicolon"], ["pipe", "Pipe"]]),
    { kind: "boolean", key: "emptyAsNull", label: "Write empty cells as NULL", default: true },
  ],
  async run(input, o) {
    const text = sqlInsert(needText(input, "some rows"), optS(o, "table"), optS(o, "dialect") as Dialect, optN(o, "batch"), optB(o, "emptyAsNull"), optS(o, "delimiter"));
    return { text, meta: { statements: text.split(/^INSERT INTO /m).length - 1 } };
  },
});

export function sqlInList(text: string, o: { split: string; quote: string; dedupe: boolean; column: string; not: boolean; oneLine: boolean }): string {
  const items = text.split(o.split === "newline" ? /\r?\n/ : o.split === "comma" ? /,/ : /\r?\n|,/).map((s) => s.trim()).filter((s) => s !== "");
  const list = o.dedupe ? [...new Set(items)] : items;
  if (!list.length) throw new ToolError("Add a list of values first, one per line or separated by commas.");
  const isNum = (s: string) => /^-?(0|[1-9]\d*)(\.\d+)?$/.test(s);
  const asNum = o.quote === "never" || (o.quote === "auto" && list.every(isNum));
  const vals = list.map((v) => (asNum ? v : `'${v.replace(/'/g, "''")}'`));
  const kw = o.not ? "NOT IN" : "IN";
  const col = o.column.trim() ? o.column.trim() + " " : "";
  return o.oneLine ? `${col}${kw} (${vals.join(", ")})` : `${col}${kw} (\n  ${vals.join(",\n  ")}\n)`;
}
export const sqlInClauseGenerator = defineTool({
  id: "sql-in-clause-generator", name: "SQL IN Clause Generator", category: "developer", alsoIn: ["data"],
  description: "Turn a list of values into a SQL IN (...) clause.",
  keywords: ["sql", "in", "clause", "list", "where", "quote", "ids"],
  accepts: { text: true }, processing: "local",
  options: [
    sel("quote", "Quotes", "auto", [["auto", "Quote text, leave numbers bare"], ["always", "Quote everything"], ["never", "Quote nothing"]]),
    sel("split", "Values are separated by", "any", [["any", "New lines or commas"], ["newline", "New lines only"], ["comma", "Commas only"]]),
    { kind: "text", key: "column", label: "Column name (optional)", default: "", placeholder: "id" },
    { kind: "boolean", key: "not", label: "Use NOT IN", default: false },
    { kind: "boolean", key: "dedupe", label: "Remove duplicates", default: true },
    { kind: "boolean", key: "oneLine", label: "Keep on one line", default: true },
  ],
  async run(input, o) {
    const text = sqlInList(needText(input, "a list of values"), { split: optS(o, "split"), quote: optS(o, "quote"), dedupe: optB(o, "dedupe"), column: optS(o, "column"), not: optB(o, "not"), oneLine: optB(o, "oneLine") });
    return { text };
  },
});

/* ================= Regex tools ================= */

export function compileRegex(pattern: string, flags: string, forceGlobal = true): RegExp {
  if (!pattern) throw new ToolError("Enter a regular expression pattern.");
  if (!/^[dgimsuvy]*$/.test(flags) || new Set(flags).size !== flags.length) throw new ToolError("Flags can only be letters from dgimsuvy, each used once.");
  const f = forceGlobal && !flags.includes("g") ? flags + "g" : flags;
  try { return new RegExp(pattern, f); } catch (e) { throw new ToolError(`That pattern is not valid: ${(e as Error).message}`); }
}

const FLAVORS = {
  js: (s: string, slash: boolean) => s.replace(slash ? /[.*+?^${}()|[\]\\/]/g : /[.*+?^${}()|[\]\\]/g, "\\$&"),
  python: (s: string) => s.replace(/[()[\]{}?*+\-|^$\\.&~# \t\n\r\v\f]/g, (c) => (c === "\n" ? "\\\n" : "\\" + c)),
  php: (s: string, slash: boolean) => s.replace(slash ? /[.\\+*?[^\]$(){}=!<>|:\-#/]/g : /[.\\+*?[^\]$(){}=!<>|:\-#]/g, "\\$&"),
  java: (s: string) => (s ? `\\Q${s.replace(/\\E/g, "\\E\\\\E\\Q")}\\E` : ""),
};
export function regexEscape(s: string, flavor: string, slash = false): string {
  const fn = FLAVORS[flavor as keyof typeof FLAVORS];
  if (!fn) throw new ToolError("Unknown regex flavor.");
  return fn(s, slash);
}
export const regexEscapeTool = defineTool({
  id: "regex-escape", name: "Regex Escape", category: "developer",
  description: "Escape special characters so text matches literally inside a regex.",
  keywords: ["regex", "escape", "quote", "literal", "special characters"],
  accepts: { text: true }, processing: "local",
  options: [
    sel("flavor", "Regex flavor", "js", [["js", "JavaScript"], ["python", "Python (re.escape)"], ["php", "PHP (preg_quote)"], ["java", "Java (\\Q...\\E)"]]),
    { kind: "boolean", key: "slash", label: "Also escape / (for /.../ literals)", default: false },
  ],
  async run(input, o) {
    const text = getText(input);
    if (!text) throw new ToolError("Add the text you want to escape first.");
    return { text: regexEscape(text, optS(o, "flavor"), optB(o, "slash")) };
  },
});

export function regexSplit(text: string, re: RegExp, withGroups: boolean): string[] {
  const out: string[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m[0] === "" && (m.index === 0 || m.index! >= text.length)) continue;
    out.push(text.slice(last, m.index));
    if (withGroups) for (const g of m.slice(1)) if (g !== undefined) out.push(g);
    last = m.index! + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}
export const regexSplitter = defineTool({
  id: "regex-splitter", name: "Regex Splitter", category: "developer",
  description: "Split text into pieces wherever a regular expression matches.",
  keywords: ["regex", "split", "separator", "delimiter", "tokens", "pattern"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "pattern", label: "Split where this pattern matches", default: ",\\s*" },
    { kind: "text", key: "flags", label: "Flags (i, m, s, u)", default: "" },
    { kind: "boolean", key: "groups", label: "Keep captured groups as pieces", default: false },
    { kind: "boolean", key: "trim", label: "Trim each piece", default: false },
    { kind: "boolean", key: "skipEmpty", label: "Drop empty pieces", default: false },
    sel("format", "Output", "lines", [["lines", "One piece per line"], ["json", "JSON array"]]),
  ],
  async run(input, o) {
    const text = needText(input, "some text");
    let parts = regexSplit(text, compileRegex(optS(o, "pattern"), optS(o, "flags")), optB(o, "groups"));
    if (optB(o, "trim")) parts = parts.map((p) => p.trim());
    if (optB(o, "skipEmpty")) parts = parts.filter((p) => p !== "");
    return { text: optS(o, "format") === "json" ? JSON.stringify(parts, null, 2) : parts.join("\n"), meta: { pieces: parts.length } };
  },
});

export interface MatchRow { match: string; index: number; groups: (string | null)[]; named: Record<string, string> }
export function extractMatches(text: string, re: RegExp, cap = 100000): MatchRow[] {
  const out: MatchRow[] = [];
  for (const m of text.matchAll(re)) {
    out.push({ match: m[0], index: m.index!, groups: m.slice(1).map((g) => g ?? null), named: { ...(m.groups ?? {}) } });
    if (out.length >= cap) throw new ToolError("More than 100,000 matches. Narrow the pattern.");
  }
  return out;
}
export const regexMatchExtractor = defineTool({
  id: "regex-match-extractor", name: "Regex Match Extractor", category: "developer",
  description: "List every match, or the capture groups, a regex finds in your text.",
  keywords: ["regex", "match", "extract", "capture", "groups", "find all", "grep"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "text", key: "pattern", label: "Pattern", default: "\\d+" },
    { kind: "text", key: "flags", label: "Flags (i, m, s, u)", default: "" },
    sel("output", "Show", "matches", [["matches", "Each full match"], ["groups", "Capture groups (tab separated)"], ["json", "Everything as JSON"]]),
    { kind: "boolean", key: "unique", label: "Remove duplicates", default: false },
  ],
  async run(input, o) {
    const rows = extractMatches(needText(input, "some text to search"), compileRegex(optS(o, "pattern"), optS(o, "flags")));
    if (!rows.length) return { text: "No matches.", meta: { matches: 0 } };
    const mode = optS(o, "output");
    if (mode === "groups" && !rows[0]!.groups.length) throw new ToolError("This pattern has no capture groups. Wrap the part you want in ( ), or show each full match.");
    let lines = mode === "json" ? [] : rows.map((r) => (mode === "groups" ? r.groups.map((g) => g ?? "").join("\t") : r.match));
    if (optB(o, "unique")) lines = [...new Set(lines)];
    const text = mode === "json" ? JSON.stringify(rows, null, 2) : lines.join("\n");
    return { text, meta: { matches: rows.length } };
  },
});

/* ================= chmod ================= */

export function parseMode(s: string, base = 0o644): number {
  const t = s.trim();
  if (/^[0-7]{3,4}$/.test(t)) return parseInt(t, 8);
  const ls = /^[-dlcbps]?([-rwxsStT]{9})$/.exec(t);
  if (ls && t.length >= 9) {
    const c = ls[1]!;
    let n = 0;
    for (let i = 0; i < 9; i++) {
      const ch = c[i]!;
      const shift = 8 - i;
      const pos = i % 3;
      if ((pos === 0 && ch === "r") || (pos === 1 && ch === "w")) n |= 1 << shift;
      if (pos === 2) {
        if ("xst".includes(ch)) n |= 1 << shift;
        if (((ch === "s" || ch === "S") && i === 8) || (i !== 8 && (ch === "t" || ch === "T"))) throw new ToolError(`"${t}" has "${ch}" in a position where it is not allowed.`);
        if (ch === "s" || ch === "S") n |= i === 2 ? 0o4000 : 0o2000;
        if (ch === "t" || ch === "T") n |= 0o1000;
      } else if (!(pos === 0 ? "r-" : "w-").includes(ch) && !(pos === 2)) {
        throw new ToolError(`"${t}" has an unexpected character "${ch}" in the permission string.`);
      }
    }
    return n;
  }
  let n = base;
  for (const clause of t.split(",")) {
    const m = /^([ugoa]*)([-+=])([rwxXst]*)$/.exec(clause.trim());
    if (!m) throw new ToolError(`"${t}" is not a permission I can read. Try 755, rwxr-xr-x or u=rwx,g=rx,o=rx.`);
    const who = m[1] ? (m[1].includes("a") ? "ugo" : m[1]) : "ugo";
    const perms = m[3]!;
    for (const w of who) {
      const shift = w === "u" ? 6 : w === "g" ? 3 : 0;
      let bits = 0;
      if (perms.includes("r")) bits |= 4;
      if (perms.includes("w")) bits |= 2;
      if (perms.includes("x") || (perms.includes("X") && (n & 0o111))) bits |= 1;
      let special = 0;
      if (perms.includes("s") && w !== "o") special |= w === "u" ? 0o4000 : 0o2000;
      if (perms.includes("t")) special |= 0o1000;
      if (m[2] === "=") n &= ~((7 << shift) | (w === "u" ? 0o4000 : w === "g" ? 0o2000 : 0o1000));
      if (m[2] === "-") n &= ~((bits << shift) | special);
      else n |= (bits << shift) | special;
    }
  }
  return n;
}
export function modeToSymbolic(mode: number): string {
  let out = "";
  for (let i = 0; i < 3; i++) {
    const b = (mode >> ((2 - i) * 3)) & 7;
    const sp = i === 0 ? mode & 0o4000 : i === 1 ? mode & 0o2000 : mode & 0o1000;
    const x = b & 1;
    out += b & 4 ? "r" : "-";
    out += b & 2 ? "w" : "-";
    out += sp ? (i === 2 ? (x ? "t" : "T") : x ? "s" : "S") : x ? "x" : "-";
  }
  return out;
}
export const modeToOctal = (mode: number) => (mode & 0o7000 ? (mode & 0o7777).toString(8).padStart(4, "0") : (mode & 0o777).toString(8).padStart(3, "0"));
const who = (b: number) => [b & 4 ? "read" : "", b & 2 ? "write" : "", b & 1 ? "execute" : ""].filter(Boolean).join(", ") || "nothing";
export function umaskResult(umask: string): { file: string; dir: string } {
  if (!/^[0-7]{3,4}$/.test(umask.trim())) throw new ToolError("A umask is three or four octal digits, like 022.");
  const u = parseInt(umask, 8) & 0o777;
  return { file: (0o666 & ~u).toString(8).padStart(3, "0"), dir: (0o777 & ~u).toString(8).padStart(3, "0") };
}
const bit = (key: string, label: string, def: boolean) => ({ kind: "boolean" as const, key, label, default: def });
export const chmodCalculator = defineTool({
  id: "chmod-calculator", name: "chmod Calculator", category: "developer",
  description: "Convert file permissions between octal, symbolic and checkboxes, plus umask.",
  keywords: ["chmod", "permissions", "octal", "symbolic", "umask", "unix", "linux", "rwx"],
  accepts: { text: true }, processing: "local",
  options: [
    bit("ur", "Owner can read", true), bit("uw", "Owner can write", true), bit("ux", "Owner can execute", false),
    bit("gr", "Group can read", true), bit("gw", "Group can write", false), bit("gx", "Group can execute", false),
    bit("or", "Others can read", true), bit("ow", "Others can write", false), bit("ox", "Others can execute", false),
    bit("setuid", "Set user ID (setuid)", false), bit("setgid", "Set group ID (setgid)", false), bit("sticky", "Sticky bit", false),
    { kind: "text", key: "umask", label: "umask to explain (optional)", default: "022", placeholder: "022" },
  ],
  async run(input, o): Promise<ToolOutput> {
    const typed = getText(input).trim();
    let mode: number;
    if (typed) mode = parseMode(typed);
    else {
      mode = 0;
      (["ur", "uw", "ux", "gr", "gw", "gx", "or", "ow", "ox"] as const).forEach((k, i) => { if (optB(o, k)) mode |= 1 << (8 - i); });
      if (optB(o, "setuid")) mode |= 0o4000;
      if (optB(o, "setgid")) mode |= 0o2000;
      if (optB(o, "sticky")) mode |= 0o1000;
    }
    const oct = modeToOctal(mode);
    const sym = modeToSymbolic(mode);
    const part = (sh: number) => ["r", "w", "x"].map((c, i) => ((mode >> sh) & (4 >> i) ? c : "")).join("");
    const lines = [
      `Octal: ${oct}`,
      `Symbolic: ${sym}`,
      `Command: chmod ${oct} file`,
      `Command (symbolic): chmod u=${part(6)}${mode & 0o4000 ? "s" : ""},g=${part(3)}${mode & 0o2000 ? "s" : ""},o=${part(0)}${mode & 0o1000 ? "t" : ""} file`,
      `Owner: ${who((mode >> 6) & 7)}`,
      `Group: ${who((mode >> 3) & 7)}`,
      `Others: ${who(mode & 7)}`,
    ];
    if (mode & 0o4000) lines.push("Setuid: runs as the file's owner");
    if (mode & 0o2000) lines.push("Setgid: runs as the file's group (new files in a directory inherit the group)");
    if (mode & 0o1000) lines.push("Sticky: only the owner can delete files in this directory");
    const um = optS(o, "umask").trim();
    if (um) { const r = umaskResult(um); lines.push(`With umask ${um}: new files get ${r.file}, new directories get ${r.dir}`); }
    return { text: lines.join("\n"), meta: { octal: oct } };
  },
});

export const devBTextTools = [
  gitignoreGenerator, conventionalCommitBuilder, gitBranchNameGenerator, semverCalculator, semverParser, githubUrlParser,
  sqlInsertGenerator, sqlInClauseGenerator, regexEscapeTool, regexSplitter, regexMatchExtractor, chmodCalculator,
];
