// Generates the static HTML pages from one shared layout.
// Run: node scripts/build-pages.mjs
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "HotGiftList";
const ORIGIN = "https://hotgiftlist.com";
const escH = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const DESC = "The hottest, most-wanted gifts right now for kids, her and him. Trend-tracked daily and sorted by budget.";

const nav = [
  ["kids.html", "Kids"], ["her.html", "For Her"],
  ["him.html", "For Him"], ["all.html", "All gifts"], ["about.html", "How we pick"]
];

function layout({ file, title, desc = DESC, page, cat = "", body, path, id = "", head = "", ogType = "website", image = "" }) {
  const canon = ORIGIN + (path ?? (file === "index.html" ? "/" : "/" + file));
  const links = nav.map(([h, l]) => `<a href="${h}"${h === file ? ' aria-current="page"' : ""}>${l}</a>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<base href="/">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:type" content="${ogType}">
<meta property="og:url" content="${canon}">
<meta property="og:site_name" content="${SITE}">${image ? `\n<meta property="og:image" content="${image}">` : ""}
<link rel="canonical" href="${canon}">${head}
<meta name="theme-color" content="#f7f3ec">
<meta name="impact-site-verification" value="ab769a6d-a3a4-4b5a-b93c-c6983cc1d77e">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='%23d9798f'/><stop offset='.5' stop-color='%23c8a26b'/><stop offset='1' stop-color='%235b74c9'/></linearGradient></defs><circle cx='50' cy='50' r='44' fill='url(%23g)'/></svg>">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700&display=swap">
<link rel="stylesheet" href="assets/style.css">
<script src="assets/config.js"></script>
<script>(function(){var t=(location.search.match(/[?&]theme=([a-z]+)/)||[])[1]||(window.GIFTPULSE_CONFIG||{}).theme;if(t)document.write('<link rel="stylesheet" href="assets/themes/'+t+'.css">')})()</script>
</head>
<body data-page="${page}" data-cat="${cat}"${id ? ` data-id="${id}"` : ""}>
<header class="top"><div class="wrap">
<a class="logo" href="index.html"><i></i>HotGiftList</a>
<nav class="main" aria-label="Main">${links}</nav>
</div></header>
<main class="wrap">
${body}
</main>
<footer><div class="wrap">
<div class="cols">
<div><b>${SITE}</b><br>Hot gifts, tracked daily.</div>
<div><b>Shop</b><a href="kids.html">Kids</a><a href="her.html">For Her</a><a href="him.html">For Him</a></div>
<div><b>Budget</b><a href="all.html?max=25">Under $25</a><a href="all.html?max=50">Under $50</a><a href="all.html?max=100">Under $100</a></div>
<div><b>About</b><a href="about.html">How we pick</a><a href="disclosure.html">Affiliate disclosure</a><a href="privacy.html">Privacy</a></div>
</div>
<p class="disclosure">As an Amazon Associate and partner of other retailers, ${SITE} may earn from qualifying purchases at no extra cost to you. Prices are approximate and can change; the retailer's price at checkout is final. © <span id="yr"></span> ${SITE}.</p>
</div></footer>
<script src="assets/gen.js"></script>
<script src="assets/app.js"></script>
<script type="text/javascript" src="https://s.skimresources.com/js/313858X1802618.skimlinks.js"></script>
<script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "127c8d9bb86a45178ebc5e3b1299d1d2"}'></script>
</body>
</html>
`;
}

const filters = (kids) => `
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
<div class="grid" id="list"><div class="empty">Loading the hottest gifts…</div></div>`;

const listPage = (file, cat, h1, sub, kids = false) => layout({
  file, page: "list", cat,
  title: `${h1} | ${SITE}`,
  desc: sub,
  body: `<div class="page-head"><canvas class="gen" data-aurora="${cat || "all"}" data-seed="${file}"></canvas><h1>${h1}</h1><p>${sub}</p><div class="updated" data-updated><span class="dot"></span>Live trend tracking</div></div>${filters(kids)}`
});

const pages = {
  "index.html": layout({
    file: "index.html", page: "home",
    title: `${SITE} | The hottest gifts for kids, her and him right now`,
    body: `
<div class="hero">
<canvas class="gen" data-aurora="all" data-seed="home"></canvas>
<div class="kicker" id="countdown"></div>
<h1>Find a gift they'll <em>actually</em> love. In 60 seconds.</h1>
<p class="lede">We scan gift guides, news and social feeds every day, so you only see what people really want right now.</p>
<div class="picker" id="picker">
<div class="step"><b>Who's it for?</b><div class="chips" style="margin:0">
<button class="chip" data-k="who" data-v="her" aria-pressed="true">Wife or girlfriend</button><button class="chip" data-k="who" data-v="him" aria-pressed="false">Husband or boyfriend</button><button class="chip" data-k="who" data-v="kids" aria-pressed="false">Kids</button></div></div>
<div class="step"><b>Your budget</b><div class="chips" style="margin:0">
<button class="chip" data-k="max" data-v="" aria-pressed="true">Any</button><button class="chip" data-k="max" data-v="25" aria-pressed="false">Under $25</button><button class="chip" data-k="max" data-v="50" aria-pressed="false">Under $50</button><button class="chip" data-k="max" data-v="100" aria-pressed="false">Under $100</button><button class="chip" data-k="max" data-v="200+" aria-pressed="false">Splurge</button></div></div>
<a class="btn go" href="her.html">Show me gifts</a>
</div>
<div class="proof" id="proof"></div>
</div>
<section><div class="sec-head"><div><h2>Rising today</h2><p>The biggest movers in our trend data.</p></div><a href="all.html">See all</a></div><div class="rising" id="rising"></div></section>
<div class="cats">
<a class="cat" href="her.html"><span class="media" id="cat-her"></span><h2>For Her</h2><p>Wife, girlfriend, partner. Gifts she'll keep forever.</p><span class="arrow">Explore</span></a>
<a class="cat" href="him.html"><span class="media" id="cat-him"></span><h2>For Him</h2><p>Husband, boyfriend, partner. Gifts he'll actually use.</p><span class="arrow">Explore</span></a>
<a class="cat" href="kids.html"><span class="media" id="cat-kids"></span><h2>Kids</h2><p>The toys they're asking for, by age.</p><span class="arrow">Explore</span></a>
</div>
<section><div class="sec-head"><div><h2>Trending right now</h2><p>Ranked by daily buzz across the web.</p></div><a href="all.html">See all</a></div><div class="grid" id="hot"></div></section>
<section><div class="sec-head"><h2>Shop by budget</h2></div>
<div class="tiers">
<a class="tier" href="all.html?max=25"><canvas data-gen="tier25" data-pal="kids"></canvas><b>Under $25</b><span>Stocking stuffers</span></a>
<a class="tier" href="all.html?max=50"><canvas data-gen="tier50" data-pal="her"></canvas><b>Under $50</b><span>The sweet spot</span></a>
<a class="tier" href="all.html?max=100"><canvas data-gen="tier100" data-pal="him"></canvas><b>Under $100</b><span>Big smiles</span></a>
<a class="tier" href="all.html?max=200%2B"><canvas data-gen="tier200" data-pal="all"></canvas><b>Splurge</b><span>Go all out</span></a>
</div></section>
<div class="ad-slot" data-slot="home-mid"></div>
<section><div class="sec-head"><h2>Top for her</h2><a href="her.html">All gifts for her</a></div><div class="grid" id="top-her"></div></section>
<section><div class="sec-head"><h2>Top for him</h2><a href="him.html">All gifts for him</a></div><div class="grid" id="top-him"></div></section>
<section><div class="sec-head"><h2>Top for kids</h2><a href="kids.html">All kids gifts</a></div><div class="grid" id="top-kids"></div></section>
<section><div class="sec-head"><h2>Great gifts under $25</h2><a href="all.html?max=25">See all</a></div><div class="grid" id="under25"></div></section>`
  }),
  "kids.html": listPage("kids.html", "kids", "Hot gifts for kids", "The toys and gifts kids are begging for this season, filtered by age and budget.", true),
  "her.html": listPage("her.html", "her", "Hot gifts for her", "Trending gifts for your wife, girlfriend or partner, from cozy splurges to beauty must-haves."),
  "him.html": listPage("him.html", "him", "Hot gifts for him", "Trending gifts for your husband, boyfriend or partner: gear, gadgets and things he'll actually use."),
  "all.html": listPage("all.html", "", "All trending gifts", "Every pick in one place. Filter by budget, sort by what's hottest."),
  "gift.html": layout({
    file: "gift.html", page: "gift", title: `Gift | ${SITE}`,
    body: `<div id="pdp"><div class="empty">Loading…</div></div>`
  }),
  "about.html": layout({
    file: "about.html", page: "static", title: `How we pick | ${SITE}`,
    body: `<div class="page-head prose"><h1>How we pick</h1></div>
<div class="prose">
<p>${SITE} is a gift finder, not a store. Every day an automated job reads public gift guides, bestseller lists and trend feeds, counts how often each product is being talked about, and ranks our picks by that buzz. New products that keep showing up get flagged for the list.</p>
<h2>What "trending" means</h2>
<p>Each gift gets a trend score built from recent mentions across sources, weighted toward the last few days. The top three in each list get a "Top pick" badge, and every card shows whether a gift is breaking out, hot or steady.</p>
<h2>Prices</h2>
<p>Prices shown are approximate and change often, especially around the holidays. The retailer's price at checkout is the final word.</p>
<h2>How we make money</h2>
<p>When you buy through our links we may earn a small commission, at no extra cost to you. That never changes what ranks; the trend data does. See our <a href="disclosure.html">affiliate disclosure</a>.</p>
</div>`
  }),
  "disclosure.html": layout({
    file: "disclosure.html", page: "static", title: `Affiliate disclosure | ${SITE}`,
    body: `<div class="page-head prose"><h1>Affiliate disclosure</h1></div><div class="prose">
<p>${SITE} participates in the Amazon Services LLC Associates Program, an affiliate advertising program designed to provide a means for sites to earn advertising fees by advertising and linking to Amazon.com. We may also participate in affiliate programs from other retailers.</p>
<p>As an Amazon Associate we earn from qualifying purchases. If you click a link and make a purchase, we may receive a commission at no additional cost to you. This site may also show advertising.</p></div>`
  }),
  "privacy.html": layout({
    file: "privacy.html", page: "static", title: `Privacy | ${SITE}`,
    body: `<div class="page-head prose"><h1>Privacy policy</h1></div><div class="prose">
<p>We don't ask you to create an account and we don't collect personal information directly. Like most websites, we and our partners may use cookies and similar technologies for analytics, to measure affiliate referrals, and to show advertising.</p>
<p>Third-party vendors, including Google, may use cookies to serve ads based on your prior visits to this or other websites. You can opt out of personalized advertising at <a href="https://www.google.com/settings/ads">Google Ads Settings</a>.</p>
<p>When you click a product link you leave ${SITE}, and the retailer's own privacy policy applies.</p></div>`
  }),
  "404.html": layout({
    file: "404.html", page: "static", title: `Not found | ${SITE}`,
    body: `<div class="hero"><h1>That page wandered off.</h1><p class="lede"><a href="index.html">Back to the hottest gifts</a></p></div>`
  })
};

for (const [name, html] of Object.entries(pages)) writeFileSync(join(root, name), html);
console.log("Wrote", Object.keys(pages).length, "pages");

// One static, indexable page per gift: /gift/<id>/ (app.js hydrates the full product page on top).
// Pages for gifts that drop off the list are left in place; app.js shows "That gift moved on" for them,
// and they are no longer listed in the sitemap.
const data = JSON.parse(readFileSync(join(root, "data", "gifts.json"), "utf8"));
const WHO = { kids: ["Kids", "kids.html", "kids"], her: ["For Her", "her.html", "her"], him: ["For Him", "him.html", "him"] };
const YEAR = new Date().getUTCFullYear();
for (const g of data.gifts) {
  const [label, catUrl, whoWord] = WHO[g.category] || ["Gifts", "all.html", "everyone"];
  const price = g.price != null ? `~$${Math.round(g.price)}` : "";
  const name = escH(g.name);
  const blurb = g.blurb || `${g.name} is one of the most-wanted gifts for ${whoWord} right now.`;
  const stores = [...new Set([g.retailer, ...(g.offers || []).map((o) => o.retailer)].filter(Boolean))];
  const desc = escH(`${blurb} ${price ? "Around $" + Math.round(g.price) + ". " : ""}${stores.length ? "Compare prices at " + stores.slice(0, 3).join(", ") + "." : ""}`.trim().slice(0, 300));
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
    file: "", page: "gift", id: g.id, path: `/gift/${g.id}/`, ogType: "product", image: img,
    title: `${name}: Trending Gift for ${escH(whoWord[0].toUpperCase() + whoWord.slice(1))} ${YEAR} | ${SITE}`,
    desc,
    head: `\n<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`,
    body: `<div id="pdp"><article class="prose page-head">
<p><a href="${catUrl}">${label}</a></p>
<h1>${name}</h1>
<p>${escH(blurb)}</p>
${price ? `<p>Price: about ${price}</p>` : ""}
${stores.length ? `<p>Available at: ${stores.map(escH).join(", ")}</p>` : ""}
</article></div>`
  });
  mkdirSync(join(root, "gift", g.id), { recursive: true });
  writeFileSync(join(root, "gift", g.id, "index.html"), html);
}

// Sitemap + robots for search engines.
const today = new Date().toISOString().slice(0, 10);
const urls = ["/", "/kids.html", "/her.html", "/him.html", "/all.html", "/about.html"]
  .map((u) => ({ u, p: u === "/" ? "1.0" : "0.8" }))
  .concat(data.gifts.map((g) => ({ u: `/gift/${g.id}/`, p: "0.6" })));
writeFileSync(join(root, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(({ u, p }) => `<url><loc>${ORIGIN}${u}</loc><lastmod>${today}</lastmod><changefreq>daily</changefreq><priority>${p}</priority></url>`).join("\n")}
</urlset>
`);
writeFileSync(join(root, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
console.log("Wrote", data.gifts.length, "gift pages + sitemap.xml");
