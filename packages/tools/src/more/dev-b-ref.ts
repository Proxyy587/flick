import { ToolError } from "@flick/core";
import { defineTool, getText, optS } from "../util";

/* ================= HTTP headers ================= */

interface HeaderInfo { name: string; type: "request" | "response" | "both"; group: string; desc: string; example: string }
export const HEADERS: HeaderInfo[] = [
  { name: "Accept", type: "request", group: "content", desc: "Which content types the client can handle.", example: "Accept: application/json" },
  { name: "Accept-Encoding", type: "request", group: "content", desc: "Which compression formats the client understands.", example: "Accept-Encoding: gzip, br" },
  { name: "Accept-Language", type: "request", group: "content", desc: "Preferred human languages for the response.", example: "Accept-Language: en-GB,en;q=0.8" },
  { name: "Authorization", type: "request", group: "auth", desc: "Credentials to authenticate the client, such as a bearer token or basic auth.", example: "Authorization: Bearer eyJhbGciOi..." },
  { name: "Cache-Control", type: "both", group: "caching", desc: "Caching rules for browsers and proxies: max-age, no-store, no-cache, private, public.", example: "Cache-Control: public, max-age=3600" },
  { name: "Connection", type: "both", group: "connection", desc: "Whether the network connection stays open after the response.", example: "Connection: keep-alive" },
  { name: "Content-Disposition", type: "response", group: "content", desc: "Show the body inline or download it as a file with a given name.", example: 'Content-Disposition: attachment; filename="report.pdf"' },
  { name: "Content-Encoding", type: "both", group: "content", desc: "The compression applied to the body.", example: "Content-Encoding: gzip" },
  { name: "Content-Length", type: "both", group: "content", desc: "Size of the body in bytes.", example: "Content-Length: 348" },
  { name: "Content-Security-Policy", type: "response", group: "security", desc: "Limits where scripts, styles, images and frames may load from, to block XSS.", example: "Content-Security-Policy: default-src 'self'" },
  { name: "Content-Type", type: "both", group: "content", desc: "The media type of the body, with charset or boundary.", example: "Content-Type: application/json; charset=utf-8" },
  { name: "Cookie", type: "request", group: "cookies", desc: "Cookies the browser sends back to the server.", example: "Cookie: session=abc123; theme=dark" },
  { name: "Cross-Origin-Opener-Policy", type: "response", group: "security", desc: "Isolates the page's browsing context from cross-origin windows.", example: "Cross-Origin-Opener-Policy: same-origin" },
  { name: "Cross-Origin-Resource-Policy", type: "response", group: "security", desc: "Says which origins may load this resource.", example: "Cross-Origin-Resource-Policy: same-site" },
  { name: "ETag", type: "response", group: "caching", desc: "A version fingerprint of the resource, used for conditional requests.", example: 'ETag: "33a64df5"' },
  { name: "Access-Control-Allow-Origin", type: "response", group: "cors", desc: "Which origin may read the response from JavaScript (CORS).", example: "Access-Control-Allow-Origin: https://app.example.com" },
  { name: "Access-Control-Allow-Methods", type: "response", group: "cors", desc: "Methods allowed for cross-origin requests, answered to a preflight.", example: "Access-Control-Allow-Methods: GET, POST, PUT" },
  { name: "Access-Control-Allow-Headers", type: "response", group: "cors", desc: "Request headers allowed on a cross-origin request.", example: "Access-Control-Allow-Headers: Content-Type, Authorization" },
  { name: "Access-Control-Allow-Credentials", type: "response", group: "cors", desc: "Allows cookies and auth on cross-origin requests.", example: "Access-Control-Allow-Credentials: true" },
  { name: "Access-Control-Max-Age", type: "response", group: "cors", desc: "How long a preflight answer may be cached, in seconds.", example: "Access-Control-Max-Age: 600" },
  { name: "Expires", type: "response", group: "caching", desc: "Date after which the response is stale. Cache-Control max-age wins if both exist.", example: "Expires: Wed, 21 Oct 2026 07:28:00 GMT" },
  { name: "Host", type: "request", group: "general", desc: "The host and port the request is for. Required in HTTP/1.1.", example: "Host: example.com" },
  { name: "If-Modified-Since", type: "request", group: "conditional", desc: "Ask for the body only if it changed since this date, otherwise 304.", example: "If-Modified-Since: Wed, 21 Oct 2026 07:28:00 GMT" },
  { name: "If-None-Match", type: "request", group: "conditional", desc: "Send the body only if the ETag no longer matches, otherwise 304.", example: 'If-None-Match: "33a64df5"' },
  { name: "If-Match", type: "request", group: "conditional", desc: "Proceed only if the ETag still matches. Prevents lost updates.", example: 'If-Match: "33a64df5"' },
  { name: "Last-Modified", type: "response", group: "caching", desc: "When the resource last changed.", example: "Last-Modified: Wed, 21 Oct 2026 07:28:00 GMT" },
  { name: "Location", type: "response", group: "general", desc: "Where to go next, used with 201 and 3xx redirects.", example: "Location: /items/42" },
  { name: "Origin", type: "request", group: "cors", desc: "The origin (scheme, host, port) that started the request.", example: "Origin: https://app.example.com" },
  { name: "Permissions-Policy", type: "response", group: "security", desc: "Turns browser features such as camera or geolocation on or off for the page.", example: "Permissions-Policy: camera=(), geolocation=(self)" },
  { name: "Range", type: "request", group: "content", desc: "Ask for part of a resource, such as for resumable downloads and video.", example: "Range: bytes=0-1023" },
  { name: "Content-Range", type: "response", group: "content", desc: "Which part of the whole resource a 206 response contains.", example: "Content-Range: bytes 0-1023/4096" },
  { name: "Referer", type: "request", group: "general", desc: "The page the request came from (the spelling is a historic typo).", example: "Referer: https://example.com/start" },
  { name: "Referrer-Policy", type: "response", group: "security", desc: "How much of the Referer to send when following links.", example: "Referrer-Policy: strict-origin-when-cross-origin" },
  { name: "Retry-After", type: "response", group: "general", desc: "How long to wait before retrying after a 429 or 503.", example: "Retry-After: 120" },
  { name: "Server", type: "response", group: "general", desc: "Names the server software. Often hidden to reduce fingerprinting.", example: "Server: nginx" },
  { name: "Set-Cookie", type: "response", group: "cookies", desc: "Stores a cookie. Add HttpOnly, Secure and SameSite for safety.", example: "Set-Cookie: id=a3fWa; Secure; HttpOnly; SameSite=Lax" },
  { name: "Strict-Transport-Security", type: "response", group: "security", desc: "Tells browsers to use HTTPS only for this site (HSTS).", example: "Strict-Transport-Security: max-age=31536000; includeSubDomains" },
  { name: "Transfer-Encoding", type: "both", group: "connection", desc: "How the body is sent over the wire, such as chunked.", example: "Transfer-Encoding: chunked" },
  { name: "User-Agent", type: "request", group: "general", desc: "Identifies the client software making the request.", example: "User-Agent: Mozilla/5.0 (X11; Linux x86_64)" },
  { name: "Vary", type: "response", group: "caching", desc: "Request headers that change the response, so caches keep separate copies.", example: "Vary: Accept-Encoding" },
  { name: "WWW-Authenticate", type: "response", group: "auth", desc: "Sent with 401 to say how to authenticate.", example: 'WWW-Authenticate: Bearer realm="api"' },
  { name: "X-Content-Type-Options", type: "response", group: "security", desc: "Stops browsers guessing a content type (MIME sniffing).", example: "X-Content-Type-Options: nosniff" },
  { name: "X-Frame-Options", type: "response", group: "security", desc: "Controls whether the page may be shown in a frame. CSP frame-ancestors is the modern form.", example: "X-Frame-Options: DENY" },
  { name: "X-Forwarded-For", type: "request", group: "general", desc: "Original client IP when behind a proxy or load balancer.", example: "X-Forwarded-For: 203.0.113.7, 198.51.100.2" },
  { name: "X-Request-ID", type: "both", group: "general", desc: "A unique id for tracing one request through logs.", example: "X-Request-ID: f058ebd6-02f7-4d3f-942e-904344e8cde5" },
  { name: "RateLimit-Remaining", type: "response", group: "general", desc: "How many requests are left in the current window.", example: "RateLimit-Remaining: 42" },
  { name: "Allow", type: "response", group: "general", desc: "Methods the resource supports. Sent with 405.", example: "Allow: GET, HEAD, OPTIONS" },
  { name: "Link", type: "response", group: "general", desc: "Related resources, used for pagination and preloading.", example: 'Link: <https://api.example.com/items?page=2>; rel="next"' },
  { name: "Upgrade", type: "both", group: "connection", desc: "Asks to switch protocol, such as to WebSocket.", example: "Upgrade: websocket" },
];

