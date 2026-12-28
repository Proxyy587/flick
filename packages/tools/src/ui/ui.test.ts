import { describe, expect, it } from "vitest";
import { liteRegistry } from "../lite";
import { noopCtx, registry } from "../index";
import { UI } from ".";
import { LAYOUT_OF, LAYOUT_PLAN } from "./layouts";

const tools = liteRegistry.all(), byId = new Map(tools.map((t) => [t.id, t]));
describe("tool pages", () => {
  it("every tool has exactly one layout", () => {
    const listed = Object.values(LAYOUT_PLAN).flatMap((s) => s.trim().split(/\s+/));
    expect(listed.filter((x, i) => listed.indexOf(x) !== i)).toEqual([]);
    expect([...listed].sort()).toEqual([...byId.keys()].sort());
    for (const t of tools) expect(LAYOUT_OF[t.id] === "editor", t.id).toBe(!!t.studio);
  });
  it("no tool is left on a page nobody planned: each has an entry or its own editor", () => {
    const own = new Set(LAYOUT_PLAN.editor.trim().split(/\s+/)); expect([...byId.keys()].filter((id) => !UI[id] && !own.has(id))).toEqual([]);
  });
  it("entries agree with the plan and point at real tools and options", () => {
    for (const [id, u] of Object.entries(UI)) {
      const t = byId.get(id)!; expect(t, id).toBeTruthy(); expect(u.layout, id).toBe(LAYOUT_OF[id]);
      for (const n of u.next ?? []) expect(byId.has(n), `${id} -> ${n}`).toBe(true);
      const groups = new Set(u.groups?.map((g) => g.name));
      for (const o of t.options) {
        const f = o.ui; if (!f) continue; const at = `${id}.${o.key}`;
        expect(f.required && f.more, `${at}: something required must not be hidden`).toBeFalsy();
        if (f.showIf) { expect(f.required, at).toBeFalsy(); expect(t.options.some((x) => x.key === f.showIf!.key), at).toBe(true); }
        if (f.unitFrom) expect(t.options.find((x) => x.key === f.unitFrom!.key)?.kind, at).toBe("select");
        if (u.layout === "document") expect(groups.has(f.group!), `${at}: group ${f.group}`).toBe(true);
        if (f.control === "rows") expect(f.columns?.length, at).toBeGreaterThan(1);
      }
      for (const [k, v] of Object.entries(u.start ?? {})) expect(typeof v, `${id}.${k}`).toBe(typeof t.options.find((o) => o.key === k)?.default);
    }
  });
  it("buttons name the task, not the machinery", () => { for (const [id, u] of Object.entries(UI)) expect(/^(run|generate|submit|process|go|ok)$/i.test(u.action), id).toBe(false); });
  it("a tool that is fed something says what to feed it", () => { for (const [id, u] of Object.entries(UI)) if (byId.get(id)!.accepts.mime?.length) expect(u.input?.label, id).toBeTruthy(); });
  it("a page without a text box belongs to a tool that works without text", async () => {
    for (const [id, u] of Object.entries(UI)) {
      const t = byId.get(id)!; if (!t.accepts.text || (u.input && u.input.control !== "none") || t.needsBrowser) continue;
      const out = await registry.get(id)!.run({ text: "" }, { ...Object.fromEntries(t.options.map((o) => [o.key, o.default])), ...t.example?.options }, noopCtx()); expect(out.text || out.files?.length, id).toBeTruthy();
    }
  }, 60_000);
  it("pickers, swaps and key rows use real options", () => {
    for (const [id, u] of Object.entries(UI)) {
      const keys = new Set(byId.get(id)!.options.map((o) => o.key)), p = u.picker as Record<string, unknown> | undefined;
      for (const [k, v] of Object.entries(p ?? {})) if (k !== "kind" && typeof v === "string") expect(keys.has(v), `${id}: picker ${k}`).toBe(true);
      for (const k of u.swap ?? []) expect(keys.has(k), `${id}: swap ${k}`).toBe(true);
      if (u.input?.control === "pair") expect(u.input.pair, id).toBeTruthy(); if (u.input?.control === "rows") expect(u.input.columns?.length, id).toBeTruthy();
      if (u.each) expect(byId.get(id)!.accepts.max ?? 50, id).toBeGreaterThan(1);
    }
  });
});
