export type DetectedKind =
  | "png" | "jpeg" | "gif" | "webp" | "bmp" | "svg" | "pdf" | "zip"
  | "json" | "csv" | "text" | "audio" | "video" | "font" | "unknown";

export interface Detected {
  kind: DetectedKind;
  mime: string;
  /** True when content sniffing disagreed with the declared MIME or extension. */
  mismatch: boolean;
}

const startsWith = (b: Uint8Array, sig: number[], off = 0) => sig.every((v, i) => b[off + i] === v);
const ascii = (b: Uint8Array, from: number, len: number) =>
  String.fromCharCode(...b.slice(from, from + len));

function looksLikeText(b: Uint8Array): boolean {
  const n = Math.min(b.length, 4096);
  if (n === 0) return true;
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const c = b[i]!;
    if (c === 0) return false;
    if (c < 9 || (c > 13 && c < 32)) bad++;
  }
  return bad / n < 0.02;
}

const MIME: Record<DetectedKind, string> = {
  png: "image/png", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp",
  svg: "image/svg+xml", pdf: "application/pdf", zip: "application/zip", json: "application/json",
  csv: "text/csv", text: "text/plain", audio: "audio/*", video: "video/*", font: "font/*",
  unknown: "application/octet-stream",
};

/** Sniff file contents. Extension and declared MIME are only used as tie-breakers / mismatch hints. */
export function detectFile(name: string, declaredType: string, bytes: Uint8Array): Detected {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  let kind: DetectedKind = "unknown";

  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) kind = "png";
  else if (startsWith(bytes, [0xff, 0xd8, 0xff])) kind = "jpeg";
  else if (ascii(bytes, 0, 3) === "GIF") kind = "gif";
  else if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") kind = "webp";
  else if (ascii(bytes, 0, 2) === "BM") kind = "bmp";
  else if (ascii(bytes, 0, 5) === "%PDF-") kind = "pdf";
  else if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) kind = "zip";
  else if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WAVE") kind = "audio";
  else if (ascii(bytes, 0, 3) === "ID3" || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0)) kind = "audio";
  else if (ascii(bytes, 4, 4) === "ftyp" || startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) kind = "video";
  else if (ascii(bytes, 0, 4) === "wOFF" || ascii(bytes, 0, 4) === "wOF2" || startsWith(bytes, [0, 1, 0, 0]) || ascii(bytes, 0, 4) === "OTTO") kind = "font";
  else if (looksLikeText(bytes)) {
    const text = new TextDecoder().decode(bytes.slice(0, 65536)).trimStart();
    if (/^<svg[\s>]|^<\?xml[\s\S]*<svg[\s>]/i.test(text)) kind = "svg";
    else if (/^[[{]/.test(text) && isJson(new TextDecoder().decode(bytes))) kind = "json";
    else if (ext === "csv" || ext === "tsv" || looksLikeCsv(text)) kind = "csv";
    else kind = "text";
  }

  const declaredKind = kindFromExt(ext);
  const mismatch = (declaredKind !== null && declaredKind !== kind && !(kind === "text" && declaredKind === "csv")) ||
    (declaredType !== "" && kind !== "unknown" && !mimeAgrees(kind, declaredType));
  return { kind, mime: MIME[kind], mismatch };
}

function isJson(s: string): boolean {
  try { JSON.parse(s); return true; } catch { return false; }
}

function looksLikeCsv(text: string): boolean {
  const lines = text.split(/\r?\n/).filter(Boolean).slice(0, 5);
  if (lines.length < 2) return false;
  const counts = lines.map((l) => (l.match(/,/g) ?? []).length);
  return counts[0]! > 0 && counts.every((c) => c === counts[0]);
}

function kindFromExt(ext: string): DetectedKind | null {
  const m: Record<string, DetectedKind> = {
    png: "png", jpg: "jpeg", jpeg: "jpeg", gif: "gif", webp: "webp", bmp: "bmp", svg: "svg",
    pdf: "pdf", zip: "zip", json: "json", csv: "csv", txt: "text", md: "text",
  };
  return m[ext] ?? null;
}

function mimeAgrees(kind: DetectedKind, declared: string): boolean {
  if (kind === "text" || kind === "csv" || kind === "json") return declared.startsWith("text/") || declared.includes("json") || declared.includes("csv") || declared === "application/octet-stream";
  if (kind === "audio") return declared.startsWith("audio/");
  if (kind === "video") return declared.startsWith("video/");
  if (kind === "font") return declared.includes("font");
  return declared === MIME[kind] || (kind === "zip" && declared.includes("zip"));
}

/** MIME to match against a tool's `accepts.mime`. */
export function matchMime(detected: Detected): string {
  return detected.mime;
}