export function lookupHeaders(q: string, type: string): HeaderInfo[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return HEADERS.filter((h) => (type === "all" || h.type === type || h.type === "both") && words.every((w) => `${h.name} ${h.desc} ${h.group} ${h.type}`.toLowerCase().includes(w)));
}

export const httpHeadersReference = defineTool({
  id: "http-headers-reference", name: "HTTP Headers Reference", category: "developer",
  description: "Look up what common HTTP request and response headers do.",
  keywords: ["http", "headers", "reference", "cors", "cache", "cookie", "security", "lookup"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "select", key: "type", label: "Show", default: "all", options: [{ value: "all", label: "All headers" }, { value: "request", label: "Request headers" }, { value: "response", label: "Response headers" }] }],
  async run(input, o) {
    const hits = lookupHeaders(getText(input), optS(o, "type"));
    if (!hits.length) throw new ToolError("No header matches that. Try a name like cache, or a word like cors, cookie or security.");
    return { text: hits.map((h) => `${h.name} (${h.type})\n  ${h.desc}\n  Example: ${h.example}`).join("\n\n"), meta: { headers: hits.length }, view: { kind: "entries", items: hits.map((h) => ({ title: h.name, detail: `${h.desc} ${h.type === "both" ? "Used in requests and responses." : h.type === "request" ? "Sent in requests." : "Sent in responses."}`, code: h.example })) } };
  },
});

