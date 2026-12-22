import { ToolError } from "@flick/core";
import { defineTool, needText, optN } from "../util";

/* ---------- IPv4 ---------- */

export function parseIPv4(s: string): number {
  const t = s.trim();
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(t);
  if (!m) throw new ToolError(`"${t}" is not an IPv4 address. Use four numbers from 0 to 255, like 192.168.1.1.`);
  let n = 0;
  for (let i = 1; i <= 4; i++) {
    const part = m[i]!;
    const v = Number(part);
    if (v > 255) throw new ToolError(`"${t}" has a part above 255.`);
    if (part.length > 1 && part.startsWith("0")) throw new ToolError(`"${t}" has a leading zero, which is ambiguous (some tools read it as octal). Remove the zero.`);
    n = n * 256 + v;
  }
  return n >>> 0;
}
export const ipv4ToString = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
export const prefixToMask = (p: number) => (p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0);

/** Accepts "24", "/24", or a dotted mask like 255.255.255.0. */
export function parsePrefix(s: string): number {
  const t = s.trim().replace(/^\//, "");
  if (/^\d{1,2}$/.test(t)) {
    const p = Number(t);
    if (p > 32) throw new ToolError("An IPv4 prefix is between 0 and 32.");
    return p;
  }
  const mask = parseIPv4(t);
  const inv = (~mask) >>> 0;
  if ((inv & (inv + 1)) !== 0 && inv !== 0xffffffff) throw new ToolError(`${t} is not a valid subnet mask. A mask is a run of 1s then 0s, like 255.255.255.0.`);
  return 32 - Math.round(Math.log2(inv + 1));
}

export function parseCidr(text: string): { ip: number; prefix: number } {
  const t = text.trim();
  const m = /^(\S+?)(?:\s*\/\s*|\s+)(\S+)$/.exec(t);
  if (!m) throw new ToolError("Add a prefix like 192.168.1.0/24, or a mask like 192.168.1.0 255.255.255.0.");
  return { ip: parseIPv4(m[1]!), prefix: parsePrefix(m[2]!) };
}

export interface SubnetInfo {
  prefix: number; mask: number; wildcard: number; network: number; broadcast: number;
  first: number; last: number; total: number; usable: number;
}
export function subnetInfo(ip: number, prefix: number): SubnetInfo {
  const mask = prefixToMask(prefix);
  const network = (ip & mask) >>> 0;
  const total = 2 ** (32 - prefix);
  const broadcast = (network + total - 1) >>> 0;
  let first = network, last = broadcast, usable = total;
  if (prefix <= 30) { first = network + 1; last = broadcast - 1; usable = total - 2; }
  else if (prefix === 32) usable = 1;
  return { prefix, mask, wildcard: (~mask) >>> 0, network, broadcast, first, last, total, usable };
}

const inRange = (ip: number, base: string, p: number) => ((ip & prefixToMask(p)) >>> 0) === parseIPv4(base);
export function ipv4Kind(ip: number): string {
  if (inRange(ip, "10.0.0.0", 8) || inRange(ip, "172.16.0.0", 12) || inRange(ip, "192.168.0.0", 16)) return "Private (RFC 1918)";
  if (inRange(ip, "127.0.0.0", 8)) return "Loopback";
  if (inRange(ip, "169.254.0.0", 16)) return "Link-local";
  if (inRange(ip, "100.64.0.0", 10)) return "Carrier-grade NAT (shared)";
  if (inRange(ip, "224.0.0.0", 4)) return "Multicast";
  if (inRange(ip, "240.0.0.0", 4)) return "Reserved";
  if (inRange(ip, "0.0.0.0", 8)) return "This network";
  if (inRange(ip, "192.0.2.0", 24) || inRange(ip, "198.51.100.0", 24) || inRange(ip, "203.0.113.0", 24)) return "Documentation example (not routable)";
  if (inRange(ip, "198.18.0.0", 15)) return "Benchmark testing";
  return "Public";
}
const ipClass = (ip: number) => (ip >>> 31 === 0 ? "A" : ip >>> 30 === 2 ? "B" : ip >>> 29 === 6 ? "C" : ip >>> 28 === 14 ? "D (multicast)" : "E (reserved)");
const bin32 = (n: number) => [24, 16, 8, 0].map((s) => ((n >>> s) & 255).toString(2).padStart(8, "0")).join(".");

export function describeSubnet(ip: number, prefix: number): string {
  const s = subnetInfo(ip, prefix);
  const S = ipv4ToString;
  return [
    `Network: ${S(s.network)}/${prefix}`,
    `Netmask: ${S(s.mask)}`,
    `Wildcard: ${S(s.wildcard)}`,
    `Broadcast: ${prefix >= 31 ? "none (point-to-point or single host)" : S(s.broadcast)}`,
    `First host: ${S(s.first)}`,
    `Last host: ${S(s.last)}`,
    `Total addresses: ${s.total}`,
    `Usable hosts: ${s.usable}`,
    `Mask (binary): ${bin32(s.mask)}`,
    `Class: ${ipClass(ip)}`,
    `Type: ${ipv4Kind(ip)}`,
  ].join("\n");
}

export function splitSubnet(ip: number, prefix: number, parts: number, newPrefix = 0): { network: number; prefix: number }[] {
  let np = newPrefix;
  if (!np) {
    if (!Number.isInteger(parts) || parts < 2 || (parts & (parts - 1)) !== 0) throw new ToolError("Subnets are equal halves, so the number of parts must be a power of two: 2, 4, 8, 16 and so on.");
    np = prefix + Math.log2(parts);
  }
  if (np <= prefix) throw new ToolError(`The new prefix /${np} must be longer than /${prefix}.`);
  if (np > 32) throw new ToolError(`A /${prefix} network cannot be split that far. The longest IPv4 prefix is /32.`);
  const count = 2 ** (np - prefix);
  if (count > 65536) throw new ToolError("That would make more than 65,536 subnets. Pick a shorter new prefix.");
  const base = (ip & prefixToMask(prefix)) >>> 0;
  const step = 2 ** (32 - np);
  return Array.from({ length: count }, (_, i) => ({ network: (base + i * step) >>> 0, prefix: np }));
}

/* ---------- IPv6 ---------- */

const MAX128 = (1n << 128n) - 1n;

export function parseIPv6(input: string): bigint {
  let s = input.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (!s || !/^[0-9a-f:.]+$/.test(s) || !s.includes(":")) throw new ToolError(`"${input.trim()}" is not an IPv6 address. Example: 2001:db8::1`);
  if (s.includes(".")) {
    const lc = s.lastIndexOf(":");
    const v4 = parseIPv4(s.slice(lc + 1));
    s = s.slice(0, lc + 1) + (v4 >>> 16).toString(16) + ":" + (v4 & 0xffff).toString(16);
  }
  const bad = () => new ToolError(`"${input.trim()}" is not a valid IPv6 address.`);
  const halves = s.split("::");
  if (halves.length > 2) throw bad();
  const grp = (x: string) => (x ? x.split(":") : []);
  const head = grp(halves[0]!);
  const tail = halves.length === 2 ? grp(halves[1]!) : [];
  if (halves.length === 1 && head.length !== 8) throw bad();
  if (halves.length === 2 && head.length + tail.length > 7) throw bad();
  const groups = halves.length === 2 ? [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail] : head;
  let n = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) throw bad();
    n = (n << 16n) | BigInt(parseInt(g, 16));
  }
  return n;
}
const groups16 = (n: bigint) => Array.from({ length: 8 }, (_, i) => Number((n >> BigInt((7 - i) * 16)) & 0xffffn));
export const expandIPv6 = (n: bigint) => groups16(n).map((g) => g.toString(16).padStart(4, "0")).join(":");
export function compressIPv6(n: bigint): string {
  const g = groups16(n);
  let bestAt = -1, bestLen = 0;
  for (let i = 0; i < 8;) {
    if (g[i] !== 0) { i++; continue; }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen) { bestAt = i; bestLen = j - i; }
    i = j;
  }
  const h = g.map((x) => x.toString(16));
  if (bestLen < 2) return h.join(":");
  return h.slice(0, bestAt).join(":") + "::" + h.slice(bestAt + bestLen).join(":");
}
const in6 = (n: bigint, base: string, len: number) => n >> BigInt(128 - len) === parseIPv6(base) >> BigInt(128 - len);
export function ipv6Kind(n: bigint): string {
  if (n === 0n) return "Unspecified (::)";
  if (n === 1n) return "Loopback (::1)";
  if (in6(n, "::ffff:0:0", 96)) return "IPv4-mapped";
  if (in6(n, "64:ff9b::", 96)) return "NAT64 (IPv4/IPv6 translation)";
  if (in6(n, "fe80::", 10)) return "Link-local unicast";
  if (in6(n, "fc00::", 7)) return "Unique local (private)";
  if (in6(n, "ff00::", 8)) return "Multicast";
  if (in6(n, "2001:db8::", 32)) return "Documentation (2001:db8::/32)";
  if (in6(n, "2002::", 16)) return "6to4";
  if (in6(n, "2001::", 32)) return "Teredo";
  if (in6(n, "2000::", 3)) return "Global unicast";
  return "Reserved or unassigned";
}
export function describeIPv6(addr: string): string {
  const [a, p] = addr.trim().split("/");
  const n = parseIPv6(a!);
  const prefix = p === undefined ? 128 : Number(p);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128 || (p !== undefined && !/^\d+$/.test(p))) throw new ToolError("An IPv6 prefix is between 0 and 128.");
  const host = (1n << BigInt(128 - prefix)) - 1n;
  const network = n & (MAX128 ^ host);
  const nibbles = expandIPv6(n).replace(/:/g, "").split("").reverse().join(".");
  const lines = [
    `Compressed: ${compressIPv6(n)}`,
    `Expanded: ${expandIPv6(n)}`,
    `Type: ${ipv6Kind(n)}`,
    `Prefix length: /${prefix}`,
    `Network: ${compressIPv6(network)}/${prefix}`,
    `First address: ${compressIPv6(network)}`,
    `Last address: ${compressIPv6(network | host)}`,
    `Total addresses: ${(host + 1n).toString()}`,
    `Interface ID (low 64 bits): ${expandIPv6(n & ((1n << 64n) - 1n)).slice(20)}`,
    `Reverse DNS: ${nibbles}.ip6.arpa`,
  ];
  if (in6(n, "::ffff:0:0", 96)) lines.push(`Embedded IPv4: ${ipv4ToString(Number(n & 0xffffffffn))}`);
  return lines.join("\n");
}

