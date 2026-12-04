// Records each gift's price once a day into data/price-history.json, so pages can show real price history
// ("lowest in 30 days", 30-day range, a small chart) and price-drop claims can be checked against our own data.
//   items[id] = [[YYYY-MM-DD, price, lowestStorePrice, storesWithPrice], ...]  (newest last, ~6 months kept)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ageDays, lastPriceCheck } from "./serpapi-status.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = join(root, "data", "price-history.json");
const data = JSON.parse(readFileSync(join(root, "data", "gifts.json"), "utf8"));
const hist = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { items: {} };
const today = (process.env.NOW ? new Date(process.env.NOW) : new Date()).toISOString().slice(0, 10);
// Keep the headline price in line with what stores show today. A seed gift's price was typed in once, and
// Best Buy checks (refresh-trends) update only that store's offer, so a page could say "~$349" above
// "Best Buy $279". Only first-party stores count (Walmart and Amazon results are often marketplace sellers,
// refurbished units or bundles), their prices must agree within 20%, and the new price must stay within
// 0.6-1.4x of the price we first saw, so a different model or size can't take over the headline.
const TRUSTED = /^(Best Buy|Target|Sephora|Ulta|Nordstrom|Macy's|Kohl's|Costco|Apple|Brand site)$/;
let fixed = 0;
for (const g of data.gifts) {
  if (g.price == null) continue;
  const vp = (g.offers || []).filter((o) => o.verified && o.price != null && TRUSTED.test(o.retailer)).map((o) => o.price);
  if (!vp.length || Math.max(...vp) > Math.min(...vp) * 1.2) continue;
  const ref = Math.min(...vp), base = g.basePrice || g.price;
  // Never raise the headline price while another store still sells it near the current one.
  if (ref > g.price && (g.offers || []).some((o) => o.verified && o.price != null && o.price <= g.price * 1.15)) continue;
  if (Math.abs(g.price - ref) / ref > 0.15 && ref >= base * 0.6 && ref <= base * 1.4) { g.price = Math.round(ref); fixed++; }
}
// Only prices a store check actually confirmed recently go into the history. If price checks stop (say the
// shopping data source is down), we stop logging the old price as "today's", so the 30-day typical price
// and any drop claims never rest on a copied-forward number. Checks normally rotate every 1-3 days.
const FRESH_DAYS = 7, DEAL_DAYS = 4;
let n = 0, stale = 0;
for (const g of data.gifts) {
  if (g.price == null) continue;
  if (ageDays(lastPriceCheck(g)) > FRESH_DAYS) { stale++; continue; }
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
  // No "% off" on a price we haven't confirmed in the last few days.
  if (ageDays(lastPriceCheck(g)) > DEAL_DAYS) continue;
  const h = (hist.items[g.id] || []).slice(-30).map((r) => r[1]);
  let d = null;
  if (h.length >= 14) {
    const s = h.slice().sort((a, b) => a - b), med = s[Math.floor(s.length / 2)];
    if (g.price <= med * 0.9) d = { was: med, now: g.price, basis: "history" };
  }
  if (!d) {
    // A store "was" price must be believable: the sale price must be this product's price (not a different
    // size or model), and "was" can't be far above what we've seen it sell for or what other stores charge
    // today (marketplace sellers inflate "was" prices, e.g. a $70 cologne "was $141").
    const others = (o) => (g.offers || []).filter((x) => x !== o && x.price != null).map((x) => x.price);
    const sane = (o) => Math.abs(o.price - g.price) / g.price <= 0.25 && o.was <= Math.max(g.basePrice || 0, g.price) * 1.6
      && (!others(o).length || o.was <= Math.max(...others(o)) * 1.35);
    const o = (g.offers || []).filter((o) => o.was && o.price && ageDays(o.checked) <= DEAL_DAYS && BIG.test(o.retailer) && o.price <= o.was * 0.9 && sane(o)).sort((a, b) => a.price / a.was - b.price / b.was)[0];
    if (o) d = { was: o.was, now: o.price, basis: "store", store: o.retailer };
  }
  if (d) {
    d.pct = Math.round((1 - d.now / d.was) * 100);
    if (d.pct >= 10 && d.pct <= 70) { g.deal = d; deals++; }
  }
}
writeFileSync(join(root, "data", "gifts.json"), JSON.stringify(data, null, 1));
console.log(`Verified deals: ${deals}`);
console.log(`Headline prices realigned to store prices: ${fixed}`);
console.log(`Price history: recorded ${n} gifts for ${today}${stale ? ` (${stale} skipped: no store check in ${FRESH_DAYS} days)` : ""}`);
