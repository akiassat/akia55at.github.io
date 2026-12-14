// Generates the static HTML pages from one shared layout.
// Run: node scripts/build-pages.mjs
import { writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { KBEAUTY, CLEAN, beautyBrand } from "./beauty-brands.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "HotGiftList";
const ORIGIN = "https://hotgiftlist.com";
const THEME = (readFileSync(join(root, "assets", "config.js"), "utf8").match(/theme:\s*"([a-z]*)"/) || [])[1] || "champagne";
const escH = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// Most AI crawlers (GPTBot, PerplexityBot) read the raw HTML and never run app.js,
// so every list page ships its gift cards (photo, name, blurb, price, link) as plain HTML; app.js re-draws them live.
const DATA0 = JSON.parse(readFileSync(join(root, "data", "gifts.json"), "utf8"));
const byTrend0 = (a, b) => ((b.trend && b.trend.score) || 0) - ((a.trend && a.trend.score) || 0) || ((a.trend && a.trend.rank) || 99) - ((b.trend && b.trend.rank) || 99) || (a.price || 0) - (b.price || 0);
const UPDATED = new Date(DATA0.updated || Date.now()).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });
const usd = (x) => `$${Math.round(x)}`;
// Photos as app.js picks them: the gift's own product photo, else a matching stock photo from images.json.
const IMAGES0 = (() => { try { return JSON.parse(readFileSync(join(root, "data", "images.json"), "utf8")); } catch { return {}; } })();
const imageFor0 = (g) => {
  if (g.image && /^https:/.test(g.image)) return g.image;
  const m = IMAGES0[g.id];
  return m && !m.skip && (m.file || m.url) && /^(https:|assets\/)/.test(m.file || m.url) ? m.file || m.url : "";
};
const FALLBACK = `onerror="window.GPfallback&&GPfallback(this)"`;
const mediaH = (g, eager) => {
  const src = imageFor0(g);
  return src
    ? `<img src="${escH(src)}" alt="${escH(g.name)}" width="400" height="300" loading="${eager ? "eager" : "lazy"}"${eager === 1 ? ` fetchpriority="high"` : ""} decoding="async" data-seed="${escH(g.id)}" data-pal="${escH(g.category)}" ${FALLBACK}>`
    : `<canvas data-gen="${escH(g.id)}" data-pal="${escH(g.category)}" aria-hidden="true"></canvas>`;
};
// The same card app.js draws, written into the HTML so crawlers that never run JavaScript (most AI crawlers)
// still see every gift's photo, name, blurb, price and link. app.js re-draws it with live store links and filters.
const staticCard = (g, i = 99) => {
  const href = `gift/${encodeURIComponent(g.id)}/`;
  return `<article class="card"><a class="art" href="${href}" tabindex="-1" aria-hidden="true">${mediaH(g, i === 0 ? 1 : i < 4)}</a><div class="body"><div class="meta"><span class="brand">${escH(g.brand || "Trending")}</span></div><h3><a href="${href}">${escH(g.name)}</a></h3><p class="blurb">${escH(g.blurb || "")}</p><div class="row"><span class="price">${g.price == null ? "" : "~$" + Math.round(g.price)}</span><a class="btn" href="${href}">See best price</a></div></div></article>`;
};
const staticCards = (gifts, n = 40, sort = true) => (sort ? gifts.slice().sort(byTrend0) : gifts).slice(0, n).map(staticCard).join("\n");
// Home sections, picked the way app.js renderHome does: each section skips gifts already shown above it.
const HOME0 = (() => {
  const all = DATA0.gifts.slice().sort(byTrend0), shown = new Set();
  const take = (list, n) => { const out = list.filter((g) => !shown.has(g.id)).slice(0, n); out.forEach((g) => shown.add(g.id)); return out.map((g) => staticCard(g)).join("\n"); };
  const hot = all.slice(0, 8).map((g, i) => { shown.add(g.id); return staticCard(g, i); }).join("\n");
  const out = { hot };
  for (const c of ["kids", "her", "him"]) out[c] = take(all.filter((g) => g.category === c), 4);
  out.under25 = take(all.filter((g) => g.price != null && g.price <= 25), 4);
  return out;
})();
const catHero = (c) => {
  const h = IMAGES0["hero-" + c], src = h && (h.file || h.url);
  return src ? `<img src="${escH(src)}" alt="" width="600" height="450" loading="eager" decoding="async" data-seed="cat-${c}" data-pal="${c}" ${FALLBACK}>` : `<canvas data-gen="cat-${c}" data-pal="${c}"></canvas>`;
};
// One answer-first sentence pair for the top of a list: the kind of line AI answers quote.
function quickAnswer(gifts, forWhom) {
  const r = gifts.slice().sort(byTrend0);
  if (r.length < 3) return "";
  const p = (g) => (g.price != null ? ` (about ${usd(g.price)})` : "");
  const top10 = r.slice(0, 10).filter((g) => g.price != null);
  const value = top10.length ? top10.reduce((a, b) => (b.price < a.price ? b : a)) : null;
  let t = `As of ${UPDATED}, the most popular gift ${forWhom} is ${r[0].name}${p(r[0])}, followed by ${r[1].name} and ${r[2].name}.`;
  if (value && ![r[0], r[1], r[2]].includes(value)) t += ` Best value in the top 10: ${value.name}${p(value)}.`;
  return `<p class="answer">${escH(t)}</p>`;
}
// Structured data shared across pages: breadcrumbs, the publisher, and a dated collection page.
const ORG = { "@type": "Organization", "@id": `${ORIGIN}/#org`, name: SITE, url: `${ORIGIN}/`, email: "hello@hotgiftlist.com",
  sameAs: ["https://www.pinterest.com/hotgiftlist/", "https://www.youtube.com/@hotgiftlist", "https://x.com/HotGiftList", "https://www.instagram.com/hotgiftlist/"] };
const crumbs = (trail) => ({ "@context": "https://schema.org", "@type": "BreadcrumbList",
  itemListElement: [["Home", "/"], ...trail].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: ORIGIN + path })) });
const Y0 = new Date(DATA0.updated || Date.now()).getUTCFullYear();
const ISO_UPDATED = new Date(DATA0.updated || Date.now()).toISOString();
const collection = (name, path, desc) => ({ "@context": "https://schema.org", "@type": "CollectionPage", name, url: ORIGIN + path, description: desc,
  dateModified: ISO_UPDATED, inLanguage: "en-US", isPartOf: { "@type": "WebSite", "@id": `${ORIGIN}/#site` }, publisher: { "@id": `${ORIGIN}/#org` } });
// "Valentine's Day gifts for her" -> "Valentine's Day gifts for her"; "Best gifts under $25" -> "gifts under $25".
const lowerTopic = (h1) => { const t = h1.replace(/^Best /, ""); return /^(Valentine|Galentine|Secret Santa|STEM|Christmas)/.test(t) ? t : t.replace(/^./, (c) => c.toLowerCase()); };
// Seasonal word for titles: "Christmas" from November through Dec 25, nothing after.
const SEASON_WORD = (() => { const md = new Date(Date.now() - 5 * 36e5).toISOString().slice(5, 10); return md >= "11-01" && md <= "12-25" ? "Christmas " : ""; })();
const DESC = "The hottest, most-wanted gifts right now for everyone on your list: women, men, kids and teens. Trend-tracked daily and sorted by budget.";

const nav = [
  // Searchers say "women"/"men" ~5x more than "her"/"him" (Bing, Nov 2026). Secret Santa tools are the biggest search targets.
  ["her.html", "Women"], ["him.html", "Men"], ["kids.html", "Kids"],
  ["guides/", "Guides"], ["secret-santa-generator.html", "Secret Santa"], ["all.html", "All gifts"]
];

// Cache-busting: asset URLs carry a short hash of the file, so a deploy reaches returning visitors at once.
const ver = (f) => createHash("md5").update(readFileSync(join(root, "assets", f))).digest("hex").slice(0, 8);
const V = { css: ver("style.css"), js: ver("app.js"), cfg: ver("config.js"), theme: ver(`themes/${THEME}.css`), gen: ver("gen.js") };
// One font request, in the page head: the Rosé theme's serif headlines (Fraunces) load with Inter instead of through
// an @import inside the theme file (a second, late request), and Inter Tight is only fetched by themes that use it.
const FONT_FAMILIES = THEME === "rose"
  ? "family=Fraunces:ital,opsz,wght@0,9..144,500;0,9..144,600;1,9..144,500;1,9..144,600&family=Inter:wght@400;500;600;700"
  : "family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700";
// Search results cut titles around 60 characters and descriptions around 160, so long ones lose the brand suffix
// and get trimmed at a sentence (or word) boundary instead of mid-phrase.
const fitTitle = (t) => (t.length > 62 && t.endsWith(` | ${SITE}`) ? t.slice(0, -(SITE.length + 3)) : t);
function fitDesc(d) {
  if (d.length <= 160) return d;
  const s = d.slice(0, 160), dot = s.lastIndexOf(". ");
  return dot >= 90 ? s.slice(0, dot + 1) : s.slice(0, s.lastIndexOf(" ")).replace(/[,;:]$/, "") + "…";
}
// FTC-style disclosure, kept short and quiet (the owner, 2026-12-01): placed under the page title and its intro line
// (still before any product link) instead of above everything.
const AFF_NOTE = `<p class="aff-note">Links may earn us a commission, at no cost to you. <a href="disclosure.html">Learn more</a></p>`;
function withAffNote(body) {
  const h = body.indexOf("</h1>");
  if (h < 0) return AFF_NOTE + "\n" + body;
  const p = body.indexOf("</p>", h), a = body.indexOf("<a ", h);
  const at = p > 0 && p - h < 700 && (a < 0 || a > p) ? p + 4 : h + 5;
  return body.slice(0, at) + AFF_NOTE + body.slice(at);
}
function layout({ file, title, desc = DESC, page, cat = "", body, path, id = "", head = "", ogType = "website", image = "", attrs = "", robots = "", ld = [] }) {
  title = fitTitle(title); desc = fitDesc(desc);
  const canon = ORIGIN + (path ?? (file === "index.html" ? "/" : "/" + file));
  const links = nav.map(([h, l]) => `<a href="${h}"${h === file || (h === "guides/" && /^\/guides\//.test(path || "")) ? ' aria-current="page"' : ""}>${l}</a>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-YRP5KMWL8D"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config","G-YRP5KMWL8D")</script>
<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","zlk7ijr13a")</script>
<base href="/">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:type" content="${ogType}">
<meta property="og:url" content="${canon}">
<meta property="og:site_name" content="${SITE}">${image ? `\n<meta property="og:image" content="${image}">` : ""}
<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">
<meta name="twitter:site" content="@HotGiftList">
<link rel="canonical" href="${canon}">\n<meta name="robots" content="${robots ? robots + "," : ""}max-image-preview:large">${head}${ld.map((x) => `\n<script type="application/ld+json">${JSON.stringify(x).replace(/</g, "\\u003c")}</script>`).join("")}
<meta name="theme-color" content="#fbf6f0">
<meta name="p:domain_verify" content="4c27b3ff9c6568c493cebd758a428fe3">
<meta name="google-site-verification" content="acmAcPz0vO0Oh6-MiohqwprYRMh2lKpWBGxOOeG7dD4">
<meta name="impact-site-verification" value="ab769a6d-a3a4-4b5a-b93c-c6983cc1d77e">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='%23d9798f'/><stop offset='.5' stop-color='%23c8a26b'/><stop offset='1' stop-color='%235b74c9'/></linearGradient></defs><circle cx='50' cy='50' r='44' fill='url(%23g)'/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${FONT_FAMILIES}&display=swap">
<link rel="stylesheet" href="assets/style.css?v=${V.css}">
<script src="assets/config.js?v=${V.cfg}" defer></script>
<link rel="stylesheet" id="theme-css" href="assets/themes/${THEME}.css?v=${V.theme}">
<script>(function(){var t=(location.search.match(/[?&]theme=([a-z]+)/)||[])[1];if(t)document.getElementById("theme-css").href="assets/themes/"+t+".css"})()</script>
</head>
<body data-page="${page}" data-cat="${cat}"${id ? ` data-id="${id}"` : ""}${attrs}>
<header class="top"><div class="wrap">
<a class="logo" href="index.html"><i></i>HotGiftList</a>
<nav class="main" aria-label="Main">${links}</nav>
</div></header>
<main class="wrap">
${page === "static" ? body : withAffNote(body)}
</main>
<footer><div class="wrap">
<div class="cols">
<div><b>${SITE}</b><br>Hot gifts, tracked daily.</div>
<div><b>Shop</b><a href="her.html">Women</a><a href="him.html">Men</a><a href="kids.html">Kids</a><a href="guides/gifts-for-teens/">Teens</a><a href="all.html">All gifts</a><a href="digital-gifts.html">Last-minute e-gifts</a></div>
<div><b>Budget</b><a href="guides/gifts-under-25/">Under $25</a><a href="guides/gifts-under-50/">Under $50</a><a href="guides/gifts-under-100/">Under $100</a><a href="christmas-shipping-deadlines.html">Shipping deadlines</a><a href="last-day-to-order-christmas.html">Last day to order</a></div>
<div><b>About</b><a href="guides/">Gift guides</a><a href="trend-index/">Trend Index</a><a href="about.html">How we pick</a><a href="disclosure.html">Affiliate disclosure</a><a href="privacy.html">Privacy</a><a href="contact.html">Contact</a><a href="list.html">Your gift list</a></div>
<div><b>Christmas tools</b><a href="secret-santa-generator.html">Secret Santa generator</a><a href="secret-santa-wish-list.html">Secret Santa questionnaire</a><a href="white-elephant-game.html">White elephant game</a><a href="christmas-card-messages.html">Christmas card messages</a><a href="christmas-gift-list.html">Gift list planner</a></div>
</div>
<p class="disclosure">${SITE} may earn a commission from retailers when you buy through our links, at no extra cost to you. Prices are approximate and can change; the retailer's price at checkout is final. © <span id="yr"></span> ${SITE}.</p>
</div></footer>
<script src="assets/gen.js?v=${V.gen}" defer></script>
<script src="assets/app.js?v=${V.js}" defer></script>
<script async src="https://s.skimresources.com/js/313858X1802618.skimlinks.js"></script>
<script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "127c8d9bb86a45178ebc5e3b1299d1d2"}'></script>
</body>
</html>
`;
}

const filters = (kids, cat) => `
<form class="filters" id="filters" onsubmit="return false">
<label>Budget<select name="max"><option value="">Any price</option><option value="10">Under $10</option><option value="25">Under $25</option><option value="50">Under $50</option><option value="100">Under $100</option><option value="200">Under $200</option><option value="200+">$200 and up</option></select></label>
${kids ? `<label>Age<select name="age"><option value="">All ages</option><option value="0-2">0–2</option><option value="3-5">3–5</option><option value="6-8">6–8</option><option value="9-12">9–12</option><option value="13+">13+</option></select></label>` : ""}
<label>Sort<select name="sort"><option value="trending">Most trending</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option></select></label>
<label>Search<input name="q" type="search" placeholder="e.g. lego, cozy, coffee"></label>
<span class="count" id="count"></span>
</form>
<div class="chips" id="bands"><button class="chip" data-max="">Any budget</button><button class="chip" data-max="25">Under $25</button><button class="chip" data-max="50">Under $50</button><button class="chip" data-max="100">Under $100</button><button class="chip" data-max="200+">Splurge</button></div>
<div class="chips" id="chips"></div>
<div class="ad-slot" data-slot="list-top"></div>
<h2 class="vh">Gifts</h2>
<div class="grid" id="list">${staticCards(DATA0.gifts.filter((g) => !cat || g.category === cat))}</div>`;

const listPage = (file, cat, h1, sub, kids = false, seoTitle = "", metaDesc = "") => layout({
  file, page: "list", cat,
  title: `${seoTitle ? seoTitle.replace("{n}", DATA0.gifts.filter((g) => !cat || g.category === cat).length) : h1} | ${SITE}`,
  desc: metaDesc || sub,
  ld: [crumbs([[h1, "/" + file]]), collection(h1, "/" + file, metaDesc || sub)],
  body: `<div class="page-head"><canvas class="gen" data-aurora="${cat || "all"}" data-seed="${file}"></canvas><h1>${h1}</h1><p>${sub}</p>${quickAnswer(DATA0.gifts.filter((g) => !cat || g.category === cat), { kids: "for kids", her: "for women", him: "for men" }[cat] || "overall")}<div class="updated" data-updated><span class="dot"></span>Live trend tracking · Updated ${UPDATED}</div></div>${filters(kids, cat)}${cat === "her" ? "<!--BEAUTY-->" : ""}`
});

// Seasonal promo bar, rebuilt every morning: Cyber Monday deals through Dec 2 (only with 4+ verified deals),
// then the next carrier ship-by date for Christmas, then last-minute gifts through Dec 24.
const DEALS = DATA0.gifts.filter((g) => g.deal).length;
// 2026 carrier ship-by dates for delivery by Christmas (USPS) / Dec 24 (UPS, FedEx), contiguous US.
// Sources: USPS and FedEx holiday schedules via valueaddedresource.net (Sep 24) and UPS via Shippo/Stacker (Nov 24, 2026).
const SHIP = [
  { d: "2026-12-15", carrier: "FedEx", svc: "Ground Economy" },
  { d: "2026-12-17", carrier: "USPS", svc: "Ground Advantage and First-Class Mail" },
  { d: "2026-12-17", carrier: "FedEx", svc: "Ground / Home Delivery (5-day transit)" },
  { d: "2026-12-18", carrier: "USPS", svc: "Priority Mail" },
  { d: "2026-12-18", carrier: "FedEx", svc: "Ground / Home Delivery (4-day transit)" },
  { d: "2026-12-19", carrier: "USPS", svc: "Priority Mail Express" },
  { d: "2026-12-21", carrier: "UPS", svc: "3 Day Select" },
  { d: "2026-12-21", carrier: "FedEx", svc: "Express Saver" },
  { d: "2026-12-21", carrier: "FedEx", svc: "Ground / Home Delivery (3-day transit)" },
  { d: "2026-12-22", carrier: "UPS", svc: "2nd Day Air" },
  { d: "2026-12-22", carrier: "FedEx", svc: "2Day" },
  { d: "2026-12-22", carrier: "FedEx", svc: "Ground / Home Delivery (2-day transit)" },
  { d: "2026-12-23", carrier: "UPS", svc: "Next Day Air" },
  { d: "2026-12-23", carrier: "FedEx", svc: "Overnight" },
];
const shipDay = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const NOW_ET = new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 10);   // today's date in US Eastern (standard time)
const nextShip = SHIP.find((x) => x.d >= NOW_ET && x.carrier === "USPS" && /Ground/.test(x.svc)) || SHIP.find((x) => x.d >= NOW_ET && x.carrier === "USPS");
const longDay = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const shipOf = (carrier, re) => SHIP.find((x) => x.carrier === carrier && re.test(x.svc));
const SHIP_ANSWER = [["USPS", /Ground Advantage/, "USPS Ground Advantage"], ["USPS", /^Priority Mail$/, "USPS Priority Mail"], ["UPS", /Next Day Air/, "UPS Next Day Air"], ["FedEx", /Overnight/, "FedEx Overnight"]]
  .map(([c, re, label]) => { const x = shipOf(c, re); return x ? `${label}: ${longDay(x.d)}` : ""; }).filter(Boolean).join(". ") + ".";