/* ================= Git ================= */

interface GitEntry { title: string; cmd: string; desc: string; undo?: string }
export const GIT: GitEntry[] = [
  { title: "Start a repository", cmd: "git init", desc: "Create a new repo in the current folder.", undo: "rm -rf .git (removes all history, be sure)" },
  { title: "Clone a repository", cmd: "git clone <url>", desc: "Copy a remote repo and its history." },
  { title: "See what changed", cmd: "git status", desc: "Show staged, unstaged and untracked files." },
  { title: "Stage a file", cmd: "git add <file>", desc: "Add changes to the next commit.", undo: "git restore --staged <file>" },
  { title: "Stage everything", cmd: "git add -A", desc: "Stage all new, changed and deleted files.", undo: "git restore --staged ." },
  { title: "Commit", cmd: 'git commit -m "message"', desc: "Record the staged changes.", undo: "git reset --soft HEAD~1 (keeps your changes staged)" },
  { title: "Fix the last commit message", cmd: 'git commit --amend -m "new message"', desc: "Rewrite the latest commit. Only before pushing.", undo: "git reset --soft HEAD@{1}" },
  { title: "Add a forgotten file to the last commit", cmd: "git add <file> && git commit --amend --no-edit", desc: "Fold a change into the previous commit." },
  { title: "Discard changes in a file", cmd: "git restore <file>", desc: "Throw away unstaged edits. This cannot be undone." },
  { title: "Unstage a file", cmd: "git restore --staged <file>", desc: "Take a file out of the next commit, keeping edits." },
  { title: "Undo the last commit, keep the work", cmd: "git reset --soft HEAD~1", desc: "Move back one commit; changes stay staged.", undo: "git reset --soft ORIG_HEAD" },
  { title: "Undo the last commit, drop the work", cmd: "git reset --hard HEAD~1", desc: "Move back one commit and delete its changes.", undo: "git reflog, then git reset --hard <hash>" },
  { title: "Undo a pushed commit safely", cmd: "git revert <hash>", desc: "Make a new commit that reverses an old one.", undo: "git revert <hash of the revert>" },
  { title: "Recover lost commits", cmd: "git reflog", desc: "List where HEAD has been, then reset or checkout a hash.", undo: "git reset --hard <hash>" },
  { title: "Create and switch to a branch", cmd: "git switch -c <branch>", desc: "Make a new branch and move onto it.", undo: "git switch - && git branch -d <branch>" },
  { title: "Switch branch", cmd: "git switch <branch>", desc: "Move to an existing branch." },
  { title: "List branches", cmd: "git branch -a", desc: "Show local and remote branches." },
  { title: "Delete a branch", cmd: "git branch -d <branch>", desc: "Delete a merged branch. Use -D to force.", undo: "git branch <branch> <hash from git reflog>" },
  { title: "Rename the current branch", cmd: "git branch -m <new-name>", desc: "Rename the branch you are on." },
  { title: "Merge a branch", cmd: "git merge <branch>", desc: "Bring another branch into the current one.", undo: "git reset --hard ORIG_HEAD" },
  { title: "Abort a merge in progress", cmd: "git merge --abort", desc: "Go back to before the merge started." },
  { title: "Rebase onto another branch", cmd: "git rebase <branch>", desc: "Replay your commits on top of another branch.", undo: "git reset --hard ORIG_HEAD" },
  { title: "Squash recent commits", cmd: "git rebase -i HEAD~3", desc: "Interactively combine or reword the last 3 commits.", undo: "git reset --hard ORIG_HEAD" },
  { title: "Fetch from the remote", cmd: "git fetch --all --prune", desc: "Download updates without changing your files." },
  { title: "Pull", cmd: "git pull --rebase", desc: "Fetch and replay your commits on top." },
  { title: "Push", cmd: "git push -u origin <branch>", desc: "Publish a branch and set its upstream." },
  { title: "Force push safely", cmd: "git push --force-with-lease", desc: "Overwrite remote only if nobody else pushed meanwhile." },
  { title: "Delete a remote branch", cmd: "git push origin --delete <branch>", desc: "Remove a branch from the remote." },
  { title: "Stash work in progress", cmd: "git stash push -m \"note\"", desc: "Shelve changes to get a clean tree.", undo: "git stash pop" },
  { title: "Restore stashed work", cmd: "git stash pop", desc: "Reapply the latest stash and drop it." },
  { title: "Show history", cmd: "git log --oneline --graph --decorate", desc: "Compact view of commits and branches." },
  { title: "Show a change", cmd: "git show <hash>", desc: "Display one commit and its diff." },
  { title: "See unstaged changes", cmd: "git diff", desc: "Compare working files to the index. Add --staged for staged changes." },
  { title: "Find who changed a line", cmd: "git blame <file>", desc: "Show the commit that last touched each line." },
  { title: "Find the commit that broke it", cmd: "git bisect start", desc: "Binary search history: mark bad and good commits.", undo: "git bisect reset" },
  { title: "Copy one commit", cmd: "git cherry-pick <hash>", desc: "Apply a commit from another branch here.", undo: "git cherry-pick --abort while it is stopped, or git reset --keep HEAD~1 after it finished" },
  { title: "Remove untracked files", cmd: "git clean -fd", desc: "Delete untracked files and folders. Run with -n first to preview." },
  { title: "Stop tracking a file but keep it", cmd: "git rm --cached <file>", desc: "Remove from git, leave on disk. Add it to .gitignore." },
  { title: "Tag a release", cmd: "git tag -a v1.0.0 -m \"Release 1.0.0\"", desc: "Mark a commit. Push with git push --tags.", undo: "git tag -d v1.0.0" },
  { title: "Set your identity", cmd: 'git config --global user.name "Name"', desc: "Also set user.email. Used for commit authorship." },
];
export function lookupGit(q: string): GitEntry[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return GIT.filter((g) => words.every((w) => `${g.title} ${g.cmd} ${g.desc} ${g.undo ?? ""}`.toLowerCase().includes(w)));
}
export const gitCommandReference = defineTool({
  id: "git-command-reference", name: "Git Command Reference", category: "developer",
  description: "Everyday git commands with a recipe for undoing each one.",
  keywords: ["git", "commands", "reference", "undo", "reset", "revert", "cheatsheet", "lookup"],
  accepts: { text: true }, options: [], processing: "local",
  async run(input) {
    const hits = lookupGit(getText(input));
    if (!hits.length) throw new ToolError("No command matches that. Try words like undo, branch, stash or push.");
    return { text: hits.map((g) => `${g.title}\n  ${g.cmd}\n  ${g.desc}${g.undo ? `\n  Undo: ${g.undo}` : ""}`).join("\n\n"), meta: { commands: hits.length }, view: { kind: "entries", items: hits.map((g) => ({ title: g.title, detail: `${g.desc}${g.undo ? ` To undo: ${g.undo}` : ""}`, code: g.cmd })) } };
  },
});

