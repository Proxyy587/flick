/** The wheel that opens with nothing selected: what the computer itself can do, in eight groups. Which moves appear comes from the desktop app, so nothing here is ever a dead slice. */
import { a, usable, arrange, type QuickAction, type WheelSpec } from "./actions";
import { wheelPrefsStore } from "./store";
import type { MoveIcon } from "./wheel-icons";
import type { HostOS } from "./platform";

/** How a system move behaves when picked.
 *  now: done at once, the wheel closes · ask: asks first · panel: opens a small window with something to read or choose · tool: opens a Flick tool · text: runs a text tool on the copied text */
export type SystemMode = "now" | "ask" | "panel" | "tool" | "text" | "app";
export interface SystemMove { mode: SystemMode; os: HostOS[]; tool?: string; options?: Record<string, string | number | boolean>;
  /** Systems where this opens the system's own settings page instead of a Flick panel. */
  nowOn?: HostOS[];
  /** For `ask`: what will happen, in plain words, and the button that does it. */
  ask?: { title: string; body: string; ok: string }; }
const BOTH: HostOS[] = ["mac", "windows"], MAC: HostOS[] = ["mac"];
const now: SystemMove = { mode: "now", os: BOTH }, panel: SystemMove = { mode: "panel", os: BOTH };

export const SYSTEM_MOVES: Record<string, SystemMove> = {
  "win-left": now, "win-right": now, "win-top": now, "win-bottom": now, "win-third-left": now, "win-third-right": now, "win-center": now, "win-full": now,
  "cap-screenshot": now, "cap-screen": { mode: "tool", os: ["windows"], tool: "screen-recorder" }, "cap-video": { mode: "now", os: MAC }, "cap-audio": { mode: "tool", os: BOTH, tool: "audio-recorder" }, "cap-text": now, "cap-color": now,
  "clip-history": panel, "clip-sum": { mode: "text", os: BOTH, tool: "text-summarizer" }, "clip-translate": { mode: "panel", os: MAC }, "clip-read": { mode: "tool", os: BOTH, tool: "read-aloud" },
  "clip-links": { mode: "text", os: BOTH, tool: "url-cleaner" }, "clip-case": { mode: "text", os: BOTH, tool: "case-converter" }, "clip-count": { mode: "text", os: BOTH, tool: "word-counter" }, "clip-password": now,
  "clip-clear": { mode: "ask", os: BOTH, ask: { title: "Clear the clipboard?", body: "Whatever you copied last is removed, and so is Flick’s clipboard history. This can’t be undone.", ok: "Clear" } },
  "find-path": now, "find-terminal": now, "find-new": now, "find-icons": now, "find-hidden": now,
  "sw-theme": now, "sw-awake": now, "sw-present": now, "sw-clean": now, "sw-displays": now,
  "sw-eject": { mode: "ask", os: BOTH, ask: { title: "Eject all disks?", body: "Every USB drive, card and disk image is ejected. A disk that is still in use stays connected.", ok: "Eject all" } },
  "sw-quit": { mode: "ask", os: BOTH, ask: { title: "Quit all apps?", body: "Every open app is asked to quit, except Flick. Apps with unsaved work will ask you what to do with it.", ok: "Quit all" } },
  "mac-storage": panel, "mac-clean": panel, "mac-uninstall": { ...panel, nowOn: ["windows"] }, "mac-battery": panel, "mac-login": now, "mac-wifi": panel, "mac-net": { mode: "panel", os: MAC }, "mac-disk": panel, "mac-fix": { mode: "panel", os: MAC },
  "choose-file": { mode: "app", os: ["mac", "windows", "linux"] }, "all-tools": { mode: "app", os: ["mac", "windows", "linux"] },
  // moves on a file wheel that need the computer
  transcribe: { mode: "panel", os: MAC }, translate: { mode: "panel", os: MAC }, ringtone: { mode: "panel", os: MAC },
};
/** Moves this computer can do, given what the desktop app says it has built in. */
export const systemMovesFor = (os: HostOS, native: readonly string[]) => Object.entries(SYSTEM_MOVES).filter(([id, m]) => m.os.includes(os) && (m.mode === "app" || m.mode === "text" || m.mode === "tool" || native.includes(id))).map(([id]) => id);

const s = (id: string, label: string, icon: MoveIcon): QuickAction => a(id, label, icon, "system");
const g = (id: string, label: string, icon: MoveIcon, ...menu: QuickAction[]): QuickAction => a(id, label, icon, "menu", { menu });

export function systemSpec(os: HostOS): WheelSpec {
  const mac = os !== "windows";
  return { kind: "system", center: mac ? "MAC" : "PC", actions: [
    g("g-windows", "Windows", "windows", s("win-left", "Left half", "win-left"), s("win-right", "Right half", "win-right"), s("win-top", "Top half", "win-top"), s("win-bottom", "Bottom half", "win-bottom"),
      s("win-third-left", "Left third", "win-third-left"), s("win-third-right", "Right third", "win-third-right"), s("win-center", "Centre", "win-center"), s("win-full", "Fill the screen", "win-full")),
    g("g-capture", "Capture", "camera", s("cap-screenshot", "Screenshot", "camera"), s("cap-video", "Record screen", "record"), s("cap-screen", "Record screen", "record"), s("cap-audio", "Record audio", "mic"), s("cap-text", "Copy text", "scan-text"), s("cap-color", "Pick a colour", "dropper")),
    g("g-clipboard", "Clipboard", "clipboard", s("clip-history", "History", "history"), s("clip-sum", "Summarise", "summary"), s("clip-translate", "Translate", "translate"), s("clip-read", "Read aloud", "speaker"), s("clip-links", "Clean links", "link"),
      s("clip-case", "Change case", "text"), s("clip-count", "Count words", "abc"), s("clip-password", "New password", "key"), s("clip-clear", "Clear", "eraser")),
    g("g-finder", mac ? "Finder" : "Explorer", "folder", s("find-path", "Copy path", "path"), s("find-terminal", "Open in Terminal", "terminal"), s("find-new", "New file here", "file-plus"), s("find-icons", "Desktop icons", "grid"), s("find-hidden", "Hidden files", "eye")),
    g("g-switches", "Switches", "toggle", s("sw-theme", "Dark or light", "contrast"), s("sw-awake", "Keep awake", "coffee"), s("sw-present", "Presentation", "present"), s("sw-clean", "Clean screen", "sparkle"), s("sw-displays", "Displays", "display"), s("sw-eject", "Eject disks", "eject"), s("sw-quit", "Quit all apps", "power")),
    g("g-care", mac ? "This Mac" : "This PC", "laptop", s("mac-storage", "Storage", "storage"), s("mac-clean", "Cleaner", "trash"), s("mac-uninstall", "Uninstall an app", "app-off"), s("mac-battery", "Battery", "battery"), s("mac-login", "Login items", "login"), s("mac-wifi", "Wi-Fi", "wifi"),
      s("mac-net", "Network speed", "gauge"), s("mac-disk", "Disk speed", "disk"), s("mac-fix", "Fix a damaged app", "repair")),
    s("choose-file", "Choose a file", "open"),
    s("all-tools", "All tools", "search"),
  ] };
}
/** The system wheel as it opens: only what works here, arranged the way the user likes it. */
export function customSystemWheel(os: HostOS, can: ReadonlySet<string>): WheelSpec {
  const w = systemSpec(os); return arrange({ ...w, actions: usable(w.actions, (id) => can.has(id)) }, wheelPrefsStore.get());
}
