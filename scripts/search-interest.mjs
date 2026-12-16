// HotGiftList search-interest step (runs after shopping-data.mjs, before build-pages.mjs).
// Adds real demand to each gift's trend score using Google Trends (via SerpApi): how much the US is searching
// for the gift over the past month (level, relative to a steady anchor gift) and whether that is rising (momentum).
// News coverage alone rarely names specific products, so without this most gifts tie.
// Cost: one search per 4 gifts (~30/day). Does nothing unless SERPAPI_KEY is set.
//
//   SERPAPI_KEY=... node scripts/search-interest.mjs

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { serpapiStatus, todaysBudget, ageDays } from "./serpapi-status.mjs";
const KEY = process.env.SERPAPI_KEY;
const STATUS = await serpapiStatus(KEY);

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(root, "data", "gifts.json");
const CFG = JSON.parse(readFileSync(join(root, "data", "trend-terms.json"), "utf8"));
const data = JSON.parse(readFileSync(DATA, "utf8"));
const ANCHOR = CFG.anchor || "ember mug";
// Today's share of the SerpApi budget (serpapiBudget, same settings as the shopping step). None on a lean budget
// (the free plan): then the last readings are reused below, as on a day without SerpApi.
const SHOP = JSON.parse(readFileSync(join(root, "data", "shopping.json"), "utf8"));
const BUDGET = todaysBudget(STATUS, { trendsMax: CFG.maxCalls || 40, ...SHOP });
const MAX_CALLS = BUDGET ? BUDGET.trends : CFG.maxCalls || 40;
const NOW = new Date().toISOString();
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const r2 = (x) => Math.round(x * 100) / 100;
// Level 1 = searched as much as the anchor gift. log2 keeps a mega-brand from drowning out everything else.
// Momentum counts in full only once a term has real volume: at a few percent of the anchor the weekly numbers
// are mostly 0s and 1s, so "up 5x" there is noise (it was lifting near-zero toys to the top of Kids).
const bonusOf = (res) => 4 * Math.log2(1 + res.level) + 2 * Math.max(-0.5, Math.min(2, res.momentum - 1)) * Math.min(1, Math.sqrt(res.level / 0.25));
const rankAll = () => {
  for (const cat of ["kids", "her", "him"]) {
    data.gifts.filter((g) => g.category === cat).sort((a, b) => (b.trend?.score || 0) - (a.trend?.score || 0)).forEach((g, i) => { if (g.trend) g.trend.rank = i + 1; });
  }
};
// No SerpApi today: reuse each gift's last search reading (up to 7 days old) so the ranking doesn't collapse
// into ties overnight. Older readings are dropped, so stale demand doesn't steer the list for long.
if (!STATUS.ok || MAX_CALLS <= 0) {
  let reused = 0;
  for (const g of data.gifts) {
    const s = g.trend && g.trend.search;
    if (!s) continue;
    if (ageDays(s.checked) > 7) { delete g.trend.search; continue; }
    g.trend.score = r2((g.trend.score || 0) + bonusOf(s));
    reused++;
  }
  rankAll();
  writeFileSync(DATA, JSON.stringify(data, null, 1));
  console.log(`${STATUS.ok ? "No SerpApi searches for search interest today (lean budget: price checks only)" : `SerpApi unavailable (${STATUS.reason})`}; reused the last search reading for ${reused} gifts.`);
  process.exit(0);
}

// Fallback phrase: the start of the product name, without sizes, pack counts or subtitles.
const termOf = (g) => (CFG.terms[g.id] || g.name.replace(/\(.*?\)/g, "").split(/ - | with |:|,/)[0]
  .replace(/\b\d+(-inch|-pack|-piece| pcs| oz)\b/gi, "").replace(/\s+/g, " ").trim().split(" ").slice(0, 3).join(" ")).toLowerCase();