const lastOf = (carrier, re) => { const x = shipOf(carrier, re); return x ? longDay(x.d) : "?"; };
const SHIP_NOTE = {
  USPS: "USPS dates are for delivery by Christmas Day in the contiguous US. Ground Advantage covers most boxes and First-Class Mail covers cards and letters. Ship to Alaska and Hawaii about a day earlier.",
  UPS: "UPS dates are for delivery by Thursday, December 24. UPS Ground has no single cutoff because transit time depends on the distance, so check the UPS time-in-transit tool for your ZIP codes.",
  FedEx: "FedEx dates are for delivery by Thursday, December 24. FedEx Ground and Home Delivery deadlines depend on how many transit days your route takes, so they are listed by transit time."
};
const SHIP_FAQ = [
  ["What is the last day to ship for Christmas 2026?", `USPS Ground Advantage: ${lastOf("USPS", /Ground Advantage/)}. USPS Priority Mail: ${lastOf("USPS", /^Priority Mail$/)}. Priority Mail Express: ${lastOf("USPS", /Express/)}. UPS Next Day Air and FedEx Overnight: ${lastOf("UPS", /Next Day Air/)}.`],
  ["What is the last day to mail Christmas packages with USPS?", `${lastOf("USPS", /Ground Advantage/)} for USPS Ground Advantage and First-Class Mail, ${lastOf("USPS", /^Priority Mail$/)} for Priority Mail and ${lastOf("USPS", /Express/)} for Priority Mail Express, for delivery by December 25 in the contiguous US.`],
  ["What is the last day to ship UPS for Christmas?", `UPS 3 Day Select: ${lastOf("UPS", /3 Day/)}. UPS 2nd Day Air: ${lastOf("UPS", /2nd Day/)}. UPS Next Day Air: ${lastOf("UPS", /Next Day Air/)}. UPS Ground depends on the route.`],
  ["What is the last day to ship FedEx for Christmas?", `FedEx Ground Economy: ${lastOf("FedEx", /Ground Economy/)}. FedEx Express Saver: ${lastOf("FedEx", /Express Saver/)}. FedEx 2Day: ${lastOf("FedEx", /^2Day/)}. FedEx Overnight: ${lastOf("FedEx", /Overnight/)}.`],
  ["Do these dates apply to online orders?", "They are the dates a package has to be handed to the carrier. Stores usually need one to three days to pack an order, so order a few days before the date shown."],
  ["Do USPS, UPS and FedEx deliver on Christmas Day?", "No. All three are closed on December 25, so a package that misses its deadline arrives after Christmas. A digital gift or an e-gift card is the safest backup."]
];
const daysTo = (d) => Math.round((Date.parse(d) - Date.parse(NOW_ET)) / 864e5);
const PROMO = NOW_ET <= "2026-12-02" && DEALS >= 4
  ? `<a class="promo" href="guides/gift-deals/"><b>Cyber Monday</b><span>${DEALS} trending gifts with verified price drops</span><i>See the deals →</i></a>`
  : NOW_ET <= "2026-12-19" && nextShip
  ? `<a class="promo" href="christmas-shipping-deadlines.html"><b>Christmas shipping</b><span>${daysTo(nextShip.d) === 0 ? "Today" : daysTo(nextShip.d) === 1 ? "Tomorrow" : `${shipDay(nextShip.d)}`} is the last day for USPS ${nextShip.svc.split(" and ")[0]}</span><i>All deadlines →</i></a>`
  : NOW_ET >= "2026-12-20" && NOW_ET <= "2026-12-24"
  ? `<a class="promo" href="digital-gifts.html"><b>Out of time?</b><span>E-gifts you can send today, even on Christmas Eve</span><i>Digital gifts →</i></a>` : "";
// Home "Shop by person" tiles. Guides with fewer than 4 gifts are not published, so tiles are filled in
// after the guides are built (see the <!--PERSONS--> replacement below the guide loop).
const PERSONS = [
  ["gifts-for-mom", "Mom", "her", "Cozy, thoughtful, kept for years"], ["gifts-for-dad", "Dad", "him", "Gear he'll use every day"],
  ["gifts-for-wife", "Wife", "her", "Little luxuries she'd never buy"], ["gifts-for-husband", "Husband", "him", "Upgrades he'll actually use"],
  ["gifts-for-girlfriend", "Girlfriend", "her", "Beauty, fragrance, cozy"], ["gifts-for-boyfriend", "Boyfriend", "him", "Tech, gaming, fragrance"],
  ["gifts-for-sister", "Sister", "her", "Self-care and fun finds"], ["gifts-for-brother", "Brother", "him", "Gadgets, games, gear"],
  ["gifts-for-teens", "Teens", "kids", "What they're asking for"], ["gifts-for-teachers", "Teachers", "all", "Thank-yous under $40"],
  ["gifts-for-coworkers", "Coworkers", "all", "Office-friendly, under $35"], ["gifts-for-toddlers", "Toddlers", "kids", "First toys they will love"],
  ["gifts-for-grandma", "Grandma", "her", "Comfort and keepsakes"], ["gifts-for-grandpa", "Grandpa", "him", "Comfort and hobby gear"]
];
const shopByPerson = (live) => `<section class="persons"><div class="sec-head"><div><h2>Shop by person</h2><p>Trending picks for everyone on your list.</p></div><a href="guides/">All gift guides</a></div>
<div class="tiers">${PERSONS.filter(([slug]) => live.has(slug)).map(([slug, label, pal, sub]) => `<a class="tier" href="guides/${slug}/"><canvas data-gen="p-${slug}" data-pal="${pal}"></canvas><b>${label}</b><span>${sub}</span></a>`).join("")}</div></section>`;
const pages = {
  "index.html": layout({
    file: "index.html", page: "home",
    ld: [{ "@context": "https://schema.org", "@graph": [{ ...ORG, description: "A daily-updated directory of the most-wanted gifts for women, men, kids and teens, ranked from gift guides, shopping data and search trends." },
      { "@type": "WebSite", "@id": `${ORIGIN}/#site`, name: SITE, url: `${ORIGIN}/`, publisher: { "@id": `${ORIGIN}/#org` }, inLanguage: "en-US" }] }],
    // In season, lead with the biggest head term (Bing: "christmas gift ideas" ~26K a quarter vs "gifts for her" ~3K).
    title: SEASON_WORD ? `Christmas gift ideas ${Y0}: the hottest gifts for everyone on your list` : `${SITE} | The hottest gifts for everyone on your list, ranked daily`,
    body: `${PROMO}
<div class="hero">
<canvas class="gen" data-aurora="all" data-seed="home"></canvas>
<div class="kicker" id="countdown"></div>
<h1>Find a gift they'll <em>actually</em> love. In 60 seconds.</h1>
<p class="lede">We scan gift guides, news and social feeds every day, so you only see what people really want right now.</p>
<div class="picker" id="picker">
<div class="step"><b>Who's it for?</b><div class="chips" style="margin:0">
<button class="chip" data-k="who" data-v="her" aria-pressed="true">A woman</button><button class="chip" data-k="who" data-v="him" aria-pressed="false">A man</button><button class="chip" data-k="who" data-v="kids" aria-pressed="false">A kid or teen</button></div></div>
<div class="step"><b>Your budget</b><div class="chips" style="margin:0">
<button class="chip" data-k="max" data-v="" aria-pressed="true">Any</button><button class="chip" data-k="max" data-v="25" aria-pressed="false">Under $25</button><button class="chip" data-k="max" data-v="50" aria-pressed="false">Under $50</button><button class="chip" data-k="max" data-v="100" aria-pressed="false">Under $100</button><button class="chip" data-k="max" data-v="200+" aria-pressed="false">Splurge</button></div></div>
<a class="btn go" href="her.html">Show me gifts</a>
</div>
<div class="proof" id="proof"></div>
</div>
<section><div class="sec-head"><div><h2>Rising today</h2><p>The biggest movers in our trend data.</p></div><a href="all.html">See all</a></div><div class="rising" id="rising"></div></section>
<div class="cats">
<a class="cat" href="her.html"><span class="media" id="cat-her">${catHero("her")}</span><h2>Women</h2><p>Wife, mom, sister, best friend. Gifts she'll keep forever.</p><span class="arrow">Explore</span></a>
<a class="cat" href="him.html"><span class="media" id="cat-him">${catHero("him")}</span><h2>Men</h2><p>Husband, dad, brother, boyfriend. Gifts he'll actually use.</p><span class="arrow">Explore</span></a>
<a class="cat" href="kids.html"><span class="media" id="cat-kids">${catHero("kids")}</span><h2>Kids and teens</h2><p>The toys and tech they're asking for, by age.</p><span class="arrow">Explore</span></a>
</div>
<section><div class="sec-head"><div><h2>Trending right now</h2><p>Ranked by daily buzz across the web.</p></div><a href="all.html">See all</a></div><div class="grid" id="hot">${HOME0.hot}</div></section>
<!--PERSONS-->
<section><div class="sec-head"><h2>Shop by budget</h2></div>
<div class="tiers">
<a class="tier" href="guides/gifts-under-25/"><canvas data-gen="tier25" data-pal="kids"></canvas><b>Under $25</b><span>Stocking stuffers</span></a>
<a class="tier" href="guides/gifts-under-50/"><canvas data-gen="tier50" data-pal="her"></canvas><b>Under $50</b><span>The sweet spot</span></a>
<a class="tier" href="guides/gifts-under-100/"><canvas data-gen="tier100" data-pal="him"></canvas><b>Under $100</b><span>Big smiles</span></a>
<a class="tier" href="all.html?max=200%2B"><canvas data-gen="tier200" data-pal="all"></canvas><b>Splurge</b><span>Go all out</span></a>
</div></section>
<section class="home-guides"><div class="sec-head"><h2>Popular gift guides</h2><a href="guides/">All gift guides</a></div><div class="chips"><a class="chip" href="guides/gifts-for-wife/">Gifts for your wife</a><a class="chip" href="guides/gifts-for-husband/">Gifts for your husband</a><a class="chip" href="guides/hottest-toys-2026/">Hottest toys of 2026</a><a class="chip" href="guides/stocking-stuffers/">Stocking stuffers</a><a class="chip" href="guides/secret-santa-gifts-under-25/">Secret Santa gifts under $25</a><a class="chip" href="secret-santa-generator.html">Secret Santa generator</a><a class="chip" href="secret-santa-wish-list.html">Secret Santa questionnaire</a><a class="chip" href="christmas-card-messages.html">Christmas card messages</a><a class="chip" href="white-elephant-game.html">White elephant rules</a><a class="chip" href="guides/last-minute-gifts/">Last-minute gifts</a><a class="chip" href="guides/valentines-day-gifts-for-her/">Valentine's Day gifts for her</a><a class="chip" href="guides/valentines-day-gifts-for-him/">Valentine's Day gifts for him</a></div></section>
<div class="ad-slot" data-slot="home-mid"></div>
<section><div class="sec-head"><h2>Top gifts for women</h2><a href="her.html">All gifts for women</a></div><div class="grid" id="top-her">${HOME0["her"]}</div></section>
<section><div class="sec-head"><h2>Top gifts for men</h2><a href="him.html">All gifts for men</a></div><div class="grid" id="top-him">${HOME0["him"]}</div></section>
<section><div class="sec-head"><h2>Top gifts for kids</h2><a href="kids.html">All kids gifts</a></div><div class="grid" id="top-kids">${HOME0["kids"]}</div></section>
<section><div class="sec-head"><h2>Great gifts under $25</h2><a href="all.html?max=25">See all</a></div><div class="grid" id="under25">${HOME0.under25}</div></section>`
  }),
  "kids.html": listPage("kids.html", "kids", "Hot gifts for kids", "The toys and gifts kids are begging for this season, filtered by age and budget.", true, `Hottest gifts for kids (${Y0}): {n} trending toys by age and budget`, "The toys and gifts kids are asking for this season, from toddlers to teens, ranked every morning from gift guides and search trends. Filter by age and budget."),
  "her.html": listPage("her.html", "her", "Hot gifts for women", "Trending gifts for the women on your list, whether she's your wife, mom, sister or best friend: cozy splurges, Korean and clean beauty, and more.", false, `${SEASON_WORD ? "Christmas gifts" : "Best gifts"} for women (${Y0}): {n} trending ideas for her`),
  "him.html": listPage("him.html", "him", "Hot gifts for men", "Trending gifts for the men on your list, whether he's your husband, dad, brother or boyfriend: gear, gadgets and things he'll actually use.", false, `${SEASON_WORD ? "Christmas gifts" : "Best gifts"} for men (${Y0}): {n} trending ideas for him`),
  "all.html": listPage("all.html", "", "All trending gifts", "Every pick in one place. Filter by budget, sort by what's hottest.", false, `All trending gifts (${Y0}): the {n} most-wanted gifts, ranked daily`, "Every trending gift we track for women, men, kids and teens in one list, ranked every morning by buzz across gift guides, shopping data and search trends."),
  "gift.html": layout({
    file: "gift.html", page: "gift", title: `Gift | ${SITE}`, robots: "noindex,follow",
    body: `<div id="pdp"><div class="empty">Loading…</div></div>`
  }),
  "about.html": layout({
    file: "about.html", page: "static", title: `How we pick and rank gifts | ${SITE}`,
    desc: "How HotGiftList finds trending gifts, ranks them from gift guides, shopping data and search trends, checks store prices every day, and how the site makes money.",
    ld: [crumbs([["How we pick", "/about.html"]]), { "@context": "https://schema.org", "@type": "AboutPage", name: "How we pick and rank gifts", url: `${ORIGIN}/about.html`, publisher: { "@id": `${ORIGIN}/#org` } }],
    body: `<div class="page-head prose"><h1>How we pick</h1><p>${SITE} is a gift finder, not a store. Here is exactly how a gift gets on the list, how it is ranked, and how we check prices.</p></div>
<div class="prose">
<h2>1. Finding gifts</h2>
<p>Every morning an automated job reads public gift guides, hot-toy lists, retail bestseller coverage and news about this season's gifts. It also runs shopping searches for each audience we cover (kids by age, her, him, budgets and occasions) to catch well-reviewed products the guides missed. Products that keep showing up across sources are added; accessories, refills, replacement parts and off-topic items are filtered out.</p>
<h2>2. Ranking</h2>
<p>Each gift gets a trend score from recent mentions across sources, weighted toward the last few days, plus US Google search interest for that product compared with a fixed reference product. Lists are ordered by that score. A gift page only says searches are "up" when interest has clearly risen and is meaningful in absolute terms.</p>
<h2>3. Checking prices</h2>
<p>We check prices at major retailers every day and keep a daily price history for each gift. The price we show is the typical price across big stores, because resellers often mark up sold-out items. Store offers far above or below that price are dropped as likely errors.</p>
<p>When we say a gift's price has dropped, we compare today's price with its usual price: the median of our own daily checks over the last 30 days once we have two weeks of history, and the list price before that. We only call it a drop when it is at least 10% under the usual price.</p>
<h2>4. Keeping the list honest</h2>
<p>We review the lists regularly and remove products that are off-topic, sold out or priced wrong. Prices change often around the holidays, so the store's price at checkout is always the final word.</p>
<h2>How we make money</h2>
<p>When you buy through our links we may earn a commission from the retailer or an affiliate network, at no extra cost to you. That never changes what ranks; the trend data does. We link to several stores where we can so you can compare. See our <a href="disclosure.html">affiliate disclosure</a>.</p>
<h2>Data you can use</h2>
<p>Our daily rankings are published as the <a href="trend-index/">HotGiftList Trend Index</a>, with a downloadable CSV. Questions or corrections: <a href="contact.html">contact us</a>.</p>
</div>`
  }),
  "christmas-shipping-deadlines.html": layout({
    file: "christmas-shipping-deadlines.html", page: "static", title: `Christmas shipping deadlines 2026: last day to ship USPS, UPS, FedEx | ${SITE}`,
    desc: `The last day to ship for Christmas 2026: USPS Ground Advantage Dec 17, Priority Mail Dec 18, UPS and FedEx overnight Dec 23. Every carrier deadline in one table.`,
    head: `\n<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: SHIP_FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }).replace(/</g, "\\u003c")}</script>`,
    ld: [{ ...collection("Christmas shipping deadlines 2026", "/christmas-shipping-deadlines.html", "The last days to ship for Christmas 2026 with USPS, UPS and FedEx."), "@type": "WebPage" }],
    body: `<div class="page-head prose"><h1>Christmas shipping deadlines 2026</h1><p>The last day each carrier can take a package and still deliver it in time for Christmas, contiguous US. Stores need time to pack orders too, so order two or three days before the date in the table.</p>${(() => {
      const next = SHIP.find((x) => x.d >= NOW_ET);
      if (!next) return `<p class="answer">The 2026 Christmas shipping deadlines have passed. Send a <a href="digital-gifts.html">digital gift</a> instead, which arrives by email in minutes.</p>`;
      const d = daysTo(next.d), when = d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days, on ${longDay(next.d)}`;
      return `<p class="answer">The short answer: ${escH(SHIP_ANSWER)} The next deadline is ${when} (${next.carrier} ${escH(next.svc)}). Updated ${UPDATED}.</p>`;
    })()}</div><div class="prose">
