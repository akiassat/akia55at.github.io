// HotGiftList YouTube step (free, official YouTube Data API v3). How many creators uploaded videos about a gift
// in the last week vs the three weeks before, and how many views those videos got: a "people are talking about
// it right now" signal that tracks TikTok-style buzz without scraping anything.
//
// Quota: search.list costs 100 units, videos.list 1; the free daily quota is 10,000, so ~80 gifts a day.
// Each gift keeps its last reading for 7 days, so the whole list is covered on a rotation.
// Auth: YOUTUBE_API_KEY (repo secret), or GOOGLE_TOKEN (keyless sign-in from the workflow). Neither: skip.
// History for the ranking model goes to data/youtube-history.json.
//
//   node scripts/youtube-buzz.mjs [--limit=80]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { relevant } from "./match.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(root, "data", "gifts.json"), HIST = join(root, "data", "youtube-history.json");
const KEY = process.env.YOUTUBE_API_KEY, TOKEN = process.env.GOOGLE_TOKEN;
if (!KEY && !TOKEN) { console.log("YouTube: no YOUTUBE_API_KEY or GOOGLE_TOKEN, skipping."); process.exit(0); }
const LIMIT_ARG = (process.argv.find((a) => a.startsWith("--limit=")) || "").split("=")[1];
const LIMIT = LIMIT_ARG !== undefined && Number.isFinite(+LIMIT_ARG) ? +LIMIT_ARG : 80; // --limit=0 = re-apply readings only
const DAY = 864e5, NOW = new Date(), TODAY = NOW.toISOString().slice(0, 10);
const r2 = (x) => Math.round(x * 100) / 100;
const age = (iso) => (iso ? (Date.now() - Date.parse(iso)) / DAY : Infinity);
const data = JSON.parse(readFileSync(DATA, "utf8"));
const hist = existsSync(HIST) ? JSON.parse(readFileSync(HIST, "utf8")) : { _note: "Per gift, per day: uploads in last 7 days, uploads in the 23 days before, views of those 30 days of videos.", gifts: {} };

async function yt(path, params) {
  const u = new URL("https://www.googleapis.com/youtube/v3/" + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (KEY) u.searchParams.set("key", KEY);
  try {
    const r = await fetch(u, { headers: TOKEN && !KEY ? { Authorization: "Bearer " + TOKEN } : {} });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: (j.error && (j.error.errors?.[0]?.reason || j.error.message)) || "HTTP " + r.status };
    return j;
  } catch (e) { return { error: e.message }; }
}

// Upload rate is the main signal (views pile up on older videos, so they can't be compared week to week).
const bonusOf = (b) => r2(1.5 * Math.max(-0.5, Math.min(2, b.momentum - 1)) + 0.5 * Math.log10(1 + b.views / 1e4));

// 1) Re-apply recent readings (the score is rebuilt from feeds every day), drop stale ones.
for (const g of data.gifts) {
  const b = g.trend && g.trend.youtube;
  if (!b) continue;
  if (age(b.checked) > 7) { delete g.trend.youtube; continue; }
  g.trend.score = r2((g.trend.score || 0) + bonusOf(b));
}

// 2) Refresh the gifts whose reading is oldest (unchecked first, then by score).
const queue = data.gifts.filter((g) => g.trend && age(g.trend.youtube && g.trend.youtube.checked) > 1)
  .sort((a, b) => age(b.trend.youtube && b.trend.youtube.checked) - age(a.trend.youtube && a.trend.youtube.checked) || (b.trend.score || 0) - (a.trend.score || 0))
  .slice(0, LIMIT);
const after = new Date(Date.now() - 30 * DAY).toISOString();
let done = 0, stop = "";
for (const g of queue) {
  const q = g.search_query || `${g.brand && !g.name.toLowerCase().includes(g.brand.toLowerCase()) ? g.brand + " " : ""}${g.name}`;
  const s = await yt("search", { part: "snippet", q, type: "video", order: "date", publishedAfter: after, maxResults: 50, regionCode: "US", relevanceLanguage: "en", safeSearch: "moderate" });
  if (s.error) { stop = s.error; break; } // quotaExceeded, bad key etc.: keep what we have, try again tomorrow
  // Only videos whose title clearly names this gift (same matching rules as store listings).
  const vids = (s.items || []).filter((it) => it.id && it.id.videoId && relevant(g, it.snippet.title));
  let views = 0;
  if (vids.length) {
    const st = await yt("videos", { part: "statistics", id: vids.map((v) => v.id.videoId).join(",") });
    for (const v of st.items || []) views += Number(v.statistics && v.statistics.viewCount) || 0;
  }
  const n7 = vids.filter((v) => age(v.snippet.publishedAt) <= 7).length, n23 = vids.length - n7;
  // 50 results is the cap: then the older window is cut short, so compare upload rates over the span we did see.
  const span = (s.items || []).length >= 50 ? Math.min(30, Math.max(...vids.map((v) => age(v.snippet.publishedAt)), 7)) : 30;
  const momentum = span <= 7.5 ? 1 : r2((n7 / 7 + 0.1) / (n23 / (span - 7) + 0.1));
  g.trend.youtube = { videos7: n7, videos30: vids.length, views, momentum, capped: (s.items || []).length >= 50, checked: NOW.toISOString() };
  g.trend.score = r2((g.trend.score || 0) + bonusOf(g.trend.youtube));
  (hist.gifts[g.id] || (hist.gifts[g.id] = {}))[TODAY] = [n7, n23, views];
  done++;
}
hist.updated = NOW.toISOString();
writeFileSync(HIST, JSON.stringify(hist));
writeFileSync(DATA, JSON.stringify(data, null, 1));
console.log(`YouTube: ${done}/${queue.length} gifts checked${stop ? ` (stopped: ${stop})` : ""}; ${data.gifts.filter((g) => g.trend && g.trend.youtube).length} gifts have a reading.`);
