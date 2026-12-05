// Daily data-quality gate, run after price-history and before build-pages. It removes what should never be
// published and logs what needs a look, so one bad search result can't reach the homepage again
// (2026-12-02: a listing titled "Package - Microsoft - XBOX..." became the No. 1 kids gift "Package").
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILE = join(root, "data", "gifts.json");
const data = JSON.parse(readFileSync(FILE, "utf8"));
const words = (t) => (t || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2);
const HIST_FILE = join(root, "data", "price-history.json");
const dropped = [], warn = [], badPrice = [];

// Tidy names that carried a store's or brand's tag from a listing title:
// "Lola Blankets Weighted Blanket Nordstrom", "Premier Comfort Bedding Cozy Plush Throw Blanket Premier Comfort".
const STORE_TAIL = /\s+(?:at\s+)?(?:Nordstrom|Walmart|Target|Amazon|Ulta(?: Beauty)?|Sephora|Best Buy|Macy'?s|Kohl'?s|Costco)$/i;
const tidied = [];
for (const g of data.gifts) {
  let n = String(g.name || "").trim().replace(STORE_TAIL, "");
  const w = n.split(/\s+/);
  for (let k = 3; k >= 1; k--) {
    if (w.length > k + 2 && w.slice(0, k).join(" ").toLowerCase() === w.slice(-k).join(" ").toLowerCase()) { n = w.slice(0, -k).join(" "); break; }
  }
  if (n !== g.name && n.split(/\s+/).length >= 2) { tidied.push(`${g.name} -> ${n}`); g.name = n; }
}

// Hand-checked corrections (data/gift-edits.json): a written description in place of the auto-generated rating
// line, plus fixes for names, brands and categories that a listing title got wrong. The rating isn't lost: it
// moves to g.rating, which the gift page still shows. Applied every day, so the daily data rebuild can't undo them.
const EDITS_FILE = join(root, "data", "gift-edits.json");
const EDITS = existsSync(EDITS_FILE) ? JSON.parse(readFileSync(EDITS_FILE, "utf8")).gifts || {} : {};
const GENERIC_BLURB = /^(A top-rated pick right now|A less-expected find that shoppers rate|A Korean skincare favorite that shoppers rate|From a popular clean-beauty brand, rated|Popping up across)/;
const RATING = /([0-5](?:\.\d)?)★ (?:across|from) ([\d,]+) reviews/;
let edited = 0, written = 0;
data.gifts = data.gifts.filter((g) => {
  const e = EDITS[g.id];
  if (!e) return true;
  if (e.drop) { dropped.push(`${g.id} (${e.drop})`); return false; }
  for (const k of ["name", "brand", "category", "search_query"]) if (e[k] && g[k] !== e[k]) { g[k] = e[k]; edited++; }
  if (e.blurb && g.blurb !== e.blurb && (!g.blurb || GENERIC_BLURB.test(g.blurb))) {
    const m = RATING.exec(g.blurb || "");
    if (m) g.rating = { stars: +m[1], reviews: +m[2].replace(/,/g, "") };
    g.blurb = e.blurb; written++;
  }
  return true;
});

data.gifts = data.gifts.filter((g) => {
  const name = String(g.name || "").trim();
  // A product name has at least two words, doesn't end in a stray letter ("Zebra F") and isn't just the brand.
  const bad = name.split(/\s+/).length < 2 || /\s[A-Za-z]$/.test(name) || (g.brand && name.toLowerCase() === String(g.brand).toLowerCase());
  if (bad && g.source !== "seed") { dropped.push(`${g.id} ("${name}")`); return false; }
  if (bad) warn.push(`odd name on curated gift ${g.id} ("${name}")`);
  return true;
});

for (const g of data.gifts) {
  // Over 60% off on a store's word alone is almost always an inflated "was" price.
  if (g.deal && g.deal.basis === "store" && g.deal.pct > 60) { warn.push(`deal removed ${g.id}: was ${g.deal.was}, now ${g.deal.now}`); delete g.deal; }
  // A photo whose listing title shares no word with the gift is probably another product (logged, not removed).
  if (g.imageTitle) {
    const have = new Set(words(g.imageTitle));
    if (!words(`${g.brand || ""} ${g.name}`).some((w) => have.has(w))) warn.push(`photo may be wrong for ${g.id}: "${g.imageTitle.slice(0, 80)}"`);
  }
  // Headline price far from every store price we hold.
  const ps = (g.offers || []).map((o) => o.price).filter((p) => p != null);
  // A four-figure price that no store backs up is a misread listing (2026-12-05: a $49 lip set showed "~$6,642").
  // Show no price rather than a wrong one; the next store check fills it in, and its history rows go too.
  if (g.source !== "seed" && g.price > 1000 && !ps.some((p) => p >= g.price * 0.6 && p <= g.price * 1.6)) {
    warn.push(`price ${g.price} removed for ${g.id}: no store price backs it up`);
    badPrice.push(g.id); g.price = null; g.basePrice = null; delete g.deal;
    continue;
  }
  if (g.price && ps.length && ps.every((p) => p < g.price * 0.6 || p > g.price * 1.6)) warn.push(`price ${g.price} far from stores (${ps.join(", ")}) for ${g.id}`);
}

writeFileSync(FILE, JSON.stringify(data, null, 1));
if (badPrice.length && existsSync(HIST_FILE)) {
  const hist = JSON.parse(readFileSync(HIST_FILE, "utf8"));
  for (const id of badPrice) if (hist.items && hist.items[id]) hist.items[id] = hist.items[id].filter((r) => r[1] <= 1000);
  writeFileSync(HIST_FILE, JSON.stringify(hist));
}
if (edited || written) console.log(`Hand edits: ${written} description(s) written, ${edited} name/brand/category fix(es).`);
if (tidied.length) console.log(`Tidied ${tidied.length} name(s): ${tidied.join("; ")}`);
console.log(`Data check: removed ${dropped.length} gift(s)${dropped.length ? ": " + dropped.join(", ") : ""}`);
for (const w of warn) console.log("::warning::" + w);
