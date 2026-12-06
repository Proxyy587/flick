# Streaming big files (read fully)

Goal: the file tools can work on files far larger than memory (10 GB and up) without freezing the page or running out of memory. Browsers cannot hold 10 GB in one array, so these tools must read the file in slices.

## How big files reach a tool
For a tool with `accepts.stream: true`, the app does not read the file. It passes `FileInput { name, type, size, bytes: <empty Uint8Array>, blob: <the File> }`. The tool must read through `blob` in slices (`blob.slice(a, b).arrayBuffer()` or `blob.stream()`), never the whole file at once. Small files may arrive with `bytes` filled and no `blob`; support both through one helper.

## What to build (packages/tools/src)
1. `stream-read.ts`: `export async function* slices(f: FileInput, size = 8 * 1024 * 1024, signal?: AbortSignal): AsyncGenerator<Uint8Array>` (uses `f.blob` when present, else slices `f.bytes`), plus `readRange(f, start, end)` for random access. Honor `ctx.signal` and report progress as bytes read / `f.size`.
2. `stream-hash.ts`: incremental SHA-256, SHA-1, SHA-512 (and MD5 if the existing checksum tool offers it) implemented in plain JS with typed arrays (no new dependencies): `create(alg)`, `update(chunk)`, `digest()`. Make the inner loops fast (Uint32Array, no per-byte allocations). Test against `node:crypto` with random data, many sizes, and every split of the input across update calls (including 0, 1, 55, 56, 63, 64, 65 byte chunks).
3. Convert these tools to streaming (`accepts.stream: true`, read with the helpers, progress + cancel): `file-checksum` and `file-inspector` (both in packages/tools/src/files.ts, you may edit them; keep their current options and outputs working and their existing tests passing), `file-compare` (stream both files in lockstep, report the first differing offset, finish early on a difference), `duplicate-file-finder` (group by size first; hash only files that share a size), `file-size-analyzer` and `folder-overview` (use `f.size`/names only, never read bytes), `hex-viewer` (read only the requested window: offset + length options; show the file size and window position), `file-type-detector` if present (read only the first few KB).
4. Tests: a synthetic large `Blob` built from repeated chunks (use ~300 MB in the tests so they stay under about 20 seconds) proves checksum and compare work in slices; assert checksum equals the value from `node:crypto` over the same stream. Cancellation test: abort mid-way and expect an AbortError.
5. Limits: stream tools have no size cap (the app caps at 64 GB). Say in each description that big files are read in slices.

Same file rules as BRIEF.md otherwise (no git, no new dependencies, do not run the manifest generator). Report: what streams now, throughput you measured (MB/s for SHA-256 on the synthetic blob), anything that cannot stream and why.