<table class="ship"><thead><tr><th>Ship by</th><th>Carrier</th><th>Service</th></tr></thead><tbody>
${SHIP.map((x) => `<tr${x.d < NOW_ET ? ' class="past"' : ""}><td>${shipDay(x.d)}</td><td>${x.carrier}</td><td>${escH(x.svc)}</td></tr>`).join("\n")}
</tbody></table>
<p>Ordering from a store instead? See the <a href="last-day-to-order-christmas.html">last day to order for Christmas</a> at Amazon, Walmart, Target, Best Buy and Sephora.</p>
<p>USPS dates are for delivery by December 25. UPS and FedEx dates are for delivery by December 24. Alaska, Hawaii and US territories need about a day earlier with USPS. Carriers don't guarantee these dates, and all three are closed on Christmas Day. UPS Ground depends on the route; check the UPS time-in-transit tool.</p>
${["USPS", "UPS", "FedEx"].map((c) => `<h2>${c} Christmas shipping deadlines 2026</h2>
<ul>${SHIP.filter((x) => x.carrier === c).map((x) => `<li${x.d < NOW_ET ? ' class="past"' : ""}><b>${longDay(x.d)}</b>: ${c} ${escH(x.svc)}</li>`).join("")}</ul>
<p>${escH(SHIP_NOTE[c])}</p>`).join("\n")}
<h2>Quick answers</h2>
${SHIP_FAQ.map(([q, a]) => `<h3>${escH(q)}</h3><p>${escH(a)}</p>`).join("\n")}
<h2>Missed the deadline?</h2>
<p>Pick something you can get locally or send digitally. Our <a href="guides/last-minute-gifts/">last-minute gifts</a> guide lists trending picks that big stores usually stock for same-day pickup. <a href="digital-gifts.html">Digital gifts and e-gift cards</a> arrive by email, even on Christmas Eve.</p>
<h2>Still shopping?</h2>
<p>Start with <a href="guides/stocking-stuffers/">stocking stuffers</a>, <a href="guides/secret-santa-gifts-under-25/">Secret Santa gifts under $25</a> or the <a href="all.html">full list</a>, re-ranked every morning.</p>
<p class="note">Sources: published 2026 holiday schedules from USPS, UPS and FedEx. Last checked ${UPDATED}.</p></div>`
  }),
  "last-day-to-order-christmas.html": (() => {
    // Store order-by dates for Christmas 2026. Only dates a store published itself are listed; every fact below was
    // read on the store's own page on 2026-12-11 (URLs in STORE_SRC). Stores that published no date say so.
    const STORES = [
      { store: "Target", by: "Thu, Dec 24, 6 p.m. local", what: "Order Pickup and Drive Up, same day",
        note: "Same-Day Delivery on Dec 24: order by 3 p.m. local time for the 5 to 7 p.m. window. Target has not published a cutoff for 2-day or standard shipping." },
      { store: "Sephora", by: "Tue, Dec 22, 6 a.m. ET", what: "Standard shipping, delivery by Dec 24",
        note: "2-Day Shipping: Tue, Dec 22, 9 a.m. ET. 1-Day Shipping: Wed, Dec 23, 9 a.m. ET." },
      { store: "Walmart", by: "No guaranteed date", what: "Delivery",
        note: "Walmart says it does not guarantee delivery by Friday, December 25, 2026. Check the estimated delivery date at checkout." },
      { store: "Amazon", by: "Not published", what: "Delivery",
        note: "Amazon has not posted a 2026 order-by date. Each item shows its own delivery date at checkout, and that is the date to go by." },
      { store: "Best Buy", by: "Not published", what: "Delivery and pickup",
        note: "Best Buy offers next-day delivery in nearly every metro area, plus curbside and in-store pickup." }
    ];
    const STORE_SRC = [
      ["Target holiday shopping fact sheet", "https://corporate.target.com/press/fact-sheet/2026/11/holiday-shopping-information"],
      ["Target last-minute shopping fact sheet", "https://corporate.target.com/press/fact-sheet/2026/12/last-minute-holiday-shopping"],
      ["Sephora shipping information", "https://www.sephora.com/beauty/shipping-information"],
      ["Walmart: when to order for delivery before Christmas 2026", "https://corporate.walmart.com/askwalmart/when-should-i-order-from-walmart-for-delivery-before-christmas-2026"],
      ["Walmart holiday 2026 store hours", "https://corporate.walmart.com/askwalmart/what-are-walmarts-holiday-2026-store-hours"],
      ["Best Buy 2026 holiday preview", "https://corporate.bestbuy.com/2026/holiday-preview/"]
    ];
    const FAQ = [
      ["What is the last day to order for Christmas 2026?", `It depends on the store. Sephora standard shipping: Tuesday, December 22 (6 a.m. ET). Target Order Pickup and Drive Up: 6 p.m. local time on Thursday, December 24. Walmart doesn't guarantee delivery by December 25, and Amazon and Best Buy haven't published order-by dates, so check the delivery date at checkout. If you're mailing a gift yourself, USPS Ground Advantage closes ${lastOf("USPS", /Ground Advantage/)}.`],
      ["What is the last day to order from Amazon for Christmas 2026?", "Amazon hasn't published a 2026 order-by date. Every item shows its own delivery date at checkout; if that date is before December 25, it's the one to go by. Amazon doesn't deliver on Christmas Day."],
      ["Does Walmart guarantee delivery by Christmas 2026?", "No. Walmart says it does not guarantee delivery by Friday, December 25, 2026, and asks shoppers to check the estimated delivery date when they order. Walmart stores close at 6 p.m. on Christmas Eve."],
      ["What is the last day to order from Target for Christmas?", "For Order Pickup and Drive Up, order before 6 p.m. local time on December 24 to collect it the same day. For Same-Day Delivery on December 24, order by 3 p.m. local time. Target hasn't published a cutoff for standard shipping."],
      ["What time do Walmart and Target close on Christmas Eve 2026?", "Walmart stores close at 6 p.m. and Target stores close by 8 p.m. local time on Thursday, December 24. Both are closed on Christmas Day. Hours can vary by location."],
      ["What if I missed every deadline?", "Pick up in store on Christmas Eve, or send a digital gift or e-gift card, which arrives by email in minutes and can be scheduled for Christmas morning."]
    ];
    const done = NOW_ET > "2026-12-24";
    return layout({
      file: "last-day-to-order-christmas.html", page: "static",
      title: `Last day to order for Christmas 2026: Amazon, Walmart, Target, Sephora | ${SITE}`,
      desc: "When to order from Target, Sephora, Walmart, Amazon and Best Buy for Christmas 2026, plus Christmas Eve pickup cutoffs and store hours. Only dates the stores published.",
      head: `\n<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }).replace(/</g, "\\u003c")}</script>`,
      ld: [{ ...collection("Last day to order for Christmas 2026", "/last-day-to-order-christmas.html", "Store order-by dates, Christmas Eve pickup cutoffs and store hours for Christmas 2026."), "@type": "WebPage" }],
      body: `<div class="page-head prose"><h1>Last day to order for Christmas 2026</h1><p>When to order from the big stores so the gift arrives in time, plus the Christmas Eve pickup cutoffs and store hours. We only list a date when the store published it. Where a store hasn't, we say so.</p>${done
        ? `<p class="answer">The 2026 order-by dates have passed. A <a href="digital-gifts.html">digital gift</a> still arrives by email in minutes.</p>`
        : `<p class="answer">The short answer: Sephora standard shipping, order by Tuesday, December 22 (6 a.m. ET). Target Order Pickup and Drive Up, order by 6 p.m. local time on December 24. Walmart doesn't guarantee delivery by Christmas, and Amazon and Best Buy haven't published dates, so trust the delivery date shown at checkout. Checked ${UPDATED}.</p>`}</div><div class="prose">
<table class="ship"><thead><tr><th>Store</th><th>Order by</th><th>For</th></tr></thead><tbody>
${STORES.map((s) => `<tr><td>${s.store}</td><td>${escH(s.by)}</td><td>${escH(s.what)}</td></tr>`).join("\n")}
</tbody></table>
<p>Mailing a gift yourself? The carrier dates are different: USPS Ground Advantage closes ${lastOf("USPS", /Ground Advantage/)} and UPS Next Day Air ${lastOf("UPS", /Next Day Air/)}. See all <a href="christmas-shipping-deadlines.html">Christmas shipping deadlines</a>.</p>
${STORES.map((s) => `<h2>${s.store} Christmas order deadline 2026</h2>
<p><b>${escH(s.by)}</b> (${escH(s.what)}). ${escH(s.note)}</p>`).join("\n")}
<h2>Christmas Eve store hours 2026</h2>
<ul><li><b>Walmart</b>: stores close at 6 p.m. on Thursday, December 24, and are closed on Christmas Day.</li><li><b>Target</b>: all stores close by 8 p.m. local time on December 24, and are closed on Christmas Day. Order Pickup and Drive Up orders placed before 6 p.m. are ready the same day.</li></ul>
<p>Hours can vary by location, so check your local store before you go.</p>
<h2>Quick answers</h2>
${FAQ.map(([q, a]) => `<h3>${escH(q)}</h3><p>${escH(a)}</p>`).join("\n")}
<h2>Missed every deadline?</h2>
<p>Our <a href="guides/last-minute-gifts/">last-minute gifts</a> guide lists trending picks that big stores usually stock for pickup. <a href="digital-gifts.html">Digital gifts and e-gift cards</a> arrive by email, even on Christmas Eve. Or browse the <a href="all.html">full list</a>, re-ranked every morning.</p>
<p class="note">Sources, each read on the store's own page: ${STORE_SRC.map(([n, u]) => `<a href="${u}" rel="noopener" target="_blank">${escH(n)}</a>`).join(", ")}. Stores can change their dates, and the delivery date shown at checkout is the final word. Last checked ${UPDATED}.</p></div>`
    });
  })(),
  "digital-gifts.html": (() => {
    // Hand-picked e-gifts. Every link was checked to load on 2026-11-29; Skimlinks adds affiliate tracking where a program exists.
    const SECTIONS = [
      ["Experiences and classes", "For the person who'd rather do than own.", [
        ["MasterClass", "https://www.masterclass.com/gift", "Video classes from famous chefs, writers and athletes. Great for the curious one who has everything."],
        ["ClassPass", "https://classpass.com/gifts", "Credits for fitness, yoga and spa visits at studios near them. A gift for the gym regular or the stressed-out friend."],
        ["Ticketmaster", "https://www.ticketmaster.com/giftcards", "Let them pick the concert, game or show. Good for music fans whose taste you can never guess."],
        ["Airbnb", "https://www.airbnb.com/giftcards", "Credit toward a weekend away. A thoughtful pick for couples and parents who need a break."]]],
      ["Subscriptions they'll use every day", "Small monthly joys that last well past Christmas.", [
        ["Audible", "https://www.audible.com/gift", "Audiobooks for commuters, runners and anyone who says they never have time to read."],
        ["Headspace", "https://www.headspace.com/gift", "Guided meditation and sleep sounds. A kind gift for someone with a stressful year."],
        ["Calm", "https://www.calm.com/gift", "Sleep stories and relaxation. Popular with people who struggle to switch off at night."]]],
      ["Gift cards that never feel lazy", "Pick the store they already love, then add a note about what you'd buy them.", [
        ["Sephora", "https://www.sephora.com/beauty/giftcards", "For the skincare and makeup fan. Pair it with a note naming the product you'd pick."],
        ["Apple", "https://www.apple.com/shop/gift-cards", "Works for apps, games, iCloud storage, music and Apple hardware."],
        ["Amazon", "https://www.amazon.com/gift-cards/b?node=2238192011", "The safe choice for anyone, from teens to grandparents."],
        ["Target", "https://www.target.com/c/gift-cards/-/N-5xsxu", "For new parents and anyone setting up a home."],
        ["Best Buy", "https://www.bestbuy.com/site/gift-cards/all-gift-cards/pcmcat151100050002.c", "For the gadget lover who knows exactly what they want."],
        ["PlayStation", "https://www.playstation.com/en-us/playstation-gift-cards/", "Store credit for games and add-ons. Check they play on PlayStation first."],
        ["Etsy", "https://www.etsy.com/gift-cards", "For the person who loves handmade, vintage and one-of-a-kind finds."],
        ["Starbucks", "https://www.starbucks.com/gift", "An easy thank-you for teachers, coworkers and Secret Santa."],
        ["DoorDash", "https://www.doordash.com/gift-cards/", "Dinner on you. Great for new parents, students and busy friends."]]],
    ];
    const faq = [
      ["What can I give if it's too late to ship?", "An e-gift card, a subscription or an experience. They arrive by email, and many let you schedule delivery for Christmas morning."],
      ["How do I make a gift card feel personal?", "Choose a store they already love, print the card inside a holiday card, and add one line about what you'd buy them with it."],
      ["Can I send an e-gift card on Christmas Day?", "Yes. Most e-gift cards and digital subscriptions are delivered by email within minutes, and many let you pick the delivery date and time, so you can schedule one for Christmas morning."],
      ["What is the best last-minute gift for someone who has everything?", "An experience or a class, like MasterClass, ClassPass or concert tickets. It gives them something to do, not another thing to store."]];
    const ld = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
    return layout({
      file: "digital-gifts.html", page: "static", title: `Last-minute digital gifts and e-gift cards (2026) | ${SITE}`,
      desc: "Too late to ship? E-gift cards, subscriptions and experiences you can send by email today, picked by who they suit.",
      head: `\n<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`,
      ld: [{ "@context": "https://schema.org", "@type": "ItemList", name: "Last-minute digital gifts and e-gift cards",
        itemListElement: SECTIONS.flatMap(([, , items]) => items).map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: `${n} e-gift`, url: u })) }],
      body: `<div class="page-head prose"><h1>Last-minute digital gifts</h1><p>Missed the <a href="christmas-shipping-deadlines.html">shipping deadlines</a>? These arrive by email, so you can send them today, even on Christmas Eve. We picked them by who they suit, not by who pays us.</p></div><div class="prose">
${SECTIONS.map(([h, sub, items]) => `<h2>${escH(h)}</h2><p>${escH(sub)}</p><ul class="dg">${items.map(([n, u, t]) => `<li><a href="${u}" target="_blank" rel="noopener sponsored">${escH(n)}</a>: ${escH(t)}</li>`).join("")}</ul>`).join("\n")}
<h2>Quick answers</h2>
${faq.map(([q, a]) => `<h3>${escH(q)}</h3><p>${escH(a)}</p>`).join("\n")}
<p>Prefer something to unwrap? Big stores often have same-day pickup: see <a href="guides/last-minute-gifts/">last-minute gifts</a>.</p></div>`
    });
  })(),
  "christmas-gift-list.html": layout({
    file: "christmas-gift-list.html", page: "static", title: `Printable Christmas gift list 2026 (free planner) | ${SITE}`,
    desc: "A free Christmas gift list planner: names, gift ideas, budget and a bought checkbox, with a running total. Saves in your browser and prints on one page.",
    body: `<div class="page-head prose"><h1>Christmas gift list planner</h1><p>Write down who you're buying for, the idea, and the budget. Tick it off when it's bought. The running total keeps you on budget. Your list saves in this browser, and it prints cleanly on one page.</p>
<p class="answer" id="welcome" hidden>You're subscribed. We'll email you when a trending gift really drops in price, at most twice a week. Meanwhile, here's your gift list planner.</p></div>
<div class="prose planner-wrap">
<table class="planner"><thead><tr><th>Who</th><th>Gift idea</th><th class="num">Budget</th><th class="chk">Bought</th><th class="del"><span class="vh">Remove</span></th></tr></thead><tbody id="planner"></tbody></table>
<p class="planner-bar"><button type="button" class="link-btn" id="pl-add">+ Add a person</button> <span id="pl-total" class="pl-total"></span> <button type="button" class="btn" id="pl-print">Print list</button></p>
<h2>Stuck on an idea?</h2>
<p>Every list below is re-ranked each morning from what people are searching for and buying: <a href="guides/gifts-for-mom/">gifts for mom</a>, <a href="guides/gifts-for-dad/">gifts for dad</a>, <a href="guides/hottest-toys-2026/">hottest toys of 2026</a>, <a href="guides/stocking-stuffers/">stocking stuffers</a>, <a href="guides/secret-santa-gifts-under-25/">Secret Santa gifts under $25</a> and <a href="guides/gifts-for-coworkers/">gifts for coworkers</a>. Save ideas with the heart and they collect in <a href="list.html">your gift list</a>.</p>
<h2>How to plan Christmas gifts without overspending</h2>
<p>Set one total budget first, then split it by person before you shop. Put the people you always overspend on at the top so you see them first. Buy the hard-to-find items early, because hot toys sell out in December. Check the <a href="christmas-shipping-deadlines.html">shipping deadlines</a> before ordering online.</p>
</div>
<script src="assets/planner.js?v=${ver("planner.js")}" defer></script>`
  }),
  "white-elephant-game.html": (() => {
    const picks = DATA0.gifts.filter((g) => (g.category === "her" || g.category === "him") && g.price != null && g.price <= 40).sort(byTrend0).slice(0, 6);
    const faq = [
      ["How do you play white elephant?", "Everyone brings one wrapped gift. Draw a random order. The first player opens a gift. Each next player either opens a new gift or steals one that's already open. Anyone who loses a gift picks again: steal a different gift or open a new one. The game ends when every gift is open."],
      ["How many times can a gift be stolen?", "Most groups allow three steals per gift. After the third steal the gift is locked and stays with its owner. You also can't steal back the gift that was just taken from you."],
      ["What is a good price limit for white elephant?", "$20 to $40 is the most common range. Pick one number and tell everyone in advance, so the gifts feel fair."],
      ["What's the difference between white elephant and Secret Santa?", "In Secret Santa you buy for one person you drew. In white elephant gifts go into a shared pile and people steal from each other, so the gift should suit almost anyone."],
      ["Does the first player get a turn at the end?", "In many groups, yes. Player one never got the chance to steal, so they get one final swap at the end. Our game helper has this as an option."],
    ];
    const desc = "White elephant rules in plain English, plus a free game helper: random turn order, a steal counter and locked gifts. Works on any phone, no sign-up.";
    return layout({
      file: "white-elephant-game.html", page: "static", title: `White elephant rules and free game helper (${Y0}) | ${SITE}`, desc,
      ld: [{ "@context": "https://schema.org", "@type": "WebApplication", name: "HotGiftList white elephant game helper", url: `${ORIGIN}/white-elephant-game.html`,
        applicationCategory: "GameApplication", operatingSystem: "Any", browserRequirements: "Requires JavaScript", description: desc,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, publisher: { "@id": `${ORIGIN}/#org` } },
        { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
        crumbs([["White elephant game", "/white-elephant-game.html"]])],
      body: `<div class="page-head prose"><h1>White elephant rules and game helper</h1><p>Everything you need to run a white elephant gift exchange: the rules in plain English and a free helper that picks a random turn order, counts steals and locks gifts. Put it on one phone and pass it around.</p>
<p class="answer">The short version: everyone brings one wrapped gift, draws a turn number, then on their turn either opens a new gift or steals an opened one. A gift can be stolen 3 times before it's locked, and you can't steal straight back.</p></div>
<div class="ss" id="we-tool">
<section class="ss-card" id="we-setup">
<p class="ss-label" style="margin-top:0">Who's playing?</p>
<ol class="ss-names" id="we-names"></ol>
<button type="button" class="link-btn ss-add" id="we-add">+ Add a player</button>
<div class="ss-grid" style="margin-top:16px"><label>Steals before a gift locks<select id="we-max"><option value="2">2</option><option value="3" selected>3</option><option value="4">4</option><option value="0">No limit</option></select></label>
<label class="we-check"><span>Final turn for player 1</span><input type="checkbox" id="we-final" checked></label></div>
<p class="ss-bar"><button type="button" class="btn" id="we-start">Shuffle and start</button> <span class="ss-err" id="we-err" role="alert"></span></p>
</section>
<section class="ss-card" id="we-game" hidden></section>
</div>
<div class="prose ss-faq">
<h2>White elephant rules, step by step</h2>
<ol><li>Set a price limit (most groups pick $20 to $40) and ask everyone to bring one wrapped gift.</li>
<li>Put all the gifts in one pile and draw a random turn order.</li>
<li>Player 1 opens any gift from the pile.</li>
<li>Each next player chooses: open a new gift, or steal any gift that's already open.</li>
<li>If your gift is stolen, you choose again: open a new gift or steal a different one. No stealing straight back.</li>
<li>After a gift has been stolen 3 times it's locked with its current owner.</li>
<li>When the last gift is opened, player 1 may make one final swap (optional).</li></ol>
<h2>Popular variations</h2>
<p><b>Dice white elephant:</b> roll a die each round; numbers mean open, swap, pass left or steal. <b>Book exchange:</b> everyone brings a favorite book. <b>Re-gift edition:</b> only things you already own. <b>Time limit:</b> set a 20-minute timer and freeze when it rings.</p>
<h2>Trending white elephant gifts under $40</h2>
<ol class="ss-gifts">${picks.map((g) => `<li><a href="gift/${g.id}/">${escH(g.name)}</a> <span class="ss-p">about ${usd(g.price)}</span><br><span class="ss-b">${escH(g.blurb || "")}</span></li>`).join("")}</ol>
<p>More ideas: <a href="guides/white-elephant-gifts/">White elephant gift ideas</a> · <a href="guides/secret-santa-gifts-under-25/">Secret Santa gifts under $25</a> · <a href="guides/gifts-for-coworkers/">Gifts for coworkers</a>. Drawing names instead? Use our <a href="secret-santa-generator.html">Secret Santa generator</a>.</p>
<h2>Quick answers</h2>
${faq.map(([q, a]) => `<h3>${escH(q)}</h3><p>${escH(a)}</p>`).join("\n")}
</div>
<script src="assets/elephant.js?v=${ver("elephant.js")}" defer></script>`
    });
  })(),
  "secret-santa-generator.html": (() => {
    const adult = DATA0.gifts.filter((g) => (g.category === "her" || g.category === "him") && g.price != null && g.price <= 25).sort(byTrend0).slice(0, 8);
    const faq = [
      ["How does this Secret Santa generator work?", "Type everyone's names, pick a budget and tap Draw names. You get one private link per person. Each link shows only that person who they're buying for, so even the organizer doesn't have to know the matches."],
      ["Do you store our names or email anyone?", "No. The draw happens in your browser and nothing is sent to us. The match is tucked inside each link, and the organizer's device keeps a copy of the links until the next draw."],
      ["Can I stop couples from drawing each other?", "Yes. List anyone who should be kept apart, one pair per line, like \"Sam & Alex\". The draw will never match them with each other."],
      ["How much should we spend on Secret Santa?", "Most groups pick $20 to $30. Offices often go lower, around $15 to $25, so everyone can join. Set one clear limit so nobody feels awkward."],
      ["Can I draw names for a family gift exchange or a long-distance group?", "Yes. It works for families, friends, offices, classrooms and online groups. Send each person their link by text, email or group chat, so nobody has to be in the same room for the draw."],
      ["Does it work in the UK, Canada and Australia?", "Yes. The name draw works anywhere and in any language. The budget list is in dollars, but it's only a guide for the gift ideas: pick the closest amount in your own currency."],
      ["Do I need an account like other Secret Santa organizers?", "No. Most Secret Santa organizers ask everyone to sign up with an email address. Here you just type the names and share the links. The trade-off: there are no reminder emails, so the organizer shares the links."],
    ];
    const desc = "Free Secret Santa generator and organizer: draw names online, keep couples apart and send everyone a private link. No sign-up or email needed.";
    return layout({
      file: "secret-santa-generator.html", page: "static", title: `Secret Santa generator: draw names online free, no sign-up (${Y0}) | ${SITE}`, desc,
      ld: [{ "@context": "https://schema.org", "@type": "WebApplication", name: "HotGiftList Secret Santa generator", url: `${ORIGIN}/secret-santa-generator.html`,
        applicationCategory: "LifestyleApplication", operatingSystem: "Any", browserRequirements: "Requires JavaScript", description: desc,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, publisher: { "@id": `${ORIGIN}/#org` } },
        { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
        crumbs([["Secret Santa generator", "/secret-santa-generator.html"]])],
      body: `<div class="page-head prose"><h1>Secret Santa generator</h1><p>Draw names for your family, friends or office in a minute. Everyone gets a private link that shows only who they're buying for. Free, no sign-up, no emails collected.</p></div>
<div class="ss" id="ss-tool">
<section class="ss-card ss-reveal" id="ss-reveal" hidden></section>
<section class="ss-card" id="ss-form">
<div class="ss-grid"><label>Group name (optional)<input id="ss-event" maxlength="60" placeholder="e.g. Office Secret Santa"></label>
<label>Budget<select id="ss-budget"><option value="">No limit</option><option value="10">$10</option><option value="15">$15</option><option value="20">$20</option><option value="25" selected>$25</option><option value="30">$30</option><option value="50">$50</option><option value="75">$75</option><option value="100">$100</option></select></label></div>
<p class="ss-label">Who's taking part?</p>
<ol class="ss-names" id="ss-names"></ol>
<button type="button" class="link-btn ss-add" id="ss-add">+ Add a person</button>
<details class="ss-more"><summary>Keep people apart (optional)</summary><label>One pair per line, for example couples: <textarea id="ss-apart" rows="3" placeholder="Sam & Alex"></textarea></label></details>
<p class="ss-bar"><button type="button" class="btn" id="ss-draw">Draw names</button> <span class="ss-err" id="ss-err" role="alert"></span></p>
</section>
<section class="ss-card" id="ss-out" hidden></section>
<p class="ss-own"><a href="secret-santa-generator.html">Draw names for your own group →</a></p>
<section class="ss-card" id="ss-picker"><h2>Gift ideas under your budget</h2><p>Trending gifts for adults, ranked every morning from searches and gift-guide mentions.</p>
<div id="ss-pick"><div class="chips"><button class="chip" data-max="10">$10</button><button class="chip" data-max="15">$15</button><button class="chip" data-max="20">$20</button><button class="chip" data-max="25" aria-pressed="true">$25</button><button class="chip" data-max="30">$30</button><button class="chip" data-max="50">$50</button><button class="chip" data-max="100">$100</button></div>
<div class="chips"><button class="chip" data-who="" aria-pressed="true">Anyone</button><button class="chip" data-who="her">For her</button><button class="chip" data-who="him">For him</button></div></div>
<ol class="ss-gifts" id="ss-gifts">${adult.map((g) => `<li><a href="gift/${g.id}/">${escH(g.name)}</a> <span class="ss-p">about ${usd(g.price)}</span><br><span class="ss-b">${escH(g.blurb || "")}</span></li>`).join("")}</ol>
<p>More ideas: <a href="guides/secret-santa-gifts-under-25/">Secret Santa gifts under $25</a> · <a href="guides/white-elephant-gifts/">White elephant gifts</a> · <a href="guides/gifts-for-coworkers/">Gifts for coworkers</a> · <a href="guides/stocking-stuffers-for-adults/">Stocking stuffers for adults</a></p></section>
</div>
<div class="prose ss-faq"><h2>Quick answers</h2>
${faq.map(([q, a]) => `<h3>${escH(q)}</h3><p>${escH(a)}</p>`).join("\n")}
<h2>How to run a Secret Santa</h2>
<p>Agree on a budget and an exchange date first. Draw names here and send each person their link by text, email or your group chat. Ask everyone to fill in a <a href="secret-santa-wish-list.html">Secret Santa wish list</a> and share the link with the group, and remind people a week before the exchange. On the day, open gifts one at a time and let everyone guess who their Santa was.</p></div>
<script src="assets/santa.js?v=${ver("santa.js")}" defer></script>`
    });
  })(),
  "secret-santa-wish-list.html": (() => {
    const QS = [
      "What are your favorite colors?", "What do you do to relax?", "What hobby could you talk about for hours?", "What's your go-to snack or sweet treat?",
      "Coffee, tea, hot chocolate or something else?", "Which scents do you love (candles, lotion, perfume)?", "Which stores or brands do you shop at most?",
      "What's your top size (S, M, L, XL)?", "What's your sock or shoe size?", "Any allergies, or foods you avoid?", "Anything you really don't want (clutter, mugs, smells)?",
      "What's something small you keep meaning to buy for yourself?", "What's your favorite book, show or movie genre?", "Do you prefer useful gifts or fun ones?",
      "Are you more of a homebody or always on the go?", "What's your favorite season or holiday tradition?", "Do you have a pet? What's their name?",
      "What's your favorite way to stay warm in winter?", "Do you like gadgets and tech accessories?", "Is there a sports team or band you love?",
      "What's on your desk or nightstand right now?", "Do you like experiences, like a class or tickets, more than things?", "What's a gift you loved getting in the past?",
      "Gift card: yes or no? If yes, from where?", "Anything else your Santa should know?"
    ];
    const faq = [
      ["What should I put on a Secret Santa wish list?", "A few likes (colors, hobbies, snacks, drinks, scents), your sizes, anything you can't have, and two or three specific ideas at different prices. That gives your Santa direction without spoiling the surprise."],
      ["How do I send my Secret Santa questionnaire?", "Fill in the form, tap Create my link and paste the link into your group chat or send it to the organizer. Your Santa opens it and sees your answers plus trending gift ideas under your budget."],
      ["Does this reveal who my Secret Santa is?", "No. You share your list with the whole group or the organizer, and only your Santa knows it's meant for them. Pair it with our Secret Santa generator, which gives each person a private link with their match."],
      ["Do you save my answers?", "No. Your answers are stored inside the link itself and in this browser so you can come back and edit them. Nothing is sent to us."],
    ];
    const desc = "Free printable Secret Santa questionnaire: fill in your likes, sizes and no-gos, then print it or send one link to your Santa. 25 questions plus gift ideas under budget.";
    const sel = `<option value="">No limit</option><option value="10">$10</option><option value="15">$15</option><option value="20">$20</option><option value="25" selected>$25</option><option value="30">$30</option><option value="50">$50</option><option value="75">$75</option><option value="100">$100</option>`;
    const f = (k, label, ph, max = 90) => `<label>${label}<input id="wl-${k}" maxlength="${max}" placeholder="${ph}"></label>`;
    return layout({
      file: "secret-santa-wish-list.html", page: "static", title: `Secret Santa questionnaire: free printable template (${Y0}) | ${SITE}`, desc,
      ld: [{ "@context": "https://schema.org", "@type": "WebApplication", name: "HotGiftList Secret Santa wish list", url: `${ORIGIN}/secret-santa-wish-list.html`,
        applicationCategory: "LifestyleApplication", operatingSystem: "Any", browserRequirements: "Requires JavaScript", description: desc,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, publisher: { "@id": `${ORIGIN}/#org` } },
        { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
        crumbs([["Secret Santa wish list", "/secret-santa-wish-list.html"]])],
      body: `<div class="page-head prose"><h1>Secret Santa questionnaire</h1><p>Tell your Secret Santa what you like, your sizes and what to skip. Fill it in once, then send one link to your group chat. Free, no sign-up, and your answers never leave your device.</p></div>
<div class="ss" id="wl-tool">
<section class="ss-card ss-reveal wl-view" id="wl-view" hidden></section>
<section class="ss-card" id="wl-form">
<div class="ss-grid">${f("n", "Your name", "e.g. Sam", 40)}<label>Budget<select id="wl-b">${sel}</select></label></div>
${f("e", "Group or event (optional)", "e.g. Office Secret Santa", 60)}
<p class="ss-label">Things I love</p>
<div class="wl-grid">${f("c", "Favorite colors", "e.g. green, navy, anything neutral")}${f("h", "Hobbies and interests", "e.g. hiking, baking, crosswords")}
${f("s", "Favorite snacks or treats", "e.g. dark chocolate, salty chips")}${f("d", "Coffee, tea or something else?", "e.g. oat latte, green tea, red wine")}
${f("sc", "Favorite scents", "e.g. vanilla, cedar, citrus")}${f("st", "Favorite stores or brands", "e.g. Target, Sephora, REI")}</div>
<p class="ss-label">Sizes</p>
<div class="wl-grid">${f("sz", "Top size", "e.g. M", 20)}${f("sh", "Sock or shoe size", "e.g. women's 8", 20)}</div>
<p class="ss-label">Please no</p>
${f("no", "Allergies or things I don't want", "e.g. nuts, mugs, strong perfume")}
<p class="ss-label">Gift ideas I'd love</p>
<label>Two or three ideas at different prices<textarea id="wl-i" rows="3" maxlength="240" placeholder="e.g. a cozy throw blanket, a book by Emily Henry, fancy hot sauce"></textarea></label>
<p class="ss-bar"><button type="button" class="btn" id="wl-make">Create my link</button> <button type="button" class="link-btn ss-copy" id="wl-print">Print</button> <button type="button" class="link-btn ss-copy" id="wl-clear">Start over</button> <span class="ss-err" id="wl-err" role="alert"></span></p>
</section>
<section class="ss-card" id="wl-out" hidden></section>
<section class="ss-card" id="wl-ideas" hidden></section>
<p class="wl-own"><a href="secret-santa-wish-list.html">Make your own wish list →</a> · <a href="secret-santa-generator.html">Draw names for a group</a></p>
</div>
<div class="prose ss-faq"><h2>25 Secret Santa questions to ask</h2>
<p>Running the exchange? Send these to everyone, or just share this page. Each person can answer them in the form above and send back one link.</p>
<ol class="wl-qs">${QS.map((q) => `<li>${escH(q)}</li>`).join("")}</ol>
<h2>Quick answers</h2>
${faq.map(([q, a]) => `<h3>${escH(q)}</h3><p>${escH(a)}</p>`).join("\n")}
<h2>Still drawing names?</h2><p>Use the free <a href="secret-santa-generator.html">Secret Santa generator</a> to draw names with private links, then find gifts in <a href="guides/secret-santa-gifts-under-25/">Secret Santa gifts under $25</a> and <a href="guides/white-elephant-gifts/">white elephant gifts</a>.</p></div>
<script src="assets/wish.js?v=${ver("wish.js")}" defer></script>`
    });
  })(),
  "christmas-card-messages.html": (() => {
    const CM = JSON.parse(readFileSync(join(root, "data", "card-messages.json"), "utf8"));
    const count = CM.sections.filter((s) => s.id !== "signoffs").reduce((t, s) => t + s.items.length, 0);
    const fc = shipOf("USPS", /First-Class/) || shipOf("USPS", /Ground Advantage/);
    const faq = [
      ["What do you write in a Christmas card?", "Start with their name, add one personal line (a shared memory, a thank-you or a wish for next year), then close with a warm sign-off and your name. Two or three sentences is plenty."],
      ["What should I write in a Christmas card for a coworker?", "Keep it warm and professional: thank them for something specific, wish them a restful break and sign with your name. Save inside jokes for people you're close to."],
      ["How do you sign a Christmas card from the whole family?", "List everyone in the same order each year, usually adults, then kids, then pets: \"Love, Sam, Alex, Mia and Biscuit.\" Or simply sign it \"The Rivera family.\""],
      ["What can I write instead of Merry Christmas?", "\"Happy holidays,\" \"Season's greetings,\" \"Warm wishes for the season\" and \"Wishing you peace and joy\" all work for anyone, whatever they celebrate."],
      ["When should I mail Christmas cards?", fc ? `Mail cards by ${longDay(fc.d)} so they arrive before Christmas within the contiguous US (USPS ${fc.svc}). Earlier is safer for rural addresses. See our Christmas shipping deadlines for every carrier.` : "Mail cards by mid-December so they arrive before Christmas, and earlier for rural or overseas addresses."],
    ];
    const desc = `${count} Christmas card messages to copy for family, friends, your partner, coworkers and teachers, plus funny sayings, gift tag lines and sign-offs.`;
    const jump = CM.sections.map((s) => `<a class="chip" href="christmas-card-messages.html#${s.id}">${escH(s.h.replace(/^Christmas messages for /, "").replace(/ Christmas (card )?messages$/, "").replace(/^Ways to sign a Christmas card$/, "Sign-offs").replace(/^someone having /, "").replace(/^./, (c) => c.toUpperCase()))}</a>`).join("");
    const sec = (s) => `<section class="cm-sec" id="${s.id}"><h2>${escH(s.h)}</h2><p>${escH(s.intro)}</p><ul class="cm-list">${s.items.map((m) => `<li><span>${escH(m)}</span><button type="button" class="cm-copy" aria-label="Copy this message">Copy</button></li>`).join("")}</ul></section>`;
    const gifts = `<aside class="ss-card cm-gift"><h2>Still need the gift?</h2><p>These ship fast or arrive by email: <a href="guides/last-minute-gifts/">last-minute gifts</a> · <a href="digital-gifts.html">digital gifts you can send today</a> · <a href="guides/stocking-stuffers/">stocking stuffers</a> · <a href="guides/gifts-under-25/">gifts under $25</a> · <a href="guides/gifts-for-coworkers/">gifts for coworkers</a>.</p></aside>`;
    return layout({
      file: "christmas-card-messages.html", page: "static", title: `Christmas card messages: ${count} things to write (${Y0}) | ${SITE}`, desc,
      ld: [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
        crumbs([["Christmas card messages", "/christmas-card-messages.html"]])],
      body: `<div class="page-head prose"><h1>Christmas card messages: what to write</h1><p>${count} Christmas card messages you can copy, sorted by who they're for, plus gift tag lines and ways to sign off. Tap Copy, paste it in, add a name.</p>
<p class="answer">The short answer: start with their name, add one personal line (a memory, a thank-you or a wish for the new year), then a warm sign-off. For example: "Merry Christmas, Jo. Thank you for every Sunday coffee this year. Here's to many more. Love, Sam."</p></div>
<nav class="chips cm-jump" aria-label="Jump to">${jump}</nav>
<div class="cm" id="cm-tool">
${CM.sections.slice(0, 4).map(sec).join("\n")}
${gifts}
${CM.sections.slice(4).map(sec).join("\n")}
</div>
<div class="prose"><h2>Quick answers</h2>
${faq.map(([q, a]) => `<h3>${escH(q)}</h3><p>${escH(a)}</p>`).join("\n")}
<p>Sending cards by mail? Check the <a href="christmas-shipping-deadlines.html">Christmas shipping deadlines</a>. Doing a gift exchange? Try the free <a href="secret-santa-generator.html">Secret Santa generator</a>.</p></div>
<script src="assets/cards.js?v=${ver("cards.js")}" defer></script>`
    });
  })(),
  "list.html": layout({
    file: "list.html", page: "mylist", robots: "noindex,follow", title: `Your gift list | ${SITE}`,
    desc: "Save trending gift ideas and share the list with one link.",
    body: `<div class="page-head prose" id="mylist-head"><h1>Your gift list</h1></div>
<div class="grid" id="list"></div>`
  }),
  "contact.html": layout({
    file: "contact.html", page: "static", title: `Contact | ${SITE}`,
    desc: "Contact HotGiftList with questions, corrections or partnership requests.",
    body: `<div class="page-head prose"><h1>Contact</h1></div><div class="prose">
<p>Spotted a wrong price, a broken link or a gift that doesn't belong? Want to suggest something we're missing? Email <a href="mailto:hello@hotgiftlist.com">hello@hotgiftlist.com</a>. We read everything and fix errors quickly.</p>
<p>For press and data requests, our daily rankings are available as the <a href="trend-index/">HotGiftList Trend Index</a>. Please cite "HotGiftList Trend Index" with the date.</p>
<p>To stop price-drop alert emails, use the unsubscribe link at the bottom of any email.</p></div>`
  }),
  "disclosure.html": layout({
    file: "disclosure.html", page: "static", title: `Affiliate disclosure | ${SITE}`,
    desc: `How ${SITE} makes money: some store links are affiliate links that may earn us a commission at no extra cost to you. Commissions never decide what ranks.`,
    body: `<div class="page-head prose"><h1>Affiliate disclosure</h1></div><div class="prose">
<p>${SITE} is reader-supported. Some links on this site are affiliate links: if you click one and make a purchase, we may earn a commission from the retailer or an affiliate network such as Skimlinks or impact.com, at no additional cost to you.</p>
<p>Commissions never decide what ranks. Our lists are ordered by trend data, and we link to several stores so you can compare prices. This site may also show advertising.</p></div>`
  }),
  "privacy.html": layout({
    file: "privacy.html", page: "static", title: `Privacy | ${SITE}`,
    desc: `What ${SITE} collects (no accounts; your email only if you ask for price alerts), the analytics we use, and how to opt out of personalized ads.`,
    body: `<div class="page-head prose"><h1>Privacy policy</h1></div><div class="prose">
<p>We don't ask you to create an account. If you sign up for price-drop alerts, we collect your email address through our email provider, Kit, only to send those alerts; every email has an unsubscribe link, and you can ask us to delete your address at hello@hotgiftlist.com. Like most websites, we and our partners may use cookies and similar technologies for analytics, to measure affiliate referrals, and to show advertising.</p>
<p>Third-party vendors, including Google, may use cookies to serve ads based on your prior visits to this or other websites. You can opt out of personalized advertising at <a href="https://www.google.com/settings/ads">Google Ads Settings</a>.</p>
<p>We measure visits with Google Analytics, Microsoft Clarity and Cloudflare Web Analytics to see which pages and gift ideas people find useful. Clarity records how visitors scroll and click (with text you type masked) so we can fix confusing pages. Google Analytics uses cookies and collects data such as pages viewed, approximate location and device type; it does not tell us who you are. You can opt out with the <a href="https://tools.google.com/dlpage/gaoptout">Google Analytics opt-out add-on</a>. Lists you save on this site (your gift list and planner) stay in your own browser and are never sent to us.</p>
<p>When you click a product link you leave ${SITE}, and the retailer's own privacy policy applies.</p></div>`
  }),
  "404.html": layout({
    file: "404.html", page: "static", title: `Not found | ${SITE}`, robots: "noindex",
    body: `<div class="hero"><h1>That page wandered off.</h1><p class="lede"><a href="index.html">Back to the hottest gifts</a></p></div>`
  })
};

for (const [name, html] of Object.entries(pages)) writeFileSync(join(root, name), html);
console.log("Wrote", Object.keys(pages).length, "pages");

// One static, indexable page per gift: /gift/<id>/ (app.js hydrates the full product page on top).
// Pages for gifts that drop off the list are left in place; app.js shows "That gift moved on" for them,
// and they are no longer listed in the sitemap.
const data = JSON.parse(readFileSync(join(root, "data", "gifts.json"), "utf8"));
// The browser copy of the gift list: only the fields the site's scripts read, without indentation. gifts.json keeps
// every pipeline field (model signals, photo audit trail, check dates) and had grown to ~400 KB; every page loads this.
{
  const DROP = ["imageHi", "imageLow", "imageTitle", "imageChecked", "imageHiChecked", "shoppingChecked", "basePrice", "source", "rating"];
  const DROP_TREND = ["youtube", "wiki", "gsc", "lastSeen"];
  const slim = data.gifts.map((g) => {
    const o = { ...g };
    for (const k of DROP) delete o[k];
    if (g.trend) { o.trend = { ...g.trend }; for (const k of DROP_TREND) delete o.trend[k]; }
    return o;
  });
  writeFileSync(join(root, "data", "site-gifts.json"), JSON.stringify({ updated: data.updated, feeds: data.feeds, gifts: slim }));
}
// Similar gifts from scripts/similar.mjs (embedding model); empty if it has not run.
const SIMILAR = (() => { try { return JSON.parse(readFileSync(join(root, "data", "similar.json"), "utf8")); } catch { return {}; } })();
// Daily price checks (scripts/price-history.mjs): [[date, price, lowestStorePrice, storesWithPrice], ...]
const HIST = existsSync(join(root, "data", "price-history.json")) ? JSON.parse(readFileSync(join(root, "data", "price-history.json"), "utf8")).items || {} : {};
// A gift page is offered to search engines only once it carries data of its own: 14+ days of price history
// and prices from at least two stores. Until then it is noindex,follow and left out of the sitemap
// (Google's thin-affiliate and scaled-content policies; see the growth strategy report).
const priceStores = (g) => new Set((g.offers || []).filter((o) => o.price != null).map((o) => o.retailer)).size;
// Also indexable sooner (the owner, 2026-12-02: waiting 14 days missed the December peak): a gift with its own written
// description (not the generic "A top-rated pick right now: 4.6★..." line), a real photo and at least one
// store price we checked ourselves. Generic-blurb gifts stay noindex until they get a real description.
const GENERIC_BLURB = /^(A top-rated pick right now|A less-expected find that shoppers rate|A Korean skincare favorite that shoppers rate|From a popular clean-beauty brand, rated|Popping up across)/;
const checkedPrice = (g) => (g.offers || []).some((o) => o.verified && o.price != null);
// URLs already listed in the sitemap on an earlier day (data/lastmod.json, written at the end of this script).
const LASTMOD = join(root, "data", "lastmod.json");
let lastmods = {}; try { lastmods = JSON.parse(readFileSync(LASTMOD, "utf8")); } catch {}
// Once a live gift page has been offered to search engines it stays indexable: flipping it back to noindex
// when a blurb or a checked price lapses for a day makes Search Console report "Excluded by 'noindex' tag"
// for a URL it found in our sitemap (Search Console email, 2026-12-13).
const qualifies = (g) => !!lastmods[`/gift/${g.id}/`]
  || ((HIST[g.id] || []).length >= 14 && priceStores(g) >= 2)
  || (!!g.blurb && !GENERIC_BLURB.test(g.blurb) && /^https:/.test(g.image || "") && g.price != null && checkedPrice(g));
function priceHistory(g) {
  const h = (HIST[g.id] || []).slice(-90);
  if (h.length < 7) return "";
  const ps = h.map((r) => r[1]), last30 = ps.slice(-30), now = ps[ps.length - 1];
  const sorted = last30.slice().sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)];
  const lo = sorted[0], hi = sorted[sorted.length - 1];
  let lowestRun = 0; for (let i = ps.length - 2; i >= 0 && now <= ps[i]; i--) lowestRun++;
  const W = 300, H = 60, min = Math.min(...ps), max = Math.max(...ps), span = max - min || 1;
  const pts = ps.map((p, i) => `${Math.round(i / (ps.length - 1) * W)},${Math.round(H - 4 - (p - min) / span * (H - 8))}`).join(" ");
  const lines = [`Over the last ${last30.length} days of our daily checks it ranged from ${money(lo)} to ${money(hi)}, with a typical price of ${money(med)}.`];
  if (now <= med * 0.9) lines.push(`Today's price, about ${money(now)}, is ${Math.round((1 - now / med) * 100)}% under that typical price.`);
  else if (now >= med * 1.1) lines.push(`Today's price, about ${money(now)}, is above its typical price, so it may be worth waiting or comparing stores.`);
  else lines.push(`Today's price, about ${money(now)}, is close to its typical price.`);
  if (lowestRun >= 7 && now < med) lines.push(`That is the lowest we have seen in ${lowestRun + 1} days.`);
  return `<h2>Price history</h2>
<svg class="pricechart" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="Daily price over the last ${ps.length} days"><polyline fill="none" stroke="currentColor" stroke-width="2" points="${pts}"/></svg>
<p>${escH(lines.join(" "))}</p>`;
}
const WHO = { kids: ["Kids", "kids.html", "kids"], her: ["Women", "her.html", "her"], him: ["Men", "him.html", "him"] };
const YEAR = new Date().getUTCFullYear();

