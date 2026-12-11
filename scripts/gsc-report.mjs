// Prints a day-by-day Search Console report: impressions, clicks and average position per page per day.
// Unlike the query report, this counts every impression (Google hides rare queries, which were most of ours),
// so it shows which pages a good day came from. Read-only; prints to the log and writes nothing.
// Auth: GOOGLE_TOKEN from the workflow's keyless sign-in. No token: skip.
//   node scripts/gsc-report.mjs [--days=21] [--top=12]
const TOKEN = process.env.GOOGLE_TOKEN, SITE = process.env.GSC_SITE || "https://hotgiftlist.com/";
if (!TOKEN) { console.log("No GOOGLE_TOKEN, skipping."); process.exit(0); }
const arg = (k, v) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? +a.split("=")[1] : v; };
const DAYS = arg("days", 21), TOP = arg("top", 12);
const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

async function query(body) {
  const r = await fetch(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITE)}/searchAnalytics/query`, {
    method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${r.status} ${(j.error && j.error.message) || ""}`);
  return j.rows || [];
}

const start = d(DAYS), end = d(1);
const rows = await query({ startDate: start, endDate: end, dimensions: ["date", "page"], rowLimit: 25000 });
const path = (u) => decodeURIComponent(u.replace(/^https?:\/\/[^/]+/, "")) || "/";
const byDay = {}, byPage = {};
for (const r of rows) {
  const [day, u] = r.keys, p = path(u);
  (byDay[day] || (byDay[day] = [])).push({ p, i: r.impressions, c: r.clicks, pos: r.position });
  const t = byPage[p] || (byPage[p] = { i: 0, c: 0 });
  t.i += r.impressions; t.c += r.clicks;
}
console.log(`Pages by day, ${start} to ${end} (impressions / clicks / avg position)`);
for (const day of Object.keys(byDay).sort()) {
  const list = byDay[day].sort((a, b) => b.i - a.i);
  const tot = list.reduce((s, x) => s + x.i, 0), clk = list.reduce((s, x) => s + x.c, 0);
  console.log(`\n${day}: ${tot} impressions, ${clk} clicks, ${list.length} pages`);
  for (const x of list.slice(0, TOP)) console.log(`  ${String(x.i).padStart(4)}  ${x.c}  ${x.pos.toFixed(1).padStart(5)}  ${x.p}`);
}
console.log("\nTotals by page:");
for (const [p, t] of Object.entries(byPage).sort((a, b) => b[1].i - a[1].i).slice(0, 40)) console.log(`  ${String(t.i).padStart(5)}  ${t.c}  ${p}`);
// How many pages Google showed each day, and how many of them for the first time (new pages getting a trial).
const seen = new Set();
console.log("\nPages shown per day (new = first time in this window):");
for (const day of Object.keys(byDay).sort()) {
  const ps = byDay[day].map((x) => x.p), fresh = ps.filter((p) => !seen.has(p));
  ps.forEach((p) => seen.add(p));
  console.log(`  ${day}: ${ps.length} pages, ${fresh.length} new${fresh.length ? ": " + fresh.slice(0, 15).join(", ") : ""}`);
}
