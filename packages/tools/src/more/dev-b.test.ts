import { describe, expect, it } from "vitest";
import { ToolError } from "@gizmobit/core";
import { noopCtx } from "../util";
import { devBTools, signJwt } from "./dev-b";
import { parseCurl, shellSplit } from "./dev-b-curl";
import { rangeToCidrs, parseIPv6, compressIPv6 } from "./dev-b-net";
import { satisfies, cmpSemver, mustSemver } from "./dev-b-text";

const run = async (id: string, text: string | undefined, opts: Record<string, string | number | boolean> = {}) => {
  const t = devBTools.find((x) => x.id === id);
  if (!t) throw new Error(`no tool ${id}`);
  const o = Object.fromEntries(t.options.map((f) => [f.key, f.default]));
  return t.run({ text }, { ...o, ...opts }, noopCtx());
};
const txt = async (id: string, text: string | undefined, opts = {}) => (await run(id, text, opts)).text!;
const fails = (id: string, text: string | undefined, opts = {}) => expect(run(id, text, opts)).rejects.toBeInstanceOf(ToolError);

describe("registry", () => {
  it("has unique ids and complete metadata", () => {
    const ids = devBTools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(30);
    for (const t of devBTools) {
      expect(t.description.length).toBeLessThan(100 + 40);
      expect(t.keywords.length).toBeGreaterThanOrEqual(3);
      expect(t.processing).toBe("local");
    }
  });
});

describe("cURL parsing and converters", () => {
  const curl = `curl -X POST 'https://api.example.com/users' \\\n  -H 'Content-Type: application/json' \\\n  -H "Authorization: Bearer abc" \\\n  -d '{"name":"Ann","age":3}'`;
  it("tokenises shell quoting", () => {
    expect(shellSplit(`a 'b c' "d\\"e" f\\ g $'h\\ti'`)).toEqual(["a", "b c", 'd"e', "f g", "h\ti"]);
  });
  it("parses a curl command", () => {
    const r = parseCurl(curl);
    expect(r.method).toBe("POST");
    expect(r.url).toBe("https://api.example.com/users");
    expect(r.headers).toContainEqual(["Authorization", "Bearer abc"]);
    expect(r.body).toBe('{"name":"Ann","age":3}');
  });
  it("handles -u, -G and combined flags", () => {
    expect(parseCurl("curl -sSL -u user:pass example.com").headers[0]).toEqual(["Authorization", "Basic dXNlcjpwYXNz"]);
    expect(parseCurl("curl -G -d a=1 -d b=2 https://x.io/s").url).toBe("https://x.io/s?a=1&b=2");
    expect(parseCurl("curl -I https://x.io").method).toBe("HEAD");
  });
  it("converts to each target", async () => {
    expect(await txt("curl-converter", curl)).toContain('method: "POST"');
    expect(await txt("curl-converter", curl, { target: "axios" })).toContain('method: "post"');
    const py = await txt("curl-converter", curl, { target: "python" });
    expect(py).toContain("requests.post(");
    expect(py).toContain('"name": "Ann"');
    expect(await txt("curl-converter", curl, { target: "go" })).toContain('http.NewRequest("POST"');
    expect(await txt("curl-converter", curl, { target: "php" })).toContain("CURLOPT_CUSTOMREQUEST => 'POST'");
    expect(await txt("curl-converter", curl, { target: "httpie" })).toMatch(/^http POST /);
  });
  it("rejects non-curl, empty and form uploads", async () => {
    await fails("curl-converter", "wget http://x");
    await fails("curl-converter", "");
    await fails("curl-converter", "curl -F a=@f https://x.io");
    await fails("curl-converter", "curl -H 'unclosed https://x.io");
  });
});

