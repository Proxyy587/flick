/** Pure helpers for the shortcut recorder (no DOM, no host), so they can be unit-tested. */
const NAMED: Record<string, string> = { Space: "Space", Enter: "Enter", Tab: "Tab", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Backquote: "Backquote", Minus: "Minus", Equal: "Equal", Comma: "Comma", Period: "Period", Slash: "Slash", Semicolon: "Semicolon", Quote: "Quote", BracketLeft: "BracketLeft", BracketRight: "BracketRight", Backslash: "Backslash" };

/** Turns a key press into an accelerator string the host understands ("Super+Shift+Space"), or null while it is incomplete. */
export function toAccelerator(e: Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): string | null {
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return null;
  const c = e.code, key = c.startsWith("Key") ? c.slice(3) : c.startsWith("Digit") ? c.slice(5) : /^F\d{1,2}$/.test(c) ? c : NAMED[c];
  const mods = [e.metaKey && "Super", e.ctrlKey && "Control", e.altKey && "Alt", e.shiftKey && "Shift"].filter(Boolean) as string[];
  return key && mods.length ? [...mods, key].join("+") : null;
}
/** "Super+Shift+Space" -> ["⌘", "⇧", "Space"] on a Mac, ["Win", "Shift", "Space"] elsewhere. */
export function prettyKeys(acc: string, m: boolean): string[] {
  return acc.split("+").map((k) => ({ Super: m ? "⌘" : "Win", Control: m ? "⌃" : "Ctrl", Alt: m ? "⌥" : "Alt", Shift: m ? "⇧" : "Shift", Backquote: "`", Minus: "-", Equal: "=", Comma: ",", Period: ".", Slash: "/", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]", Backslash: "\\" } as Record<string, string>)[k] ?? k);
}