/* ---------- ranges ---------- */

export function rangeToCidrs(start: bigint, end: bigint, bits: 32 | 128): { start: bigint; prefix: number }[] {
  if (start > end) throw new ToolError("The range starts after it ends. Swap the two addresses.");
  const out: { start: bigint; prefix: number }[] = [];
  let s = start;
  while (s <= end) {
    let size = 0;
    while (size < bits && (s & (1n << BigInt(size))) === 0n) size++;
    const remaining = end - s + 1n;
    while (1n << BigInt(size) > remaining) size--;
    out.push({ start: s, prefix: bits - size });
    s += 1n << BigInt(size);
  }
  return out;
}

export function parseAnyIp(s: string): { v: bigint; bits: 32 | 128 } {
  const t = s.trim();
  return t.includes(":") ? { v: parseIPv6(t), bits: 128 } : { v: BigInt(parseIPv4(t)), bits: 32 };
}
export const fmtAny = (v: bigint, bits: 32 | 128) => (bits === 32 ? ipv4ToString(Number(v)) : compressIPv6(v));

export function rangeLineToCidrs(line: string): string[] {
  const parts = line.trim().split(/\s*(?:-|–|,|\bto\b)\s*|\s+/).filter(Boolean);
  if (parts.length !== 2) throw new ToolError(`"${line.trim()}" needs a start and an end address, like 10.0.0.1 - 10.0.0.200.`);
  const a = parseAnyIp(parts[0]!), b = parseAnyIp(parts[1]!);
  if (a.bits !== b.bits) throw new ToolError("Both ends of a range must be the same kind of address (both IPv4 or both IPv6).");
  return rangeToCidrs(a.v, b.v, a.bits).map((c) => `${fmtAny(c.start, a.bits)}/${c.prefix}`);
}

