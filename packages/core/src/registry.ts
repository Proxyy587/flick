import type { Category, ToolDefinition, Accepts } from "./types";
import { type Detected } from "./detect";

export class Registry {
  private tools = new Map<string, ToolDefinition>();

  register(...defs: ToolDefinition[]) {
    for (const d of defs) {
      if (this.tools.has(d.id)) throw new Error(`Duplicate tool id: ${d.id}`);
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.id)) throw new Error(`Invalid tool id: ${d.id}`);
      this.tools.set(d.id, d);
    }
    return this;
  }

  get(id: string) { return this.tools.get(id); }
  all() { return [...this.tools.values()]; }
  byCategory(c: Category) { return this.all().filter((t) => t.category === c || t.alsoIn?.includes(c)); }
  counts(): Record<Category, number> {
    const out = {} as Record<Category, number>;
    for (const t of this.all()) for (const c of [t.category, ...(t.alsoIn ?? [])]) out[c] = (out[c] ?? 0) + 1;
    return out;
  }
  related(id: string, limit = 4) {
    const t = this.get(id); if (!t) return [];
    return this.all().filter((o) => o.id !== id && o.category === t.category).slice(0, limit);
  }

  /** Tools that can really take this file. Only implemented tools are ever returned. */
  forFile(d: Detected): ToolDefinition[] {
    const textual = d.kind === "text" || d.kind === "json" || d.kind === "csv" || d.kind === "svg";
    return this.all().filter((t) => acceptsMime(t.accepts, d.mime) || (textual && t.accepts.text === true));
  }
}

function acceptsMime(a: Accepts, mime: string): boolean {
  return (a.mime ?? []).some((m) => m === "*/*" || (m.endsWith("/") ? mime.startsWith(m) : m === mime));
}

/** Small weighted search: name > keyword > description. No fuzzy deps. */
export function searchTools(tools: ToolDefinition[], query: string, limit = 20, boost?: (t: ToolDefinition) => number): ToolDefinition[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/);
  const scored: [number, ToolDefinition][] = [];
  for (const t of tools) {
    const name = t.name.toLowerCase();
    let score = 0;
    for (const term of terms) {
      let s = 0;
      if (name === term) s = 100;
      else if (name.startsWith(term)) s = 60;
      else if (name.includes(term)) s = 40;
      else if (t.keywords.some((k) => k.toLowerCase().startsWith(term))) s = 30;
      else if (t.keywords.some((k) => k.toLowerCase().includes(term))) s = 20;
      else if (t.description.toLowerCase().includes(term)) s = 8;
      if (s === 0) { score = 0; break; }
      score += s;
    }
    if (score > 0) scored.push([score + (boost?.(t) ?? 0), t]);
  }
  return scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)).slice(0, limit).map(([, t]) => t);
}
