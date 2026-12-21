// Is SerpApi usable today? One free call to the account endpoint (it doesn't count as a search).
// Every SerpApi step asks this first, so a missing key, a cancelled plan or a used-up month makes the
// step skip cleanly instead of failing, wiping data or spending a day of failed searches.
import { tmpdir } from "node:os";
import { readFileSync as _read, writeFileSync as _write } from "node:fs";

export async function serpapiStatus(key = process.env.SERPAPI_KEY) {
  if (!key) return { ok: false, reason: "SERPAPI_KEY not set" };
  try {
    const r = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(key)}`);
    if (!r.ok) return { ok: false, reason: `account check returned HTTP ${r.status} (key revoked or plan ended?)` };
    const a = await r.json();
    if (a.error) return { ok: false, reason: `account check: ${a.error}` };
    const left = a.plan_searches_left ?? a.total_searches_left;
    if (Number.isFinite(left) && left <= 0) return { ok: false, reason: "no searches left this month", account: a };
    return { ok: true, left, account: a };
  } catch (e) {
    // Can't reach SerpApi at all: treat as unavailable today (the steps fall back to yesterday's data).
    return { ok: false, reason: `can't reach SerpApi (${e.message})` };
  }
}

// Shared rule for "is this price still fresh enough to show as checked / count toward a deal".
export const DAY = 864e5;
export const ageDays = (iso) => (iso ? (Date.now() - Date.parse(iso)) / DAY : Infinity);
export const lastPriceCheck = (g) => {
  const ts = [g.shoppingChecked, ...(g.offers || []).map((o) => o.checked)].filter(Boolean).map(Date.parse).filter(Number.isFinite);
  return ts.length ? new Date(Math.max(...ts)).toISOString() : null;
};

// How many SerpApi searches each step may use today, from the searches left on the account.
// What's left is spread evenly over the days until it runs out: data/shopping.json planEndsOn while the paid plan
// runs, then a monthly reset on resetDay (the free plan's 250 searches a month, if the account falls back to it).
// Full budget: search interest up to trendsMax, sharper photos up to photosMax, a small reserve, and the rest for
// shopping, of which discovery takes at most discoveryMax so price checks get most of it.
// Lean budget (under leanBelow a day, or a small plan such as the free one's 250 a month, even on its last day):
// every search goes to price checks. A few gifts' search interest can't rank the list fairly, and an accurate
// price matters more than a sharper photo.
// perMonth: the plan's searches per month (account API searches_per_month), when known.
export function serpapiBudget(left, cfg = {}, now = new Date(), perMonth = null) {
  const t = +now, ends = cfg.planEndsOn ? Date.parse(cfg.planEndsOn) : NaN;
  let end = ends;
  if (!(ends > t)) {
    const day = cfg.resetDay || 1, d = new Date(t);
    end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), day);
    if (end <= t) end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, day);
  }
  const daysLeft = Math.max(1, Math.ceil((end - t) / DAY));
  const daily = Math.max(0, Math.floor((Number(left) || 0) / daysLeft));
  if (daily < (cfg.leanBelow ?? 40) || (perMonth > 0 && perMonth < 1000)) return { daily, daysLeft, lean: true, trends: 0, photos: 0, shopping: daily, discovery: 0 };
  const trends = Math.min(cfg.trendsMax ?? 40, Math.floor(daily * 0.5));
  const photos = Math.min(cfg.photosMax ?? 6, Math.floor(daily * 0.06));
  const shopping = Math.max(0, Math.min(cfg.maxCallsCap ?? 140, daily - trends - photos - (cfg.reservePerDay ?? 2)));
  return { daily, daysLeft, lean: false, trends, photos, shopping, discovery: Math.min(cfg.discoveryMax ?? 6, Math.ceil(shopping * 0.6)) };
}

// The shopping step works out the day's budget first and saves it here; the photo and search-interest steps run
// later in the same job, when fewer searches are left, so they read their share from it instead of recomputing a
// smaller one (which used to leave search interest short on the last days, so some gifts went unranked).
const BUDGET_FILE = `${tmpdir()}/hotgiftlist-serpapi-budget.json`;
const today = () => new Date().toISOString().slice(0, 10);
export const saveBudget = (b) => { try { _write(BUDGET_FILE, JSON.stringify({ day: today(), ...b })); } catch {} };
export function todaysBudget(status, cfg = {}) {
  try { const b = JSON.parse(_read(BUDGET_FILE, "utf8")); if (b.day === today()) return b; } catch {}
  return status && status.ok && Number.isFinite(status.left) ? serpapiBudget(status.left, cfg, new Date(), status.account?.searches_per_month) : null;
}
