import type { OptionField, Options, ToolDefinition } from "@flick/core";

const q = (s: string) => `“${s}”`;
const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const PICK: Record<string, string> = {
  box: "Drag the box over the part you want.", boxes: "Drag over the picture to mark each area.", pages: "Press the pages you want in the row of thumbnails.",
  order: "Drag the pages into the order you want.", trim: "Choose where it starts and where it ends.",
};

/** How-to steps read off the page itself: the same words as the drop area, the labels and the button. They cannot drift from what people see. */
export function stepsFor(t: ToolDefinition, preset?: Options): string[] | null {
  const ui = t.ui; if (!ui) return null;
  const files = !!t.accepts.mime?.length, i = ui.input, reads = t.accepts.text && !!i && i.control !== "none", steps: string[] = [];
  const needsFile = files && (!t.accepts.text || ui.layout === "file" || (t.accepts.min ?? 0) > 0);
  if (needsFile) steps.push(`${i!.label}, or press Choose files to choose ${(t.accepts.max ?? 50) > 1 ? "them" : "it"}.`);
  else if (reads && i!.control === "pair" && i!.pair) steps.push(`Fill in ${and(i!.pair.labels.map(q))}.`);
  else if (reads && i!.control === "rows") steps.push(`Fill in the table ${q(i!.label)}, one line for each.`);
  else if (reads && ui.layout === "lookup") steps.push(`Type a word or number into the search box, or scroll the whole list.`);
  else if (reads && i!.control) steps.push(`Fill in ${q(i!.label)}.`);
  else if (reads) steps.push(`Type or paste into ${q(i!.label)}${files ? ", or drop a file" : ""}.`);
  if (ui.picker) steps.push(PICK[ui.picker.kind]!);
  const sub = new Set(t.options.map((f) => f.ui?.unitFrom?.key)), picked = new Set(Object.values(ui.picker ?? {})), main = t.options.filter((f) => !f.ui?.more && !f.ui?.showIf && !sub.has(f.key) && !picked.has(f.key));
  const set = Object.entries(preset ?? {}).map(([k, v]) => [t.options.find((f) => f.key === k), v] as const).filter((x): x is readonly [OptionField, string | number | boolean] => !!x[0] && x[0].kind !== "textarea" && String(x[1]).length > 0 && String(x[1]).length < 24);
  if (set.length && set.length <= 2) steps.push(`${and(set.map(([f, v]) => (f.kind === "boolean" ? `${q(f.label)} is ${v ? "on" : "off"}` : `${q(f.label)} is set to ${f.kind === "select" ? f.options.find((o) => o.value === String(v))?.label ?? v : `${v}${f.ui?.unit ? ` ${f.ui.unit}` : ""}`}`)))} on this page. Change it if you need to.`);
  else if (ui.layout === "document" && ui.groups?.length) steps.push(`Fill in ${and(ui.groups.filter((g) => g.open).map((g) => q(g.name)).slice(0, 3))}. The preview beside it changes as you type.`);
  else if (main.length) steps.push(`Set ${and(main.slice(0, 3).map((f) => q(f.label)))}${main.length > 3 ? " and the rest" : ""}.`);
  const extra = t.options.filter((f) => f.ui?.more);
  if (steps.length < 2 && extra.length) steps.push(`Everything else, such as ${q(extra[0]!.label)}, is under More settings.`);
  if (ui.layout === "lookup") steps.push("The list gets shorter as you type.", "Press Copy next to the one you need.");
  else if (ui.layout === "document") steps.push(`Press ${ui.action}.`);
  else if (!ui.live) steps.push(`Press ${ui.action}.`, ui.layout === "file" || ui.layout === "visual" ? "Press Download to keep the result." : "Copy or download the result.");
  else if (ui.layout === "calculator" || ui.layout === "check") steps.push(ui.layout === "check" ? "The verdict appears straight away." : "The answer changes as you type.", "Press Copy to keep the result.");
  else if (ui.layout === "text") steps.push("The result appears beside it as you type.", "Press Copy, or Download to keep it as a file.");
  else if (ui.layout === "generator") steps.push("The result is ready straight away and changes with every setting.", `Press ${ui.action}.`);
  else steps.push("The preview changes with every setting.", `Press ${ui.action}.`);
  if (steps.length < 3) steps.unshift("Open the page. A first result is already there.");
  return steps.slice(0, 5);
}
