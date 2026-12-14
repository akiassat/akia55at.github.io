// HotGiftList trend refresher.
// Reads public, automation-friendly feeds (RSS/Atom), scores every gift by how much
// it's being talked about right now, and auto-adds new products that keep showing up.
// No dependencies; Node 18+.
//
//   node scripts/refresh-trends.mjs              # live run
//   node scripts/refresh-trends.mjs --fixtures scripts/fixtures   # offline test
//
// It only uses RSS feeds that publishers offer for syndication. It does not scrape
// retailer pages (Amazon, Target, etc. forbid that in their terms).

import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(root, "data", "gifts.json");
const SOURCES = JSON.parse(readFileSync(join(root, "data", "sources.json"), "utf8"));
const args = process.argv.slice(2);
const fixturesDir = args.includes("--fixtures") ? args[args.indexOf("--fixtures") + 1] : null;
const NOW = Date.now();
const DAY = 864e5;
const UA = "HotGiftListBot/1.0 (+trend digest; respects robots.txt)";

// ---------- feed fetching & parsing ----------
// Honour each site's robots.txt for every feed we read (we only read titles and summaries, never copy them).
const robotsCache = new Map();
async function robotsAllows(url) {
  const u = new URL(url);
  if (!robotsCache.has(u.origin)) {
    let rules = [];
    try {
      const r = await fetch(u.origin + "/robots.txt", { headers: { "User-Agent": UA } });
      if (r.ok) {
        // Rules in the "User-agent: *" group (or one naming us); Disallow/Allow prefixes, longest match wins.
        let applies = false, inGroup = false;
        for (const line of (await r.text()).split(/\r?\n/)) {
          const [k, ...rest] = line.replace(/#.*/, "").split(":"); const key = (k || "").trim().toLowerCase(), val = rest.join(":").trim();
          if (key === "user-agent") { if (!inGroup) applies = false; inGroup = true; if (val === "*" || /hotgiftlist/i.test(val)) applies = true; }
          else if (key === "disallow" || key === "allow") { inGroup = false; if (applies && val) rules.push({ allow: key === "allow", path: val }); }
        }
      }
    } catch { /* no robots.txt reachable: treat as allowed, like browsers and search engines do */ }
    robotsCache.set(u.origin, rules);
  }
  const path = u.pathname + u.search;
  // Google-style matching: "*" is any run of characters, a trailing "$" anchors the end, longest rule wins.
  const matches = (rule) => new RegExp("^" + rule.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")).test(path);
  const hit = robotsCache.get(u.origin).filter((r) => matches(r.path)).sort((a, b) => b.path.length - a.path.length || (b.allow ? 1 : -1))[0];
  return !hit || hit.allow;
}
let lastGdelt = 0;
async function fetchFeed(src) {
  if (fixturesDir) {
    const f = join(fixturesDir, src.id + ".xml");
    return existsSync(f) ? readFileSync(f, "utf8") : "";
  }
  if (!(await robotsAllows(src.url))) throw new Error("robots.txt disallows this feed; skipped");
  // GDELT asks for at most one request every 5 seconds.
  if (/api\.gdeltproject\.org/.test(src.url)) { const wait = lastGdelt + 15000 - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); lastGdelt = Date.now(); }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try {
    let r;
    // GDELT often answers 429 to busy shared IPs (GitHub runners): back off and retry a few times.
    const gdelt = /gdeltproject/.test(src.url);
    for (let i = 0; ; i++) {
      try { r = await fetch(src.url, { headers: { "User-Agent": UA, Accept: "application/rss+xml, application/atom+xml, text/xml, */*" }, signal: gdelt ? undefined : ctl.signal }); }
      catch (e) { if (!gdelt || i >= 1) throw e; r = null; } // GDELT also drops the connection when busy
      if ((r && r.status !== 429) || i >= 1 || !gdelt) break;
      await new Promise((res) => setTimeout(res, 20000 * (i + 1)));
    }
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}

const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/<[^>]+>/g, " ")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

function tag(block, name) {
  const m = block.match(new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i"));
  return m ? m[1] : "";
}

const PUBLISHERS = new Set();
function parseFeed(xml) {
  const items = [];
  const re = /<(item|entry)\b[\s\S]*?<\/\1>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[0];
    let title = decode(tag(b, "title"));
    const publisher = decode(tag(b, "source"));
    // Google News titles end in " - Publisher"; drop it so publishers aren't mistaken for products.
    if (publisher && title.endsWith(" - " + publisher)) title = title.slice(0, -(publisher.length + 3));
    else title = title.replace(/\s+[-–|]\s+[^-–|]{2,40}$/, "");
    if (publisher) PUBLISHERS.add(norm(publisher).trim());
    const body = decode(tag(b, "description") || tag(b, "content:encoded") || tag(b, "content") || tag(b, "summary"));
    const date = Date.parse(decode(tag(b, "pubDate") || tag(b, "updated") || tag(b, "published") || tag(b, "dc:date"))) || NOW;
    if (title) items.push({ title, body, date });
  }
  return items;
}

// ---------- matching ----------
const STOP = new Set("the a an and or of for with to in on by from at is are this that your you his her him kids kid gift gifts set edition new mini pro max plus pack inch piece pieces toy toys 2025 2026 gen generation".split(" "));
const norm = (s) => (" " + s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9+]+/g, " ") + " ");
const words = (s) => norm(s).trim().split(" ").filter((w) => w && !STOP.has(w));