describe("request code generators", () => {
  const spec = "POST https://api.example.com/items\nContent-Type: application/json\nX-Key: a'b\n\n{\"a\":1}";
  it("generates curl with proper quoting", async () => {
    expect(await txt("curl-generator", spec, { multiline: false })).toBe(
      `curl -X POST 'https://api.example.com/items' -H 'Content-Type: application/json' -H 'X-Key: a'\\''b' --data-raw '{"a":1}'`,
    );
    expect(await txt("curl-generator", "https://x.io/a", { multiline: false })).toBe("curl 'https://x.io/a'");
  });
  it("generates fetch, axios and httpie", async () => {
    const f = await txt("fetch-code-generator", spec);
    expect(f).toContain('await fetch("https://api.example.com/items"');
    expect(f).toContain("body: JSON.stringify({");
    expect(await txt("fetch-code-generator", spec, { style: "then" })).toContain(".then(");
    expect(await txt("axios-code-generator", spec)).toContain("data: {");
    expect(await txt("httpie-command-generator", "GET https://x.io/a?b=1\nAccept: text/html")).toBe("http 'https://x.io/a?b=1' Accept:text/html");
  });
  it("rejects bad specs", async () => {
    await fails("fetch-code-generator", "ftp://x");
    await fails("axios-code-generator", "FETCH https://x.io");
    await fails("curl-generator", "GET https://x.io\nnot a header");
    await fails("httpie-command-generator", "");
  });
});

describe("reference lookups", () => {
  it("http headers", async () => {
    expect(await txt("http-headers-reference", "etag")).toContain("ETag (response)");
    expect(await txt("http-headers-reference", "cors", { type: "response" })).toContain("Access-Control-Allow-Origin");
    expect((await run("http-headers-reference", "")).meta!.headers).toBeGreaterThan(40);
    await fails("http-headers-reference", "zzzznothing");
  });
  it("git commands", async () => {
    const t = await txt("git-command-reference", "undo last commit");
    expect(t).toContain("git reset --soft HEAD~1");
    await fails("git-command-reference", "qqqqqq");
  });
  it("ascii table", async () => {
    const all = await txt("ascii-table", "");
    expect(all.split("\n")).toHaveLength(129);
    expect(await txt("ascii-table", "A", { format: "csv" })).toBe("Dec,Hex,Oct,Bin,Char\n65,41,101,01000001,A");
    expect(await txt("ascii-table", "\n", { format: "csv" })).toContain("10,0A,012,00001010,LF");
    expect(await txt("ascii-table", "é")).toContain("not ASCII");
  });
});

describe("git helpers", () => {
  it("gitignore combines sections", async () => {
    const t = await txt("gitignore-generator", "", { python: true });
    expect(t).toContain("# Node\nnode_modules/");
    expect(t).toContain("__pycache__/");
    expect(t).toContain(".DS_Store");
    expect(await txt("gitignore-generator", "secret.txt")).toContain("# Custom\nsecret.txt");
    await fails("gitignore-generator", "", { node: false, vscode: false, macos: false });
  });
  it("conventional commit", async () => {
    expect(await txt("conventional-commit-builder", "add login page.\n\nUses OAuth.", { type: "feat", scope: "auth" })).toBe("feat(auth): add login page\n\nUses OAuth.");
    expect(await txt("conventional-commit-builder", "drop v1 API", { type: "refactor", breaking: true, breakingNote: "v1 removed", footer: "Closes #4" })).toBe(
      "refactor!: drop v1 API\n\nBREAKING CHANGE: v1 removed\nCloses #4",
    );
    await fails("conventional-commit-builder", "   ");
  });
  it("branch name", async () => {
    expect(await txt("git-branch-name-generator", "Add Login page (OAuth)!", { ticket: "PROJ-123" })).toBe("feature/PROJ-123-add-login-page-oauth");
    expect(await txt("git-branch-name-generator", "Crème brûlée", { prefix: "none" })).toBe("creme-brulee");
    expect(await txt("git-branch-name-generator", "a very long description indeed", { maxLen: 10, prefix: "fix" })).toBe("fix/a-very-lon");
    await fails("git-branch-name-generator", "!!!", { ticket: "" });
  });
});

