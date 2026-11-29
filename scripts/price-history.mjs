// Records each gift's price once a day into data/price-history.json, so pages can show real price history
// ("lowest in 30 days", 30-day range, a small chart) and price-drop claims can be checked against our own data.
//   items[id] = [[YYYY-MM-DD, price, lowestStorePrice, storesWithPrice], ...]  (newest last, ~6 months kept)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = join(root, "data", "price-history.json");
const data = JSON.parse(readFileSync(join(root, "data", "gifts.json"), "utf8"));
const hist = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { items: {} };
const today = (process.env.NOW ? new Date(process.env.NOW) : new Date()).toISOString().slice(0, 10);
let n = 0;
for (const g of data.gifts) {
  if (g.price == null) continue;
  const priced = (g.offers || []).filter((o) => o.price != null);
  const low = priced.length ? Math.min(...priced.map((o) => o.price)) : g.price;
  const row = [today, Math.round(g.price * 100) / 100, Math.round(low * 100) / 100, new Set(priced.map((o) => o.retailer)).size];
  const a = (hist.items[g.id] ||= []);
  if (a.length && a[a.length - 1][0] === today) a[a.length - 1] = row; else a.push(row);
  if (a.length > 190) a.splice(0, a.length - 190);
  n++;
}
hist.updated = today;
writeFileSync(FILE, JSON.stringify(hist));
console.log(`Price history: recorded ${n} gifts for ${today}`);
