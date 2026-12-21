// Sharper product photos (runs after shopping-data.mjs).
// Google Shopping only gives ~250-370px thumbnails, which look soft on phones and on the product pages.
// Walmart's catalog images can be requested at any size, so for each gift we look it up with SerpApi's
// Walmart engine and, when a listing clearly is this product, use its photo at 1000px on white.
// Same matching rules as shopping-data.mjs (title must name the product, no accessories, sane price).
// When Walmart has no clear match, Google's product page for the matching Shopping listing usually has the maker's
// photo at 500-900px (vs ~350px in the list), so that is the second source, under the same matching rules.
//
//   SERPAPI_KEY=... node scripts/hires-photos.mjs [--dry] [--limit=60] [--ids=a,b]
// --dry prints what it would change and writes nothing.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { serpapiStatus, todaysBudget } from "./serpapi-status.mjs";
const KEY = process.env.SERPAPI_KEY;
const ST = await serpapiStatus(KEY);
if (!ST.ok) { console.log(`SerpApi unavailable (${ST.reason}); skipping sharper photos, keeping current ones.`); process.exit(0); }
const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || "").split("=")[1] || d;
const DRY = process.argv.includes("--dry");
// --limit caps the gifts looked up; today's share of the SerpApi budget (serpapiBudget) caps it further when known.
// A gift can take two searches (Walmart, then Google's product page), so the share is halved, rounded up.
const SHOP = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "data", "shopping.json"), "utf8"));
const SHARE = process.argv.some((a) => a.startsWith("--ids=")) ? null : todaysBudget(ST, SHOP)?.photos ?? null;
const LIMIT = SHARE == null ? +arg("limit", 60) : Math.min(+arg("limit", 60), Math.ceil(SHARE / 2));
if (LIMIT <= 0) { console.log("No SerpApi searches for photos today (lean budget: price checks only); keeping current photos."); process.exit(0); }
const ONLY = arg("ids", "") ? new Set(arg("ids", "").split(",")) : null;
const RECHECK_DAYS = 30;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(root, "data", "gifts.json");
const data = JSON.parse(readFileSync(DATA, "utf8"));
const NOW = new Date().toISOString();