describe("semver", () => {
  it("compares with prerelease rules", () => {
    expect(cmpSemver(mustSemver("1.2.3"), mustSemver("1.10.0"))).toBe(-1);
    expect(cmpSemver(mustSemver("1.0.0-alpha"), mustSemver("1.0.0"))).toBe(-1);
    expect(cmpSemver(mustSemver("1.0.0-alpha.1"), mustSemver("1.0.0-alpha.beta"))).toBe(-1);
    expect(cmpSemver(mustSemver("1.0.0+a"), mustSemver("1.0.0+b"))).toBe(0);
  });
  it("checks ranges", () => {
    const yes: [string, string][] = [["1.2.3", "^1.0.0"], ["1.2.3", "~1.2.0"], ["0.2.5", "^0.2.3"], ["1.5.0", ">=1.2.0 <2.0.0"], ["1.9.0", "1.x"], ["2.0.0", "1.x || >=2"], ["1.5.0", "1.2.3 - 2.0.0"], ["3.0.0", "*"], ["2.0.0-beta.1", ">=2.0.0-beta.0"]];
    const no: [string, string][] = [["2.0.0", "^1.0.0"], ["1.3.0", "~1.2.0"], ["0.3.0", "^0.2.3"], ["0.0.4", "^0.0.3"], ["1.2.3-beta", "^1.0.0"], ["1.0.0", ">1.0.0"], ["2.1.0", "1.2.3 - 2.0.0"], ["1.2.0", ">1.2"]];
    for (const [v, r] of yes) expect(satisfies(v, r), `${v} ${r}`).toBe(true);
    for (const [v, r] of no) expect(satisfies(v, r), `${v} ${r}`).toBe(false);
  });
  it("calculator modes", async () => {
    expect(await txt("semver-calculator", "1.2.3 1.10.0")).toBe("1.2.3 < 1.10.0");
    expect(await txt("semver-calculator", "1.2.3", { mode: "bump", bump: "minor" })).toBe("1.3.0");
    expect(await txt("semver-calculator", "1.2.3-beta.1", { mode: "bump", bump: "prerelease" })).toBe("1.2.3-beta.2");
    expect(await txt("semver-calculator", "1.2.3", { mode: "bump", bump: "premajor", preid: "beta" })).toBe("2.0.0-beta.0");
    expect(await txt("semver-calculator", "2.0.0-rc.1", { mode: "bump", bump: "major" })).toBe("2.0.0");
    expect(await txt("semver-calculator", "1.2.3\n^1.0.0", { mode: "satisfies" })).toBe("1.2.3 satisfies ^1.0.0");
    expect(await txt("semver-calculator", "1.10.0\n1.2.0\n1.2.0-rc.1", { mode: "sort" })).toBe("1.2.0-rc.1\n1.2.0\n1.10.0");
    await fails("semver-calculator", "1.2");
    await fails("semver-calculator", "1.2.3", { mode: "satisfies" });
    await fails("semver-calculator", "1.2.3\n^banana", { mode: "satisfies" });
  });
  it("parser", async () => {
    const t = await txt("semver-parser", "v1.2.3-beta.4+build.5");
    expect(t).toContain("major: 1");
    expect(t).toContain("prerelease: beta.4");
    expect(t).toContain("build: build.5");
    await fails("semver-parser", "nope");
  });
});

describe("github url parser", () => {
  it("parses a blob url", async () => {
    const t = await txt("github-url-parser", "https://github.com/vitejs/vite/blob/main/packages/vite/package.json?plain=1#L3");
    expect(t).toContain("Owner: vitejs");
    expect(t).toContain("Branch / tag / commit: main");
    expect(t).toContain("Path: packages/vite/package.json");
    expect(t).toContain("Raw file: https://raw.githubusercontent.com/vitejs/vite/main/packages/vite/package.json");
    expect(t).toContain("Zip: https://github.com/vitejs/vite/archive/main.zip");
  });
  it("parses ssh, shorthand, raw and pulls", async () => {
    expect(await txt("github-url-parser", "git@github.com:owner/repo.git")).toContain("Repo: repo\n");
    expect(await txt("github-url-parser", "owner/repo")).toContain("Clone (HTTPS): https://github.com/owner/repo.git");
    expect(await txt("github-url-parser", "https://raw.githubusercontent.com/o/r/dev/a/b.txt")).toContain("Path: a/b.txt");
    expect(await txt("github-url-parser", "https://github.com/o/r/pull/42")).toContain("Number: 42");
  });
  it("rejects other links", async () => {
    await fails("github-url-parser", "https://gitlab.com/a/b");
    await fails("github-url-parser", "https://github.com/onlyowner");
  });
});

