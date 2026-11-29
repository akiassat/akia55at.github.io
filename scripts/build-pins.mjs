// Renders one Pinterest-ready image (1000x1500 JPEG) per gift guide into /pins/<slug>.jpg.
// Reads data/guides.json, which build-pages.mjs writes. Needs Playwright with Chromium
// (installed in the GitHub Action); without it this script logs and exits so the daily run continues.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { pinHTML } from "./pins.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Pin design (one of PIN_VARIANTS in pins.mjs). Ali picks the look.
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
await browser.close();
console.log(`Wrote ${n} pins (${STYLE})`);
