// HotGiftList shopping-data step (runs after refresh-trends.mjs).
// Uses SerpApi's Google Shopping engine to:
//   1. DISCOVER hot products straight from shopping results for gift queries (real names, prices, photos)
//   2. ENRICH existing gifts with current price, product photo and the stores that carry them
// Does nothing unless the SERPAPI_KEY secret is set. Budget-aware: spends the plan's remaining searches evenly over
// the rest of the month (SerpApi account API, free), keeping a reserve for search-interest and manual runs.
//
//   SERPAPI_KEY=... node scripts/shopping-data.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { beautyTags, beautyBrand } from "./beauty-brands.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serpapiStatus, serpapiBudget, saveBudget } from "./serpapi-status.mjs";

const KEY = process.env.SERPAPI_KEY;
const STATUS = await serpapiStatus(KEY);
// No SerpApi (no key, plan ended, month used up): leave gifts.json exactly as it is. Nothing expires, so the
// category pages keep their gifts; price-history.mjs then stops treating the old prices as fresh.
if (!STATUS.ok) { console.log(`SerpApi unavailable (${STATUS.reason}); skipping shopping data, keeping current gifts.`); process.exit(0); }

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(root, "data", "gifts.json");
const CFG = JSON.parse(readFileSync(join(root, "data", "shopping.json"), "utf8"));
const data = JSON.parse(readFileSync(DATA, "utf8"));
const NOW = new Date().toISOString();
let calls = 0, okCalls = 0, failStreak = 0;

// Today's budget: the searches left, spread over the days until the plan ends or resets, minus what search-interest
// and the photo step need (serpapiBudget in serpapi-status.mjs). The account endpoint doesn't count as a search.
// Falls back to maxCallsPerRun if it can't be read.
let BUDGET = null;
{
  const a = STATUS.account || {};
  const left = a.plan_searches_left ?? a.total_searches_left ?? STATUS.left;
  if (Number.isFinite(left)) {
    BUDGET = serpapiBudget(left, CFG, new Date(), a.searches_per_month);
    CFG.maxCallsPerRun = BUDGET.shopping;
    saveBudget(BUDGET);
    console.log(`SerpApi: ${left} searches left (${a.this_month_usage ?? "?"} used this month), ${BUDGET.daysLeft} day(s) to spread them over -> ${BUDGET.daily} today: ${BUDGET.shopping} shopping (${BUDGET.discovery} discovery), ${BUDGET.trends} search interest, ${BUDGET.photos} photos${BUDGET.lean ? " (lean: price checks only)" : ""}.`);
  } else console.warn("SerpApi account check gave no searches-left number; using maxCallsPerRun", CFG.maxCallsPerRun);
}

