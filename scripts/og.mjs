// Renders apps/web/public/og.png (1200x630) from the brand constants. Run: node scripts/og.mjs
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const logo = readFileSync("apps/web/public/logo.svg", "utf8");
const name = "Flick", tagline = "Flick a file. Pick a move.";
const html = `<body style="margin:0;width:1200px;height:630px;background:#f4f1ec;font-family:Geist,-apple-system,Helvetica,Arial,sans-serif;color:#1c1b19;display:flex;flex-direction:column;justify-content:center;padding:0 96px;box-sizing:border-box;gap:28px">
<div style="width:96px;height:96px">${logo}</div>
<div style="font-size:92px;font-weight:500;letter-spacing:-0.04em;line-height:1">${tagline}</div>
<div style="font-size:30px;color:#6d6a64">${name} · free file, image, PDF and developer tools that run on your device</div></body>`;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html); await p.screenshot({ path: "apps/web/public/og.png" }); await b.close();