describe("sql tools", () => {
  const rows = "id,name,note,active\n1,Ann,,true\n2,O'Brien,x\\y,false";
  it("generates inserts per dialect", async () => {
    expect(await txt("sql-insert-generator", rows, { table: "public.users" })).toBe(
      `INSERT INTO "public"."users" ("id", "name", "note", "active") VALUES\n  (1, 'Ann', NULL, TRUE),\n  (2, 'O''Brien', 'x\\y', FALSE);`,
    );
    expect(await txt("sql-insert-generator", rows, { dialect: "mysql", table: "u" })).toContain("`u` (`id`, `name`, `note`, `active`)");
    expect(await txt("sql-insert-generator", rows, { dialect: "mysql", table: "u" })).toContain("'x\\\\y'");
    expect(await txt("sql-insert-generator", rows, { dialect: "mssql", table: "u" })).toContain("[u] ([id]");
    expect(await txt("sql-insert-generator", rows, { dialect: "mssql", table: "u" })).toContain("(1, 'Ann', NULL, 1)");
  });
  it("batches and detects tabs", async () => {
    const t = await txt("sql-insert-generator", "a\tb\n1\t2\n3\t4\n5\t6", { batch: 2 });
    expect(t.split("\n\n")).toHaveLength(2);
  });
  it("rejects ragged or header-only input", async () => {
    await fails("sql-insert-generator", "a,b\n1");
    await fails("sql-insert-generator", "a,b");
  });
  it("IN clause", async () => {
    expect(await txt("sql-in-clause-generator", "1\n2\n2\n3", { column: "id" })).toBe("id IN (1, 2, 3)");
    expect(await txt("sql-in-clause-generator", "a, b'c", { not: true })).toBe("NOT IN ('a', 'b''c')");
    expect(await txt("sql-in-clause-generator", "1,2", { quote: "always" })).toBe("IN ('1', '2')");
    await fails("sql-in-clause-generator", " , ,\n");
  });
});

describe("html and css", () => {
  it("formats html", async () => {
    const out = await txt("html-formatter", '<!DOCTYPE html><html><head><title>T</title><style>a{color:red}</style></head><body><div   class="a b" ><p>Hello <b>big</b> world</p><ul><li>One<li>Two</ul><br><pre>  keep\n  me</pre></div></body></html>');
    expect(out).toBe(
      [
        "<!DOCTYPE html>", "<html>", "  <head>", "    <title>T</title>", "    <style>", "      a{color:red}", "    </style>", "  </head>", "  <body>",
        '    <div class="a b">', "      <p>Hello <b>big</b> world</p>", "      <ul>", "        <li>One</li>", "        <li>Two</li>", "      </ul>",
        "      <br>", "      <pre>  keep\n  me</pre>", "    </div>", "  </body>", "</html>",
      ].join("\n").replace("<li>One</li>", "<li>One</li>"),
    );
    await fails("html-formatter", "  ");
  });
  it("minifies html", async () => {
    const src = '<!-- hi -->\n<div>\n  <p>Hello   <b>there</b> <i>you</i></p>\n  <pre>  a\n b</pre>\n  <style>\n a { color : red ; }\n </style>\n</div>\n';
    expect(await txt("html-minifier", src)).toBe("<div><p>Hello <b>there</b> <i>you</i></p><pre>  a\n b</pre><style>a{color:red}</style></div>");
    expect(await txt("html-minifier", "<!-- x --><p>a</p>", { comments: false })).toBe("<!-- x --><p>a</p>");
    await fails("html-minifier", "");
  });
  it("formats css", async () => {
    const out = await txt("css-formatter", '/* c */a,b>c{color:red;background:url(data:image/png;base64,AA==)}@media (min-width:600px){.x{margin:0 auto!important}}p::after{content:"a;b{"}');
    expect(out).toBe(
      [
        "/* c */", "a,", "b > c {", "  color: red;", "  background: url(data:image/png;base64,AA==);", "}", "", "@media (min-width: 600px) {", "  .x {", "    margin: 0 auto !important;", "  }", "}", "",
        "p::after {", '  content: "a;b{";', "}",
      ].join("\n"),
    );
    await fails("css-formatter", "a{color:red");
    await fails("css-formatter", "a{}}");
  });
  it("minifies css safely", async () => {
    expect(await txt("css-minifier", 'a  >  b , c:hover { color : red ; margin : 0   auto ; content : "a  b ; /* x */" ; width: calc(1px + 2px) }\n/* gone */\n@media (min-width: 600px) { p { top : 0 } }')).toBe(
      'a>b,c:hover{color:red;margin:0 auto;content:"a  b ; /* x */";width:calc(1px + 2px)}@media (min-width:600px){p{top:0}}',
    );
    expect(await txt("css-minifier", "/*! keep */ a { b : c }")).toBe("/*! keep */a{b:c}");
    expect(await txt("css-minifier", "a :hover{x:y}")).toBe("a :hover{x:y}");
    await fails("css-minifier", "a { b: c");
  });
});

