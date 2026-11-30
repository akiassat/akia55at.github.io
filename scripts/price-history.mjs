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

// Verified deals. A "% off" claim needs a real basis: the median of our own daily checks over the last 30 days
// (once we have 14+ days), or a big store's own "was" price shown next to its sale price today. Never the price
// we first happened to see. Result: g.deal = { was, now, pct, basis: "history" | "store", store? }.
const BIG = /^(Amazon|Target|Walmart|Best Buy|Kohl's|Macy's|Nordstrom|Ulta|Sephora|Costco|Home Depot|Lowe's|Dick's Sporting Goods|Brand site)$/;
let deals = 0;
for (const g of data.gifts) {
  delete g.deal;
  if (g.price == null) continue;
  const h = (hist.items[g.id] || []).slice(-30).map((r) => r[1]);
  let d = null;
  if (h.length >= 14) {
    const s = h.slice().sort((a, b) => a - b), med = s[Math.floor(s.length / 2)];
    if (g.price <= med * 0.9) d = { was: med, now: g.price, basis: "history" };
  }
  if (!d) {
    const o = (g.offers || []).filter((o) => o.was && o.price && BIG.test(o.retailer) && o.price <= o.was * 0.9).sort((a, b) => a.price / a.was - b.price / b.was)[0];
    if (o) d = { was: o.was, now: o.price, basis: "store", store: o.retailer };
  }
  if (d) {
    d.pct = Math.round((1 - d.now / d.was) * 100);
    if (d.pct >= 10 && d.pct <= 70) { g.deal = d; deals++; }
  }
}
writeFileSync(join(root, "data", "gifts.json"), JSON.stringify(data, null, 1));
console.log(`Verified deals: ${deals}`);
console.log(`Price history: recorded ${n} gifts for ${today}`);