// Stores we know how to link to (and monetize). Shopping "source" names are mapped onto these.
const STORE_MAP = [
  [/amazon/i, "Amazon"], [/walmart/i, "Walmart"], [/target/i, "Target"], [/best ?buy/i, "Best Buy"],
  [/etsy/i, "Etsy"], [/ulta/i, "Ulta"], [/sephora/i, "Sephora"], [/nordstrom/i, "Nordstrom"]
];
const storeOf = (src) => { for (const [re, n] of STORE_MAP) if (re.test(src || "")) return n; return null; };
const squash = (t) => String(t || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
const brandSite = (g, src) => { const b = squash(g.brand), s = squash(src); return b.length >= 3 && s.length >= 3 && (s === b || s.startsWith(b) || (s.length >= 6 && b.startsWith(s))); };

async function shopping(q) {
  // Five failures in a row means SerpApi is down for us today (key revoked mid-run, quota hit): stop searching.
  if (calls >= CFG.maxCallsPerRun || failStreak >= 5) return [];
  calls++;
  const u = new URL("https://serpapi.com/search.json");
  u.search = new URLSearchParams({ engine: "google_shopping", q, gl: CFG.country || "us", hl: "en", api_key: KEY }).toString();
  try {
    const r = await fetch(u);
    if (!r.ok) { failStreak++; console.warn("SerpApi", r.status, q); return []; }
    const j = await r.json();
    if (j.error && !/hasn't returned any results/i.test(j.error)) { failStreak++; console.warn("SerpApi", j.error, q); return []; }
    failStreak = 0; okCalls++;
    return j.shopping_results || [];
  } catch (e) { failStreak++; console.warn("SerpApi fetch failed", e.message, q); return []; }
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
// Listing title -> product name: cut at a comma, pipe, bracket or a spaced dash ("Name - Size"), never at a
// hyphen inside a word ("F-402", "5-Piece"), and drop store prefixes like "Package - " or "Bundle - ".
const clean = (t) => t.replace(/^\s*(package|bundle|new|sale)\s*[-–:]\s*/i, "").replace(/\s*(,|\||\(|\s[-–]\s).*$/, "").replace(/\s+/g, " ").trim().slice(0, 70);
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

// Only trust results whose title clearly names this product (skips cases, bands, accessories, bundles).
const STOP = new Set(["the", "and", "for", "with", "set", "pack", "new", "edition", "women's", "men's", "kids"]);
const tokens = (t) => (t || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
const ACCESSORY = /\b(case|cover|band|strap|screen protector|charger|cable|replacement|skin|stand|holder|refill|accessor(y|ies)|compatible|for apple|for kindle)\b/i;
function relevant(g, r) {
  const want = [...new Set(tokens(`${g.brand || ""} ${g.name}`))], have = new Set(tokens(r.title));
  if (!want.length) return true;
  // Also accept a match on the search phrase (curated names can be more descriptive than store titles),
  // and a looser match when the brand itself is in the title.
  const q = [...new Set(tokens(g.search_query || ""))];
  const share = (ws) => (ws.length ? ws.filter((w) => have.has(w)).length / ws.length : 0);
  const brandHit = !!g.brand && tokens(g.brand).every((w) => have.has(w));
  const nums = (`${g.name}`.match(/\b\d+\b/g) || []), haveNums = new Set((r.title || "").match(/\b\d+\b/g) || []);
  if (nums.some((n) => !haveNums.has(n))) return false; // "Series 12" must not match "Series 10"
  const hit = Math.max(share(want), share(q));
  return (hit >= 0.6 || (brandHit && hit >= 0.5)) && !(ACCESSORY.test(r.title || "") && !ACCESSORY.test(g.name));
}

// Keep the store, but forget a price and link that are far off the product's usual price (falls back to a store search).
function dropOddOffers(g) {
  const ref = g.basePrice || g.price;
  for (const o of g.offers || []) if (ref && o.price && (o.price < ref * 0.5 || o.price > ref * 2)) { delete o.price; delete o.url; delete o.verified; }
}

function applyResults(g, results) {
  const offers = new Map((g.offers || []).map((o) => [o.retailer, o]));
  const prices = [], storePrices = []; // storePrices: big retailers only, not resellers marking up sold-out toys
  const total = results.length;
  if (g.source !== "shopping") results = results.filter((r) => relevant(g, r));
  if (!results.length) console.log(`No matching listing for ${g.id} (${total} results; first: ${(arguments[1] || [])[0]?.title || "-"})`);
  for (const r of results.slice(0, 12)) {
    // The brand's own web store counts too ("Gentleman Jon" selling the Gentleman Jon kit): a real store price,
    // shown as "Brand site", so a gift sold mainly by its maker can still get a checked price.
    const store = storeOf(r.source) || (brandSite(g, r.source) ? "Brand site" : null);
    if (r.extracted_price) prices.push(r.extracted_price);
    if (!store) continue;
    // A store listing at a wildly different price is usually an accessory, a refill or a bundle: don't link it.
    const ref = g.basePrice || g.price;
    if (ref && r.extracted_price && (r.extracted_price < ref * 0.5 || r.extracted_price > ref * 2)) continue;
    if (r.extracted_price) storePrices.push(r.extracted_price);
    const o = offers.get(store) || { retailer: store, seen: 0 };
    // The store's own pre-sale price ("was $X"), when it shows one: the only basis we use for a % off claim
    // until we have two weeks of our own price history.
    if (r.extracted_old_price && r.extracted_price && r.extracted_old_price > r.extracted_price) o.was = r.extracted_old_price; else delete o.was;
    Object.assign(o, { price: r.extracted_price || o.price, url: r.product_link && /^https?:/.test(r.product_link) && !/google\./.test(r.product_link) ? r.product_link : o.url, verified: true, checked: NOW });
    offers.set(store, o);
  }
  g.offers = [...offers.values()].slice(0, 6);
  dropOddOffers(g);
  // Headline price: the median of today's big-store prices. With no big store in today's results, stay with the store
  // prices we checked before instead of the median of every listing: when a toy sells out, the listings left are
  // resellers asking far more (2026-12-07: FurReal tiger went to ~$124 while Walmart had it at $59.99).
  // Only a gift no big store has ever priced falls back to all listings.
  const onFile = (g.offers || []).filter((o) => o.verified && o.price != null).map((o) => o.price);
  const p = median(storePrices.length ? storePrices : onFile.length ? onFile : prices.slice(0, 8));
  if (g.basePrice == null && g.price != null) g.basePrice = g.price;
  // Guard: ignore a shopping price that is wildly off the usual price (usually an accessory, a bundle or a pricier model).
  if (p && (g.basePrice == null || (p >= g.basePrice * 0.5 && p <= g.basePrice * 2))) g.price = Math.round(p);
  // Photo only from a listing that matches this product (a "Summer Fridays" search can return a Buxom lipstick first).
  // Stricter for photos: at least half the product-name words (brand aside) must be in the listing title, so a
  // brand match alone (e.g. a Lake Pajamas t-shirt for a Lake pajama set) can't supply the picture.
  const brandW = new Set(tokens(g.brand || ""));
  const nameW = [...new Set(tokens(g.name))].filter((w) => !brandW.has(w));
  const photoFit = (r) => { const have = new Set(tokens(r.title)); return !nameW.length || nameW.filter((w) => have.has(w)).length / nameW.length >= 0.5; };
  const fits = results.filter((r) => r.thumbnail && relevant(g, r) && photoFit(r));
  // Never take the photo from a resale marketplace listing (Etsy/eBay knock-offs, printables, used lots) unless the
  // gift itself is sold there. Every photo records the listing title it came from, so it can be audited.
  const resale = (src) => /^(Etsy|eBay|Mercari|TikTok Shop|Temu|AliExpress|Poshmark|Depop|Whatnot)\b/i.test(src || "") && !/Etsy|eBay/i.test(g.retailer || "");
  const okFits = fits.filter((r) => !resale(r.source));
  const pic = okFits.find((r) => storeOf(r.source)) || okFits[0];
  // A sharper store photo from hires-photos.mjs (imageHi) wins over the small Google Shopping thumbnail.
  if (pic && CFG.useProductPhotos && !g.imageHi) { g.image = pic.thumbnail; g.credit = pic.source || ""; g.imageTitle = String(pic.title || "").slice(0, 140); g.imageChecked = NOW; }
  else if (!g.imageChecked) {
    // Keep the older photo (it passed the looser match) but log why no listing passed the strict one, so it can be checked.
    console.log(`No strict photo match for ${g.id}: ${results.slice(0, 3).map((r) => `"${String(r.title || "").slice(0, 60)}" (${r.source || "?"}${r.thumbnail ? "" : ", no thumb"})`).join("; ")}`);
  }
  g.shoppingChecked = NOW;
}

// Near-duplicate check: "Oura Smart Ring 4" and "Oura Ring 4" are the same product.
const FILLER = new Set(["smart", "the", "with", "and", "for", "new", "edition", "set", "gift", "kit", "a", "of", "in"]);
const toks = (s) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !FILLER.has(w)));
const sameProduct = (a, b) => {
  const A = toks(a), B = toks(b);
  if (!A.size || !B.size) return false;
  const inter = [...A].filter((w) => B.has(w)).length;
  const nums = (S) => [...S].filter((w) => /\d/.test(w)).sort().join(",");
  return nums(A) === nums(B) && inter / Math.min(A.size, B.size) >= 0.8;
};
// Brand from the product name: a known brand (multi-word ones included), else the first word.
const BRANDS = ["Melissa & Doug", "Summer Fridays", "Smush Mart", "Harry & David", "Tea Forté", "Gentleman Jon", "Sol de Janeiro", "Fat Brain", "Le Creuset", "Christian Dior", "Mega Bloks", "Fisher-Price", "Hot Wheels", "Jellycat", "Lakeshore", "LANEIGE", "Logitech", "Samsung", "Apple", "Oura", "Coach", "UGG", "JBL", "Hume", "Bitzee", "Tapple", "Essentials"]
  .concat(data.gifts.map((g) => g.brand).filter(Boolean));
const GENERIC_WORD = /^(an?|tea|chocolate|coffee|mens?|womens?|ladies|kids|boys|girls|baby|funny|garden|gourmet|summer|winter|unique|personalized|custom|cute|mini|best|large|small|premium|luxury|classic|new|gift|set|the)$/i;
const brandOf = (name) => {
  const low = name.toLowerCase();
  const hit = BRANDS.filter((b) => new RegExp(`(^|\\s)${b.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`).test(low)).sort((a, b) => b.length - a.length)[0];
  if (hit) return hit === "Christian Dior" ? "Dior" : hit;
  if (/^melissa (and )?doug\b/i.test(name)) return "Melissa & Doug";
  // Fall back to the first word only when it looks like a brand, never "Men's", "Funny" or "Garden".
  const w = name.split(" ")[0];
  return /^[A-Z][A-Za-z0-9-]{2,}$/.test(w) && !GENERIC_WORD.test(w) ? w : "";
};

// 1) Discovery: top shopping results for "hot gift" queries, scored by reviews x rating.
const perCat = { kids: 0, her: 0, him: 0 };
data.gifts.forEach((g) => { if (g.source === "shopping") perCat[g.category]++; });
const known = data.gifts.map((g) => (g.brand + " " + g.name).toLowerCase());
// Novel queries ("unique gifts", "cool gadgets") favor the best-rated finds with fewer reviews, so they surface
// things people haven't seen everywhere yet; they get their own small allowance on top of the per-category cap.
// Adult clothing that shows up in kids searches ("Essentials hoodie") is not a kids gift.
const ADULT_WEAR = /\b(hoodie|sweatshirt|sweatpants|joggers|leggings|t-shirt|jacket)\b/i, KID_WORD = /\b(kids?|toddlers?|youth|boys?|girls?|baby|infant|children)\b/i;
// "Unique gift" searches also return shoes, wine, plain watches and nameless gag items; none of those are novel finds.
const NOT_NOVEL = /\b(shoes?|sneakers?|boots?|running|slippers?|wine|cabernet|whiske?y|vodka|bourbon|champagne|basket|tower|gift box|sampler|chocolates?|candy|wallets?|watch(es)?|gag gift|gift for (someone|him|her|men|women))\b/i;
// Listing titles that are ad copy, not product names ("An Anson gift Box is a great gift idea!").
// Parts and refills ("Guitar Picks Refill Bag", "Dive Strap") are accessories, not gifts.
const PARTS = /\b(refills?|replacement|picks?|straps?|bands?|case|cover|cable|charger|adapter|parts?)\b/i;
const AD_COPY = /!|\bgreat gift\b|\bgift ideas?\b|\bperfect gift\b|\bgifts? for\b|\bbirthday gifts\b|\bwho has everything\b|^(funny|personali[sz]ed|custom)\b.*\bgifts?\b/i;
const BIG = /\b(airpods|apple watch|ipad|iphone|kindle|playstation|xbox|nintendo switch|stanley|yeti|lego|barbie|hot wheels)\b/i;
const perNovel = { kids: 0, her: 0, him: 0 };
data.gifts.forEach((g) => { if (g.source === "shopping" && (g.tags || []).includes("unique")) perNovel[g.category]++; });
// Budget lane: cheap gifts (stocking stuffers, Secret Santa limits) get their own allowance, because the main lane
// fills up with pricier hits and the site had almost nothing for adults under $20.
const perBudget = { kids: 0, her: 0, him: 0 };
data.gifts.forEach((g) => { if (g.source === "shopping" && (g.tags || []).includes("budget")) perBudget[g.category]++; });
// Seasonal lanes (e.g. Valentine's): queries with `lane` get their own per-category allowance and extra tags,
// so occasion pages have real inventory weeks before the occasion.
const perLane = {};
data.gifts.forEach((g) => { if (g.source === "shopping" && g.lane) { const k = g.lane + ":" + g.category; perLane[k] = (perLane[k] || 0) + 1; } });
// Discovery gets a few searches a day (BUDGET.discovery; none on a lean budget) so price checks get the rest. Under-filled lanes
// (fewer than half their cap) go first; the rest rotate daily so queries late in the list still run.
const discCap = BUDGET ? BUDGET.discovery : Math.ceil(CFG.maxCallsPerRun * 0.6);
const dayN = Math.floor(Date.now() / 864e5);
const underFilled = (x) => x.lane && (perLane[x.lane + ":" + x.category] || 0) < ((CFG.laneCaps || {})[x.lane] || 6) / 2;
const rest = CFG.discoveryQueries.filter((x) => !underFilled(x));
const off = rest.length ? (dayN * discCap) % rest.length : 0;
const discovery = [...CFG.discoveryQueries.filter(underFilled), ...rest.slice(off), ...rest.slice(0, off)].slice(0, discCap);
console.log(`Discovery: ${discovery.length} of ${CFG.discoveryQueries.length} queries today (${CFG.discoveryQueries.filter(underFilled).length} for under-filled lanes).`);
for (const { q, category, novel, budget, lane, tags: laneTags } of discovery) {
  const res = await shopping(q);
  const minRev = novel ? (CFG.novelMinReviews || 80) : CFG.minReviews;
  // Occasion lanes skip Etsy: its listings there are mostly personalised one-offs with generic names ("Personalised Grandad Gift").
  const ranked = res.filter((r) => r.title && r.extracted_price && !(lane && /^Etsy\b/i.test(r.source || "")) && (r.reviews || 0) >= minRev && (r.rating || 0) >= CFG.minRating && !AD_COPY.test(r.title) && !PARTS.test(r.title) && !(novel && (BIG.test(r.title) || NOT_NOVEL.test(r.title))) && !(category === "kids" && ADULT_WEAR.test(r.title) && !KID_WORD.test(r.title)) && !(lane === "kbeauty" && !beautyTags(r.title).length))
    .sort(novel ? (a, b) => (b.rating - a.rating) || (a.reviews - b.reviews) : (a, b) => (b.reviews * b.rating) - (a.reviews * a.rating)).slice(0, 3);
  for (const r of ranked) {
    const name = clean(r.title).replace(/^(.{4,30}?)\s+(?:Beauty\s+)?\1\s+/i, "$1 "), low = name.toLowerCase();
    // A one-word or cut-off name ("Package", "Zebra F") is not a product name anyone would search for.
    if (name.split(" ").length < 2 || /\s[A-Za-z]$/.test(name)) continue;
    // Beauty lane: only brands on the K-beauty / clean-beauty lists, tagged by brand rather than by query.
    const bt = lane === "kbeauty" ? beautyTags(r.title) : null;
    if (bt && !bt.length) continue;
    if (lane ? (perLane[lane + ":" + category] || 0) >= ((CFG.laneCaps || {})[lane] || 6)
      : budget ? perBudget[category] >= (CFG.budgetExtraPerCategory || 6) || r.extracted_price > (CFG.budgetMaxPrice || 25)
      : novel ? perNovel[category] >= (CFG.novelExtraPerCategory || 4) : perCat[category] >= CFG.maxNewPerCategory) continue;
    if (known.some((k) => k.includes(low) || low.includes(k.trim()) || sameProduct(k, low))) {
      // Still near the top of a gift search: it's still trending, so it shouldn't expire. (Before, lastSeen was only
      // set on the day an item was found, so every discovered gift expired expireDays later even while trending.)
      const twin = data.gifts.find((x) => {
        if (x.source !== "shopping" || !x.trend) return false;
        const k = `${x.brand || ""} ${x.name}`.toLowerCase(), n = x.name.toLowerCase();
        return k.includes(low) || low.includes(n) || sameProduct(k, low);
      });
      if (twin && twin.trend) twin.trend.lastSeen = NOW;
      continue;
    }
    if (category === "him" && /\b(women'?s?|ladies|womens|mom|girls?)\b/i.test(name)) continue;
    if (category === "her" && /\b(men'?s|mens|boys?|dad)\b/i.test(name)) continue;
    // The listing title too: name cleanup can drop the "Men's" or "Big Kids" that says who it's for
    // (2026-12-05: Harry's Men's shave gel listed under women, Columbia Men's shoes under kids).
    const who = String(r.title || "");
    if (category === "her" && /\b(men'?s|mens)\b/i.test(who) && !/\bwomen'?s\b/i.test(who)) continue;
    if (category === "kids" && /\b(men'?s|mens|women'?s|womens)\b/i.test(who)) continue;
    if (category !== "kids" && /\b(big kids|little kids|toddlers?)\b|\bkids'/i.test(who)) continue;
    const g = {
      id: "shop-" + slug(name), category, name, brand: (bt && beautyBrand(name)) || brandOf(name), price: Math.round(r.extracted_price), basePrice: Math.round(r.extracted_price), ages: null,
      tags: bt ? ["trending", ...new Set([...(laneTags || []).filter((t) => t !== "kbeauty" && t !== "clean-beauty"), ...bt])] : lane ? ["trending", ...(laneTags || [])] : novel ? ["trending", "unique"] : budget ? ["trending", "budget", "stocking-stuffer"] : ["trending"],
      ...(lane ? { lane } : {}),
      blurb: bt ? (bt.includes("kbeauty") ? `A Korean skincare favorite that shoppers rate ${r.rating}★ across ${Number(r.reviews).toLocaleString("en-US")} reviews.` : `From a popular clean-beauty brand, rated ${r.rating}★ across ${Number(r.reviews).toLocaleString("en-US")} reviews.`) : novel ? `A less-expected find that shoppers rate ${r.rating}★ across ${Number(r.reviews).toLocaleString("en-US")} reviews.` : `A top-rated pick right now: ${r.rating}★ from ${Number(r.reviews).toLocaleString("en-US")} reviews.`,
      rating: { stars: r.rating, reviews: Number(r.reviews) },
      retailer: storeOf(r.source) || "Amazon", search_query: name, source: "shopping",
      trend: { score: 4 + Math.log10(r.reviews + 1), mentions: 0, sources: 1, isNew: true, added: NOW, since: NOW, lastSeen: NOW, history: [] }
    };
    applyResults(g, [r]);
    if (data.gifts.some((x) => x.id === g.id)) continue;
    data.gifts.push(g); known.push(low); if (lane) perLane[lane + ":" + category] = (perLane[lane + ":" + category] || 0) + 1; else if (budget) perBudget[category]++; else if (novel) perNovel[category]++; else perCat[category]++;
    console.log("+ discovered", category, name);
  }
}

// 2) Enrichment: refresh the gifts checked longest ago (or never), within budget.
// Every gift, oldest check first, so prices (and price-drop alerts) stay as fresh as the budget allows.
// Gifts whose photo was never checked against its listing title go first, then the oldest check.
// Ahead of both, at most once every 2 days each:
//  - a headline price that every store price we checked disagrees with (more than 25% off all of them);
//  - gifts Google already shows in search (Search Console impressions) that still lack a store price we checked.
//    Without that price their page stays noindex (build-pages qualifies()).
// On a lean budget (the free plan) the gifts people can see go first: ones Google shows, then each category's top 24.
const recent = (g) => g.shoppingChecked && Date.now() - Date.parse(g.shoppingChecked) < 2 * 864e5;
const disagrees = (g) => { const ps = (g.offers || []).filter((o) => o.verified && o.price != null).map((o) => o.price);
  return g.price != null && ps.length > 0 && ps.every((x) => x < g.price * 0.75 || x > g.price * 1.33) && !recent(g); };
const unpriced = (g) => (g.trend?.gsc?.impressions || 0) > 0 && !(g.offers || []).some((o) => o.verified && o.price != null) && !recent(g);
const seen = (g) => !BUDGET?.lean || (g.trend?.gsc?.impressions || 0) > 0 || (g.trend?.rank || 99) <= 24;
const queue = data.gifts.slice().sort((a, b) => (disagrees(a) ? 0 : 1) - (disagrees(b) ? 0 : 1) || (unpriced(a) ? 0 : 1) - (unpriced(b) ? 0 : 1)
  || (seen(a) ? 0 : 1) - (seen(b) ? 0 : 1) || (a.imageChecked ? 1 : 0) - (b.imageChecked ? 1 : 0) || (a.shoppingChecked || "").localeCompare(b.shoppingChecked || ""));
console.log(`Price checks first: ${data.gifts.filter(disagrees).length} headline price(s) no store agrees with, ${data.gifts.filter(unpriced).length} gift(s) Google shows without a store price.`);
for (const g of queue) {
  if (calls >= CFG.maxCallsPerRun) break;
  const res = await shopping(g.search_query || g.brand + " " + g.name);
  if (res.length) applyResults(g, res);
}

// Backfill brands on discovered items found before brand detection existed.
data.gifts.forEach((g) => { if (g.source === "shopping" && !g.brand) g.brand = brandOf(g.name); dropOddOffers(g); });
// Merge near-duplicates (keep the editorial entry, or the one with more trend history).
for (const g of [...data.gifts]) {
  if (g.source !== "shopping") continue;
  const twin = data.gifts.find((x) => x !== g && sameProduct(`${x.brand} ${x.name}`, `${g.brand} ${g.name}`));
  if (twin && (twin.source !== "shopping" || (twin.trend?.mentions || 0) >= (g.trend?.mentions || 0))) data.gifts = data.gifts.filter((x) => x !== g);
}

// Expire discovered items that have dropped out for a while.
// Seasonal-lane items stay until their occasion has passed (CFG.laneUntil), so occasion pages don't empty out.
const laneLive = (g) => g.lane && (CFG.laneUntil || {})[g.lane] && Date.now() < Date.parse((CFG.laneUntil || {})[g.lane]);
// Only when today's searches actually worked: a day of failed searches must not empty the pages.
// And only on days discovery ran: on a lean budget nothing re-finds the trending gifts, so none may expire.
if (okCalls === 0) console.warn("No SerpApi search succeeded today; not expiring any gifts.");
else if (!discovery.length) console.log("No discovery searches today (lean SerpApi budget); not expiring any gifts.");
else data.gifts = data.gifts.filter((g) => g.source !== "shopping" || laneLive(g) || (Date.now() - Date.parse(g.trend.lastSeen || g.trend.added)) < CFG.expireDays * 864e5);
writeFileSync(DATA, JSON.stringify(data, null, 1));
console.log(`Shopping data: ${calls} searches used (${okCalls} succeeded).`);
