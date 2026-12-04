// HotGiftList store-catalog step: live prices, "was" prices, stock, photos and exact tracked product links
// from the store catalogs we're approved for on impact.com (Walmart, Target, Best Buy and brand stores).
// Free, allowed by the stores (it's their own affiliate feed), and every link already carries our tracking.
// Does nothing until the IMPACT_ACCOUNT_SID and IMPACT_AUTH_TOKEN secrets are set, and nothing useful until at
// least one store has approved us (then its catalog shows up here automatically).
//
//   IMPACT_ACCOUNT_SID=... IMPACT_AUTH_TOKEN=... node scripts/impact-catalog.mjs [--dry] [--limit=N]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { relevant, photoFit, storeOf } from "./match.mjs";

const SID = process.env.IMPACT_ACCOUNT_SID, TOKEN = process.env.IMPACT_AUTH_TOKEN;
if (!SID || !TOKEN) { console.log("Impact API keys not set; skipping store catalogs."); process.exit(0); }
const DRY = process.argv.includes("--dry");
// Product search allows 3,000 calls an hour; one call per gift a day is far under that.
const LIMIT = Number((process.argv.find((a) => a.startsWith("--limit=")) || "").split("=")[1]) || 400;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(root, "data", "gifts.json");
const data = JSON.parse(readFileSync(DATA, "utf8"));
const NOW = new Date().toISOString();
const BASE = `https://api.impact.com/Mediapartners/${encodeURIComponent(SID)}`;
const AUTH = "Basic " + Buffer.from(`${SID}:${TOKEN}`).toString("base64");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, params = {}, tries = 4) {
  const u = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  for (let i = 0; i < tries; i++) {
    let r;
    try { r = await fetch(u, { headers: { Authorization: AUTH, Accept: "application/json" } }); }
    catch (e) { console.warn("Impact fetch failed", e.message); await sleep(2000 * (i + 1)); continue; }
    if (r.status === 429) { const wait = Number(r.headers.get("retry-after")) || 30; console.warn(`Impact rate limit; waiting ${wait}s`); await sleep(wait * 1000 + Math.random() * 1000); continue; }
    if (r.status === 401 || r.status === 403) { console.warn(`Impact refused (${r.status}); check the API keys.`); return { refused: true }; }
    if (!r.ok) { console.warn("Impact", r.status, path); return null; }
    return r.json();
  }
  return null;
}

// Which store catalogs we can use, and the store behind each one.
const cats = await api("/Catalogs");
if (!cats || cats.refused) process.exit(0);
const catalogs = cats.Catalogs || [];
console.log(`Impact: ${catalogs.length} catalogs available${catalogs.length ? ": " + catalogs.map((c) => `${c.AdvertiserName || c.CampaignName} (${c.NumberOfItems} items)`).join(", ") : " (no store has approved us yet)"}.`);
if (!catalogs.length) process.exit(0);
const storeByCampaign = new Map(catalogs.map((c) => [String(c.CampaignId), c.AdvertiserName || c.CampaignName || ""]));
const num = (x) => { const n = parseFloat(String(x ?? "").replace(/[^0-9.]/g, "")); return Number.isFinite(n) && n > 0 ? n : null; };
// A store's own catalog: big retailers keep their name; any other advertiser is the brand selling direct.
const retailerOf = (item) => {
  const adv = storeByCampaign.get(String(item.CampaignId)) || item.CampaignName || "";
  return storeOf(adv) || "Brand site";
};
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

// Gifts checked longest ago first, so every gift gets a turn even if a run is cut short.
const queue = data.gifts.slice().sort((a, b) => (a.impactChecked || "").localeCompare(b.impactChecked || "")).slice(0, LIMIT);
let calls = 0, matched = 0, offersSet = 0, photos = 0;
for (const g of queue) {
  const res = await api("/Catalogs/ItemSearch", { Keyword: g.search_query || `${g.brand || ""} ${g.name}`.trim(), PageSize: 20 });
  calls++;
  if (!res || res.refused) { if (res && res.refused) break; continue; }
  g.impactChecked = NOW;
  const items = (res.Items || []).filter((it) => it.Name && (it.Currency || "USD") === "USD" && relevant(g, `${it.Manufacturer || ""} ${it.Name}`));
  if (!items.length) continue;
  matched++;
  const ref = g.basePrice || g.price;
  const offers = new Map((g.offers || []).map((o) => [o.retailer, o]));
  const prices = [];
  for (const it of items) {
    const store = retailerOf(it), price = num(it.CurrentPrice), was = num(it.OriginalPrice);
    if (offers.has(store) && offers.get(store).checked === NOW) continue; // best listing per store only
    // A price far off the usual one is usually an accessory, a bundle or another size: don't link it.
    if (ref && price && (price < ref * 0.5 || price > ref * 2)) continue;
    const inStock = !/out ?of ?stock|discontinued/i.test(it.StockAvailability || "");
    const o = offers.get(store) || { retailer: store, seen: 0 };
    Object.assign(o, { url: it.Url, tracked: true, verified: true, checked: NOW, inStock, source: "impact" });
    if (inStock && price) { o.price = price; prices.push(price); } else delete o.price;
    if (inStock && price && was && was > price) o.was = was; else delete o.was;
    offers.set(store, o);
    offersSet++;
  }
  g.offers = [...offers.values()].slice(0, 6);
  const p = median(prices);
  if (p && (!ref || (p >= ref * 0.5 && p <= ref * 2))) { if (g.basePrice == null && g.price != null) g.basePrice = g.price; g.price = Math.round(p); g.shoppingChecked = NOW; }
  // The store's own product photo, when the listing clearly names this product and we have no sharp photo yet.
  const pic = items.find((it) => it.ImageUrl && /^https:/.test(it.ImageUrl) && photoFit(g, it.Name));
  if (pic && !g.imageHi) {
    if (!g.imageLow && g.image) g.imageLow = g.image; // keep the old one for audit/rollback
    Object.assign(g, { image: pic.ImageUrl, credit: retailerOf(pic), imageTitle: String(pic.Name).slice(0, 140), imageChecked: NOW, imageHi: "impact", imageHiChecked: NOW });
    photos++;
  }
  await sleep(250);
}
if (!DRY) writeFileSync(DATA, JSON.stringify(data, null, 1));
console.log(`Impact catalogs: ${calls} searches, ${matched} gifts matched, ${offersSet} store offers updated, ${photos} photos added${DRY ? " (dry run, nothing written)" : ""}.`);
