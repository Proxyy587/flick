import { ToolError } from "@gizmobit/core";
import type { SqlType } from "./data-lib";

export interface Rng { next(): number; int(a: number, b: number): number; float(a: number, b: number, dp?: number): number; pick<T>(arr: readonly T[]): T; bool(): boolean }
export function makeRng(seed: number): Rng {
  let a = (Math.floor(seed) >>> 0) || 0x9e3779b9;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => { if (hi < lo) [lo, hi] = [hi, lo]; return lo + Math.floor(next() * (hi - lo + 1)); };
  return {
    next, int,
    float: (lo, hi, dp = 2) => +(lo + next() * (hi - lo)).toFixed(dp),
    pick: (arr) => arr[Math.floor(next() * arr.length)]!,
    bool: () => next() < 0.5,
  };
}

const FIRST = ["Aarav", "Maya", "Liam", "Sofia", "Noah", "Priya", "Lucas", "Emma", "Omar", "Chloe", "Diego", "Hana", "Ethan", "Zara", "Kenji", "Isla", "Mateo", "Amara", "Jack", "Leila", "Oscar", "Nina", "Ravi", "Tara"];
const LAST = ["Sharma", "Garcia", "Smith", "Nguyen", "Kim", "Okafor", "Rossi", "Silva", "Khan", "Müller", "Patel", "Brown", "Tanaka", "Haddad", "Novak", "Larsen", "Costa", "Reyes", "Ivanov", "Walker"];
const CITIES = ["Mumbai", "Lisbon", "Austin", "Osaka", "Nairobi", "Berlin", "Toronto", "Cairo", "Lima", "Oslo", "Sydney", "Seoul", "Dublin", "Prague", "Denver", "Hanoi"];
const COUNTRIES = ["India", "Portugal", "United States", "Japan", "Kenya", "Germany", "Canada", "Egypt", "Peru", "Norway", "Australia", "South Korea", "Ireland", "Czechia", "Vietnam", "Brazil"];
const COMPANIES = ["Northwind", "Bluepeak", "Lumen Labs", "Ironleaf", "Quartz & Co", "Harbor Works", "Pixelforge", "Greenfield", "Sunrise Foods", "Atlas Freight", "Cobalt Systems", "Maple Street"];
const SUFFIX = ["Inc", "Ltd", "GmbH", "LLC", "Group", "Partners"];
const JOBS = ["Engineer", "Designer", "Accountant", "Product Manager", "Analyst", "Teacher", "Nurse", "Electrician", "Chef", "Researcher"];
const WORDS = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua quick brown river stone cloud market signal garden window bridge paper engine harvest orbit meadow ledger".split(" ");
const PRODUCTS = ["Wireless Mouse", "Desk Lamp", "Notebook", "Water Bottle", "Backpack", "USB-C Cable", "Coffee Mug", "Phone Stand", "Headphones", "Keyboard", "Plant Pot", "Yoga Mat"];
const DOMAINS = ["example.com", "example.org", "example.net"];
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const ascii = (s: string) => s.normalize("NFD").replace(/[^\x00-\x7f]/g, "").toLowerCase();
const hex = (r: Rng, n: number) => Array.from({ length: n }, () => r.int(0, 15).toString(16)).join("");
const DAY = 86400000, START = Date.UTC(2020, 0, 1), SPAN = 6 * 365 * DAY;
const sentence = (r: Rng) => { const n = r.int(4, 9); return cap(Array.from({ length: n }, () => r.pick(WORDS)).join(" ")) + "."; };