function matcher(g) {
  const brand = norm(g.brand || "").trim();
  const brandFirst = brand.split(" ")[0] || "";
  const nameWords = [...new Set(words(g.name).filter((w) => !brand.includes(w) && w.length > 2))];
  const need = Math.min(2, nameWords.length);
  return (text) => {
    if (!need) return brand.length > 3 && text.includes(" " + brand + " ");
    let n = 0;
    for (const w of nameWords) if (text.includes(" " + w + " ") && ++n >= need) break;
    if (n < need) return false;
    // Two distinctive name words is enough; one name word also needs the brand.
    return need >= 2 || (brandFirst.length > 2 && text.includes(" " + brandFirst + " "));
  };
}

// ---------- discovery of new products ----------
// Candidate = a capitalized phrase (2-5 words) that appears in several different articles.
const BAD = /\b(magazine|lifestyle|insider|design|health|news|times|post|journal|daily|weekly|today|living|housekeeping|vogue|gq|esquire|wired|verge|cnet|forbes|yahoo|msn|cnn|nbc|abc|cbs|fox|usa|canada|york|life|world|guide|guides|editor|editors|select|strategist|wirecutter|black friday|cyber monday|gift guide|best gifts|deals?|sale|amazon|walmart|target|christmas|holiday|people|shop|review|news|story|how|why|what|where|when|top|best|our|we|you|i|editors?|reddit|google|today|week|year|stocking stuffers?|subscribe|newsletter|tiktok shop|daily|price|prices|free shipping|wishlist|wish list|right now|everyone|everything|must-haves?|ideas?|picks|favorites|trends?|trending|splurges?|worth it|worth the|advent calendars|gifts|expert-approved|approved)\b/i;
function candidatesFrom(text) {
  const out = new Set();
  const re = /\b((?:[A-Z][A-Za-z0-9'’+-]*|[0-9]+)(?:\s+(?:[A-Z][A-Za-z0-9'’+-]*|[0-9]+|&|of|the|by)){1,4})/g;
  let m;
  while ((m = re.exec(text))) {
    let p = m[1].replace(/\s+(of|the|by|&)$/i, "").trim();
    const w = p.split(/\s+/);
    if (w.length < 2 || w.length > 5) continue;
    if (BAD.test(p)) continue;
    if (/^\d/.test(p)) continue;
    // Headline fragments ("The 101", "Your List", "The Curator") aren't products.
    if (/^(the|your|our|my|this|these|why|how|all|every|best|top|new|men|women|him|her|kids|gifts?)\b(?!['’])/i.test(p)) continue;
    // Clause words mean a headline fragment ("Men That Truly Stand Out"), not a product name.
    if (/\b(that|who|which|truly|really)\b/i.test(p)) continue;
    if (!/[a-z]{3,}/i.test(p.replace(/^\S+\s*/, ""))) continue;
    out.add(p);
  }
  return out;
}

function slug(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60); }

// ---------- working backwards: which stores carry each item ----------
const RETAILER_RE = [
  ["Amazon", /\bamazon\b/i], ["Walmart", /\bwalmart\b/i], ["Target", /\btarget\b(?!ed|ing| audience)/i],
  ["Best Buy", /\bbest ?buy\b/i], ["Etsy", /\betsy\b/i], ["Ulta", /\bulta\b/i], ["Sephora", /\bsephora\b/i],
  ["Nordstrom", /\bnordstrom\b/i]
];
const TAG_STORES = [
  [/tech|audio|gaming|photography/, ["Best Buy", "Amazon", "Walmart", "Target"]],
  [/beauty|fragrance|grooming/, ["Sephora", "Ulta", "Amazon", "Nordstrom"]],
  [/fashion|sneakers|sleepwear|jewelry/, ["Nordstrom", "Amazon"]],
  [/sentimental|crafts|room-decor/, ["Etsy", "Amazon"]],
  [/kitchen|home|cozy|sleep|wellness|fitness|outdoors|travel|food/, ["Amazon", "Target", "Walmart"]]
];
function storesFor(g) {
  const tags = (g.tags || []).join(" ");
  let base = g.category === "kids" ? ["Amazon", "Walmart", "Target"] : null;
  for (const [re, stores] of TAG_STORES) if (!base && re.test(tags)) base = stores;
  base = base || ["Amazon", "Target", "Walmart"];
  const set = new Map();
  if (g.url) set.set("Brand site", { retailer: "Brand site", url: g.url });
  if (g.retailer && g.retailer !== "Brand site" && g.retailer !== "PB Teen") set.set(g.retailer, { retailer: g.retailer });
  for (const r of Object.keys(g.seenAt || {})) set.set(r, { retailer: r });
  for (const r of base) if (!set.has(r)) set.set(r, { retailer: r });
  const prevOffers = Object.fromEntries((g.offers || []).map((o) => [o.retailer, o]));
  return [...set.values()].map((o) => ({ ...prevOffers[o.retailer], ...o, seen: (g.seenAt || {})[o.retailer] || 0 })).slice(0, 5);
}

// Optional verification through official product APIs (only runs when keys are set as repo secrets).
async function verifyBestBuy(g) {
  const key = process.env.BESTBUY_API_KEY;
  if (!key || fixturesDir) return;
  const terms = words(g.search_query || g.name).slice(0, 5).map((w) => "search=" + encodeURIComponent(w)).join("&");
  try {
    const r = await fetch(`https://api.bestbuy.com/v1/products(${terms})?apiKey=${key}&format=json&show=sku,name,salePrice,url,onlineAvailability&pageSize=1`);
    const j = await r.json();
    const p = j.products && j.products[0];
    // Only a listing that clearly names this product (pageSize=1 returns the best hit, not necessarily a match).
    const want = words(g.name), have = new Set(words(p ? p.name : ""));
    const match = want.length && want.filter((w) => have.has(w)).length / want.length >= 0.6;
    if (p && p.onlineAvailability && match) {
      const o = g.offers.find((x) => x.retailer === "Best Buy") || (g.offers.push({ retailer: "Best Buy" }), g.offers[g.offers.length - 1]);
      Object.assign(o, { url: p.url, price: p.salePrice, verified: true, checked: new Date().toISOString() });
      if (g.price == null) g.price = p.salePrice;
    }
  } catch (e) { console.warn("Best Buy lookup failed for", g.id, e.message); }
  await new Promise((r) => setTimeout(r, 250)); // stay under rate limit
}

// ---------- main ----------
const data = JSON.parse(readFileSync(DATA, "utf8"));
const gifts = data.gifts;
const prev = Object.fromEntries(gifts.map((g) => [g.id, g.trend || {}]));

let ok = 0;
const docs = []; // {text, raw, date, category, sourceId}
// Last good read of each feed. GDELT answers HTTP 429 to GitHub's shared runner IPs most mornings (4 of its 5 feeds
// failed on Dec 10-13), and a missing feed used to drop its mentions from that day's scores, so rankings wobbled
// with the rate limit. A failed feed now reuses its last good items for up to FEED_CACHE_DAYS.
const FEED_CACHE = join(root, "data", "feed-cache.json"), FEED_CACHE_DAYS = 5;
const feedCache = (() => { try { return JSON.parse(readFileSync(FEED_CACHE, "utf8")); } catch { return {}; } })();
for (const src of SOURCES.feeds) {
  // Feeds marked enabled:false wait on the publisher's permission (e.g. Pinterest only admits allowlisted bots).
  if (src.enabled === false) continue;
  try {
    let items;
    try {
      items = parseFeed(await fetchFeed(src));
      if (!fixturesDir && items.length) feedCache[src.id] = { fetched: new Date(NOW).toISOString(), items: items.slice(0, 150).map((i) => ({ title: i.title, body: i.body.slice(0, 600), date: i.date })) };
    } catch (e) {
      const c = feedCache[src.id];
      if (fixturesDir || !c || NOW - Date.parse(c.fetched) > FEED_CACHE_DAYS * DAY) throw e;
      console.warn(`~ ${src.id}: ${e.message}; using its last good read from ${c.fetched.slice(0, 10)}`);
      items = c.items;
    }
    items = items.filter((i) => NOW - i.date < SOURCES.windowDays * DAY);
    if (items.length) ok++;
    for (const it of items) {
      const raw = it.title + ". " + it.body;
      docs.push({ raw, text: norm(raw), date: it.date, category: src.category || null, sourceId: src.id, weight: src.weight ?? 1, discover: src.discover !== false, pinterest: /pinterest\.com/.test(src.url) });
    }
    console.log(`✓ ${src.id}: ${items.length} items`);
  } catch (e) {
    console.warn(`✗ ${src.id}: ${e.message}`);
  }
}

if (!fixturesDir) {
  for (const id of Object.keys(feedCache)) if (NOW - Date.parse(feedCache[id].fetched) > FEED_CACHE_DAYS * DAY) delete feedCache[id];
  writeFileSync(FEED_CACHE, JSON.stringify(feedCache) + "\n");
}

if (!docs.length) {
  console.warn("No feed items fetched; leaving data unchanged.");
  process.exit(0);
}

// Score existing gifts: recency-weighted mentions, blended with yesterday's score.
const decay = (d) => Math.exp(-(NOW - d) / (SOURCES.halfLifeDays * DAY / Math.LN2));
for (const g of gifts) {
  const m = matcher(g);
  let fresh = 0, hits = 0, pins = 0;
  const srcs = new Set();
  const seenAt = {};
  for (const d of docs) if (m(d.text)) {
    fresh += decay(d.date) * d.weight; hits++; srcs.add(d.sourceId); if (d.pinterest) pins++;
    for (const [name, re] of RETAILER_RE) if (re.test(d.raw)) seenAt[name] = (seenAt[name] || 0) + 1;
  }
  g.seenAt = seenAt;
  const p = prev[g.id];
  const base = g.source === "seed" ? 1 : 0; // curated picks keep a floor
  // Only the feed part is blended with yesterday's. Blending the whole score used to carry yesterday's search,
  // Wikipedia and YouTube bonuses forward on top of today's (each bonus counted ~1.5x, more on days with extra runs).
  const feed = +(0.65 * (fresh * 10 + srcs.size * 2) + 0.35 * (p.feed ?? 0)).toFixed(2);
  const score = +(feed + base).toFixed(2);
  // Keep what later steps own (their readings, the day an item arrived); they re-add their bonuses each run.
  const keep = {};
  for (const k of ["search", "youtube", "gsc", "added", "since", "history"]) if (p[k] !== undefined) keep[k] = p[k];
  g.trend = { score, feed, mentions: hits, sources: srcs.size, pins, lastSeen: hits ? new Date(NOW).toISOString() : p.lastSeen || null, ...keep };
}

// Discover new products that many sources mention but we don't list yet.
const known = gifts.map((g) => norm(g.brand + " " + g.name));
const cand = new Map();
for (const d of docs) {
  // Pinterest boards mix gifts with recipes and decor, so they score known gifts but never add new ones.
  if (!d.discover) continue;
  for (const p of candidatesFrom(d.raw)) {
    const k = norm(p);
    if (known.some((kn) => kn.includes(k) || k.includes(kn.trim()))) continue;
    if (PUBLISHERS.has(k.trim()) || [...PUBLISHERS].some((pb) => pb && (k.includes(" " + pb + " ") || pb.includes(k.trim())))) continue;
    const c = cand.get(k) || { phrase: p, sources: new Set(), docs: 0, cats: {}, score: 0, seenAt: {} };
    for (const [name, re] of RETAILER_RE) if (re.test(d.raw)) c.seenAt[name] = (c.seenAt[name] || 0) + 1;
    c.sources.add(d.sourceId); c.docs++; c.score += decay(d.date);
    if (d.category) c.cats[d.category] = (c.cats[d.category] || 0) + 1;
    cand.set(k, c);
  }
}
const candidates = [...cand.values()]
  .filter((c) => c.sources.size >= SOURCES.discover.minSources && c.docs >= SOURCES.discover.minMentions)
  .map((c) => ({ phrase: c.phrase, sources: c.sources.size, mentions: c.docs, score: +c.score.toFixed(2), category: Object.entries(c.cats).sort((a, b) => b[1] - a[1])[0]?.[0] || null, seenAt: c.seenAt }))
  .sort((a, b) => b.score - a.score)
  .slice(0, 60);

// Auto-add the strongest candidates (per category cap), expire stale auto-added ones.
const perCat = { kids: 0, her: 0, him: 0 };
gifts.forEach((g) => { if (g.source === "auto") perCat[g.category]++; });
for (const c of candidates) {
  if (!c.category || !perCat.hasOwnProperty(c.category)) continue;
  if (perCat[c.category] >= SOURCES.discover.maxAutoPerCategory) continue;
  if (c.sources < SOURCES.discover.autoAddMinSources) continue;
  const id = "auto-" + slug(c.phrase);
  if (gifts.some((g) => g.id === id)) continue;
  gifts.push({
    id, category: c.category, name: c.phrase, brand: "", price: null, ages: null, tags: ["trending"],
    blurb: `Popping up across ${c.sources} gift guides and trend feeds this week.`,
    retailer: Object.keys(c.seenAt).sort((a, b) => c.seenAt[b] - c.seenAt[a])[0] || "Amazon", seenAt: c.seenAt, search_query: c.phrase, source: "auto",
    trend: { score: +(c.score * 10 + c.sources * 2).toFixed(2), mentions: c.mentions, sources: c.sources, isNew: true, added: new Date(NOW).toISOString(), lastSeen: new Date(NOW).toISOString() }
  });
  perCat[c.category]++;
}
data.gifts = gifts.filter((g) => !(g.source === "auto" && (BAD.test(g.name) || /^(the|your|our|my|this|these|why|how|all|every|best|top|new)\b/i.test(g.name) || PUBLISHERS.has(norm(g.name).trim())))).filter((g) => g.source !== "auto" || (g.trend.lastSeen && NOW - Date.parse(g.trend.lastSeen) < SOURCES.discover.expireDays * DAY));
for (const g of data.gifts) if (g.source === "auto" && g.trend.added && NOW - Date.parse(g.trend.added) > 7 * DAY) g.trend.isNew = false;

// Attach the stores that carry each item, then verify through APIs where we can.
for (const g of data.gifts) g.offers = storesFor(g);
for (const g of data.gifts) if ((g.offers || []).some((o) => o.retailer === "Best Buy") || g.price == null) await verifyBestBuy(g);
for (const g of data.gifts) delete g.seenAt;

// Rank within each category for badges.
for (const cat of ["kids", "her", "him"]) {
  data.gifts.filter((g) => g.category === cat).sort((a, b) => b.trend.score - a.trend.score)
    .forEach((g, i) => { g.trend.rank = i + 1; });
}

data.updated = new Date(NOW).toISOString();
data.sources = ok;
data.feeds = SOURCES.feeds.filter((f) => f.enabled !== false).length;
writeFileSync(DATA, JSON.stringify(data, null, 1));
writeFileSync(join(root, "data", "candidates.json"), JSON.stringify({ updated: data.updated, candidates }, null, 1));
console.log(`Scored ${data.gifts.length} gifts from ${docs.length} items across ${ok} sources; ${candidates.length} candidates.`);
