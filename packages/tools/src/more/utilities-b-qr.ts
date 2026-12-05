import { ToolError } from "@gizmobit/core";

export type Ecl = "L" | "M" | "Q" | "H";
const ECL_BITS: Record<Ecl, number> = { L: 1, M: 0, Q: 3, H: 2 };

/** Per version 1..10: [ecCodewordsPerBlock, blocksInGroup1, dataCwPerBlockGroup1, blocksInGroup2, dataCwPerBlockGroup2]. */
const BLOCKS: Record<Ecl, number[][]> = {
  L: [[7, 1, 19, 0, 0], [10, 1, 34, 0, 0], [15, 1, 55, 0, 0], [20, 1, 80, 0, 0], [26, 1, 108, 0, 0], [18, 2, 68, 0, 0], [20, 2, 78, 0, 0], [24, 2, 97, 0, 0], [30, 2, 116, 0, 0], [18, 2, 68, 2, 69]],
  M: [[10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0], [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]],
  Q: [[13, 1, 13, 0, 0], [22, 1, 22, 0, 0], [18, 2, 17, 0, 0], [26, 2, 24, 0, 0], [18, 2, 15, 2, 16], [24, 4, 19, 0, 0], [18, 2, 14, 4, 15], [22, 4, 18, 2, 19], [20, 4, 16, 4, 17], [24, 6, 19, 2, 20]],
  H: [[17, 1, 9, 0, 0], [28, 1, 16, 0, 0], [22, 2, 13, 0, 0], [16, 4, 9, 0, 0], [22, 2, 11, 2, 12], [28, 4, 15, 0, 0], [26, 4, 13, 1, 14], [26, 4, 14, 2, 15], [24, 4, 12, 4, 13], [28, 6, 15, 2, 16]],
};

export const qrSize = (version: number) => version * 4 + 17;

/** Total codewords (data + error correction) in a symbol of this version. */
export function totalCodewords(version: number): number {
  let r = (16 * version + 128) * version + 64;
  if (version >= 2) { const n = Math.floor(version / 7) + 2; r -= (25 * n - 10) * n - 55; if (version >= 7) r -= 36; }
  return Math.floor(r / 8);
}
export function dataCodewords(version: number, ecl: Ecl): number {
  const [, n1, d1, n2, d2] = BLOCKS[ecl][version - 1]!;
  return n1! * d1! + n2! * d2!;
}
/** Largest byte-mode payload that fits. */
export function byteCapacity(version: number, ecl: Ecl): number {
  return Math.floor((dataCodewords(version, ecl) * 8 - 4 - (version < 10 ? 8 : 16)) / 8);
}

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
  return z;
}
export function rsGenerator(degree: number): number[] {
  const r = new Array<number>(degree).fill(0);
  r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) { r[j] = gfMul(r[j]!, root); if (j + 1 < degree) r[j] = r[j]! ^ r[j + 1]!; }
    root = gfMul(root, 2);
  }
  return r;
}
/** Reed-Solomon error correction codewords for one block of data. */
export function rsRemainder(data: number[], degree: number): number[] {
  const gen = rsGenerator(degree);
  const res = new Array<number>(degree).fill(0);
  for (const b of data) {
    const f = b ^ res.shift()!;
    res.push(0);
    for (let i = 0; i < degree; i++) res[i] = res[i]! ^ gfMul(gen[i]!, f);
  }
  return res;
}

/** 15-bit format information (EC level + mask), already XORed with the standard mask. */
export function formatBits(ecl: Ecl, mask: number): number {
  const data = (ECL_BITS[ecl] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
/** 18-bit version information (versions 7 and up). */
export function versionBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

function alignPositions(version: number): number[] {
  if (version === 1) return [];
  const n = Math.floor(version / 7) + 2, size = qrSize(version);
  const step = Math.ceil((version * 4 + 4) / (n * 2 - 2)) * 2;
  const r = [6];
  for (let pos = size - 7; r.length < n; pos -= step) r.splice(1, 0, pos);
  return r;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

export function penaltyScore(m: boolean[][]): number {
  const size = m.length;
  let p = 0;
  const lines: string[] = [];
  for (let i = 0; i < size; i++) {
    lines.push(m[i]!.map((v) => (v ? "1" : "0")).join(""));
    lines.push(m.map((row) => (row[i] ? "1" : "0")).join(""));
  }
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else { if (run >= 5) p += 3 + (run - 5); run = 1; }
    }
    for (let i = 0; i + 7 <= size; i++) {
      if (line.slice(i, i + 7) !== "1011101") continue;
      if ((i >= 4 && line.slice(i - 4, i) === "0000") || (i + 11 <= size && line.slice(i + 7, i + 11) === "0000")) p += 40;
    }
  }
  for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
    const v = m[y]![x]!;
    if (v === m[y]![x + 1] && v === m[y + 1]![x] && v === m[y + 1]![x + 1]) p += 3;
  }
  let dark = 0;
  for (const row of m) for (const v of row) if (v) dark++;
  const total = size * size;
  p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return p;
}

export interface QrResult { version: number; mask: number; ecl: Ecl; size: number; modules: boolean[][] }