async function trends(terms, date = "today 1-m") {
  const u = new URL("https://serpapi.com/search.json");
  u.search = new URLSearchParams({ engine: "google_trends", q: [ANCHOR, ...terms].join(","), data_type: "TIMESERIES", date, geo: "US", api_key: KEY }).toString();
  let j;
  try {
    const r = await fetch(u);
    if (!r.ok) { console.warn("SerpApi trends", r.status, terms.join(", ")); return null; }
    j = await r.json();
  } catch (e) { console.warn("SerpApi trends fetch failed", e.message); return null; }
  const rows = j.interest_over_time && j.interest_over_time.timeline_data;
  if (!rows || !rows.length) { console.warn("No trend data for", terms.join(", "), j.error || ""); return null; }
  // One series per query, in order: [anchor, ...terms].
  const series = [ANCHOR, ...terms].map((_, i) => rows.map((row) => Number((row.values[i] || {}).extracted_value) || 0));
  return series;
}

// Unique phrases, 4 per request next to the anchor, so every value is on the same scale.
const byTerm = new Map();
for (const g of data.gifts) { const t = termOf(g); if (t && t !== ANCHOR) (byTerm.get(t) || byTerm.set(t, []).get(t)).push(g); }
const terms = [...byTerm.keys()];
const result = new Map(), daily = new Map();
let calls = 0;
for (let i = 0; i < terms.length && calls < MAX_CALLS; i += 4) {
  const batch = terms.slice(i, i + 4);
  calls++;
  const s = await trends(batch);
  if (!s) continue;
  const anchorLevel = Math.max(1, mean(s[0].slice(-7)));
  if (!result.has(ANCHOR)) result.set(ANCHOR, { level: 1, momentum: r2((mean(s[0].slice(-7)) + 1) / (mean(s[0].slice(0, 14)) + 1)) });
  batch.forEach((t, k) => {
    const v = s[k + 1];
    const recent = mean(v.slice(-7)), earlier = mean(v.slice(0, 14));
    result.set(t, { level: r2(recent / anchorLevel), momentum: r2((recent + 1) / (earlier + 1)) });
    daily.set(t, { checked: NOW, values: v.map((x, j) => r2(x / Math.max(1, s[0][j] || 1))) });
  });
}

// Keep the readings as training data for the ranking model after SerpApi ends (~Dec 25, 2026): every daily
// 30-day series (scaled to the anchor gift, so all terms are comparable), plus a one-time 12-month weekly
// backfill per term, a few batches a day, so the model can learn seasonality.
const HIST = join(root, "data", "trends-history.json");
const hist = existsSync(HIST) ? JSON.parse(readFileSync(HIST, "utf8")) : { anchor: ANCHOR, daily: {}, weekly: {} };
for (const [t, r] of daily) hist.daily[t] = r;
const needYear = terms.filter((t) => !hist.weekly[t]);
let yearCalls = 0;
for (let i = 0; i < needYear.length && yearCalls < (CFG.backfillCallsPerDay ?? 12); i += 4) {
  const batch = needYear.slice(i, i + 4);
  yearCalls++;
  const sY = await trends(batch, "today 12-m");
  if (!sY) continue;
  const a = sY[0];
  batch.forEach((t, k) => { hist.weekly[t] = { checked: NOW, values: sY[k + 1].map((v, j) => r2(v / Math.max(1, a[j] || 1))) }; });
}
hist.updated = NOW;
writeFileSync(HIST, JSON.stringify(hist));
console.log(`Trends history: ${Object.keys(hist.daily).length} daily series, ${Object.keys(hist.weekly).length} 12-month series (${yearCalls} backfill searches today).`);

let scored = 0;
for (const g of data.gifts) {
  const t = termOf(g);
  const res = result.get(t);
  if (!res || !g.trend) continue;
  const bonus = bonusOf(res);
  g.trend.search = { term: t, level: res.level, momentum: res.momentum, checked: NOW };
  g.trend.score = r2((g.trend.score || 0) + bonus);
  scored++;
}
// Rank within each category after the new scores.
rankAll();
writeFileSync(DATA, JSON.stringify(data, null, 1));
console.log(`Search interest: ${calls} searches, ${result.size} phrases, ${scored} gifts scored.`);