describe("regex tools", () => {
  it("escapes per flavor", async () => {
    expect(await txt("regex-escape", "a.b*c?(d)[e]{f}|g^h$i\\j/")).toBe("a\\.b\\*c\\?\\(d\\)\\[e\\]\\{f\\}\\|g\\^h\\$i\\\\j/");
    expect(await txt("regex-escape", "a/b", { slash: true })).toBe("a\\/b");
    expect(await txt("regex-escape", "a b-c", { flavor: "python" })).toBe("a\\ b\\-c");
    expect(await txt("regex-escape", "1+1=2", { flavor: "php" })).toBe("1\\+1\\=2");
    expect(await txt("regex-escape", "a.b", { flavor: "java" })).toBe("\\Qa.b\\E");
    await fails("regex-escape", "");
  });
  it("splits", async () => {
    expect(await txt("regex-splitter", "a, b,c ,d", { pattern: "\\s*,\\s*" })).toBe("a\nb\nc\nd");
    expect(await txt("regex-splitter", "a1b22c", { pattern: "(\\d+)", groups: true, format: "json" })).toBe(JSON.stringify(["a", "1", "b", "22", "c"], null, 2));
    expect(await txt("regex-splitter", "abc", { pattern: "(?:)", format: "json" })).toBe(JSON.stringify(["a", "b", "c"], null, 2));
    expect(await txt("regex-splitter", ",a,,b,", { pattern: ",", skipEmpty: true })).toBe("a\nb");
    await fails("regex-splitter", "abc", { pattern: "(" });
    await fails("regex-splitter", "abc", { pattern: "a", flags: "gg" });
  });
  it("extracts matches", async () => {
    expect(await txt("regex-match-extractor", "a1 b22 c333", { pattern: "\\d+" })).toBe("1\n22\n333");
    expect(await txt("regex-match-extractor", "k=v; x=y", { pattern: "(\\w)=(\\w)", output: "groups" })).toBe("k\tv\nx\ty");
    expect(JSON.parse(await txt("regex-match-extractor", "id:7", { pattern: "(?<id>\\d)", output: "json" }))[0].named).toEqual({ id: "7" });
    expect(await txt("regex-match-extractor", "a a b", { pattern: "\\w", unique: true })).toBe("a\nb");
    expect(await txt("regex-match-extractor", "abc", { pattern: "\\d" })).toBe("No matches.");
    await fails("regex-match-extractor", "abc", { pattern: "[" });
  });
});