// Shopping-discovered gifts arrive with only a "trending" tag; infer interest tags from the name
// (build-time only, so the data file stays as the pipeline wrote it).
const TAG_RULES = [
  ["tech", /speaker|headphone|earbud|keyboard|mouse\b|smartwatch|watch|kindle|tablet|ipad|camera|console|bluetooth|charger|airpods|projector|hume band|digital pet/i],
  ["games", /\bgame\b|tapple|tcg|puzzle|uno\b|card game/i],
  ["plush", /plush|jellycat|teddy|stuffed|\bbear\b/i],
  ["interactive", /interactive|digital pet|bitzee|teeter|popper/i],
  ["pretend-play", /play ?set|dentist|doctor kit|pretend/i],
  ["building", /fort builder|lego|magna|blocks|building/i],
  ["stem", /fort builder|stem|coding|robot|science/i],
  ["kitchen", /dutch oven|kettle|\bmug\b|skillet|cookware|blender|espresso|coffee|le creuset/i],
  ["home", /dutch oven|le creuset|candle|lamp|throw\b|blanket/i],
  ["beauty", /laneige|lip|serum|skincare|makeup|moistur|sheet mask/i],
  // K-beauty and clean beauty (the owner, 2026-11-30: focus some content here). Brand lists, not claims about formulas.
  ["kbeauty", KBEAUTY],
  ["clean-beauty", CLEAN],
  ["fragrance", /eau de|parfum|cologne|perfume|sauvage/i],
  ["cozy", /ugg|slipper|blanket|robe|tasman|fleece/i],
  ["fashion", /ugg|sneaker|boot|tasman|hoodie|jacket/i],
  ["fitness", /hume|fitness|whoop|gym|yoga|dumbbell|massage gun/i],
  ["wellness", /hume|massage|sleep|meditat/i],
  ["sensory", /teeter|popper|fidget|sensory/i],
  // Less-expected finds for the Unique gifts guide: clever or unusual products, not the usual bestsellers.
  ["unique", /camp snap|cs-8|screen-free|chompsaw|slushi|hume band|bitzee|digital pet|teeter popper|fort builder|ember mug|carver mat|skylight|loop quiet|nebula capsule|sunrise alarm|digital picture frame/i]
];
for (const g of data.gifts) {
  const t = new Set(g.tags || []);
  for (const [tag, re] of TAG_RULES) if (re.test(`${g.brand || ""} ${g.name}`)) t.add(tag);
  if (g.source === "shopping" && beautyBrand(g.name)) g.brand = beautyBrand(g.name);
  // Beauty niche tags follow the brand lists only, never the search query that found the gift.
  for (const [tag, re] of [["kbeauty", KBEAUTY], ["clean-beauty", CLEAN]]) if (!re.test(`${g.brand || ""} ${g.name}`)) t.delete(tag);
  g.tags = [...t];
}
// Data-driven answers for guide FAQs (built from today's ranking, so they change as the list does).
const VDAY_WHEN = ["When is Valentine's Day 2027?", "Sunday, February 14, 2027. Galentine's Day, for celebrating friends, is the day before: Saturday, February 13."];
const VDAY_ORDER = ["When should I order Valentine's Day gifts?", "By early February for most gifts. Standard shipping often takes 3 to 7 days, and engraved or personalized items can take two weeks or more, so order those in January."];
const cheapestTop = (items, max) => items.filter((g) => g.price != null && g.price <= max)[0];
function partnerAnswer(items, who, newer, longer) {
  const small = cheapestTop(items, 50), big = items.find((g) => g.price != null && g.price >= 100);
  const parts = [];
  if (small) parts.push(`For ${newer}, a well-chosen gift under $50 like ${small.name} (about $${Math.round(small.price)}) keeps it thoughtful without pressure.`);
  if (big) parts.push(`For ${longer}, a treat ${who === "her" ? "she" : "he"} wouldn't buy ${who === "her" ? "herself" : "himself"}, like ${big.name} (about $${Math.round(big.price)}), lands well.`);
  return parts.join(" ") || "Pick something they use every day and buy the nicer version.";
}
function budgetAnswer(items) {
  const ps = items.map((g) => g.price).filter((x) => x != null).sort((a, b) => a - b);
  if (!ps.length) return "There is no right amount. Pick a budget you're comfortable with and choose the best gift inside it.";
  return `There's no right amount. In this guide, prices run from about $${Math.round(ps[0])} to $${Math.round(ps[ps.length - 1])}, with half the picks under $${Math.round(ps[Math.floor(ps.length / 2)])}. A thoughtful gift at any price beats an expensive generic one.`;
}
// Top picks per price band, written as plain HTML so search engines and AI answers can lift it.
function budgetBands(items) {
  const bands = [["Under $25", 0, 25], ["$25 to $50", 25, 50], ["$50 to $100", 50, 100], ["$100 and up", 100, 1e9]]
    .map(([label, lo, hi]) => [label, items.filter((g) => g.price != null && g.price > lo && g.price <= hi).slice(0, 3)]).filter(([, xs]) => xs.length);
  if (bands.length < 2) return "";
  return `<section class="prose"><h2>Top picks by budget</h2><ul>${bands.map(([label, xs]) => `<li><b>${label}:</b> ${xs.map((g) => `<a href="gift/${g.id}/">${escH(g.name)}</a> (about $${Math.round(g.price)})`).join(", ")}</li>`).join("")}</ul></section>`;
}
// Evergreen gift guides: each targets one search ("gifts under $25", "tech gifts for him"...).
// The ranked list is written into the HTML so search engines see it; app.js upgrades it to the card grid.
const GUIDES = [
  { slug: "gifts-under-25", h1: "Best gifts under $25", max: "25",
    intro: "Cheap does not have to look cheap. These are the most-wanted gifts under $25 right now, ranked by how much buzz they are getting across gift guides and shopping trends this week. Perfect for stockings, coworkers, Secret Santa and teachers." },
  { slug: "gifts-under-50", h1: "Best gifts under $50", max: "50",
    intro: "The sweet spot for most gift lists. Every pick here is under $50 and trending right now, so you get something that feels thoughtful without blowing the budget." },
  { slug: "gifts-under-100", h1: "Best gifts under $100", max: "100",
    intro: "Gifts that feel like a real treat, all under $100. Ranked daily by what people are actually searching for and talking about." },
  { slug: "gifts-for-her-under-50", h1: "Gifts for her under $50", cat: "her", max: "50",
    intro: "Trending gifts for your wife, girlfriend, mom or best friend, all under $50. Beauty favorites, cozy upgrades and little luxuries she will actually use." },
  { slug: "gifts-for-him-under-50", h1: "Gifts for him under $50", cat: "him", max: "50",
    intro: "Trending gifts for your husband, boyfriend, dad or brother, all under $50. Practical gear, gadgets and upgrades he would not buy for himself." },
  { slug: "luxury-gifts-for-her", h1: "Luxury gifts for her", cat: "her", max: "200+",
    intro: "When it needs to be special. The most-wanted splurge gifts for her right now, $200 and up, from designer favorites to the tech everyone is asking for." },
  { slug: "luxury-gifts-for-him", h1: "Luxury gifts for him", cat: "him", max: "200+",
    intro: "Big-ticket gifts he will remember. The most-wanted splurges for him right now, $200 and up." },
  { slug: "tech-gifts-for-him", h1: "Tech gifts for him", cat: "him", tag: "tech",
    intro: "The gadgets topping this year's gift guides, ranked by real-time buzz. Headphones, smart gear and upgrades for the guy who has everything." },
  { slug: "beauty-gifts-for-her", h1: "Beauty gifts for her", cat: "her", tag: "beauty",
    intro: "The skincare, makeup and fragrance sets everyone is talking about right now, ranked by how fast they are trending." },
  { slug: "stocking-stuffers", h1: "Best stocking stuffers", tag: "stocking-stuffer",
    intro: "Small, fun and genuinely wanted. The trending stocking stuffers for kids and adults this season." },
  { slug: "unique-gifts", h1: "Unique gifts", tags: ["unique", "novelty", "quirky", "gadget"],
    intro: "Gifts they haven't already seen everywhere: clever gadgets, unusual finds and well-reviewed surprises, refreshed as new ones start trending. Good for the person who has everything." },
  { slug: "cozy-gifts", h1: "Cozy gifts", tag: "cozy",
    intro: "Soft, warm and made for staying in. The coziest gifts trending right now, from loungewear to blankets." },
  { slug: "fitness-gifts", h1: "Fitness and wellness gifts", tag: "fitness",
    intro: "Gifts for the gym regular, the runner and anyone with a health goal for the new year, ranked by what is trending." },
  { slug: "home-gifts", h1: "Gifts for the home", tag: "home",
    intro: "Kitchen upgrades, decor and home gadgets people are adding to their wish lists right now." },
  { slug: "games-gifts", h1: "Best games to gift", tag: "games",
    intro: "Board games, party games and play-together gifts that are trending this season. Great for families and game nights." },
  { slug: "gifts-for-kids-ages-3-5", h1: "Best gifts for kids ages 3 to 5", cat: "kids", age: "3-5",
    intro: "The toys preschoolers are asking for this year, ranked by daily buzz across hot-toy lists and parent gift guides." },
  { slug: "gifts-for-kids-ages-6-8", h1: "Best gifts for kids ages 6 to 8", cat: "kids", age: "6-8",
    intro: "Trending toys and gifts for 6, 7 and 8 year olds, from the characters they love to building and creative sets." },
  { slug: "gifts-for-kids-ages-9-12", h1: "Best gifts for kids ages 9 to 12", cat: "kids", age: "9-12",
    intro: "The gifts tweens actually want right now: tech, building sets, games and screen-free cameras." },
  { slug: "gifts-for-toddlers", h1: "Best gifts for toddlers", cat: "kids", ages: ["0-2", "3-5"],
    intro: "The toys little ones are reaching for this year, from giggling plush to pretend-play sets, ranked by what parents are buying right now." },
  { slug: "gifts-for-kids-under-25", h1: "Best gifts for kids under $25", cat: "kids", max: "25",
    intro: "Kid-approved gifts that do not cost much: trending toys, games and stocking stuffers, all under $25." },
  { slug: "gifts-for-kids-under-50", h1: "Best gifts for kids under $50", cat: "kids", max: "50",
    intro: "The toys kids are asking for this season, all under $50 and ranked by daily buzz." },
  { slug: "gifts-for-her-under-100", h1: "Gifts for her under $100", cat: "her", max: "100",
    intro: "Thoughtful, trending gifts for her that feel special without crossing $100." },
  { slug: "gifts-for-him-under-100", h1: "Gifts for him under $100", cat: "him", max: "100",
    intro: "The gifts guys are actually asking for, all under $100: gear, gadgets and everyday upgrades." },
  { slug: "tech-gifts-for-her", h1: "Tech gifts for her", cat: "her", tags: ["tech"],
    intro: "Smart, beautiful gadgets she will use every day, ranked by how fast they are trending." },
  { slug: "tech-gifts", h1: "Best tech gifts", tags: ["tech"],
    intro: "The gadgets everyone wants this year, for her, for him and for the kids, ranked by real-time buzz." },
  { slug: "gifts-for-gamers", h1: "Gifts for gamers", tags: ["games"], kw: /switch|quest|console|tcg|game/i,
    intro: "Consoles, VR, trading cards and game-night favorites that gamers are asking for right now." },
  { slug: "self-care-gifts", h1: "Self-care and wellness gifts", tags: ["wellness", "sleep", "beauty"],
    intro: "Gifts that say slow down: sleep upgrades, recovery tools and spa-at-home favorites trending this season." },
  { slug: "kitchen-gifts", h1: "Best kitchen gifts", tags: ["kitchen"], kw: /kettle|mug|dutch oven|french press|pizza oven|slush/i,
    intro: "For the home cook and the host: the kitchen gifts people are adding to their wish lists right now." },
  { slug: "fragrance-gifts", h1: "Best fragrance gifts", tags: ["fragrance"], kw: /parfum|toilette|cologne|perfume|fragrance/i,
    intro: "The perfumes and colognes everyone is talking about this season, for her and for him." },
  { slug: "outdoor-gifts", h1: "Gifts for outdoor lovers", tags: ["outdoors"],
    intro: "Gear for camping, the backyard and life on the go, ranked by what is trending now." },
  { slug: "sleep-gifts", h1: "Gifts for better sleep", tags: ["sleep", "sleepwear"], kw: /pajama|sleep|blanket|slipper/i,
    intro: "Pajamas, sunrise alarms and cozy upgrades for the person who needs more rest." },
  { slug: "stem-toys", h1: "Best STEM and building toys", cat: "kids", tags: ["stem", "building", "lego"],
    intro: "Building sets, engineering kits and hands-on STEM toys that keep kids busy and learning." },
  { slug: "hottest-toys-2026", h1: "Hottest toys of 2026", cat: "kids", limit: 25, stock: true,
    intro: "The toys kids are asking for most this Christmas, ranked every morning from Google searches, news and gift-guide mentions. The table shows the store prices we confirmed today, so you can grab the hot ones before they sell out." },
  // Valentine's 2027: live early so Google and Pinterest can pick them up before the February peak.
  { slug: "valentines-day-gifts-for-her", h1: "Valentine's Day gifts for her", cat: "her", year: 2027,
    tags: ["romantic", "jewelry", "fragrance", "beauty", "sentimental", "sleepwear", "cozy"],
    intro: "Valentine's gifts she'll actually use: jewelry, fragrance, beauty favorites and cozy upgrades that people are buying right now. Ranked every morning from searches and gift-guide mentions, with today's prices.",
    faq: (gd) => [VDAY_WHEN, VDAY_ORDER,
      ["What should I get my wife or girlfriend for Valentine's Day?", partnerAnswer(gd.items, "her", "a girlfriend", "a wife or long-term partner")]],
    more: () => `<h2>How to pick a Valentine's gift she'll love</h2>
<p>Think about what she uses every day and buy the nicer version she wouldn't buy for herself: a better pajama set, a fragrance she already wears, or a beauty favorite in a gift set. Jewelry and sentimental gifts land best when they're simple and personal; engraving and custom pieces need extra time, so order those in January. Pair any gift with a handwritten card, which matters more than the price.</p>
<p>Shopping for him too? See <a href="guides/valentines-day-gifts-for-him/">Valentine's Day gifts for him</a>. Celebrating friends? Try <a href="guides/galentines-day-gifts/">Galentine's Day gifts</a>.</p>` },
  { slug: "valentines-day-gifts-for-him", h1: "Valentine's Day gifts for him", cat: "him", year: 2027,
    tags: ["romantic", "fragrance", "grooming", "sentimental", "cozy", "audio", "experience", "food"],
    intro: "Valentine's gifts for your husband or boyfriend that go beyond a card: cologne, grooming upgrades, cozy pieces and things he'll use every day. Ranked every morning from what people are searching for and buying.",
    faq: (gd) => [VDAY_WHEN, VDAY_ORDER,
      ["What should I get my husband or boyfriend for Valentine's Day?", partnerAnswer(gd.items, "him", "a boyfriend", "a husband or long-term partner")]],
    more: () => `<h2>How to pick a Valentine's gift he'll actually use</h2>
<p>Most men say they want nothing, then use a good gift every day. Upgrade something he already relies on: his headphones, his cologne, his coffee setup or the hoodie he wears to death. If he's hard to shop for, an experience you do together (a class, a dinner, a weekend away) beats another gadget. Add a card that says why you picked it.</p>
<p>Shopping for her too? See <a href="guides/valentines-day-gifts-for-her/">Valentine's Day gifts for her</a>.</p>` },
  { slug: "galentines-day-gifts", h1: "Galentine's Day gifts", cat: "her", max: "30", year: 2027,
    tags: ["beauty", "cozy", "wellness", "stocking-stuffer", "self-care", "fragrance"],
    desc: "Little luxuries for your best friends, all under $30: beauty minis, cozy treats and self-care picks. {n} picks, updated daily.",
    intro: "Little luxuries for your best friends, all under $30: beauty minis, cozy treats and self-care picks that make Galentine's feel special without breaking the budget.",
    faq: () => [["When is Galentine's Day 2027?", "Saturday, February 13, 2027, the day before Valentine's Day. It started as a joke on the TV show Parks and Recreation in 2010 and is now a real tradition of celebrating your friends."],
      ["How much should I spend on a Galentine's gift?", "Most people keep it small, around $10 to $30 per friend, especially when buying for a group. Everything in this guide is under $30."]],
    more: () => `<h2>Galentine's gift ideas for a group</h2>
<p>Buying for several friends? Pick one gift and give everyone the same thing in different colors or scents, which keeps it fair and easy. Beauty minis, lip balms and cozy socks work well because they suit almost anyone. Planning a brunch instead? Put the budget toward the table and give a small favor to each guest.</p>
<p>Shopping for a partner too? See <a href="guides/valentines-day-gifts-for-her/">Valentine's Day gifts for her</a> and <a href="guides/valentines-day-gifts-for-him/">for him</a>.</p>` },
  { slug: "interactive-toys", h1: "Best interactive toys", cat: "kids", tags: ["interactive", "plush"],
    intro: "Toys that talk, giggle, hatch and react: the interactive toys kids are most excited about this year." },
  { slug: "white-elephant-gifts", h1: "White elephant gift ideas", cats: ["her", "him"], max: "40",
    intro: "Crowd-pleasing white elephant and Secret Santa gifts everyone will fight over, all under $40.",
    more: () => `<h2>Running the game?</h2><p>Our free <a href="white-elephant-game.html">white elephant game helper</a> shuffles the turn order, counts steals and locks gifts, with the rules in plain English.</p>` },
  { slug: "cyber-monday-gift-deals", h1: "Cyber Monday gift deals", deal: true, keep: true, until: "2026-12-07", moved: "gift-deals",
    intro: "Trending gifts with a verified price drop right now. A drop counts only when the price is at least 10% under its own 30-day typical price from our daily checks, or a major store has marked it down from its own regular price. Ranked by how much buzz each gift has this week. Prices move fast during Cyber Monday week, so check the store before you buy." },
  { slug: "gift-deals", h1: "Trending gifts on sale", deal: true, keep: true,
    intro: "Trending gifts with a verified price drop right now. A drop counts only when the price is at least 10% under its own 30-day typical price from our daily checks, or a major store has marked it down from its own regular price. We never compare against an inflated list price. Ranked by buzz, checked every morning." },
  // December searches (peak Dec 1-24): Secret Santa, coworkers, stocking stuffers by who, last-minute.
  { slug: "secret-santa-gifts-under-25", h1: "Secret Santa gifts under $25", cats: ["her", "him"], max: "25",
    desc: "Drew a name with a $25 limit? Trending gifts that land well with almost anyone: small luxuries, clever gadgets and treats. {n} picks, updated daily.",
    intro: "Drew a name and have a $25 limit? These are the trending gifts that land well with almost anyone, all under $25: small luxuries, clever gadgets and treats people actually use. Ranked daily by what's getting the most buzz.",
    faq: () => [["What is a good Secret Santa gift for someone you don't know well?", "Pick something useful and neutral: a cozy item, a good mug or tumbler, a game, or a treat. Skip anything personal like fragrance or clothing sizes. Every pick here is trending with a broad crowd."],
      ["What if our limit is lower than $25?", "See our trending gifts under $25 sorted by price, or try stocking stuffers for adults, which are mostly under $20."]],
    more: () => `<h2>Still need to draw names?</h2><p>Use our free <a href="secret-santa-generator.html">Secret Santa generator</a>: everyone gets a private link showing who they're buying for, with gift ideas under your budget. No sign-up or emails. Then have everyone fill in a <a href="secret-santa-wish-list.html">Secret Santa wish list</a> so their Santa knows what they like.</p>` },
  { slug: "gifts-for-coworkers", h1: "Gifts for coworkers", cats: ["her", "him"], max: "35",
    intro: "Office-friendly gifts that feel thoughtful without being personal, all under $35. Good for teammates, your boss, the office gift exchange and anyone you only know from meetings." },
  { slug: "stocking-stuffers-for-adults", h1: "Stocking stuffers for adults", cats: ["her", "him"], max: "30",
    intro: "Grown-up stocking stuffers that aren't junk: trending beauty minis, gadgets and little upgrades, all under $30, ranked by this week's buzz." },
  { slug: "stocking-stuffers-for-kids", h1: "Stocking stuffers for kids", cat: "kids", max: "25",
    intro: "The small toys and treats kids are asking for this year, all under $25 and small enough for a stocking. Ranked by what's trending with kids and parents right now." },
  { slug: "last-minute-gifts", h1: "Last-minute gifts", bigbox: true, limit: 30,
    desc: "Running out of time? Trending gifts sold at big stores with fast shipping or same-day pickup. {n} picks, updated daily.",
    intro: "Running out of time? Every gift here is trending and sold at big stores like Amazon, Target, Walmart and Best Buy, where fast shipping or same-day pickup is usually an option. Check delivery dates at the store before you order.",
    faq: () => [["What is the last day to order Christmas gifts online?", `It depends on the carrier. ${SHIP_ANSWER} Stores need a day or two to pack, so order earlier than the carrier date. See our full table of Christmas shipping deadlines.`],
      ["What can I give if it's too late to ship?", "Buy online and pick up in store the same day at Target, Walmart or Best Buy, or send a digital gift: e-gift cards, subscriptions and experiences arrive by email, even on Christmas Eve."]],
    more: () => `<h2>Out of time?</h2>
<p>Check the <a href="christmas-shipping-deadlines.html">Christmas shipping deadlines</a> before you order, and use same-day pickup at big stores when delivery won't make it. If it's Christmas Eve, a <a href="digital-gifts.html">digital gift or e-gift card</a> arrives by email in minutes.</p>` },
  { slug: "gifts-for-her-who-has-everything", h1: "Gifts for her who has everything", cat: "her", tags: ["unique", "novelty", "quirky", "gadget"],
    desc: "Unusual, well-reviewed gifts for the woman who already owns the obvious, picked from this season's gift guides. {n} picks, updated daily.",
    intro: "For the woman who already owns the obvious: unusual, well-reviewed finds she probably hasn't seen yet, picked from this season's gift guides and shopping trends." },
  { slug: "gifts-for-him-who-has-everything", h1: "Gifts for him who has everything", cat: "him", tags: ["unique", "novelty", "quirky", "gadget"],
    intro: "For the guy who buys whatever he wants: clever, less-expected gifts he probably doesn't own yet, picked from this season's gift guides and shopping trends." },
  { slug: "gifts-for-wife", h1: "Gifts for your wife", cat: "her", seasonal: true, limit: 20,
    tags: ["romantic", "jewelry", "sentimental", "cozy", "sleepwear", "sleep", "fragrance", "wellness", "beauty", "home"],
    intro: "Trending gifts for your wife, picked for the things she uses every day: cozy upgrades, beauty favorites, fragrance and little luxuries she'd never buy herself. Ranked every morning from searches and gift-guide mentions.",
    faq: (gd) => [["What do you get a wife who has everything?", `Upgrade something she already loves rather than adding something new. Right now the most popular pick is ${gd.items[0] ? gd.items[0].name : "a cozy upgrade"}. For more unusual ideas, see gifts for her who has everything.`],
      ["How much should I spend on a gift for my wife?", budgetAnswer(gd.items)]],
    more: () => `<h2>More ideas for her</h2><p>Browse every <a href="her.html">trending gift for her</a>, or narrow it down: <a href="guides/gifts-for-her-under-50/">under $50</a>, <a href="guides/luxury-gifts-for-her/">luxury splurges</a>, <a href="guides/gifts-for-her-who-has-everything/">for the woman who has everything</a>. Planning ahead? See <a href="guides/valentines-day-gifts-for-her/">Valentine's Day gifts for her</a>.</p>` },
  { slug: "gifts-for-husband", h1: "Gifts for your husband", cat: "him", seasonal: true, limit: 20,
    tags: ["tech", "grooming", "cozy", "kitchen", "entertaining", "outdoors", "fitness", "audio", "fragrance", "travel"],
    intro: "Trending gifts for your husband that he'll actually use: gadgets, grooming, kitchen and outdoor gear, and cozy upgrades. Ranked every morning from what people are searching for and buying.",
    faq: (gd) => [["What do you get a husband who says he wants nothing?", `Replace something he uses every day with a better version. Right now the most popular pick is ${gd.items[0] ? gd.items[0].name : "a tech upgrade"}. For less-expected ideas, see gifts for him who has everything.`],
      ["How much should I spend on a gift for my husband?", budgetAnswer(gd.items)]],
    more: () => `<h2>More ideas for him</h2><p>Browse every <a href="him.html">trending gift for him</a>, or narrow it down: <a href="guides/gifts-for-him-under-50/">under $50</a>, <a href="guides/tech-gifts-for-him/">tech gifts</a>, <a href="guides/gifts-for-him-who-has-everything/">for the guy who has everything</a>. Planning ahead? See <a href="guides/valentines-day-gifts-for-him/">Valentine's Day gifts for him</a>.</p>` },
  // Evergreen occasions: searched all year, so they carry traffic after the holidays.
  { slug: "birthday-gifts-for-her", h1: "Birthday gifts for her", cat: "her", limit: 40,
    tags: ["beauty", "jewelry", "fragrance", "wellness", "tech", "fashion", "experience", "sentimental", "cozy"],
    intro: "Birthday gifts she'll actually use, from beauty favorites and jewelry to the gadgets and cozy upgrades people are buying right now. Ranked every morning from searches and gift-guide mentions, with today's prices.",
    faq: (gd) => [["What is a good birthday gift for her?", `Something she uses every day, in a nicer version than she'd buy herself. The most popular pick in our data right now is ${gd.items[0] ? gd.items[0].name : "a beauty favorite"}.`],
      ["What do you get a woman for her birthday who has everything?", "An experience (a class, a spa day, a dinner out), a refill of something she already loves, or a small luxury she'd never buy herself. See our gifts for her who has everything."],
      ["What are the top 10 birthday gifts for her right now?", gd.items.length >= 10 ? `Today's top 10 in our data: ${gd.items.slice(0, 10).map((g) => g.name).join("; ")}. The list re-ranks every morning.` : "The list at the top of this page is ranked every morning from searches and gift-guide mentions."],
      ["How much should I spend on a birthday gift for her?", budgetAnswer(gd.items)]],
    more: () => `<h2>More birthday ideas</h2><p>Shopping on a budget? See <a href="guides/gifts-for-her-under-50/">gifts for her under $50</a>. For a milestone birthday, try <a href="guides/luxury-gifts-for-her/">luxury gifts for her</a>. For your partner, see <a href="guides/gifts-for-wife/">gifts for your wife</a>.</p>` },
  { slug: "birthday-gifts-for-him", h1: "Birthday gifts for him", cat: "him", limit: 20,
    tags: ["tech", "grooming", "fitness", "outdoors", "kitchen", "audio", "games", "travel", "experience", "food"],
    intro: "Birthday gifts he'll actually use: gadgets, grooming, fitness and outdoor gear, and the everyday upgrades people are buying right now. Ranked every morning from what people are searching for and buying.",
    faq: (gd) => [["What is a good birthday gift for him?", `Upgrade something he already uses every day. The most popular pick in our data right now is ${gd.items[0] ? gd.items[0].name : "a tech upgrade"}.`],
      ["What do you get a man who says he wants nothing for his birthday?", "Something consumable or an experience: good coffee, a tasting, tickets, or a class you do together. See our gifts for him who has everything."]],
    more: () => `<h2>More birthday ideas</h2><p>On a budget? See <a href="guides/gifts-for-him-under-50/">gifts for him under $50</a>. For a milestone birthday, try <a href="guides/luxury-gifts-for-him/">luxury gifts for him</a>. For your partner, see <a href="guides/gifts-for-husband/">gifts for your husband</a>.</p>` },
  { slug: "anniversary-gifts", h1: "Anniversary gifts", cats: ["her", "him"], limit: 20,
    tags: ["romantic", "sentimental", "jewelry", "home", "experience", "travel", "cozy", "kitchen", "photography"],
    intro: "Anniversary gifts for your wife, husband or partner, from sentimental keepsakes to things you'll use together. Ranked every morning from what people are searching for and buying, with the traditional gift for each year below.",
    faq: () => [["What is the traditional gift for each anniversary year?", "1st paper, 2nd cotton, 3rd leather, 4th fruit or flowers, 5th wood, 10th tin or aluminum, 15th crystal, 20th china, 25th silver, 30th pearl, 40th ruby, 50th gold, 60th diamond. The full list is in the table on this page."],
      ["What is a good anniversary gift for a couple?", "Something you share: a trip, a class, a framed photo, or an upgrade for the home you both use every day."]],
    more: () => `<h2>Traditional anniversary gifts by year</h2><table class="ship"><thead><tr><th>Year</th><th>Traditional gift</th><th>Gift idea</th></tr></thead><tbody>${[
      [1, "Paper", "A framed print, concert tickets or a photo book"], [2, "Cotton", "Pajamas, a robe or nice bedding"], [3, "Leather", "A wallet, bag or watch strap"],
      [4, "Fruit and flowers", "A fruit club or a flower subscription"], [5, "Wood", "A cutting board, frame or keepsake box"], [6, "Iron", "A cast-iron skillet or Dutch oven"],
      [7, "Wool or copper", "A wool blanket or copper mugs"], [8, "Bronze", "A bronze bookend or jewelry"], [9, "Pottery", "Handmade mugs or a vase"],
      [10, "Tin or aluminum", "A camping set or engraved tin"], [11, "Steel", "A steel tumbler or knife set"], [12, "Silk or linen", "Silk pillowcases or linen sheets"],
      [13, "Lace", "Lace lingerie or table linens"], [14, "Ivory", "Ivory-colored decor or jewelry (no real ivory)"], [15, "Crystal", "Glassware or a crystal decanter"],
      [20, "China", "A fine dinnerware set"], [25, "Silver", "Silver jewelry or a silver frame"], [30, "Pearl", "Pearl earrings or a necklace"],
      [35, "Coral", "Coral-colored jewelry or a beach trip"], [40, "Ruby", "Ruby jewelry or red wine"], [45, "Sapphire", "Sapphire jewelry"],
      [50, "Gold", "Gold jewelry or a family party"], [55, "Emerald", "Emerald jewelry"], [60, "Diamond", "Diamond jewelry"]
    ].map(([y, t, idea]) => `<tr><td>${y}</td><td>${t}</td><td>${idea}</td></tr>`).join("")}</tbody></table>
<p>For more ideas see <a href="guides/gifts-for-wife/">gifts for your wife</a>, <a href="guides/gifts-for-husband/">gifts for your husband</a> and <a href="guides/valentines-day-gifts-for-her/">Valentine's Day gifts</a>.</p>` },
  { slug: "gifts-for-mom", h1: "Gifts for mom", cat: "her", tags: ["cozy", "home", "wellness", "sentimental", "kitchen", "sleep"],
    intro: "Trending gifts for mom: cozy upgrades, home favorites and little luxuries she would never buy herself." },
  { slug: "gifts-for-dad", h1: "Gifts for dad", cat: "him", tags: ["outdoors", "kitchen", "fitness", "grooming", "travel", "entertaining"],
    intro: "Trending gifts for dad: grilling and kitchen gear, fitness upgrades and everyday carry he will use for years." },
  // Beauty focus (the owner, 2026-11-30): K-beauty and clean beauty, fed by the kbeauty lane in data/shopping.json.
  { slug: "korean-skincare-gifts", h1: "Korean skincare gifts", cats: ["her", "him"], tags: ["kbeauty"],
    desc: "Korean skincare gifts people are buying right now: Laneige, COSRX, Beauty of Joseon and more. {n} picks with today's prices, updated daily.",
    intro: "K-beauty gifts that feel like a treat: lip masks, sheet masks, serums and full routine sets from the Korean brands people are searching for right now. Ranked every morning from searches and gift-guide mentions, with today's prices.",
    faq: (gd) => [["What is a good Korean skincare gift?", `A gift set lets her try a full routine without guessing skin type. Right now the most popular pick is ${gd.items[0] ? gd.items[0].name : "a lip sleeping mask set"}.`],
      ["Is Korean skincare good for sensitive skin?", "Many K-beauty lines focus on gentle, hydrating formulas, but ingredients vary by product. If you're unsure, pick a hydrating mask or lip care set, which suit most skin types, and keep the gift receipt."]],
    more: () => `<h2>More beauty ideas</h2><p>See <a href="guides/clean-beauty-gifts/">clean beauty gifts</a>, <a href="guides/beauty-gifts-for-her/">beauty gifts for her</a> and <a href="guides/self-care-gifts/">self-care gifts</a>.</p>` },
  { slug: "clean-beauty-gifts", h1: "Clean beauty gifts", cats: ["her", "him"], tags: ["clean-beauty"],
    desc: "Gift sets from popular clean-beauty brands, ranked daily by what people are buying. {n} picks with today's prices.",
    intro: "Gifts from the clean-beauty brands people are searching for right now: lip treatments, skincare sets and body care. Ranked every morning from searches and gift-guide mentions, with today's prices. Brands define clean differently, so check the ingredient list if she avoids something specific.",
    faq: (gd) => [["What counts as clean beauty?", "There is no legal definition. Most brands use it to mean they leave out a list of ingredients such as parabens, sulfates or synthetic fragrance, and each brand's list is different. Retailer programs like Clean at Sephora publish their own standards."],
      ["What is a good clean beauty gift?", `A gift set from a brand she already likes, or a small luxury like a lip treatment. Right now the most popular pick is ${gd.items[0] ? gd.items[0].name : "a lip butter balm"}.`]],
    more: () => `<h2>More beauty ideas</h2><p>See <a href="guides/korean-skincare-gifts/">Korean skincare gifts</a>, <a href="guides/beauty-gifts-for-her/">beauty gifts for her</a> and <a href="guides/self-care-gifts/">self-care gifts</a>.</p>` },
  // Recipient guides from Bing keyword research (Nov 30): boyfriend 1.5K, girlfriend 886, sister 650, brother 405 a quarter.
  { slug: "gifts-for-boyfriend", h1: "Gifts for your boyfriend", cat: "him", seasonal: true, limit: 20,
    tags: ["tech", "audio", "games", "fragrance", "fashion", "fitness", "romantic", "grooming", "outdoors"],
    intro: "Trending gifts for your boyfriend that he'll actually use: tech and audio upgrades, gaming, fragrance and gear for whatever he's into. Ranked every morning from what people are searching for and buying.",
    faq: (gd) => [["What do you get a boyfriend who has everything?", `Pick a better version of something he uses every day, or an experience you share. Right now the most popular pick is ${gd.items[0] ? gd.items[0].name : "a tech upgrade"}. For less-expected ideas, see gifts for him who has everything.`],
      ["How much should I spend on a gift for my boyfriend?", budgetAnswer(gd.items)]],
    more: () => `<h2>More ideas for him</h2><p>Browse every <a href="him.html">trending gift for men</a>, or narrow it down: <a href="guides/gifts-for-him-under-50/">under $50</a>, <a href="guides/tech-gifts-for-him/">tech gifts</a>, <a href="guides/gifts-for-gamers/">gifts for gamers</a>. Planning ahead? See <a href="guides/valentines-day-gifts-for-him/">Valentine's Day gifts for him</a>.</p>` },
  { slug: "gifts-for-girlfriend", h1: "Gifts for your girlfriend", cat: "her", seasonal: true, limit: 20,
    tags: ["romantic", "jewelry", "beauty", "fragrance", "fashion", "cozy", "tech", "wellness", "sleepwear"],
    intro: "Trending gifts for your girlfriend: beauty favorites, fragrance, cozy upgrades and the little luxuries she'd love but wouldn't buy herself. Ranked every morning from searches and gift-guide mentions.",
    faq: (gd) => [["What is a good gift for a girlfriend?", `Something personal she'll use often, in a nicer version than she'd buy herself. Right now the most popular pick is ${gd.items[0] ? gd.items[0].name : "a beauty favorite"}.`],
      ["How much should I spend on a gift for my girlfriend?", budgetAnswer(gd.items)]],
    more: () => `<h2>More ideas for her</h2><p>Browse every <a href="her.html">trending gift for women</a>, or narrow it down: <a href="guides/gifts-for-her-under-50/">under $50</a>, <a href="guides/beauty-gifts-for-her/">beauty gifts</a>, <a href="guides/luxury-gifts-for-her/">luxury splurges</a>. Planning ahead? See <a href="guides/valentines-day-gifts-for-her/">Valentine's Day gifts for her</a>.</p>` },
  { slug: "gifts-for-sister", h1: "Gifts for your sister", cat: "her", limit: 20,
    tags: ["beauty", "cozy", "fashion", "wellness", "fragrance", "tech", "home", "creative", "stocking-stuffer"],
    intro: "Trending gifts for your sister, whether she's into beauty, cozy nights in or the latest gadget. Ranked every morning from what people are searching for and buying, with today's prices.",
    faq: (gd) => [["What is a good gift for a sister?", `Something she'd enjoy but wouldn't splurge on herself. The most popular pick in our data right now is ${gd.items[0] ? gd.items[0].name : "a beauty favorite"}.`],
      ["How much should I spend on a gift for my sister?", budgetAnswer(gd.items)]],
    more: () => `<h2>More ideas for her</h2><p>See <a href="guides/gifts-for-her-under-50/">gifts for her under $50</a>, <a href="guides/self-care-gifts/">self-care gifts</a> and <a href="guides/stocking-stuffers-for-adults/">stocking stuffers for adults</a>.</p>` },
  { slug: "gifts-for-brother", h1: "Gifts for your brother", cat: "him", limit: 20,
    tags: ["tech", "games", "audio", "fitness", "outdoors", "fashion", "grooming", "stocking-stuffer"],
    intro: "Trending gifts for your brother: gadgets, gaming, fitness and outdoor gear he'll actually use. Ranked every morning from what people are searching for and buying, with today's prices.",
    faq: (gd) => [["What is a good gift for a brother?", `Something tied to what he already does a lot: games, sport, music or tech. The most popular pick in our data right now is ${gd.items[0] ? gd.items[0].name : "a tech upgrade"}.`],
      ["How much should I spend on a gift for my brother?", budgetAnswer(gd.items)]],
    more: () => `<h2>More ideas for him</h2><p>See <a href="guides/gifts-for-him-under-50/">gifts for him under $50</a>, <a href="guides/gifts-for-gamers/">gifts for gamers</a> and <a href="guides/stocking-stuffers-for-adults/">stocking stuffers for adults</a>.</p>` },
  // Holiday-season audiences fed by the teacher / grandparent / teen discovery lanes in data/shopping.json.
  // A guide only appears once it has 4+ gifts, so these stay hidden until the lanes find enough real products.
  { slug: "gifts-for-teachers", h1: "Gifts for teachers", cats: ["her", "him"], tag: "teacher", max: "40",
    desc: "Teacher gifts they'll actually use: {n} well-reviewed picks under $40, updated daily, plus how much to spend and what to write in the card.",
    intro: "Thoughtful, useful teacher gifts from a parent or a student, all under $40 and rated well by thousands of shoppers. Pair one with a short handwritten note: teachers say that's the part they keep.",
    faq: () => [["How much should I spend on a teacher gift?", "Most parents spend $10 to $25, and a class gift where several families chip in can go to $50 or more. Some schools cap what teachers may accept, so check the policy if you're planning something bigger."],
      ["What do teachers actually want for Christmas?", "Things they use every day (a good tumbler, cozy socks, a gift card for coffee or classroom supplies) and a personal note from the student. Skip mugs and apple-themed decor: most teachers already have plenty."],
      ["What should I write in a teacher's Christmas card?", "Thank them for something specific from this year. See our Christmas card messages for teachers for ready-to-copy ideas."]],
    more: () => `<h2>Add a note</h2><p>A few honest lines from your child means more than the gift. Copy one of our <a href="christmas-card-messages.html#teachers">Christmas card messages for teachers</a>.</p>` },
  { slug: "gifts-for-grandma", h1: "Gifts for grandma", cat: "her", tag: "grandparent",
    intro: "Trending gifts for grandma: cozy comforts, keepsakes and easy tech that keeps the family close, ranked by this week's buzz and well-reviewed by real buyers." },
  { slug: "gifts-for-grandpa", h1: "Gifts for grandpa", cat: "him", tag: "grandparent",
    intro: "Trending gifts for grandpa: comfort upgrades, hobby gear and simple gadgets he'll use every day, ranked by this week's buzz and well-reviewed by real buyers." },
  { slug: "gifts-for-teens", h1: "Gifts for teens", cat: "kids", tag: "teen",
    intro: "What teenagers actually want this year: trending tech, room upgrades and the viral picks teens are asking for, ranked daily from searches and gift-guide mentions." }
];
const byScore = (a, b) => ((b.trend && b.trend.score) || 0) - ((a.trend && a.trend.score) || 0);
const guideMatch = (gd) => data.gifts.filter((g) => {
  if (gd.cat && g.category !== gd.cat) return false;
  if (gd.cats && !gd.cats.includes(g.category)) return false;
  if (gd.age && g.ages !== gd.age) return false;
  if (gd.ages && !gd.ages.includes(g.ages)) return false;
  if (gd.tag && !(g.tags || []).includes(gd.tag)) return false;
  if (gd.tags || gd.kw) {
    const tagHit = (gd.tags || []).some((t) => (g.tags || []).includes(t));
    const kwHit = gd.kw ? gd.kw.test(`${g.brand || ""} ${g.name}`) : false;
    if (!tagHit && !kwHit) return false;
  }
  if (gd.bigbox && !(g.offers || []).some((o) => /^(Amazon|Target|Walmart|Best Buy)$/.test(o.retailer)) && !/^(Amazon|Target|Walmart|Best Buy)$/.test(g.retailer || "")) return false;
  if (gd.deal && !g.deal) return false;
  if (gd.max) {
    if (g.price == null) return false;
    if (gd.max === "200+") { if (g.price < 200) return false; }
    else if (g.price > parseFloat(gd.max)) return false;
  }
  return true;
}).sort(byScore);
// Price table for hot toys: store prices we confirmed in Google Shopping in the last 2 days. Our searches return only
// a few listings, so a missing store does NOT mean sold out: the copy never claims stock levels.
const stockTable = (items) => {
  const fresh = (o) => o.verified && o.price && o.checked && Date.now() - Date.parse(o.checked) < 2 * 864e5;
  const rows = items.map((g, i) => {
    const os = (g.offers || []).filter(fresh).sort((a, b) => a.price - b.price);
    return `<tr><td>${i + 1}</td><td><a href="gift/${g.id}/">${escH(g.name)}</a></td><td>${os.length ? os.map((o) => `${escH(o.retailer)} ${usd(o.price)}`).join(", ") : `<a href="gift/${g.id}/">Compare stores</a>`}</td><td>${os.length ? usd(os[0].price) : g.price != null ? `about ${usd(g.price)}` : "-"}</td></tr>`;
  }).join("\n");
  return `<section class="prose stock"><h2>Prices we confirmed today</h2><div class="trend-table"><table><thead><tr><th>#</th><th>Toy</th><th>Store prices seen</th><th>Lowest</th></tr></thead><tbody>
${rows}
</tbody></table></div><p class="note">Checked ${UPDATED} from Google Shopping listings. Hot toys sell out fast and prices change during the day, so check the store before you go.</p></section>`;
};
// A seasonal guide past its "until" date becomes a redirect (no noindex, see the gift stubs below) to its evergreen replacement.
for (const gd of GUIDES.filter((x) => x.until && NOW_ET > x.until && x.moved)) {
  mkdirSync(join(root, "guides", gd.slug), { recursive: true });
  writeFileSync(join(root, "guides", gd.slug, "index.html"), `<!doctype html><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="${ORIGIN}/guides/${gd.moved}/"><meta http-equiv="refresh" content="0; url=/guides/${gd.moved}/"><p><a href="/guides/${gd.moved}/">This guide has moved.</a></p>`);
}
const liveGuides = GUIDES.filter((gd) => !(gd.until && NOW_ET > gd.until))
  .map((gd) => ({ ...gd, items: guideMatch(gd).slice(0, gd.limit || 999) })).filter((gd) => gd.items.length >= 4 || gd.keep);