export function qrEncode(data: Uint8Array, ecl: Ecl, opts: { minVersion?: number; mask?: number } = {}): QrResult {
  const minVersion = Math.max(1, Math.min(10, opts.minVersion ?? 1));
  const maskChoice = opts.mask ?? -1;
  let version = 0;
  for (let v = minVersion; v <= 10; v++) if (data.length <= byteCapacity(v, ecl)) { version = v; break; }
  if (!version) throw new ToolError(`That is too long for a QR code here (most is ${byteCapacity(10, ecl)} bytes at level ${ecl}). Shorten it or lower the error correction.`);

  // Bit stream
  const bits: number[] = [];
  const put = (val: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(data.length, version < 10 ? 8 : 16);
  for (const b of data) put(b, 8);
  const capBits = dataCodewords(version, ecl) * 8;
  put(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) put(pad, 8);
  const cw: number[] = [];
  for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(""), 2));

  // Split into blocks, add RS, interleave
  const [ec, n1, d1, n2, d2] = BLOCKS[ecl][version - 1]!;
  const blocks: number[][] = [], ecs: number[][] = [];
  let pos = 0;
  for (let b = 0; b < n1! + n2!; b++) {
    const len = b < n1! ? d1! : d2!;
    const blk = cw.slice(pos, pos + len); pos += len;
    blocks.push(blk); ecs.push(rsRemainder(blk, ec!));
  }
  const all: number[] = [];
  for (let i = 0; i < Math.max(d1!, d2!); i++) for (const blk of blocks) if (i < blk.length) all.push(blk[i]!);
  for (let i = 0; i < ec!; i++) for (const e of ecs) all.push(e[i]!);

  // Matrix
  const size = qrSize(version);
  const m: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const fn: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const setFn = (x: number, y: number, v: boolean) => { m[y]![x] = v; fn[y]![x] = true; };
  for (let i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy;
      if (x >= 0 && x < size && y >= 0 && y < size) setFn(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  const ap = alignPositions(version);
  for (let i = 0; i < ap.length; i++) for (let j = 0; j < ap.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFn(ap[i]! + dx, ap[j]! + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  const drawFormat = (mask: number) => {
    const b = formatBits(ecl, mask), bit = (i: number) => ((b >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
    setFn(8, 7, bit(6)); setFn(8, 8, bit(7)); setFn(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
    setFn(8, size - 8, true);
  };
  drawFormat(0);
  if (version >= 7) {
    const vb = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const v = ((vb >>> i) & 1) !== 0, a = size - 11 + (i % 3), b = Math.floor(i / 3);
      setFn(a, b, v); setFn(b, a, v);
    }
  }
  // Zigzag data placement
  let bi = 0;
  const total = all.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, upward = ((right + 1) & 2) === 0, y = upward ? size - 1 - vert : vert;
      if (!fn[y]![x] && bi < total) { m[y]![x] = ((all[bi >>> 3]! >>> (7 - (bi & 7))) & 1) !== 0; bi++; }
    }
  }
  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y]![x] && MASKS[mask]!(x, y)) m[y]![x] = !m[y]![x];
  };
  let best = maskChoice;
  if (best < 0 || best > 7) {
    let bestScore = Infinity;
    for (let k = 0; k < 8; k++) {
      applyMask(k); drawFormat(k);
      const s = penaltyScore(m);
      if (s < bestScore) { bestScore = s; best = k; }
      applyMask(k);
    }
  }
  applyMask(best); drawFormat(best);
  return { version, mask: best, ecl, size, modules: m };
}

const colorOk = (c: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c.trim());
export function qrSvg(modules: boolean[][], border = 4, fg = "#000000", bg = "#ffffff", pixels = 0): string {
  if (!colorOk(fg) || !colorOk(bg)) throw new ToolError("Colours must look like #000000 or #fff.");
  const n = modules.length, dim = n + border * 2;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (modules[y]![x]) d += `M${x + border},${y + border}h1v1h-1z`;
  const sz = pixels > 0 ? ` width="${pixels}" height="${pixels}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}"${sz} shape-rendering="crispEdges"><rect width="${dim}" height="${dim}" fill="${bg.trim()}"/><path d="${d}" fill="${fg.trim()}"/></svg>`;
}
/** Text drawing of the matrix using two characters per module. */
export function qrAscii(modules: boolean[][], border = 2): string {
  const n = modules.length, pad = " ".repeat((n + border * 2) * 2);
  const rows: string[] = [];
  for (let i = 0; i < border; i++) rows.push(pad);
  for (const r of modules) rows.push(" ".repeat(border * 2) + r.map((v) => (v ? "██" : "  ")).join("") + " ".repeat(border * 2));
  for (let i = 0; i < border; i++) rows.push(pad);
  return rows.join("\n");
}

// ---- payload builders ----
const wifiEsc = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
export function wifiPayload(ssid: string, password: string, security: "WPA" | "WEP" | "nopass", hidden: boolean): string {
  if (!ssid) throw new ToolError("Enter the network name (SSID).");
  if (security !== "nopass" && !password) throw new ToolError("Enter the Wi-Fi password, or pick 'No password'.");
  return `WIFI:T:${security};S:${wifiEsc(ssid)};${security === "nopass" ? "" : `P:${wifiEsc(password)};`}${hidden ? "H:true;" : ""};`;
}
const vEsc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");
export interface VCard { name: string; org?: string; title?: string; phone?: string; email?: string; url?: string; address?: string; note?: string }
export function vcardPayload(c: VCard): string {
  const name = c.name.trim();
  if (!name) throw new ToolError("Enter the person's name.");
  const parts = name.split(/\s+/);
  const last = parts.length > 1 ? parts.pop()! : "";
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${vEsc(last)};${vEsc(parts.join(" "))};;;`, `FN:${vEsc(name)}`];
  const add = (k: string, v?: string) => { if (v && v.trim()) lines.push(`${k}:${vEsc(v.trim())}`); };
  add("ORG", c.org); add("TITLE", c.title); add("TEL;TYPE=CELL", c.phone); add("EMAIL", c.email); add("URL", c.url);
  if (c.address?.trim()) lines.push(`ADR:;;${vEsc(c.address.trim())};;;;`);
  add("NOTE", c.note);
  lines.push("END:VCARD");
  return lines.join("\n");
}
