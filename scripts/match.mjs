// Shared "is this store listing really this gift?" rules (same as shopping-data.mjs).
const STOP = new Set(["the", "and", "for", "with", "set", "pack", "new", "edition", "women's", "men's", "kids"]);
export const tokens = (t) => (t || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
const ACCESSORY = /\b(case|cover|band|strap|screen protector|charger|cable|replacement|skin|stand|holder|refill|accessor(y|ies)|compatible|for apple|for kindle)\b/i;
export function relevant(g, title) {
  const want = [...new Set(tokens(`${g.brand || ""} ${g.name}`))], have = new Set(tokens(title));
  if (!want.length) return true;
  const q = [...new Set(tokens(g.search_query || ""))];
  const share = (ws) => (ws.length ? ws.filter((w) => have.has(w)).length / ws.length : 0);
  const brandHit = !!g.brand && tokens(g.brand).every((w) => have.has(w));
  const nums = (`${g.name}`.match(/\b\d+\b/g) || []), haveNums = new Set((title || "").match(/\b\d+\b/g) || []);
  if (nums.some((n) => !haveNums.has(n))) return false; // "Series 12" must not match "Series 10"
  const hit = Math.max(share(want), share(q));
  return (hit >= 0.6 || (brandHit && hit >= 0.5)) && !(ACCESSORY.test(title || "") && !ACCESSORY.test(g.name));
}
// Stricter test for photos: at least half the product-name words (brand aside) must be in the listing title.
export function photoFit(g, title) {
  const brandW = new Set(tokens(g.brand || ""));
  const nameW = [...new Set(tokens(g.name))].filter((w) => !brandW.has(w));
  const have = new Set(tokens(title));
  return !nameW.length || nameW.filter((w) => have.has(w)).length / nameW.length >= 0.5;
}
const STORE_MAP = [
  [/amazon/i, "Amazon"], [/walmart/i, "Walmart"], [/target/i, "Target"], [/best ?buy/i, "Best Buy"],
  [/etsy/i, "Etsy"], [/ulta/i, "Ulta"], [/sephora/i, "Sephora"], [/nordstrom/i, "Nordstrom"],
  [/macy'?s/i, "Macy's"], [/kohl'?s/i, "Kohl's"], [/costco/i, "Costco"]
];
export const storeOf = (src) => { for (const [re, n] of STORE_MAP) if (re.test(src || "")) return n; return null; };
