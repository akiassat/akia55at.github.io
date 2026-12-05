// Renders one Pinterest-ready image (1000x1500 JPEG) per gift guide into /pins/<slug>.jpg.
// Reads data/guides.json, which build-pages.mjs writes. Needs Playwright with Chromium
// (installed in the GitHub Action); without it this script logs and exits so the daily run continues.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { pinHTML } from "./pins.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Pin design (one of PIN_VARIANTS in pins.mjs). The owner picks the look.
const STYLE = process.env.PIN_STYLE || JSON.parse(readFileSync(join(root, "data", "site.json"), "utf8")).pinStyle;
if (!STYLE) { console.log("No pin design chosen yet (data/site.json pinStyle); skipping pins."); process.exit(0); }

let chromium;
const { createRequire } = await import("node:module");
try { ({ chromium } = await import("playwright").catch(() => createRequire(import.meta.url)("playwright"))); } catch { console.warn("Playwright not installed; skipping pins."); process.exit(0); }

const data = JSON.parse(readFileSync(join(root, "data", "gifts.json"), "utf8"));
const guides = JSON.parse(readFileSync(join(root, "data", "guides.json"), "utf8"));
const byId = new Map(data.gifts.map((g) => [g.id, g]));
const YEAR = new Date().getUTCFullYear();
mkdirSync(join(root, "pins"), { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 1500 } });
let n = 0;
for (const gd of guides) {
  const items = gd.ids.map((id) => byId.get(id)).filter((g) => g && g.image && /^https:/.test(g.image));
  if (items.length < 5) continue;
  await page.setContent(pinHTML(STYLE, { title: gd.pinTitle || gd.h1, sub: `${gd.ids.length} trending picks for ${YEAR}`, items }), { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  // Drop any tile whose photo failed to load rather than publish a blank square.
  const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).length);
  if (broken) { console.warn(`pin ${gd.slug}: ${broken} photo(s) failed, skipped`); continue; }
  writeFileSync(join(root, "pins", `${gd.slug}.jpg`), await page.screenshot({ type: "jpeg", quality: 86 }));
  n++;
}
// Today's Pinterest auto-publish items (scripts/pinterest-feed.mjs picks them) each get their own image in a
// rotating design, so no two pins for the same guide look alike: pins/v/<guid>.jpg.
const FEED = join(root, "data", "pin-feed.json");
let v = 0;
if (existsSync(FEED)) {
  const feed = JSON.parse(readFileSync(FEED, "utf8"));
  mkdirSync(join(root, "pins", "v"), { recursive: true });
  for (const it of feed.items.filter((i) => i.variant)) {
    const out = join(root, "pins", "v", `${it.guid}.jpg`);
    if (existsSync(out)) continue;
    if (it.gift) {
      const g = byId.get(it.slug);
      const img = g && g.image;
      if (!img || !/^https:/.test(img)) continue;
      await page.setContent(pinHTML("gift", { item: { ...g, image: img }, who: it.who }), { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      const bad = await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).length);
      if (bad) { console.warn(`gift pin ${it.guid}: photo failed, skipped`); continue; }
      writeFileSync(out, await page.screenshot({ type: "jpeg", quality: 84 }));
      v++;
      continue;
    }
    const gd = guides.find((x) => x.slug === (it.tool ? it.from : it.slug));
    if (!gd) continue;
    let items = gd.ids.map((id) => byId.get(id)).filter((g) => g && g.image && /^https:/.test(g.image));
    if (items.length < 5) continue;
    if (it.tool) {
      // Rotate which three gift photos a tool pin shows, so its pins don't repeat.
      const k = (it.date ? Number(it.date.slice(8)) : 0) % Math.max(1, items.length - 2);
      await page.setContent(pinHTML("tool", { title: it.pinTitle, sub: it.sub, steps: it.steps, items: items.slice(k, k + 3) }), { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      const bad = await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).length);
      if (bad) { console.warn(`tool pin ${it.guid}: photo failed, skipped`); continue; }
      writeFileSync(out, await page.screenshot({ type: "jpeg", quality: 86 }));
      v++;
      continue;
    }
    const rank = it.rank || 1;
    if (it.variant === "hero") { const k = Math.min(rank, items.length) - 1; items = [items[k], ...items.filter((_, i) => i !== k)]; }
    const badge = (gd.h1.match(/under \$\d+/i) || [""])[0].replace(/^u/, "U") || "Top 6";
    await page.setContent(pinHTML(it.variant, { title: gd.pinTitle || gd.h1, sub: `${gd.ids.length} trending picks for ${YEAR}, ranked daily`, items, badge, rank }), { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).length);
    if (broken) { console.warn(`feed pin ${it.guid}: photo failed, skipped`); continue; }
    writeFileSync(out, await page.screenshot({ type: "jpeg", quality: 86 }));
    v++;
  }
  // Drop images for items that have left the feeds.
  const keep = new Set(feed.items.map((i) => `${i.guid}.jpg`));
  for (const f of readdirSync(join(root, "pins", "v"))) if (!keep.has(f)) unlinkSync(join(root, "pins", "v", f));
}
await browser.close();
console.log(`Wrote ${n} pins (${STYLE}) and ${v} feed pin images`);
