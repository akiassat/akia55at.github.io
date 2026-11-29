// Screenshots of the built site (served locally) for design reviews, at phone and desktop sizes.
// Usage: node scripts/screens.mjs <outDir> [path ...]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
const { chromium, devices } = await import("playwright").catch(() => createRequire(import.meta.url)("playwright"));
const out = process.argv[2] || "screens";
const paths = process.argv.slice(3).length ? process.argv.slice(3) : ["/", "/her.html"];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [tag, opts, maxH] of [["phone", devices["iPhone 14"], 2600], ["desktop", { viewport: { width: 1440, height: 900 } }, 1800]]) {
  const ctx = await browser.newContext(opts);
  const p = await ctx.newPage();
  for (const u of paths) {
    await p.goto("http://localhost:8765" + u, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
    await p.evaluate(async () => { for (let y = 0; y < 6000; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 150)); } window.scrollTo(0, 0); });
    await p.waitForTimeout(1500);
    const h = await p.evaluate(() => document.body.scrollHeight);
    const name = `${tag}${u.replace(/\W+/g, "-")}.png`.replace(/-\.png$/, ".png");
    await p.screenshot({ path: join(out, name), fullPage: true, clip: undefined });
    console.log(name, "height", h);
  }
  await ctx.close();
}
await browser.close();