interface Gen { kind: SqlType; run: (r: Rng, args: string[], i: number) => unknown }
const num = (args: string[], i: number, d: number) => (args[i] !== undefined && args[i]!.trim() !== "" && Number.isFinite(Number(args[i])) ? Number(args[i]) : d);
export const GENERATORS: Record<string, Gen> = {
  id: { kind: "integer", run: (_r, _a, i) => i + 1 },
  uuid: { kind: "text", run: (r) => `${hex(r, 8)}-${hex(r, 4)}-4${hex(r, 3)}-${r.pick(["8", "9", "a", "b"])}${hex(r, 3)}-${hex(r, 12)}` },
  int: { kind: "integer", run: (r, a) => r.int(num(a, 0, 0), num(a, 1, 1000)) },
  float: { kind: "number", run: (r, a) => r.float(num(a, 0, 0), num(a, 1, 1000), 2) },
  price: { kind: "number", run: (r, a) => r.float(num(a, 0, 1), num(a, 1, 500), 2) },
  bool: { kind: "boolean", run: (r) => r.bool() },
  firstName: { kind: "text", run: (r) => r.pick(FIRST) },
  lastName: { kind: "text", run: (r) => r.pick(LAST) },
  name: { kind: "text", run: (r) => `${r.pick(FIRST)} ${r.pick(LAST)}` },
  username: { kind: "text", run: (r) => `${ascii(r.pick(FIRST))}${r.int(1, 999)}` },
  email: { kind: "text", run: (r) => `${ascii(r.pick(FIRST))}.${ascii(r.pick(LAST))}${r.int(1, 99)}@${r.pick(DOMAINS)}` },
  phone: { kind: "text", run: (r) => `+1-555-${r.int(100, 999)}-${r.int(1000, 9999)}` },
  city: { kind: "text", run: (r) => r.pick(CITIES) },
  country: { kind: "text", run: (r) => r.pick(COUNTRIES) },
  zip: { kind: "text", run: (r) => String(r.int(10000, 99999)) },
  company: { kind: "text", run: (r) => `${r.pick(COMPANIES)} ${r.pick(SUFFIX)}` },
  jobTitle: { kind: "text", run: (r) => r.pick(JOBS) },
  product: { kind: "text", run: (r) => r.pick(PRODUCTS) },
  sku: { kind: "text", run: (r) => `SKU-${r.int(10000, 99999)}` },
  word: { kind: "text", run: (r) => r.pick(WORDS) },
  string: { kind: "text", run: (r) => r.pick(WORDS) },
  sentence: { kind: "text", run: (r) => sentence(r) },
  paragraph: { kind: "text", run: (r) => Array.from({ length: r.int(2, 4) }, () => sentence(r)).join(" ") },
  date: { kind: "text", run: (r) => new Date(START + Math.floor(r.next() * SPAN)).toISOString().slice(0, 10) },
  datetime: { kind: "text", run: (r) => new Date(START + Math.floor(r.next() * SPAN)).toISOString().replace(/\.\d{3}Z$/, "Z") },
  url: { kind: "text", run: (r) => `https://${r.pick(WORDS)}.example.com/${r.pick(WORDS)}` },
  ip: { kind: "text", run: (r) => `${r.int(1, 223)}.${r.int(0, 255)}.${r.int(0, 255)}.${r.int(1, 254)}` },
  color: { kind: "text", run: (r) => `#${hex(r, 6)}` },
  enum: { kind: "text", run: (r, a) => r.pick(a) },
};
export interface MockField { name: string; type: string; args: string[] }

export function parseMockSchema(text: string): MockField[] {
  const fields: MockField[] = [], seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const c = line.indexOf(":");
    if (c < 1) throw new ToolError(`Line ${n + 1} ("${line}") should look like name:type, for example age:int(18,65).`);
    const name = line.slice(0, c).trim(), spec = line.slice(c + 1).trim();
    const m = /^(\w+)(?:\((.*)\))?$/.exec(spec);
    if (!m) throw new ToolError(`Line ${n + 1}: "${spec}" is not a type. Try one like int, name, email or enum(a|b|c).`);
    const type = Object.keys(GENERATORS).find((k) => k.toLowerCase() === m[1]!.toLowerCase());
    if (!type) throw new ToolError(`Line ${n + 1}: unknown type "${m[1]}". Types: ${Object.keys(GENERATORS).join(", ")}.`);
    const args = m[2] === undefined ? [] : type === "enum" ? m[2].split(/[|,]/).map((x) => x.trim()).filter(Boolean) : m[2].split(",").map((x) => x.trim());
    if (type === "enum" && !args.length) throw new ToolError(`Line ${n + 1}: enum needs values, like enum(red|green|blue).`);
    if (seen.has(name)) throw new ToolError(`The field "${name}" appears twice.`);
    seen.add(name);
    fields.push({ name, type, args });
  });
  if (!fields.length) throw new ToolError("Describe at least one field, one per line, like name:name or age:int(18,65).");
  return fields;
}

export function generateRows(fields: MockField[], count: number, seed: number): Record<string, unknown>[] {
  if (!Number.isFinite(count) || count < 1) throw new ToolError("Ask for at least 1 record.");
  if (count > 10000) throw new ToolError("That is a lot. Ask for 10,000 records or fewer.");
  const r = makeRng(seed);
  return Array.from({ length: Math.floor(count) }, (_, i) => Object.fromEntries(fields.map((f) => [f.name, GENERATORS[f.type]!.run(r, f.args, i)])));
}
export const fieldSqlType = (f: MockField): SqlType => GENERATORS[f.type]!.kind;

export const DATASETS: Record<string, { label: string; schema: string }> = {
  users: { label: "Users", schema: "id:id\nfirstName:firstName\nlastName:lastName\nemail:email\nusername:username\nage:int(18,80)\ncity:city\ncountry:country\ncreatedAt:datetime\nactive:bool" },
  orders: { label: "Orders", schema: "id:id\ncustomerId:int(1,500)\nproduct:product\nquantity:int(1,10)\nprice:price\nstatus:enum(pending|paid|shipped|delivered|cancelled)\norderedAt:datetime" },
  products: { label: "Products", schema: "id:id\nsku:sku\nname:product\ncategory:enum(home|office|outdoor|tech)\nprice:price\nstock:int(0,500)\nrating:float(1,5)" },
  companies: { label: "Companies", schema: "id:id\nname:company\nindustry:enum(software|retail|logistics|food|health)\nemployees:int(5,50000)\ncity:city\ncountry:country\nwebsite:url\nfounded:int(1950,2023)" },
  posts: { label: "Blog posts", schema: "id:id\nuserId:int(1,100)\ntitle:sentence\nbody:paragraph\npublishedAt:datetime\nlikes:int(0,5000)" },
  transactions: { label: "Transactions", schema: "id:uuid\naccount:int(1000,9999)\namount:float(-500,2500)\ncurrency:enum(USD|EUR|GBP|INR)\ndate:date\ndescription:sentence" },
};
