// Checks that the live site answers normally (also to Google's crawler) and asks Search Console's URL Inspection
// what Google last saw for a few key pages: indexed or not, last crawl, fetch result, robots, canonical.
// Read-only; prints to the log and writes nothing.
// Auth: GOOGLE_TOKEN from the workflow's keyless sign-in (webmasters.readonly). No token: live checks only.
//   node scripts/site-health.mjs [url-path ...]
const TOKEN = process.env.GOOGLE_TOKEN, SITE = process.env.GSC_SITE || "https://hotgiftlist.com/";
const ORIGIN = SITE.replace(/\/$/, "");
const paths = process.argv.slice(2).filter((a) => a.startsWith("/"));
const PAGES = paths.length ? paths : ["/", "/christmas-shipping-deadlines.html", "/guides/gifts-for-him-under-100/",
  "/guides/birthday-gifts-for-her/", "/guides/gifts-for-kids-under-25/", "/last-day-to-order-christmas.html"];
const AGENTS = {
  browser: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  googlebot: "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
};

console.log("Live site:");
for (const p of ["/robots.txt", "/sitemap.xml", ...PAGES]) {
  for (const [who, ua] of Object.entries(AGENTS)) {
    try {
      const r = await fetch(ORIGIN + p, { headers: { "User-Agent": ua }, redirect: "manual" });
      const body = await r.text();
      const robots = (body.match(/<meta name="robots" content="([^"]*)"/) || [])[1] || "";
      const h = (k) => r.headers.get(k) || "";
      console.log(`  ${String(r.status).padEnd(3)} ${who.padEnd(9)} ${String(body.length).padStart(7)} bytes  ${p}` +
        `${h("location") ? `  -> ${h("location")}` : ""}${h("x-robots-tag") ? `  x-robots-tag: ${h("x-robots-tag")}` : ""}` +
        `${robots ? `  meta robots: ${robots}` : ""}${h("cf-mitigated") ? `  cf-mitigated: ${h("cf-mitigated")}` : ""}  server: ${h("server")}`);
    } catch (e) { console.log(`  ERR ${who.padEnd(9)} ${p}: ${e.message}`); }
  }
}

if (!TOKEN) { console.log("\nNo GOOGLE_TOKEN, skipping URL Inspection."); process.exit(0); }
console.log("\nGoogle URL Inspection (what Google last saw):");
for (const p of PAGES) {
  const r = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
    method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ inspectionUrl: ORIGIN + p, siteUrl: SITE, languageCode: "en-US" }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.log(`  ${p}: ${r.status} ${(j.error && j.error.message) || ""}`); continue; }
  const s = (j.inspectionResult && j.inspectionResult.indexStatusResult) || {};
  console.log(`  ${p}\n    verdict ${s.verdict} | ${s.coverageState} | fetch ${s.pageFetchState} | robots ${s.robotsTxtState} | indexing ${s.indexingState}` +
    `\n    last crawl ${s.lastCrawlTime || "never"} as ${s.crawledAs || "-"} | google canonical ${s.googleCanonical || "-"} | user canonical ${s.userCanonical || "-"}`);
}