// --- matching (kept in step with shopping-data.mjs) ---
const STOP = new Set(["the", "and", "for", "with", "set", "pack", "new", "edition", "women's", "men's", "kids"]);
const tokens = (t) => (t || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
const ACCESSORY = /\b(case|cover|band|strap|screen protector|charger|cable|replacement|skin|stand|holder|refill|accessor(y|ies)|compatible|for apple|for kindle)\b/i;
// accessoryOk: a title like "Apple Watch Series 12 ... Aluminum Case with Sport Band" is the watch itself, not an
// accessory, when its price is close to the product's usual price.
function relevant(g, title, accessoryOk = false) {
  const want = [...new Set(tokens(`${g.brand || ""} ${g.name}`))], have = new Set(tokens(title));
  if (!want.length) return false;
  const q = [...new Set(tokens(g.search_query || ""))];
  const share = (ws) => (ws.length ? ws.filter((w) => have.has(w)).length / ws.length : 0);
  const brandHit = !!g.brand && tokens(g.brand).every((w) => have.has(w));
  const nums = (`${g.name}`.match(/\b\d+\b/g) || []), haveNums = new Set((title || "").match(/\b\d+\b/g) || []);
  if (nums.some((n) => !haveNums.has(n))) return false;
  const hit = Math.max(share(want), share(q));
  return (hit >= 0.6 || (brandHit && hit >= 0.5)) && (accessoryOk || !(ACCESSORY.test(title || "") && !ACCESSORY.test(g.name)));
}
// Stricter than shopping-data's photo check, because a miss only keeps the old photo while a wrong match shows the
// wrong product: 3/4 of the name words, the longest name word, and the brand (in the title or the image's URL slug).
function photoFit(g, title, slug) {
  const brandW = tokens(g.brand || "");
  const nameW = [...new Set(tokens(g.name))].filter((w) => !brandW.includes(w));
  const have = new Set(tokens(`${title} ${slug}`));
  if (brandW.length && !brandW.every((w) => have.has(w))) return false;
  if (!nameW.length) return true;
  const longest = nameW.slice().sort((x, y) => y.length - x.length)[0];
  return have.has(longest) && nameW.filter((w) => have.has(w)).length / nameW.length >= 0.75;
}
// A model word near the start of the listing's name (or its image slug) that the gift doesn't have means another
// version of the product: Nori Cloud vs Cloud Max, Airwrap i.d. vs Airwrap Origin, a Volume 2 book.
const VARIANT = new Set(["max", "pro", "plus", "mini", "ultra", "lite", "origin", "slider", "ii", "iii", "iv", "volume", "vol", "jr", "junior", "xl", "xxl"]);
const head = (t) => String(t || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, 8);
function otherVersion(g, title, slug) {
  const mine = new Set(`${g.brand || ""} ${g.name} ${g.search_query || ""}`.toLowerCase().split(/[^a-z0-9]+/));
  if ([...head(title), ...head(slug)].some((w) => VARIANT.has(w) && !mine.has(w))) return true;
  // A gift set needs a set photo: "Lip Sleeping Mask Gift Set" must not show the single jar.
  const KIT = /\b(set|kit|pack|bundle|collection|duo|trio)\b/i, kit = (g.name.match(KIT) || [])[0];
  return !!kit && !KIT.test(`${title} ${slug}`);
}
// Never a used, refurbished or bundle listing (their photos can show wear or extra items).
const NOT_NEW = /\b(restored|refurbished|renewed|pre-?owned|used|open box)\b/i;
const slugOf = (u) => { const m = String(u || "").match(/\/seo\/([^_/?]+)/); return m ? m[1].replace(/-/g, " ") : ""; };

// Walmart image URLs take their size as query parameters; ask for a large square on white.
function bigWalmart(u) {
  try {
    const url = new URL(u);
    if (url.hostname !== "i5.walmartimages.com") return null;
    url.search = "?odnHeight=1000&odnWidth=1000&odnBg=FFFFFF";
    return url.href;
  } catch { return null; }
}

async function walmart(q) {
  const u = new URL("https://serpapi.com/search.json");
  u.search = new URLSearchParams({ engine: "walmart", query: q, api_key: KEY }).toString();
  try {
    const r = await fetch(u);
    if (!r.ok) { console.warn("SerpApi walmart", r.status, q); return null; }
    const j = await r.json();
    return j.organic_results || [];
  } catch (e) { console.warn("SerpApi walmart fetch failed", e.message); return null; }
}

async function serp(params) {
  const u = new URL("https://serpapi.com/search.json");
  u.search = new URLSearchParams({ ...params, api_key: KEY }).toString();
  try {
    const r = await fetch(u);
    if (!r.ok) { console.warn("SerpApi", params.engine, r.status); return null; }
    return await r.json();
  } catch (e) { console.warn("SerpApi fetch failed", e.message); return null; }
}
// Width x height of a JPEG, PNG or WebP, read from its header.
async function dims(url) {
  try {
    const r = await fetch(url); if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    if (b[0] === 0x89) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    if (b.slice(8, 12).toString() === "WEBP") {
      const k = b.slice(12, 16).toString();
      if (k === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      if (k === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
      if (k === "VP8L") { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
      return null;
    }
    for (let i = 2; i < b.length - 9;) { if (b[i] !== 0xff) break; const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xc3) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) }; i += 2 + b.readUInt16BE(i + 2); }
  } catch {}
  return null;
}
const RESALE = /^(Etsy|eBay|Mercari|TikTok Shop|Temu|AliExpress|Poshmark|Depop|Whatnot)\b/i;
// Second source: the first Google Shopping listing that clearly is this product, then its product page's main photo.
async function googlePhoto(g, q, ref) {
  const s = await serp({ engine: "google_shopping", q, gl: "us", hl: "en" }); calls++;
  const r = (s?.shopping_results || []).slice(0, 10).find((x) => {
    const title = decode(x.title), p = x.extracted_price;
    if (!x.immersive_product_page_token || (RESALE.test(x.source || "") && !/Etsy|eBay/i.test(g.retailer || ""))) return false;
    if (NOT_NEW.test(title) || (/\bbundle\b/i.test(title) && !/\bbundle\b/i.test(g.name))) return false;
    if (ref && p && (p < ref * 0.5 || p > ref * 2)) return false;
    return relevant(g, title, !!(ref && p && p >= ref * 0.7 && p <= ref * 1.5)) && photoFit(g, title, "") && !otherVersion(g, title, "");
  });
  if (!r) return null;
  const pp = await serp({ engine: "google_immersive_product", page_token: r.immersive_product_page_token }); calls++;
  const pr = pp?.product_results;
  const img = pr?.thumbnails?.[0];
  if (!img || !/^https:\/\/encrypted-tbn\d\.gstatic\.com\//.test(img)) return null;
  const ptitle = decode(pr.title || r.title);
  if (!photoFit(g, ptitle, "") || otherVersion(g, ptitle, "")) return null;
  const d = await dims(img);
  if (!d || Math.max(d.w, d.h) < 500) return null; // not sharper than what we have
  return { image: img, credit: r.source || "", title: ptitle, size: `${d.w}x${d.h}` };
}

const decode = (t) => String(t || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
// A gift we already tried and couldn't match waits a week before the next try (it used to be retried every day,
// ~55 wasted searches a day); upgraded photos are re-checked monthly.
const due = (g) => !g.imageHiChecked || (Date.now() - Date.parse(g.imageHiChecked)) / 864e5 > (g.imageHi ? RECHECK_DAYS : 7);
const queue = data.gifts
  .filter((g) => (ONLY ? ONLY.has(g.id) : due(g)) && g.category !== "experience")
  .sort((a, b) => ((b.trend && b.trend.score) || 0) - ((a.trend && a.trend.score) || 0))
  .slice(0, LIMIT);

let calls = 0, upgraded = 0, viaGoogle = 0, misses = 0, firstShape = true;
for (const g of queue) {
  const q = g.search_query || `${g.brand || ""} ${g.name}`.trim();
  const results = await walmart(q); calls++;
  if (!results) continue;
  if (firstShape && results[0]) { console.log("Walmart result keys:", Object.keys(results[0]).join(", "), "| thumbnail:", results[0].thumbnail); firstShape = false; }
  const ref = g.basePrice || g.price;
  const price = (r) => r.primary_offer?.offer_price ?? r.primary_offer?.min_price ?? r.price ?? null;
  const pick = results.slice(0, 10).find((r) => {
    if (!r.thumbnail || !r.title) return false;
    const p = price(r), near = !!(ref && p && p >= ref * 0.7 && p <= ref * 1.5);
    const title = decode(r.title);
    if (NOT_NEW.test(title) || (/\bbundle\b/i.test(title) && !/\bbundle\b/i.test(g.name))) return false;
    const slug = slugOf(r.thumbnail);
    if (!relevant(g, title, near) || !photoFit(g, title, slug) || otherVersion(g, title, slug)) return false;
    return !(ref && p && (p < ref * 0.5 || p > ref * 2));
  });
  const big = pick && bigWalmart(pick.thumbnail);
  if (!DRY) g.imageHiChecked = NOW;
  if (!big) {
    const alt = await googlePhoto(g, q, ref).catch((e) => (console.warn("google photo", g.id, e.message), null));
    if (!alt) {
      misses++;
      console.log(`- ${g.id}: no clear match (Walmart first: "${String(results[0]?.title || "-").slice(0, 60)}")`);
      continue;
    }
    upgraded++; viaGoogle++;
    console.log(`+ ${g.id} [google ${alt.size}]: "${alt.title.slice(0, 80)}" (${alt.credit})`);
    if (DRY) continue;
    if (!g.imageLow && g.image) g.imageLow = g.image;
    Object.assign(g, { image: alt.image, credit: alt.credit, imageTitle: alt.title.slice(0, 140), imageChecked: NOW, imageHi: "google" });
    continue;
  }
  upgraded++;
  console.log(`+ ${g.id}: "${decode(pick.title).slice(0, 80)}" -> ${big}`);
  if (DRY) continue;
  if (!g.imageLow && g.image && !/walmartimages/.test(g.image)) g.imageLow = g.image; // keep the old one for audit/rollback
  Object.assign(g, { image: big, credit: "Walmart", imageTitle: decode(pick.title).slice(0, 140), imageChecked: NOW, imageHi: "walmart" });
}

console.log(`Sharper photos: ${upgraded} upgraded (${viaGoogle} from Google product pages), ${misses} without a clear match, ${calls} SerpApi searches${DRY ? " (dry run, nothing written)" : ""}.`);
if (!DRY) writeFileSync(DATA, JSON.stringify(data, null, 1));