/* ================= ASCII table ================= */

const CTRL = ["NUL", "SOH", "STX", "ETX", "EOT", "ENQ", "ACK", "BEL", "BS", "TAB", "LF", "VT", "FF", "CR", "SO", "SI", "DLE", "DC1", "DC2", "DC3", "DC4", "NAK", "SYN", "ETB", "CAN", "EM", "SUB", "ESC", "FS", "GS", "RS", "US"];
export const asciiChar = (n: number) => (n < 32 ? CTRL[n]! : n === 32 ? "SP" : n === 127 ? "DEL" : String.fromCharCode(n));
export function asciiRow(n: number): string[] {
  return [String(n), n.toString(16).toUpperCase().padStart(2, "0"), n.toString(8).padStart(3, "0"), n.toString(2).padStart(8, "0"), asciiChar(n)];
}
export const asciiTable = defineTool({
  id: "ascii-table", name: "ASCII Table", category: "developer",
  description: "All 128 ASCII characters in decimal, hex, octal and binary, or look up your own text.",
  keywords: ["ascii", "table", "character", "codes", "hex", "binary", "octal", "chart"],
  accepts: { text: true }, processing: "local",
  options: [{ kind: "select", key: "format", label: "Format", default: "table", options: [{ value: "table", label: "Aligned table" }, { value: "csv", label: "CSV" }] }],
  async run(input, o) {
    const typed = getText(input);
    const codes = typed ? [...new Set([...typed].map((c) => c.codePointAt(0)!))] : Array.from({ length: 128 }, (_, i) => i);
    const rows = codes.map((n) => (n < 128 ? asciiRow(n) : [String(n), n.toString(16).toUpperCase().padStart(2, "0"), n.toString(8), n.toString(2), `${String.fromCodePoint(n)} (not ASCII)`]));
    const head = ["Dec", "Hex", "Oct", "Bin", "Char"];
    const text = optS(o, "format") === "csv"
      ? [head, ...rows].map((r) => r.map((c) => (c.includes(",") || c.includes('"') ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\n")
      : [head, ...rows].map((r) => r.map((c, i) => c.padEnd([4, 4, 4, 9, 0][i]!)).join(" ").trimEnd()).join("\n");
    // CSV is wanted as one piece of text to copy, so it gets no entries.
    if (optS(o, "format") === "csv") return { text, meta: { characters: rows.length } };
    return { text, meta: { characters: rows.length }, view: { kind: "entries", items: rows.map((r, i) => { const n = codes[i]!; return { title: r[4]!, detail: `${n < 32 || n === 127 ? "Control character. " : n === 32 ? "Space. " : ""}Hex ${r[1]}, octal ${r[2]}, binary ${r[3]}`, code: r[0] }; }) } };
  },
});

export const devBRefTools = [httpHeadersReference, gitCommandReference, asciiTable];