describe("jwt signer", () => {
  const payload = '{"sub":"1234567890","name":"John Doe","iat":1516239022}';
  it("matches the well-known HS256 example", async () => {
    expect(await txt("jwt-signer", payload, { key: "your-256-bit-secret" })).toBe(
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
    );
  });
  it("adds iat, exp and kid", async () => {
    const t = await txt("jwt-signer", '{"a":1}', { key: "k", iat: true, expMinutes: 5, kid: "k1" });
    const [h, p] = t.split(".").slice(0, 2).map((x) => JSON.parse(atob(x.replace(/-/g, "+").replace(/_/g, "/"))));
    expect(h.kid).toBe("k1");
    expect(p.exp - p.iat).toBe(300);
  });
  const toPem = (der: ArrayBuffer) => `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...new Uint8Array(der))).match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----`;
  const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  it("signs RS256 verifiably", async () => {
    const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
    const pem = toPem(await crypto.subtle.exportKey("pkcs8", kp.privateKey));
    const t = await signJwt({ a: 1 }, "RS256", pem);
    const [h, p, s] = t.split(".");
    expect(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", kp.publicKey, unb64(s!), new TextEncoder().encode(`${h}.${p}`))).toBe(true);
  });
  it("signs ES256 verifiably", async () => {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const pem = toPem(await crypto.subtle.exportKey("pkcs8", kp.privateKey));
    const t = await txt("jwt-signer", '{"a":1}', { alg: "ES256", key: pem });
    const [h, p, s] = t.split(".");
    expect(unb64(s!).length).toBe(64);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, kp.publicKey, unb64(s!), new TextEncoder().encode(`${h}.${p}`))).toBe(true);
  });
  it("fails clearly", async () => {
    await fails("jwt-signer", payload, { key: "" });
    await fails("jwt-signer", "{bad", { key: "k" });
    await fails("jwt-signer", "[1]", { key: "k" });
    await fails("jwt-signer", payload, { alg: "RS256", key: "not a key" });
    await fails("jwt-signer", payload, { alg: "RS256", key: "-----BEGIN RSA PRIVATE KEY-----\nAA\n-----END RSA PRIVATE KEY-----" });
  });
});

describe("network tools", () => {
  it("subnet calculator", async () => {
    const t = await txt("subnet-cidr-calculator", "192.168.1.130/26");
    expect(t).toContain("Network: 192.168.1.128/26");
    expect(t).toContain("Netmask: 255.255.255.192");
    expect(t).toContain("Broadcast: 192.168.1.191");
    expect(t).toContain("First host: 192.168.1.129");
    expect(t).toContain("Last host: 192.168.1.190");
    expect(t).toContain("Usable hosts: 62");
    expect(t).toContain("Type: Private");
    expect(await txt("subnet-cidr-calculator", "10.0.0.1 255.0.0.0")).toContain("Network: 10.0.0.0/8");
    expect(await txt("subnet-cidr-calculator", "10.0.0.5/31")).toContain("Usable hosts: 2");
    expect(await txt("subnet-cidr-calculator", "8.8.8.8/32")).toContain("Usable hosts: 1");
    await fails("subnet-cidr-calculator", "10.0.0.1");
    await fails("subnet-cidr-calculator", "10.0.0.256/24");
    await fails("subnet-cidr-calculator", "10.0.0.1/33");
    await fails("subnet-cidr-calculator", "10.0.0.1 255.0.255.0");
  });
  it("subnet splitter", async () => {
    const t = await txt("subnet-splitter", "192.168.0.0/24");
    expect(t.split("\n").map((l) => l.split("\t")[0])).toEqual(["192.168.0.0/26", "192.168.0.64/26", "192.168.0.128/26", "192.168.0.192/26"]);
    expect((await txt("subnet-splitter", "10.0.0.0/24", { newPrefix: 25 })).split("\n")).toHaveLength(2);
    await fails("subnet-splitter", "10.0.0.0/24", { parts: 3 });
    await fails("subnet-splitter", "10.0.0.0/30", { newPrefix: 33 });
    await fails("subnet-splitter", "10.0.0.0/24", { newPrefix: 24 });
  });
  it("range to cidr", async () => {
    expect(await txt("ip-range-to-cidr", "10.0.0.1 - 10.0.0.6")).toBe("10.0.0.1/32\n10.0.0.2/31\n10.0.0.4/31\n10.0.0.6/32");
    expect(await txt("ip-range-to-cidr", "192.168.0.0-192.168.255.255")).toBe("192.168.0.0/16");
    expect(await txt("ip-range-to-cidr", "0.0.0.0 255.255.255.255")).toBe("0.0.0.0/0");
    expect(await txt("ip-range-to-cidr", "2001:db8:: to 2001:db8::ffff")).toBe("2001:db8::/112");
    expect(rangeToCidrs(5n, 5n, 32)).toEqual([{ start: 5n, prefix: 32 }]);
    await fails("ip-range-to-cidr", "10.0.0.9 - 10.0.0.1");
    await fails("ip-range-to-cidr", "10.0.0.1 - ::1");
    await fails("ip-range-to-cidr", "10.0.0.1");
  });
  it("ipv6 calculator", async () => {
    expect(compressIPv6(parseIPv6("2001:0db8:0000:0000:0000:ff00:0042:8329"))).toBe("2001:db8::ff00:42:8329");
    expect(compressIPv6(parseIPv6("1:0:0:2:0:0:0:3"))).toBe("1:0:0:2::3");
    expect(compressIPv6(parseIPv6("1:0:2:3:4:5:6:7"))).toBe("1:0:2:3:4:5:6:7");
    const t = await txt("ipv6-calculator", "2001:db8:1234::5/48");
    expect(t).toContain("Expanded: 2001:0db8:1234:0000:0000:0000:0000:0005");
    expect(t).toContain("Network: 2001:db8:1234::/48");
    expect(t).toContain("Last address: 2001:db8:1234:ffff:ffff:ffff:ffff:ffff");
    expect(t).toContain("Total addresses: 1208925819614629174706176");
    expect(t).toContain("Documentation");
    expect(await txt("ipv6-calculator", "::1")).toContain("Expanded: 0000:0000:0000:0000:0000:0000:0000:0001");
    expect(await txt("ipv6-calculator", "::ffff:192.168.1.1")).toContain("Embedded IPv4: 192.168.1.1");
    await fails("ipv6-calculator", "2001:db8::1::2");
    await fails("ipv6-calculator", "12345::1");
    await fails("ipv6-calculator", "::1/129");
    await fails("ipv6-calculator", "1.2.3.4");
  });
  it("ip address converter", async () => {
    const t = await txt("ip-address-converter", "192.168.1.1");
    expect(t).toContain("Integer: 3232235777");
    expect(t).toContain("Hex: 0xC0A80101");
    expect(t).toContain("Binary: 11000000.10101000.00000001.00000001");
    expect(t).toContain("IPv4-mapped IPv6: ::ffff:c0a8:101");
    expect(t).toContain("Reverse DNS: 1.1.168.192.in-addr.arpa");
    for (const form of ["3232235777", "0xC0A80101", "11000000101010000000000100000001", "::ffff:c0a8:101"]) expect(await txt("ip-address-converter", form)).toContain("Dotted: 192.168.1.1");
    await fails("ip-address-converter", "999.1.1.1");
    await fails("ip-address-converter", "4294967296");
    await fails("ip-address-converter", "01.2.3.4");
    await fails("ip-address-converter", "2001:db8::1");
  });
});

