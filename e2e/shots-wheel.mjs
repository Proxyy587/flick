// Pictures of every wheel, look and theme, with the desktop side mocked: node e2e/shots-wheel.mjs <out dir> [base url]
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const out = process.argv[2], base = process.argv[3] ?? "http://localhost:3100"; mkdirSync(out, { recursive: true });
const NATIVE = ["win-left", "win-right", "win-top", "win-bottom", "win-third-left", "win-third-right", "win-center", "win-full", "cap-screenshot", "cap-video", "cap-text", "cap-color", "clip-history", "clip-translate", "clip-password", "clip-clear", "find-path", "find-terminal", "find-new", "find-icons", "find-hidden", "sw-theme", "sw-awake", "sw-present", "sw-clean", "sw-displays", "sw-eject", "sw-quit", "mac-storage", "mac-clean", "mac-uninstall", "mac-battery", "mac-login", "mac-wifi", "mac-net", "mac-disk", "mac-fix", "transcribe", "translate", "ringtone"];
const b = await chromium.launch();
for (const scheme of ["light", "dark"]) for (const style of ["dither", "drawer", "dial"]) {
  const p = await b.newPage({ viewport: { width: 500, height: 500 }, deviceScaleFactor: 2, colorScheme: scheme });
  p.on("pageerror", (e) => console.log("ERR", e.message));
  await p.addInitScript(([ids, style]) => {
    localStorage.setItem("gb:wheel-look:v1", JSON.stringify({ style, material: "frosted", tone: "auto", accent: "#2f54ff", size: 320 }));
    window.__TAURI__ = { core: { invoke: async (c) => (c === "system_moves" ? ids : c === "take_pending" ? [] : null) }, event: { listen: async () => () => {} } };
  }, [NATIVE, style]);
  await p.goto(base + "/editor/"); await p.waitForSelector("html[data-ready]", { state: "attached" }); await p.waitForTimeout(600);
  await p.addStyleTag({ content: `html,body{background:${scheme === "dark" ? "#2b2925" : "#cfd3d8"} !important} nextjs-portal{display:none}` });
  await p.evaluate(() => window.dispatchEvent(new Event("flick:system-wheel"))); await p.waitForSelector(".wheel"); await p.waitForTimeout(500);
  await p.mouse.move(250, 250); await p.mouse.move(335, 190); await p.waitForTimeout(600); await p.screenshot({ path: `${out}/${scheme}-${style}-system.png` });
  await p.mouse.click(335, 190); await p.waitForTimeout(500); await p.mouse.move(170, 200); await p.waitForTimeout(600); await p.screenshot({ path: `${out}/${scheme}-${style}-group.png` });
  if (style === "dither") { await p.keyboard.type("pas"); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/${scheme}-search.png` }); }
  await p.close();
}
await b.close();
