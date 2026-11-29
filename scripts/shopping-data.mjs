// HotGiftList shopping-data step (runs after refresh-trends.mjs).
// Uses SerpApi's Google Shopping engine to:
//   1. DISCOVER hot products straight from shopping results for gift queries (real names, prices, photos)
//   2. ENRICH existing gifts with current price, product photo and the stores that carry them
// Does nothing unless the SERPAPI_KEY secret is set. Budget-aware: ~50 searches/day (~1,500/month).
//
//   SERPAPI_KEY=... node scripts/shopping-data.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const KEY = process.env.SERPAPI_KEY;
if (!KEY) { console.log("SERPAPI_KEY not set; skipping shopping data."); process.exit(0); }

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(root, "data", "gifts.json");
const CFG = JSON.parse(readFileSync(join(root, "data", "shopping.json"), "utf8"));
const data = JSON.parse(readFileSync(DATA, "utf8"));
const NOW = new Date().toISOString();
let calls = 0;

// Stores we know how to link to (and monetize). Shopping "source" names are mapped onto these.
const STORE_MAP = [
  [/amazon/i, "Amazon"], [/walmart/i, "Walmart"], [/target/i, "Target"], [/best ?buy/i, "Best Buy"],
  [/etsy/i, "Etsy"], [/ulta/i, "Ulta"], [/sephora/i, "Sephora"], [/nordstrom/i, "Nordstrom"]
];
const storeOf = (src) => { for (const [re, n] of STORE_MAP) if (re.test(src || "")) return n; return null; };

async function shopping(q) {
  if (calls >= CFG.maxCallsPerRun) return [];
  calls++;
  const u = new URL("https://serpapi.com/search.json");
  u.search = new URLSearchParams({ engine: "google_shopping", q, gl: CFG.country || "us", hl: "en", api_key: KEY }).toString();
  const r = await fetch(u);
  if (!r.ok) { console.warn("SerpApi", r.status, q); return []; }
  const j = await r.json();
  return j.shopping_results || [];
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const clean = (t) => t.replace(/\s*[,|(\-–].*$/, "").replace(/\s+/g, " ").trim().slice(0, 70);
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

// Only trust results whose title clearly names this product (skips cases, bands, accessories, bundles).
const STOP = new Set(["the", "and", "for", "with", "set", "pack", "new", "edition", "women's", "men's", "kids"]);
const tokens = (t) => (t || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
const ACCESSORY = /\b(case|cover|band|strap|screen protector|charger|cable|replacement|skin|stand|holder|refill|accessor(y|ies)|compatible|for apple|for kindle)\b/i;
function relevant(g, r) {
  const want = tokens(`${g.brand || ""} ${g.name}`), have = new Set(tokens(r.title));
  if (!want.length) return true;
  const nums = (`${g.name}`.match(/\b\d+\b/g) || []), haveNums = new Set((r.title || "").match(/\b\d+\b/g) || []);
  if (nums.some((n) => !haveNums.has(n))) return false; // "Series 12" must not match "Series 10"
  const hit = want.filter((w) => have.has(w)).length / want.length;
  return hit >= 0.6 && !(ACCESSORY.test(r.title || "") && !ACCESSORY.test(g.name));
}

function applyResults(g, results) {
  const offers = new Map((g.offers || []).map((o) => [o.retailer, o]));
  const prices = [];
  if (g.source !== "shopping") results = results.filter((r) => relevant(g, r));
  for (const r of results.slice(0, 12)) {
    const store = storeOf(r.source);
    if (r.extracted_price) prices.push(r.extracted_price);
    if (!store) continue;
    const o = offers.get(store) || { retailer: store, seen: 0 };
    Object.assign(o, { price: r.extracted_price || o.price, url: r.product_link && /^https?:/.test(r.product_link) && !/google\./.test(r.product_link) ? r.product_link : o.url, verified: true, checked: NOW });
    offers.set(store, o);
  }
  g.offers = [...offers.values()].slice(0, 6);
  const p = median(prices.slice(0, 8));
  if (g.basePrice == null && g.price != null) g.basePrice = g.price;
  // Guard: ignore a shopping price that is wildly off the editorial price (usually an accessory or a bundle).
  if (p && (g.basePrice == null || (p >= g.basePrice * 0.5 && p <= g.basePrice * 2))) g.price = Math.round(p);
  const pic = results.find((r) => r.thumbnail && storeOf(r.source)) || results.find((r) => r.thumbnail);
  if (pic && CFG.useProductPhotos) { g.image = pic.thumbnail; g.credit = pic.source || ""; }
  g.shoppingChecked = NOW;
}

// 1) Discovery: top shopping results for "hot gift" queries, scored by reviews x rating.
const perCat = { kids: 0, her: 0, him: 0 };
data.gifts.forEach((g) => { if (g.source === "shopping") perCat[g.category]++; });
const known = data.gifts.map((g) => (g.brand + " " + g.name).toLowerCase());
for (const { q, category } of CFG.discoveryQueries) {
  const res = await shopping(q);
  const ranked = res.filter((r) => r.title && r.extracted_price && (r.reviews || 0) >= CFG.minReviews && (r.rating || 0) >= CFG.minRating)
    .sort((a, b) => (b.reviews * b.rating) - (a.reviews * a.rating)).slice(0, 3);
  for (const r of ranked) {
    const name = clean(r.title), low = name.toLowerCase();
    if (perCat[category] >= CFG.maxNewPerCategory) break;
    if (known.some((k) => k.includes(low) || low.includes(k.trim()))) continue;
    if (category === "him" && /\b(women'?s?|ladies|womens|mom|girls?)\b/i.test(name)) continue;
    if (category === "her" && /\b(men'?s|mens|boys?|dad)\b/i.test(name)) continue;
    const g = {
      id: "shop-" + slug(name), category, name, brand: "", price: Math.round(r.extracted_price), basePrice: Math.round(r.extracted_price), ages: null,
      tags: ["trending"], blurb: `A top-rated pick right now: ${r.rating}★ from ${Number(r.reviews).toLocaleString("en-US")} reviews.`,
      retailer: storeOf(r.source) || "Amazon", search_query: name, source: "shopping",
      trend: { score: 4 + Math.log10(r.reviews + 1), mentions: 0, sources: 1, isNew: true, added: NOW, since: NOW, lastSeen: NOW, history: [] }
    };
    applyResults(g, [r]);
    if (data.gifts.some((x) => x.id === g.id)) continue;
    data.gifts.push(g); known.push(low); perCat[category]++;
    console.log("+ discovered", category, name);
  }
}

// 2) Enrichment: refresh the gifts checked longest ago (or never), within budget.
const queue = data.gifts.filter((g) => g.source !== "shopping" || !g.shoppingChecked)
  .sort((a, b) => (a.shoppingChecked || "").localeCompare(b.shoppingChecked || ""));
for (const g of queue) {
  if (calls >= CFG.maxCallsPerRun) break;
  const res = await shopping(g.search_query || g.brand + " " + g.name);
  if (res.length) applyResults(g, res);
}

// Expire discovered items that have dropped out for a while.
data.gifts = data.gifts.filter((g) => g.source !== "shopping" || (Date.now() - Date.parse(g.trend.lastSeen || g.trend.added)) < CFG.expireDays * 864e5);
writeFileSync(DATA, JSON.stringify(data, null, 1));
console.log(`Shopping data: ${calls} searches used.`);