// A guide with under 4 gifts is noindex, unless it was already in the sitemap and still has 2+: a guide that dips
// for a day stays indexable rather than flipping to noindex under a URL search engines already know.
const thin = (gd) => gd.items.length < (lastmods[`/guides/${gd.slug}/`] ? 2 : 4);
writeFileSync(join(root, "index.html"), pages["index.html"].replace("<!--PERSONS-->", shopByPerson(new Set(liveGuides.filter((gd) => !thin(gd)).map((gd) => gd.slug)))));
// Women page niche (the owner, 2026-12-01): a clean and Korean beauty edit above the main list, fed by the kbeauty lane.
function beautyEdit(live) {
  // Only gifts with a store price we confirmed in the last 7 days, shown with that store, so every price here is checkable.
  const storePrice = (g) => (g.offers || []).filter((o) => o.verified && o.price && o.checked && Date.now() - Date.parse(o.checked) < 7 * 864e5).sort((a, b) => a.price - b.price)[0];
  const pick = (tag) => data.gifts.filter((g) => g.category === "her" && (g.tags || []).includes(tag) && storePrice(g)).sort(byScore);
  const cols = [
    ["kbeauty", "korean-skincare-gifts", "Korean skincare", "Lip masks, overnight masks and routine sets from the Seoul brands people are searching for."],
    ["clean-beauty", "clean-beauty-gifts", "Clean beauty", "Skincare and lip care from clean-positioned brands. Each brand defines clean its own way."]
  ].map(([tag, slug, h, p]) => ({ items: pick(tag), slug: live.has(slug) ? slug : "", n: live.get(slug) || 0, h, p })).filter((c) => c.items.length >= 2);
  if (!cols.length) return "";
  const thumb = (g) => g.image
    ? `<img src="${escH(g.image)}" alt="" loading="lazy" decoding="async" data-seed="${escH(g.id)}" data-pal="her" ${FALLBACK}>`
    : `<canvas data-gen="${escH(g.id)}" data-pal="her" aria-hidden="true"></canvas>`;
  // "LANEIGE Icons To Go Set" under a LANEIGE label reads twice; drop the brand from the start of the name.
  const bare = (g) => (g.brand && g.name.toLowerCase().startsWith(g.brand.toLowerCase() + " ") ? g.name.slice(g.brand.length + 1) : g.name);
  const col = (c) => `<div class="edit-col"><div class="edit-h"><div>${cols.length > 1 ? `<h3>${c.h}</h3>` : ""}<p>${c.p}</p></div>${c.slug ? `<a href="guides/${c.slug}/">See all ${c.n}</a>` : ""}</div>
<ol>${c.items.slice(0, 4).map((g) => `<li><a href="gift/${g.id}/"><span class="t">${thumb(g)}</span><span class="x"><span class="b">${escH(g.brand || "")}</span><span class="n">${escH(bare(g))}</span></span><span class="p">${usd(storePrice(g).price)}<small>${escH(storePrice(g).retailer)}</small></span></a></li>`).join("")}</ol></div>`;
  return `<section class="edit" aria-labelledby="edit-h"><div class="edit-top"><span class="eyebrow">The beauty edit</span><h2 id="edit-h">${cols.length === 2 ? "Clean and Korean beauty gifts" : cols[0].h + " gifts"}</h2><p>${cols.length === 2 ? "Two corners of beauty she may already follow" : "A corner of beauty she may already follow"}, ranked every morning from searches and gift guides, with today's prices.</p></div>
<div class="edit-cols${cols.length === 1 ? " one" : ""}">${cols.map(col).join("")}</div></section>`;
}
{
  const live = new Map(liveGuides.filter((gd) => !thin(gd)).map((gd) => [gd.slug, gd.items.length]));
  writeFileSync(join(root, "her.html"), pages["her.html"].replace("<!--BEAUTY-->", beautyEdit(live)));
}
// build-pins.mjs renders a Pinterest image per guide from this list.
writeFileSync(join(root, "data", "guides.json"), JSON.stringify(liveGuides.filter((gd) => !thin(gd)).map((gd) => ({ slug: gd.slug, h1: gd.h1, ids: gd.items.map((g) => g.id) })), null, 1) + "\n");
const pinUrl = (slug) => existsSync(join(root, "pins", `${slug}.jpg`)) ? `${ORIGIN}/pins/${slug}.jpg` : "";
for (const gd of liveGuides) {
  const n = gd.items.length;
  const pin = pinUrl(gd.slug);
  const title = gd.seasonal && SEASON_WORD
    ? `${gd.h1.replace(/^Gifts for your /, "Gifts for ")}: ${n} trending ${SEASON_WORD.trim()} gift ideas (${gd.year || YEAR}) | ${SITE}`
    : `${gd.h1} (${gd.year || YEAR}): ${n} trending picks | ${SITE}`;
  // Meta description: "<Guide>: N trending picks, updated daily." plus as many whole intro sentences as fit in ~160
  // characters (word-trimmed only when not even one fits). An intro that repeats the title ("Trending gifts for mom: ...")
  // drops that lead-in.
  const introFit = (() => {
    const head = `${gd.h1}: ${n} trending picks, updated daily.`;
    let intro = gd.intro.replace(/^Trending [^:.]{3,60}:\s*/, "");
    intro = intro.charAt(0).toUpperCase() + intro.slice(1);
    let out = head;
    for (const sn of intro.split(/(?<=[.!?])\s+/)) { if ((out + " " + sn).length > 160) break; out += " " + sn; }
    return out === head ? fitDesc(head + " " + intro) : out;
  })();
  const desc = escH(gd.desc ? gd.desc.replace("{n}", n) : introFit.slice(0, 300));
  const others = liveGuides.filter((o) => o.slug !== gd.slug)
    .sort((a, b) => ((b.cat || "") === (gd.cat || "") ? 1 : 0) - ((a.cat || "") === (gd.cat || "") ? 1 : 0)).slice(0, 10);
  const attrs = ` data-guide="${gd.slug}"`;
  const prices = gd.items.map((g) => g.price).filter((x) => x != null).sort((a, b) => a - b);
  const mid = prices.length ? Math.round(prices[Math.floor(prices.length / 2)]) : null;
  const top = gd.items[0], second = gd.items[1];
  const emptyNote = thin(gd) ? `<p class="answer">${gd.items.length ? `Only ${gd.items.length} trending ${gd.items.length === 1 ? "gift has" : "gifts have"} a verified drop today.` : "No trending gift has a verified price drop today."} We would rather show nothing than a fake discount. We check again every morning. Meanwhile, see <a href="guides/gifts-under-25/">gifts under $25</a> or <a href="guides/gifts-under-50/">under $50</a>.</p>` : "";
  const lower = lowerTopic(gd.h1);
  const faq = [...(gd.faq && gd.items.length ? gd.faq(gd) : []),
    top && [`What is the most popular pick in ${lower} right now?`,
      `${top.name} is number one in our trend data today${top.price != null ? ` (about $${Math.round(top.price)})` : ""}. ${top.blurb || ""}${second ? ` ${second.name} is close behind.` : ""}`.trim()],
    prices.length ? [`How much do ${lower} usually cost?`,
      `The picks in this guide range from about $${Math.round(prices[0])} to $${Math.round(prices[prices.length - 1])}, with a typical price around $${mid}. Prices change often during the holidays, so check the store before you buy.`] : null,
  ].filter(Boolean);
  const faqLd = { "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  const ld = {
    "@context": "https://schema.org", "@type": "ItemList", name: gd.h1,
    itemListElement: gd.items.slice(0, 30).map((g, i) => ({ "@type": "ListItem", position: i + 1, url: `${ORIGIN}/gift/${g.id}/`, name: g.name }))
  };
  const html = layout({
    file: "", page: "list", cat: gd.cat || "", path: `/guides/${gd.slug}/`, attrs, title, desc, image: pin, robots: thin(gd) ? "noindex,follow" : "",
    ld: [crumbs([["Gift guides", "/guides/"], [gd.h1, `/guides/${gd.slug}/`]]), collection(gd.h1, `/guides/${gd.slug}/`, gd.intro)],
    head: `\n<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>\n<script type="application/ld+json">${JSON.stringify(faqLd).replace(/</g, "\\u003c")}</script>`,
    body: `<div class="page-head"><canvas class="gen" data-aurora="${gd.cat || "all"}" data-seed="${gd.slug}"></canvas><h1>${escH(gd.h1)}</h1><p>${escH(gd.intro)}</p>${quickAnswer(gd.items, "in this guide")}${gd.deal ? `<p class="answer">Biggest drops right now: ${gd.items.slice().sort((a, b) => b.deal.pct - a.deal.pct).slice(0, 3).map((g) => `${escH(g.name)} (about ${usd(g.deal.now)}${g.deal.store ? ` at ${escH(g.deal.store)}` : ""}, ${g.deal.basis === "store" ? "marked down from" : "usually about"} ${usd(g.deal.was)}, ${g.deal.pct}% off)`).join("; ")}.</p>` : ""}${emptyNote}<div class="updated" data-updated><span class="dot"></span>Updated ${UPDATED} from live trend data</div>${pin ? `<a class="link-btn pin-save" target="_blank" rel="noopener" href="https://www.pinterest.com/pin/create/button/?url=${encodeURIComponent(`${ORIGIN}/guides/${gd.slug}/`)}&media=${encodeURIComponent(pin)}&description=${encodeURIComponent(`${gd.h1} (${gd.year || YEAR}): ${n} trending picks, updated daily`)}">Save to Pinterest</a>` : ""}</div>
${gd.stock ? stockTable(gd.items) : ""}<div class="ad-slot" data-slot="list-top"></div>
<h2 class="vh">The picks</h2>
<div class="grid" id="list" data-ids="${gd.items.map((g) => g.id).join(",")}">
${staticCards(gd.items, gd.items.length, false)}
</div>
${gd.max || gd.deal || n < 8 ? "" : budgetBands(gd.items)}${gd.more ? `<section class="prose">${gd.more(gd)}</section>` : ""}
<section class="prose faq"><h2>Quick answers</h2>
${faq.map(([q, a]) => `<h3>${escH(q)}</h3><p>${escH(a)}</p>`).join("\n")}
</section>
<section class="prose"><h2>More gift guides</h2><p>${others.map((o) => `<a href="guides/${o.slug}/">${escH(o.h1)}</a>`).join(" · ")}</p></section>`
  });
  mkdirSync(join(root, "guides", gd.slug), { recursive: true });
  writeFileSync(join(root, "guides", gd.slug, "index.html"), html);
}

