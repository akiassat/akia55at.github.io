// HotGiftList news-buzz step (free, no key). Until we have the official Google Trends API, this measures how much
// each gift is being written about right now: news articles (GDELT) naming it in the last 7 days vs the 3 weeks
// before. It feeds the ranking only for gifts without a fresh Google Trends reading, and it never powers the
// "Google searches are up" line on gift pages (that claim needs real search data).
// About 80 lookups a day, oldest first, cached in data/buzz.json; each reading counts for 5 days.
//
//   node scripts/news-buzz.mjs [--limit=80]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ageDays } from "./serpapi-status.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(root, "data", "gifts.json"), CACHE = join(root, "data", "buzz.json");
const data = JSON.parse(readFileSync(DATA, "utf8"));
const CFG = JSON.parse(readFileSync(join(root, "data", "trend-terms.json"), "utf8"));
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : { terms: {} };
const LIMIT = Number((process.argv.find((a) => a.startsWith("--limit=")) || "").split("=")[1]) || 60;
const NOW = Date.now(), DAY = 864e5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r2 = (x) => Math.round(x * 100) / 100;

// Same search phrase as search-interest.mjs, so the two signals talk about the same thing.
const termOf = (g) => (CFG.terms[g.id] || g.name.replace(/\(.*?\)/g, "").split(/ - | with |:|,/)[0]
  .replace(/\b\d+(-inch|-pack|-piece| pcs| oz)\b/gi, "").replace(/\s+/g, " ").trim().split(" ").slice(0, 3).join(" ")).toLowerCase();

// Daily article counts for the phrase over the last 30 days from the GDELT DOC API (free, built for this;
// one request every 5 seconds). Google News RSS is not used: its robots.txt disallows automated access.
async function newsDaily(term) {
  const u = `https://api.gdeltproject.org/api/v2/doc/doc?${new URLSearchParams({ query: `"${term}" sourcelang:english`, mode: "timelinevolraw", timespan: "30d", format: "json" })}`;
  try {
    const r = await fetch(u, { headers: { "User-Agent": "HotGiftListBot/1.0 (+https://hotgiftlist.com/about.html)" } });
    if (!r.ok) { console.warn("GDELT", r.status, term); return null; }
    const text = await r.text();
    let j; try { j = JSON.parse(text); } catch { console.warn("GDELT said:", text.slice(0, 120), term); return { skip: true }; }
    const byDay = {};
    for (const p of ((j.timeline || [])[0] || {}).data || []) { const d = String(p.date).slice(0, 8); byDay[d] = (byDay[d] || 0) + (Number(p.value) || 0); }
    return byDay;
  } catch (e) { console.warn("GDELT fetch failed", term, e.message); return null; }
}

const terms = [...new Set(data.gifts.map(termOf).filter(Boolean))];
const due = terms.sort((a, b) => (cache.terms[a]?.checked || "").localeCompare(cache.terms[b]?.checked || "")).slice(0, LIMIT);
let fetched = 0, fails = 0;
for (const t of due) {
  if (fails >= 5) { console.warn("GDELT is refusing us today; stopping."); break; }
  const byDay = await newsDaily(t);
  await sleep(5500);
  if (!byDay) { fails++; continue; }
  fails = 0;
  if (byDay.skip) continue; // GDELT rejected the phrase (too short or too common); try again another day
  fetched++;
  const days = [...Array(30)].map((_, i) => new Date(NOW - (29 - i) * DAY).toISOString().slice(0, 10).replace(/-/g, ""));
  const counts = days.map((d) => byDay[d] || 0);
  const n7 = counts.slice(-7).reduce((a, b) => a + b, 0), n30 = counts.reduce((a, b) => a + b, 0);
  // Articles per day this week vs the three weeks before (+0.1 so a quiet term doesn't divide by zero).
  const momentum = r2((n7 / 7 + 0.1) / (Math.max(0, n30 - n7) / 23 + 0.1));
  cache.terms[t] = { n7, n30, momentum, daily: counts, checked: new Date(NOW).toISOString() };
}
for (const [t, v] of Object.entries(cache.terms)) if (ageDays(v.checked) > 30) delete cache.terms[t];
writeFileSync(CACHE, JSON.stringify(cache, null, 1));

// Apply to the ranking: only gifts without a fresh Google Trends reading, only readings up to 5 days old.
let scored = 0;
for (const g of data.gifts) {
  if (!g.trend) continue;
  const t = termOf(g), b = cache.terms[t];
  if (!b || ageDays(b.checked) > 5) { delete g.trend.buzz; continue; }
  g.trend.buzz = { term: t, n7: b.n7, momentum: b.momentum, checked: b.checked };
  if (g.trend.search && ageDays(g.trend.search.checked) <= 7) continue; // search-interest already counted it
  const bonus = 1.5 * Math.log2(1 + b.n7) + 1.5 * Math.max(-0.5, Math.min(2, b.momentum - 1));
  g.trend.score = r2((g.trend.score || 0) + bonus);
  scored++;
}
for (const cat of ["kids", "her", "him"]) {
  data.gifts.filter((g) => g.category === cat).sort((a, b) => (b.trend?.score || 0) - (a.trend?.score || 0)).forEach((g, i) => { if (g.trend) g.trend.rank = i + 1; });
}
writeFileSync(DATA, JSON.stringify(data, null, 1));
console.log(`News buzz: ${fetched} terms checked today, ${Object.keys(cache.terms).length} cached, ${scored} gifts scored from news.`);