/* ---------- IPv4 converter ---------- */

export function parseIPv4Flexible(raw: string): number {
  const t = raw.trim();
  if (/^0x[0-9a-f]{1,8}$/i.test(t)) return parseInt(t, 16) >>> 0;
  if (/^[01]{32}$/.test(t)) return parseInt(t, 2) >>> 0;
  if (/^\d+$/.test(t) && t.length > 3) {
    const n = Number(t);
    if (n > 0xffffffff) throw new ToolError("That number is larger than the biggest IPv4 address (4294967295).");
    return n;
  }
  if (t.includes(":")) {
    const v = parseIPv6(t);
    if (v >> 32n === 0xffffn) return Number(v & 0xffffffffn);
    throw new ToolError("That IPv6 address is not an IPv4-mapped address (::ffff:a.b.c.d).");
  }
  const parts = t.split(".");
  if (parts.length === 4 && parts.every((p) => /^[01]{8}$/.test(p))) return parseInt(parts.join(""), 2) >>> 0;
  return parseIPv4(t);
}
export function describeIPv4(n: number): string {
  const hex = n.toString(16).padStart(8, "0");
  return [
    `Dotted: ${ipv4ToString(n)}`,
    `Integer: ${n}`,
    `Hex: 0x${hex.toUpperCase()}`,
    `Binary: ${bin32(n)}`,
    `Octal: 0${n.toString(8)}`,
    `IPv4-mapped IPv6: ::ffff:${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`,
    `IPv4-mapped (mixed): ::ffff:${ipv4ToString(n)}`,
    `6to4 prefix: 2002:${hex.slice(0, 4)}:${hex.slice(4)}::/48`,
    `Reverse DNS: ${ipv4ToString(n).split(".").reverse().join(".")}.in-addr.arpa`,
    `Type: ${ipv4Kind(n)}`,
  ].join("\n");
}