// Per-gift write-up, kept outside #pdp so it stays on the page after app.js renders the product view.
// Everything is drawn from the data, so each page says something specific about its gift.
const TAG_FOR = {
  tech: "anyone who loves a good gadget", games: "game-night regulars", plush: "kids who still sleep with a favorite stuffed friend",
  interactive: "kids who love toys that talk back", "pretend-play": "little ones who love make-believe", building: "builders and tinkerers",
  stem: "curious kids who like to figure out how things work", kitchen: "the home cook", home: "someone setting up a cozy home",
  beauty: "the skincare devotee", fragrance: "someone who loves a signature scent", cozy: "anyone who lives in loungewear",
  fashion: "someone who cares how they look", fitness: "the gym regular or runner", wellness: "someone who needs to slow down",
  sleep: "the person who never gets enough rest", sleepwear: "the person who never gets enough rest", outdoors: "people who would rather be outside",
  travel: "the frequent traveler", grooming: "the guy who takes his routine seriously", entertaining: "the friend who always hosts",
  creative: "kids who love making things", crafts: "kids who love making things", music: "budding musicians", audio: "music lovers",
  photography: "anyone who documents everything", reading: "the bookworm", jewelry: "someone who loves a little sparkle",
  sentimental: "someone who keeps every card", collectibles: "collectors", pokemon: "Pokemon fans", lego: "LEGO fans",
  "screen-free": "parents trying to cut screen time", sensory: "kids who need to move and fidget", dolls: "kids who love dolls",
  vehicles: "kids obsessed with cars and trucks", sports: "sports-mad kids", "room-decor": "tweens decorating their room",
  family: "families who play together", puzzle: "puzzle lovers", organization: "the person who loves everything in its place",
  sneakers: "sneaker fans", food: "food lovers", experience: "someone who would rather do than own", entertainment: "movie and TV lovers"
};
const WHO_LONG = { her: "your wife, girlfriend, mom or best friend", him: "your husband, boyfriend, dad or brother" };
const money = (x) => `$${Math.round(x)}`;
const linkGift = (x) => `<a href="gift/${x.id}/">${escH(x.name)}</a>${x.price != null ? ` (about ${money(x.price)})` : ""}`;
const listJoin = (a) => a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : (a[0] || "");
const guidesFor = (g) => liveGuides.filter((gd) => gd.items.some((x) => x.id === g.id));
function giftWriteup(g, label) {
  const tags = (g.tags || []).filter((t) => t !== "trending");
  const sameCat = data.gifts.filter((x) => x.category === g.category && x.id !== g.id);
  const catRank = [g, ...sameCat].sort(byScore).findIndex((x) => x.id === g.id) + 1;
  const t = g.trend || {};
  const why = [];
  why.push(`${g.name} is number ${catRank} of ${sameCat.length + 1} in our ${{ kids: "gifts for kids", her: "gifts for women", him: "gifts for men" }[g.category] || "gift"} rankings today.`);
  if (t.mentions === 1) why.push(`It turned up again in our latest scan of gift guides, retail bestseller coverage and search trends.`);
  else if (t.mentions) why.push(`It was mentioned ${t.mentions} time${t.mentions > 1 ? "s" : ""} across ${t.sources} source${t.sources > 1 ? "s" : ""} in our latest scan of gift guides, retail bestseller coverage and search trends.`);
  else if (g.source === "shopping") why.push(`It surfaced through shopping trend data, where it is one of the best-reviewed options people are buying right now.`);
  else why.push(`It keeps showing up on this season's ${g.category === "kids" ? "hot-toy lists and parent gift guides" : "gift guides"}, and we track it daily to see whether the buzz is rising or fading.`);
  if (t.pins) why.push(`It also showed up in ${t.pins} recent Pinterest pin${t.pins > 1 ? "s" : ""} from major gift and lifestyle accounts.`);
  if (g.rating && g.rating.reviews) why.push(`Shoppers rate it ${g.rating.stars}★ across ${g.rating.reviews.toLocaleString("en-US")} reviews.`);
  else if (g.source === "shopping" && /★/.test(g.blurb || "")) why.push(g.blurb.replace(/^A top-rated pick right now: /, "Shoppers rate it ").replace(/\.$/, "") + ".");
  const fits = [...new Set(tags.map((x) => TAG_FOR[x]).filter(Boolean))].slice(0, 3);
  const whoS = g.category === "kids"
    ? `It is a gift for kids${g.ages ? `, best for ages ${g.ages.replace("-", " to ")}` : ""}.`
    : `It is a gift for ${WHO_LONG[g.category] || "someone special"}.`;
  const fitS = fits.length ? ` It is a great fit for ${listJoin(fits)}.` : "";
  const ov = (x) => (x.tags || []).filter((y) => y !== "trending" && tags.includes(y)).length;
  const alike = sameCat.filter((x) => x.price != null && ov(x) > 0);
  const pool = alike.length >= 2 ? alike : sameCat.filter((x) => x.price != null);
  const cheaper = g.price != null ? pool.filter((x) => x.price < g.price * 0.8).sort((a, b) => ov(b) - ov(a) || byScore(a, b))[0] : null;
  const pricier = g.price != null ? pool.filter((x) => x.price > g.price * 1.25).sort((a, b) => ov(b) - ov(a) || byScore(a, b))[0] : null;
  const byIdS = new Map(data.gifts.map((x) => [x.id, x]));
  const simList = (SIMILAR[g.id] || []).map((id) => byIdS.get(id)).filter(Boolean);
  const similar = simList.find((x) => x !== cheaper && x !== pricier) || sameCat.filter((x) => ov(x) > 0 && x !== cheaper && x !== pricier).sort((a, b) => ov(b) - ov(a) || byScore(a, b))[0];
  const more = simList.filter((x) => x !== cheaper && x !== pricier && x !== similar).slice(0, 4);
  const alts = [
    cheaper && `<li>Want to spend less? ${linkGift(cheaper)}.</li>`,
    similar && `<li>Something similar: ${linkGift(similar)}.</li>`,
    pricier && `<li>Ready to splurge? ${linkGift(pricier)}.</li>`
  ].filter(Boolean);
  const gl = guidesFor(g);
  const stores = [...new Set([g.retailer, ...(g.offers || []).map((o) => o.retailer)].filter(Boolean))].map((x) => x === "Brand site" ? "the brand's own site" : x);
  const priceS = g.price != null
    ? `It usually sells for about ${money(g.price)}${stores.length ? `, and you can find it at ${listJoin(stores)}` : ""}. Holiday prices move daily, so compare a couple of stores before you buy.`
    : `Prices vary by store${stores.length ? `, and you can find it at ${listJoin(stores)}` : ""}, so compare before you buy.`;
  return `<section class="prose giftnotes" id="notes">
<h2>Why ${escH(g.name)} is trending</h2>
<p>${escH(why.join(" "))}</p>
<h2>Who it is best for</h2>
<p>${escH(whoS + fitS)} ${escH(priceS)}</p>
${alts.length ? `<h2>Alternatives worth a look</h2>\n<ul>${alts.join("")}</ul>` : ""}
${more.length ? `<h2>More gifts like this</h2>\n<ul>${more.map((x) => `<li>${linkGift(x)}</li>`).join("")}</ul>` : ""}
${priceHistory(g)}
${gl.length ? `<h2>Featured in these gift guides</h2>\n<p>${gl.map((gd) => `<a href="guides/${gd.slug}/">${escH(gd.h1)}</a>`).join(" · ")}</p>` : ""}
</section>`;
}
// Product + offers structured data, from store prices we checked ourselves only. No ratings: we don't collect
// reviews, and marking up other sites' ratings breaks Google's review-snippet rules.
function productLd(g, blurb, img) {
  // Only prices checked in the last two weeks: structured data must match what the store charges now.
  const priced = (g.offers || []).filter((o) => o.verified && o.price != null && (!o.checked || Date.now() - Date.parse(o.checked) < 14 * 864e5));
  if (!priced.length) return null;
  const ps = priced.map((o) => o.price);
  const offers = priced.length === 1
    ? { "@type": "Offer", price: ps[0].toFixed(2), priceCurrency: "USD", url: `${ORIGIN}/gift/${g.id}/`, seller: { "@type": "Organization", name: priced[0].retailer } }
    : { "@type": "AggregateOffer", lowPrice: Math.min(...ps).toFixed(2), highPrice: Math.max(...ps).toFixed(2), offerCount: priced.length, priceCurrency: "USD" };
  return { "@context": "https://schema.org", "@type": "Product", name: g.name, description: blurb, ...(img ? { image: g.image } : {}),
    ...(g.brand ? { brand: { "@type": "Brand", name: g.brand } } : {}), offers };
}
for (const g of data.gifts) {
  const [label, catUrl, whoWord] = WHO[g.category] || ["Gifts", "all.html", "everyone"];
  const price = g.price != null ? `~$${Math.round(g.price)}` : "";
  const name = escH(g.name);
  const blurb = g.blurb || `${g.name} is one of the most-wanted gifts for ${whoWord} right now.`;
  const stores = [...new Set([g.retailer, ...(g.offers || []).map((o) => o.retailer)].filter(Boolean))];
  // Keep descriptions under ~160 characters so search results show them whole: trim the blurb, keep price and stores.
  const fit = (t, n) => t.length <= n ? t : t.slice(0, n).replace(/[\s,;:.-]+\S*$/, "") + "…";
  let tail = `${price ? "Around $" + Math.round(g.price) + "." : ""}${stores.length ? " Compare prices at " + stores.slice(0, 3).join(", ") + "." : ""}`.trim();
  if (158 - tail.length < 70) tail = price ? "Around $" + Math.round(g.price) + "." : "";
  const desc = escH(`${fit(blurb, 157 - tail.length)} ${tail}`.trim());
  const img = g.image && /^https:/.test(g.image) ? escH(g.image) : "";
  const ld = {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE, item: ORIGIN + "/" },
      { "@type": "ListItem", position: 2, name: label, item: ORIGIN + "/" + catUrl },
      { "@type": "ListItem", position: 3, name: g.name, item: `${ORIGIN}/gift/${g.id}/` }
    ]
  };
  const html = layout({
    file: "", page: "gift", id: g.id, attrs: SIMILAR[g.id] ? ` data-similar="${escH(SIMILAR[g.id].join(","))}"` : "", path: `/gift/${g.id}/`, ogType: "product", image: img, robots: qualifies(g) ? "" : "noindex,follow",
    title: [`${name}: Trending Gift for ${escH(whoWord[0].toUpperCase() + whoWord.slice(1))} ${YEAR} | ${SITE}`, `${name}: Trending Gift for ${escH(whoWord[0].toUpperCase() + whoWord.slice(1))} ${YEAR}`,
      `${name}: Gift for ${escH(whoWord[0].toUpperCase() + whoWord.slice(1))} ${YEAR}`, `${name} | ${SITE}`].find((t) => t.length <= 65) || name,
    desc,
    head: [ld, productLd(g, blurb, img)].filter(Boolean).map((x) => `\n<script type="application/ld+json">${JSON.stringify(x).replace(/</g, "\\u003c")}</script>`).join(""),
    body: `<div id="pdp"><article class="prose page-head">
<p><a href="${catUrl}">${label}</a></p>
<h1>${name}</h1>
${imageFor0(g) ? `<p class="pdp-photo">${mediaH(g, 1)}</p>` : ""}
<p>${escH(blurb)}</p>
${price ? `<p>Price: about $${Math.round(g.price)}</p>` : ""}
${stores.length ? `<p>Available at: ${stores.map(escH).join(", ")}</p>` : ""}
</article></div>
${giftWriteup(g, label)}`
  });
  mkdirSync(join(root, "gift", g.id), { recursive: true });
  writeFileSync(join(root, "gift", g.id, "index.html"), html);
}
// Gifts that dropped out of the data (expired, or removed as junk) keep no stale page: their old URL becomes a
// redirect to the full list, so search engines and old links don't land on outdated prices. No noindex tag on these
// stubs: Google reads an instant meta refresh as a permanent redirect and drops the old URL; a noindex on top made
// Search Console report them as "Excluded by 'noindex' tag" instead (2026-12-13).
{
  const live = new Set(DATA0.gifts.map((g) => g.id));
  for (const id of readdirSync(join(root, "gift"), { withFileTypes: true }).filter((d) => d.isDirectory() && !live.has(d.name)).map((d) => d.name))
    writeFileSync(join(root, "gift", id, "index.html"), `<!doctype html><meta charset="utf-8"><title>No longer tracked</title><link rel="canonical" href="${ORIGIN}/all.html"><meta http-equiv="refresh" content="0; url=/all.html"><p>This gift is no longer in our trending list. <a href="/all.html">See today's trending gifts</a>.</p>`);
}


