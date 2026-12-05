import { chromium } from "@playwright/test";
const out = process.argv[2];
const pages = [["home", "/"], ["json", "/tools/json-formatter/"], ["images", "/c/images/"], ["business", "/c/business/"], ["pdf-merge", "/tools/pdf-merge/"], ["settings", "/settings/"]];
const b = await chromium.launch();
for (const [theme, w, h, tag] of [["light", 1360, 900, "d"], ["dark", 1360, 900, "d"], ["light", 390, 844, "m"]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message)); p.on("response", (r) => r.status() >= 400 && errs.push(r.status() + " " + r.url()));
  for (const [name, path] of pages) { await p.goto("http://localhost:3100" + path, { waitUntil: "networkidle" }); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/${name}-${theme}-${tag}.png` }); }
  if (errs.length) console.log(theme, tag, "ERRORS:", [...new Set(errs)].slice(0, 5));
  await ctx.close();
}
await b.close(); console.log("done");
