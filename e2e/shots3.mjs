import { chromium } from "@playwright/test";
const out = process.argv[2]; const b = await chromium.launch();
for (const [theme, w, h, tag] of [["light", 1360, 900, "d"], ["dark", 1360, 900, "d"], ["light", 390, 844, "m"]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", (e) => errs.push(e.message)); p.on("response", (r) => r.status() >= 400 && errs.push(r.status() + " " + r.url()));
  await p.goto("http://localhost:3100/", { waitUntil: "networkidle" }); await p.waitForSelector("html[data-ready]"); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/landing-${theme}-${tag}.png` });
  await p.screenshot({ path: `${out}/landing-full-${theme}-${tag}.png`, fullPage: true });
  if (errs.length) console.log(theme, tag, [...new Set(errs)].slice(0, 5));
  await ctx.close();
}
await b.close(); console.log("ok");