// Guides index: photo tiles grouped by budget, person, kids, occasion and interest (the owner approved, 2026-12-07).
// Each tile shows the guide's current number-one gift photo, so the page changes with the trends.
mkdirSync(join(root, "guides"), { recursive: true });
{
  const personSlugs = new Set(PERSONS.map(([slug]) => slug));
  const groupOf = (gd) =>
    /under-\d+|stocking-stuffers|secret-santa-gifts|white-elephant/.test(gd.slug) && !/^gifts-for-kids/.test(gd.slug) ? "budget"
    : personSlugs.has(gd.slug) && !/toddlers|teens/.test(gd.slug) || /gifts-for-(her|him)-who|for-(wife|husband|girlfriend|boyfriend)/.test(gd.slug) ? "person"
    : gd.cat === "kids" || /kids|toddlers|teens|toys|stem/.test(gd.slug) ? "kids"
    : /valentine|galentine|birthday|anniversary|last-minute|deals|cyber/.test(gd.slug) ? "occasion" : "interest";
  const GROUPS = [["budget", "By budget"], ["person", "By person"], ["kids", "Kids and teens"], ["occasion", "By occasion"], ["interest", "By interest"]];
  const shown = liveGuides.filter((gd) => !thin(gd));
  // Each tile pictures one of its guide's top 12 gifts, skipping photos already used higher on the page,
  // so the page doesn't show the same product a dozen times.
  const usedPhotos = new Set();
  const tile = (gd) => {
    const withPhoto = gd.items.slice(0, 12).filter((g) => imageFor0(g));
    const top = withPhoto.find((g) => !usedPhotos.has(imageFor0(g))) || withPhoto[0];
    const src = top && imageFor0(top);
    if (src) usedPhotos.add(src);
    const art = src ? `<img src="${escH(src)}" alt="${escH(top.name)}" width="300" height="225" loading="lazy" decoding="async" data-seed="${escH(gd.slug)}" data-pal="${escH(gd.cat || "all")}" ${FALLBACK}>` : `<canvas data-gen="g-${escH(gd.slug)}" data-pal="${escH(gd.cat || "all")}"></canvas>`;
    return `<a class="gtile" href="guides/${gd.slug}/"><span class="ph">${art}</span><b>${escH(gd.h1)}</b><span>${gd.items.length} trending picks</span></a>`;
  };
  writeFileSync(join(root, "guides", "index.html"), layout({
    file: "", page: "static", path: "/guides/", title: `Gift guides (${YEAR}): trending gifts by budget, person and age | ${SITE}`,
    desc: "Every HotGiftList gift guide in one place: by budget, by person (women, men, mom, dad, teens), for kids by age, and by interest. Updated daily from live trend data.",
    ld: [crumbs([["Gift guides", "/guides/"]]), collection("Gift guides", "/guides/", "Every HotGiftList gift guide in one place, rebuilt daily from live trend data."),
      { "@context": "https://schema.org", "@type": "ItemList", name: "Gift guides",
        itemListElement: shown.map((gd, i) => ({ "@type": "ListItem", position: i + 1, url: `${ORIGIN}/guides/${gd.slug}/`, name: gd.h1 })) }],
    body: `<div class="page-head"><canvas class="gen" data-aurora="all" data-seed="guides"></canvas><h1>Gift guides</h1><p>Every guide is rebuilt daily from live trend data, so the rankings always reflect what people want right now.</p></div>
${GROUPS.map(([key, label]) => { const list = shown.filter((gd) => groupOf(gd) === key); return list.length ? `<section class="gguides"><div class="sec-head"><h2>${label}</h2></div><div class="gtiles">${list.map(tile).join("\n")}</div></section>` : ""; }).join("\n")}`
  }));
}
console.log("Wrote", liveGuides.length, "guides:", liveGuides.map((g) => g.slug + "=" + g.items.length).join(" "));

