import type { OptionField, ToolDefinition } from "@flick/core";
import type { UiFile } from "./types";
import { businessUi } from "./business";
import { dataUi } from "./data";
import { designUi } from "./design";
import { developerUi } from "./developer";
import { filesUi } from "./files";
import { imagesUi } from "./images";
import { mediaUi } from "./media";
import { pdfUi } from "./pdf";
import { securityUi } from "./security";
import { socialUi } from "./social";
import { textUi } from "./text";
import { utilitiesUi } from "./utilities";

/** One file per category, so several people can work on tools without editing the same file. */
export const UI: UiFile = { ...businessUi, ...dataUi, ...designUi, ...developerUi, ...filesUi, ...imagesUi, ...mediaUi, ...pdfUi, ...securityUi, ...socialUi, ...textUi, ...utilitiesUi };

/** Adds the page description to a tool. A tool without an entry still gets the old page. */
export function withUi(tools: ToolDefinition[]): ToolDefinition[] {
  return tools.map((t) => {
    const entry = UI[t.id]; if (!entry) return t;
    const { fields = {}, description, example, ...ui } = entry, order = Object.keys(fields);
    for (const k of order) if (!t.options.some((o) => o.key === k)) throw new Error(`${t.id}: ui describes "${k}", which is not an option`);
    const rank = (o: OptionField) => { const i = order.indexOf(o.key); return i < 0 ? order.length : i; };
    const options = [...t.options].sort((a, b) => rank(a) - rank(b)).map((o) => {
      const f = fields[o.key]; if (!f) return o;
      const { label, choices, ...rest } = f, next = { ...o, label: label ?? o.label, ui: rest } as OptionField;
      if (next.kind === "select" && choices) next.options = next.options.map((c) => ({ ...c, label: choices[c.value] ?? c.label }));
      return next;
    });
    return { ...t, ...(description ? { description } : {}), ...(example ? { example } : {}), options, ui };
  });
}
