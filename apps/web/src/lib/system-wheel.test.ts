import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allMoves, arrange, usable, wheelFor, type WheelKind } from "./actions";
import { SYSTEM_MOVES, systemMovesFor, systemSpec } from "./system-wheel";
import { getTool } from "./catalog";

const rs = readFileSync(new URL("../../../desktop/src-tauri/src/system.rs", import.meta.url), "utf8");
const list = (name: string) => [...rs.slice(rs.indexOf(`const ${name}`), rs.indexOf("];", rs.indexOf(`const ${name}`))).matchAll(/"([a-z-]+)"/g)].map((m) => m[1]!);
const NATIVE = { mac: [...list("COMMON"), ...list("MAC_ONLY"), "mac-battery", "clip-translate", "translate"], windows: [...list("COMMON"), "mac-battery"] };
const wheel = (os: "mac" | "windows") => { const can = new Set(systemMovesFor(os, NATIVE[os])); return usable(systemSpec(os).actions, (id) => can.has(id)); };

describe("the system wheel", () => {
  it("shows eight or fewer slices, and nine or fewer in any group", () => {
    for (const os of ["mac", "windows"] as const) { const w = wheel(os); expect(w.length).toBeLessThanOrEqual(8); for (const g of w) expect(g.menu?.length ?? 1, g.id).toBeLessThanOrEqual(9); const ids = allMoves(w).map((a) => a.id); expect(new Set(ids).size).toBe(ids.length); }
  });
  it("and the desktop app agree on every move", () => {
    const shown = new Set(allMoves(systemSpec("mac").actions).filter((a) => !a.menu).map((a) => a.id)); for (const id of shown) expect(SYSTEM_MOVES[id], id).toBeDefined();
    for (const os of ["mac", "windows"] as const) for (const id of NATIVE[os]) { expect(SYSTEM_MOVES[id], `${id} is built in the app but unknown to the wheel`).toBeDefined(); expect(SYSTEM_MOVES[id]!.os, id).toContain(os); }
    for (const [id, m] of Object.entries(SYSTEM_MOVES)) if (["now", "ask", "panel"].includes(m.mode)) for (const os of m.os) expect(NATIVE[os as "mac"], `${id} on ${os}`).toContain(id);
  });
  it("points only at tools that exist", () => { for (const [id, m] of Object.entries(SYSTEM_MOVES)) if (m.tool) { const t = getTool(m.tool); expect(t, id).toBeDefined(); for (const o of Object.keys(m.options ?? {})) expect(t!.options.map((x) => x.key), id).toContain(o); } });
  it("asks before anything that is hard to take back", () => { for (const id of ["clip-clear", "sw-eject", "sw-quit"]) expect(SYSTEM_MOVES[id]!.mode, id).toBe("ask"); });
  it("offers nothing that needs the computer in a plain browser", () => { const w = usable(systemSpec("mac").actions, (id) => ["app", "text", "tool"].includes(SYSTEM_MOVES[id]!.mode)); for (const a of allMoves(w)) if (!a.menu) expect(["app", "text", "tool"]).toContain(SYSTEM_MOVES[a.id]!.mode); });
  it("keeps what the user hid or moved", () => {
    const w = arrange({ ...systemSpec("mac"), actions: wheel("mac") }, { hidden: ["system.sw-quit", "system.g-finder"], order: { system: ["g-care"] }, added: {} }), ids = allMoves(w.actions).map((a) => a.id);
    expect(ids).not.toContain("sw-quit"); expect(ids).not.toContain("g-finder"); expect(w.actions[0]!.id).toBe("g-care");
  });
});

/** Everything the wheel promises to reach on a Mac, by group: [what a person would call it, wheel, move]. */
const REACH: [string, string][] = [
  ["pdf", "sign compress redact redact-word form organise split extract delete-pages crop-pages searchable protect unlock watermark numbers to-word to-jpg to-txt summarise translate"], ["pdf+", "merge"],
  ["office", "office-pdf to-txt summarise translate"],
  ["video", "compress under-25mb trim crop rotate speed mute gif extract-audio subtitles clean-sound frame transcribe"], ["video+", "join"],
  ["image", "remove-bg compress to-jpg half under-100kb passport scan to-pdf metadata watermark square app-icons beautify annotate share-safely ocr"],
  ["audio", "clean-sound trim compress normalise silence ringtone waveform transcribe"], ["audio+", "join"],
  ["text", "summarise translate read count case links"], ["other", "rename zip zip-lock"], ["other+", "duplicates"], ["zip", "unzip"], ["csv", "json"], ["json", "format"],
  ["system", "win-left win-right win-top win-bottom win-third-left win-third-right win-center win-full find-path find-terminal find-new find-icons find-hidden cap-screenshot cap-video cap-audio cap-text cap-color clip-history clip-clear clip-sum clip-translate clip-password mac-storage mac-clean mac-uninstall mac-battery mac-net mac-disk mac-wifi mac-login sw-displays mac-fix sw-eject sw-awake sw-present sw-theme sw-clean sw-quit"],
];
it("reaches every move on the list", () => {
  for (const [k, ids] of REACH) { const kind = k.replace("+", "") as WheelKind, have = allMoves(kind === "system" ? wheel("mac") : usable(wheelFor(kind, k.endsWith("+") ? 3 : 1).actions, () => true)).map((a) => a.id); for (const id of ids.split(" ")) expect(have, `${k}: ${id}`).toContain(id); }
});
