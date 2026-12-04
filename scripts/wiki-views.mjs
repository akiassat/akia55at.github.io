// HotGiftList Wikipedia step (free, no key, official Wikimedia APIs). Daily English-Wikipedia page views for each
// gift's product or brand article: a clean public-interest signal with years of history, so the ranking model
// can learn seasonality ("Stanley" every December). Matches are cached in data/wiki-map.json; a match is kept
// only when the article title clearly is the product or brand. Views live in data/wiki-history.json.
//
//   node scripts/wiki-views.mjs [--limit=60]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tokens } from "./match.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(root, "data", "gifts.json"), MAP = join(root, "data", "wiki-map.json"), HIST = join(root, "data", "wiki-history.json");
const data = JSON.parse(readFileSync(DATA, "utf8"));
const map = existsSync(MAP) ? JSON.parse(readFileSync(MAP, "utf8")) : { _note: "Gift or brand -> English Wikipedia article (null = no clear article). Edit freely.", items: {} };
const hist = existsSync(HIST) ? JSON.parse(readFileSync(HIST, "utf8")) : { views: {} };
const LIMIT = Number((process.argv.find((a) => a.startsWith("--limit=")) || "").split("=")[1]) || 60;
// Wikimedia asks API clients for a descriptive User-Agent with a way to reach the operator.
const UA = "HotGiftListBot/1.0 (https://hotgiftlist.com/contact.html; daily gift-trend digest)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r2 = (x) => Math.round(x * 100) / 100;
const day = (d) => d.toISOString().slice(0, 10).replace(/-/g, "");
async function get(url) {
  try { const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } }); return r.ok ? r.json() : (r.status === 404 ? { notFound: true } : null); }
  catch (e) { console.warn("Wikipedia fetch failed", e.message); return null; }
}

// 1) Find articles for gifts and brands we haven't looked up (a few per day).
async function findArticle(q, mustHave, isBrand) {
  const j = await get(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=3&format=json&origin=*`);
  if (!j || !j.query) return undefined; // couldn't ask: try again another day, don't record "no article"
  const hits = j.query.search || [];
  // Accept only a title whose words are all in the query (e.g. "Oura Ring", "Stanley (brand)"), never a loose topic page.
  for (const h of hits) {
    // A film, show, album or book named like the toy is not the toy ("Primal (TV series)" for Primal Hatch).
    if (/\((tv series|film|album|song|novel|band|video game|book|series|season|episode|soundtrack|musician|footballer)[^)]*\)/i.test(h.title)) continue;
    const t = tokens(h.title.replace(/\s*\(.*?\)\s*/g, " "));
    // A product article needs at least two words ("Oura Ring", "Lego Star Wars"); one word is a brand, checked separately.
    if (!isBrand && t.length < 2) continue;
    // A brand article must read like a company page, so "Apple" the fruit can't stand in for Apple Inc.
    if (isBrand && !/\b(company|brand|manufacturer|corporation|founded|headquartered|retailer|maker)\b/i.test(h.snippet || "")) continue;
    if (t.length && t.every((w) => mustHave.has(w))) return h.title;
  }
  return null;
}
const keys = [];
for (const g of data.gifts) {
  keys.push({ key: "gift:" + g.id, q: g.name, have: new Set(tokens(`${g.brand || ""} ${g.name}`)) });
  if (g.brand) keys.push({ key: "brand:" + g.brand.toLowerCase(), q: g.brand + " company", have: new Set(tokens(g.brand + " company brand inc corporation")), brand: true });
}
let looked = 0, fails = 0;
for (const k of keys) {
  if (looked >= LIMIT || fails >= 5) break;
  if (k.key in map.items) continue;
  looked++;
  const a = await findArticle(k.q, k.have, k.brand);
  if (a === undefined) { fails++; continue; }
  fails = 0;
  map.items[k.key] = a;
  await sleep(200);
}
writeFileSync(MAP, JSON.stringify(map, null, 1));

// 2) Page views: last 60 days daily for every mapped article (one call each; first time backfills 2 years).
const titles = [...new Set(Object.values(map.items).filter(Boolean))];
const end = new Date(Date.now() - 864e5);
let fetched = 0;
for (const t of titles) {
  const have = hist.views[t];
  const startDays = have ? 60 : 730;
  const start = new Date(end - startDays * 864e5);
  const j = await get(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(t.replace(/ /g, "_"))}/daily/${day(start)}/${day(end)}`);
  if (!j || !j.items) continue;
  const v = hist.views[t] || (hist.views[t] = {});
  for (const it of j.items) v[it.timestamp.slice(0, 8)] = it.views;
  fetched++;
  await sleep(100);
}
hist.updated = new Date().toISOString();
writeFileSync(HIST, JSON.stringify(hist));

// 3) Signal: average daily views last 7 days, and momentum vs the 21 days before. The gift's own article wins
// over its brand's. A small ranking bonus (public interest is broad; it shouldn't outweigh shopping signals).
const series = (t) => { const v = hist.views[t] || {}; const ks = Object.keys(v).sort(); return ks.map((k) => v[k]); };
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
let scored = 0;
for (const g of data.gifts) {
  if (!g.trend) continue;
  const t = map.items["gift:" + g.id] || (g.brand && map.items["brand:" + g.brand.toLowerCase()]);
  const s = t ? series(t) : [];
  if (s.length < 28) { delete g.trend.wiki; continue; }
  const v7 = mean(s.slice(-7)), v21 = mean(s.slice(-28, -7));
  const momentum = r2((v7 + 10) / (v21 + 10));
  g.trend.wiki = { title: t, own: t === map.items["gift:" + g.id], views7: Math.round(v7), momentum };
  g.trend.score = r2((g.trend.score || 0) + (g.trend.wiki.own ? 1 : 0.5) * Math.max(-0.5, Math.min(2, momentum - 1)));
  scored++;
}
writeFileSync(DATA, JSON.stringify(data, null, 1));
console.log(`Wikipedia: ${looked} lookups, ${titles.length} articles mapped, ${fetched} view series fetched, ${scored} gifts scored.`);
