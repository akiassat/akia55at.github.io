// Is SerpApi usable today? One free call to the account endpoint (it doesn't count as a search).
// Every SerpApi step asks this first, so a missing key, a cancelled plan or a used-up month makes the
// step skip cleanly instead of failing, wiping data or spending a day of failed searches.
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