// Trend Index: the full daily ranking as a table plus a CSV, so people and AI answers can cite our numbers.
{
  const CAT = { kids: "Kids", her: "For her", him: "For him" };
  const rows = DATA0.gifts.slice().sort(byTrend0).map((g, i) => ({ rank: i + 1, g, t: g.trend || {} }));
  const csvEsc = (v) => /[",\n]/.test(String(v ?? "")) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? "");
  mkdirSync(join(root, "trend-index"), { recursive: true });
  writeFileSync(join(root, "trend-index", "trend-index.csv"),
    ["rank,gift,brand,category,price_usd,trend_score,mentions,sources,url"].concat(rows.map(({ rank, g, t }) =>
      [rank, g.name, g.brand, CAT[g.category] || g.category, g.price != null ? Math.round(g.price) : "", t.score != null ? (+t.score).toFixed(2) : "", t.mentions ?? 0, t.sources ?? 0, `${ORIGIN}/gift/${g.id}/`].map(csvEsc).join(","))).join("\n") + "\n");
  const top = rows[0].g;
  const ld = { "@context": "https://schema.org", "@type": "Dataset", name: "HotGiftList Trend Index", url: `${ORIGIN}/trend-index/`,
    description: "A daily ranking of the most-wanted gifts in the US, scored by recency-weighted mentions across gift guides, retail bestseller coverage, shopping data and search trends.",
    dateModified: DATA0.updated, creator: { "@type": "Organization", name: SITE, url: ORIGIN + "/" }, isAccessibleForFree: true,
    distribution: [{ "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${ORIGIN}/trend-index/trend-index.csv` }] };
  writeFileSync(join(root, "trend-index", "index.html"), layout({
    file: "", page: "static", path: "/trend-index/",
    title: `Gift Trend Index (${UPDATED}): the ${rows.length} most-wanted gifts right now | ${SITE}`,
    desc: escH(`The HotGiftList Trend Index ranks the most-wanted gifts in the US every day. Today's number one: ${top.name}. Updated ${UPDATED}.`),
    head: `\n<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`,
    body: `<div class="page-head prose"><h1>Gift Trend Index</h1>
<p>The HotGiftList Trend Index is a daily ranking of the most-wanted gifts in the US. Each morning we scan gift guides, retail bestseller coverage, shopping data and search trends, then score every product by how often it is mentioned, how many separate sources mention it, and how recent those mentions are. Recent mentions count more, and a single source can't push a product to the top.</p>
${quickAnswer(DATA0.gifts, "overall")}
<div class="updated"><span class="dot"></span>Updated ${UPDATED}. ${rows.length} gifts tracked. <a href="trend-index/trend-index.csv">Download as CSV</a></div></div>
<div class="prose trend-table"><table>
<thead><tr><th>Rank</th><th>Gift</th><th>For</th><th>Price</th><th>Trend score</th><th>Mentions</th></tr></thead>
<tbody>
${rows.map(({ rank, g, t }) => `<tr><td>${rank}</td><td><a href="gift/${g.id}/">${escH(g.name)}</a></td><td>${CAT[g.category] || ""}</td><td>${g.price != null ? usd(g.price) : "Varies"}</td><td>${t.score != null ? (+t.score).toFixed(1) : ""}</td><td>${t.mentions || 0}</td></tr>`).join("\n")}
</tbody></table>
<h2>How to cite this data</h2>
<p>Please link to this page and include the date, for example: "HotGiftList Trend Index, ${UPDATED}". Rankings change daily. Scores are relative within the day and are not sales figures.</p>
<p>Read more about <a href="about.html">how we pick and rank gifts</a>, or browse <a href="guides/">every gift guide</a>.</p></div>`
  }));
}

// Sitemap + robots for search engines.
const today = new Date().toISOString().slice(0, 10);
const urls = ["/", "/kids.html", "/her.html", "/him.html", "/all.html", "/about.html", "/contact.html", "/christmas-shipping-deadlines.html", "/last-day-to-order-christmas.html", "/christmas-gift-list.html", "/digital-gifts.html", "/secret-santa-generator.html", "/secret-santa-wish-list.html", "/christmas-card-messages.html", "/white-elephant-game.html", "/trend-index/"]
  .map((u) => ({ u, p: u === "/" ? "1.0" : "0.8" }))
  .concat([{ u: "/guides/", p: "0.8" }], liveGuides.filter((gd) => !thin(gd)).map((gd) => ({ u: `/guides/${gd.slug}/`, p: "0.8" })))
  .concat(data.gifts.filter(qualifies).map((g) => ({ u: `/gift/${g.id}/`, p: "0.6" })));
// Honest <lastmod>: Google only trusts lastmod when it is accurate, so a page's date moves only when its visible
// text changes (scripts, styles, asset hashes and numbers such as dates and prices are ignored). data/lastmod.json
// keeps each page's text hash and the day it last changed.
function lastmodOf(u) {
  let html = ""; try { html = readFileSync(join(root, u.endsWith("/") ? u.slice(1) + "index.html" : u.slice(1)), "utf8"); } catch { return today; }
  const main = (html.match(/<main[\s\S]*<\/main>/) || [html])[0];
  const text = main.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/[0-9]+/g, "").replace(/\s+/g, " ").trim();
  const h = createHash("md5").update(text).digest("hex");
  const prev = lastmods[u];
  if (!prev || prev.h !== h) lastmods[u] = { h, d: today };
  return lastmods[u].d;
}
writeFileSync(join(root, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(({ u, p }) => `<url><loc>${ORIGIN}${u}</loc><lastmod>${lastmodOf(u)}</lastmod><changefreq>daily</changefreq><priority>${p}</priority></url>`).join("\n")}
</urlset>
`);
writeFileSync(LASTMOD, JSON.stringify(lastmods, null, 1) + "\n");
const AI_BOTS = ["OAI-SearchBot", "ChatGPT-User", "GPTBot", "PerplexityBot", "Perplexity-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "Google-Extended", "Applebot-Extended", "Bingbot", "DuckAssistBot", "meta-externalagent", "MistralAI-User"];
writeFileSync(join(root, "robots.txt"), `# Search engines and AI assistants are welcome to read and cite HotGiftList.\nUser-agent: *\nAllow: /\n\n${AI_BOTS.map((b) => `User-agent: ${b}\nAllow: /`).join("\n\n")}\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
console.log("Wrote", data.gifts.length, "gift pages (" + data.gifts.filter(qualifies).length + " indexable) + sitemap.xml");