/* ---------- tools ---------- */

export const cidrCalculator = defineTool({
  id: "subnet-cidr-calculator", name: "Subnet / CIDR Calculator", category: "developer",
  description: "Network, broadcast, host range and mask for an IPv4 address with a prefix.",
  keywords: ["subnet", "cidr", "netmask", "broadcast", "ip", "network", "hosts"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const { ip, prefix } = parseCidr(needText(input, "an address like 192.168.1.10/24"));
    const s = subnetInfo(ip, prefix);
    return { text: describeSubnet(ip, prefix), meta: { usable: s.usable, prefix: `/${prefix}` } };
  },
});

export const subnetSplitter = defineTool({
  id: "subnet-splitter", name: "Subnet Splitter", category: "developer",
  description: "Divide an IPv4 network into equal smaller subnets.",
  keywords: ["subnet", "split", "divide", "cidr", "vlsm", "network"],
  accepts: { text: true },
  options: [
    { kind: "number", key: "parts", label: "Split into this many subnets (power of 2)", default: 4, min: 2, max: 65536 },
    { kind: "number", key: "newPrefix", label: "Or use this prefix length instead (0 = off)", default: 0, min: 0, max: 32 },
  ],
  processing: "local",
  async run(input, o) {
    const { ip, prefix } = parseCidr(needText(input, "a network like 192.168.0.0/24"));
    const subs = splitSubnet(ip, prefix, optN(o, "parts"), optN(o, "newPrefix"));
    const text = subs.map((x) => {
      const s = subnetInfo(x.network, x.prefix);
      return `${ipv4ToString(x.network)}/${x.prefix}\t${ipv4ToString(s.first)} - ${ipv4ToString(s.last)}\t${s.usable} hosts`;
    }).join("\n");
    return { text, meta: { subnets: subs.length } };
  },
});

export const ipRangeToCidr = defineTool({
  id: "ip-range-to-cidr", name: "IP Range to CIDR", category: "developer",
  description: "Turn a start and end IP address into the smallest list of CIDR blocks.",
  keywords: ["ip", "range", "cidr", "convert", "subnet", "ipv6"],
  accepts: { text: true }, options: [], processing: "local",
  async run(input) {
    const lines = needText(input, "a range like 10.0.0.1 - 10.0.0.200").split(/\r?\n/).filter((l) => l.trim());
    const out = lines.flatMap(rangeLineToCidrs);
    return { text: out.join("\n"), meta: { blocks: out.length } };
  },
});

export const ipv6Calculator = defineTool({
  id: "ipv6-calculator", name: "IPv6 Calculator", category: "developer",
  description: "Compress, expand and analyse an IPv6 address or prefix.",
  keywords: ["ipv6", "compress", "expand", "prefix", "address", "network"],
  accepts: { text: true }, options: [], processing: "local",
  async run(input) {
    return { text: describeIPv6(needText(input, "an IPv6 address like 2001:db8::1/64")) };
  },
});

export const ipAddressConverter = defineTool({
  id: "ip-address-converter", name: "IP Address Converter", category: "developer",
  description: "Show an IPv4 address as integer, hex, binary and IPv4-mapped IPv6.",
  keywords: ["ip", "ipv4", "integer", "hex", "binary", "mapped", "convert"],
  accepts: { text: true }, options: [], processing: "local",
  async run(input) {
    const lines = needText(input, "an IPv4 address like 192.168.1.1").split(/\r?\n/).filter((l) => l.trim());
    return { text: lines.map((l) => describeIPv4(parseIPv4Flexible(l))).join("\n\n") };
  },
});

export const devBNetTools = [cidrCalculator, subnetSplitter, ipRangeToCidr, ipv6Calculator, ipAddressConverter];
