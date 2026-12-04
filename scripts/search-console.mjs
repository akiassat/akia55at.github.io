// HotGiftList Search Console step (free, official API, read-only). What people actually typed into Google before
// seeing our pages: per-gift impressions/clicks/position, the site's daily totals, and "almost ranking" queries
// (positions 8-30 with real impressions) that tell us which guides or gifts to add next.
// Data lags 2-3 days and is tiny while the site is new; it's saved daily as history for the ranking model.
// Auth: GOOGLE_TOKEN from the workflow's keyless sign-in (service account with Restricted access). No token: skip.
//
//   node scripts/search-console.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(root, "data", "gifts.json"), OUT = join(root, "data", "search-console.json"), HIST = join(root, "data", "gsc-history.json");
const TOKEN = process.env.GOOGLE_TOKEN, SITE = process.env.GSC_SITE || "https://hotgiftlist.com/";
if (!TOKEN) { console.log("Search Console: no GOOGLE_TOKEN, skipping."); process.exit(0); }
const DAY = 864e5, d = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
const r2 = (x) => Math.round(x * 100) / 100;

async function query(body) {
  try {
    const r = await fetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`, {
      method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { console.warn("Search Console:", r.status, (j.error && j.error.message) || ""); return null; }
    return j.rows || [];
  } catch (e) { console.warn("Search Console fetch failed", e.message); return null; }
}

const start = d(30), end = d(1);
const byQuery = await query({ startDate: start, endDate: end, dimensions: ["query"], rowLimit: 1000 });
if (byQuery === null) process.exit(0);
const byPage = (await query({ startDate: start, endDate: end, dimensions: ["page"], rowLimit: 1000 })) || [];
const daily = (await query({ startDate: d(90), endDate: end, dimensions: ["date"], rowLimit: 100 })) || [];
// Query x page per day for the last week (GSC fills in late days, so re-read and overwrite them).
const recent = (await query({ startDate: d(8), endDate: end, dimensions: ["date", "query", "page"], rowLimit: 5000 })) || [];

const row = (r) => ({ clicks: r.clicks, impressions: r.impressions, ctr: r2(r.ctr), position: r2(r.position) });
const out = {
  _note: "Google Search Console, last 30 days (lags 2-3 days). 'opportunities' = queries at positions 8-30 with impressions: candidates for new guides or gifts.",
  updated: new Date().toISOString(), range: [start, end],
  totals: daily.map((r) => ({ date: r.keys[0], ...row(r) })),
  queries: byQuery.map((r) => ({ q: r.keys[0], ...row(r) })),
  pages: byPage.map((r) => ({ page: r.keys[0], ...row(r) })),
  opportunities: byQuery.filter((r) => r.position >= 8 && r.position <= 30 && r.impressions >= 5)
    .sort((a, b) => b.impressions - a.impressions).slice(0, 50).map((r) => ({ q: r.keys[0], ...row(r) }))
};
writeFileSync(OUT, JSON.stringify(out, null, 1));

const hist = existsSync(HIST) ? JSON.parse(readFileSync(HIST, "utf8")) : { _note: "date -> [query, page path, clicks, impressions, position]", days: {} };
const fresh = {};
for (const r of recent) (fresh[r.keys[0]] || (fresh[r.keys[0]] = [])).push([r.keys[1], r.keys[2].replace(/^https?:\/\/[^/]+/, ""), r.clicks, r.impressions, r2(r.position)]);
Object.assign(hist.days, fresh);
hist.updated = out.updated;
writeFileSync(HIST, JSON.stringify(hist));

// Per-gift numbers (shown nowhere yet; an input for the ranking model, never a ranking bonus on its own,
// since rewarding pages that already get impressions would just lock in today's order).
const data = JSON.parse(readFileSync(DATA, "utf8"));
const pageOf = new Map(byPage.map((r) => [decodeURIComponent(r.keys[0].replace(/^https?:\/\/[^/]+/, "")), r]));
let n = 0;
for (const g of data.gifts) {
  if (!g.trend) continue;
  const r = pageOf.get(`/gift/${g.id}/`);
  if (r) { g.trend.gsc = { ...row(r), checked: out.updated }; n++; } else delete g.trend.gsc;
}
writeFileSync(DATA, JSON.stringify(data, null, 1));
console.log(`Search Console: ${out.queries.length} queries, ${out.pages.length} pages, ${n} gift pages with impressions, ${out.opportunities.length} opportunities.`);