describe("chmod calculator", () => {
  it("converts octal and symbolic", async () => {
    const t = await txt("chmod-calculator", "755");
    expect(t).toContain("Symbolic: rwxr-xr-x");
    expect(t).toContain("chmod u=rwx,g=rx,o=rx file");
    expect(await txt("chmod-calculator", "rwxr-xr-x")).toContain("Octal: 755");
    expect(await txt("chmod-calculator", "-rw-r--r--")).toContain("Octal: 644");
    expect(await txt("chmod-calculator", "u=rwx,g=rx,o=rx")).toContain("Octal: 755");
    expect(await txt("chmod-calculator", "u+x")).toContain("Octal: 744");
    expect(await txt("chmod-calculator", "go-r")).toContain("Octal: 600");
    expect(await txt("chmod-calculator", "4755")).toContain("Symbolic: rwsr-xr-x");
    expect(await txt("chmod-calculator", "1777")).toContain("Symbolic: rwxrwxrwt");
    expect(await txt("chmod-calculator", "rwSr--r--")).toContain("Octal: 4644");
  });
  it("uses the checkboxes and umask", async () => {
    const t = await txt("chmod-calculator", "", { umask: "027" });
    expect(t).toContain("Octal: 644");
    expect(t).toContain("new files get 640, new directories get 750");
    expect(await txt("chmod-calculator", "", { ur: true, uw: true, ux: true, gr: true, gw: false, gx: true, or: false, ow: false, ox: false, setgid: true })).toContain("Octal: 2750");
  });
  it("rejects nonsense", async () => {
    await fails("chmod-calculator", "999");
    await fails("chmod-calculator", "rwxrwxrwz");
    await fails("chmod-calculator", "banana");
    await fails("chmod-calculator", "", { umask: "9" });
  });
});
