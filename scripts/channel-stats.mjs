// HotGiftList channel stats for the weekly report: the YouTube channel's public totals (views, subscribers,
// videos), saved once a day to data/channel-stats.json so week-over-week numbers don't need a browser.
// Free: one unit of YouTube Data API quota a day. Only public numbers go here, because the repo is public.
// Auth: YOUTUBE_API_KEY (repo secret) or GOOGLE_TOKEN (keyless sign-in from the workflow). Neither: skip.
//   node scripts/channel-stats.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = join(root, "data", "channel-stats.json");
const CHANNEL = "UCPKyr2llAzqK0g2OXh-5K1w"; // youtube.com/@hotgiftlist
const KEY = process.env.YOUTUBE_API_KEY, TOKEN = process.env.GOOGLE_TOKEN;
if (!KEY && !TOKEN) { console.log("Channel stats: no YOUTUBE_API_KEY or GOOGLE_TOKEN, skipping."); process.exit(0); }

const out = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
out._note = "Daily public totals of the HotGiftList YouTube channel (views, subscribers, videos). Weekly views = difference between two days.";
out.days = out.days || {};

try {
  const u = new URL("https://www.googleapis.com/youtube/v3/channels");
  u.searchParams.set("part", "statistics");
  u.searchParams.set("id", CHANNEL);
  if (KEY) u.searchParams.set("key", KEY);
  const r = await fetch(u, { headers: TOKEN && !KEY ? { Authorization: "Bearer " + TOKEN } : {} });
  if (!r.ok) throw new Error(`YouTube ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const s = (((await r.json()).items || [])[0] || {}).statistics;
  if (!s) throw new Error("channel not found");
  const day = new Date().toISOString().slice(0, 10);
  out.days[day] = { youtube: { views: +s.viewCount || 0, subscribers: +s.subscriberCount || 0, videos: +s.videoCount || 0 } };
  // Keep about four months.
  for (const d of Object.keys(out.days).sort().slice(0, -120)) delete out.days[d];
  out.updated = new Date().toISOString();
  writeFileSync(FILE, JSON.stringify(out, null, 1) + "\n");
  const days = Object.keys(out.days).sort(), week = days.find((d) => d >= new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10));
  const gained = week && week !== day ? out.days[day].youtube.views - out.days[week].youtube.views : null;
  console.log(`Channel stats: YouTube ${s.viewCount} views, ${s.subscriberCount} subscribers, ${s.videoCount} videos` + (gained != null ? ` (+${gained} views since ${week}).` : "."));
} catch (e) {
  console.log("Channel stats skipped:", e.message);
}
