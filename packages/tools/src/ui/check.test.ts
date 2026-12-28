import { describe, expect, it } from "vitest";
import { registry } from "../index";
import { UI } from ".";
import { LAYOUT_OF } from "./layouts";

/** The same promises as ui.test.ts, checked against the tools themselves, so an entry can be tried before the manifest is written again. */
describe("page descriptions", () => {
  const all = registry.all(), byId = new Map(all.map((t) => [t.id, t]));
  it("describe real options, in reach of the tool", () => {
    const only = process.env.UI_CAT?.split(","), bad: string[] = [], say = (id: string, m: string) => bad.push(`${id}: ${m}`);
    for (const [id, u] of Object.entries(UI)) {
      const t = byId.get(id); if (!t) { say(id, "no such tool"); continue; } if (only && !only.includes(t.category)) continue;
      if (u.layout !== LAYOUT_OF[id]) say(id, `layout is ${LAYOUT_OF[id]}`);
      if (/^(run|generate|submit|process|go|ok)$/i.test(u.action)) say(id, "action");
      if (t.accepts.mime?.length && !u.input?.label) say(id, "says nothing about its file");
      for (const n of u.next ?? []) if (!byId.has(n) || n === id) say(id, `next ${n}`);
      if ((u.description?.length ?? 0) > 130) say(id, "description too long");
      for (const o of t.options) if (!u.fields?.[o.key]) say(id, `option ${o.key} is not described`);
      for (const [k, f] of Object.entries(u.fields ?? {})) {
        const o = t.options.find((x) => x.key === k); if (!o) { say(id, `no option ${k}`); continue; }
        if (f.required && f.more) say(id, `${k} is required but hidden`);
        if (f.choices) { const v = o.kind === "select" ? o.options.map((c) => c.value) : []; for (const c of Object.keys(f.choices)) if (!v.includes(c)) say(id, `${k} has no choice ${c}`); }
        if (f.showIf && !t.options.some((x) => x.key === f.showIf!.key)) say(id, `showIf ${f.showIf.key}`);
        if (f.showIf) { const s = t.options.find((x) => x.key === f.showIf!.key); if (s?.kind === "select") for (const v of f.showIf.is) if (!s.options.some((c) => c.value === v)) say(id, `${k} showIf has no choice ${v}`); }
        if (f.slider) { if (o.kind !== "number") say(id, `${k} is not a number`); else if (f.slider.min < (o.min ?? -Infinity) || f.slider.max > (o.max ?? Infinity)) say(id, `${k} slider leaves ${o.min}..${o.max}`); }
        if ((f.control === "stepper" || f.control === "money" || f.control === "percent" || f.control === "slider") && o.kind !== "number") say(id, `${k}: ${f.control} on ${o.kind}`);
        if ((f.control === "color" || f.control === "colors") && o.kind !== "text") say(id, `${k}: ${f.control} on ${o.kind}`);
        if (f.control === "slider" && !f.slider) say(id, `${k}: slider without its range`);
        if (f.control === "chip" && (o.kind !== "boolean" || !f.group)) say(id, `${k}: chip`);
        if (u.layout === "document" && !u.groups?.some((g) => g.name === f.group)) say(id, `${k}: group ${f.group}`);
        if (/\((?:px|%|\d|seconds|degrees|blank)/i.test(f.label ?? o.label) && !(u.layout === "document")) say(id, `${k}: label "${f.label ?? o.label}" still carries its unit`);
      }
      const main = t.options.filter((o) => u.fields?.[o.key] && !u.fields[o.key]!.more && !u.fields[o.key]!.showIf && u.fields[o.key]!.control !== "chip").length;
      if (u.layout !== "document" && u.layout !== "calculator" && main > 5) say(id, `${main} settings in sight at once`);
    }
    expect(bad).toEqual([]);
  });
});
