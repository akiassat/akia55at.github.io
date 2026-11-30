// Tells IndexNow search engines (Bing, Yandex, Seznam, Naver...) which pages changed.
// No account needed: ownership is proven by the key file at the site root.
// Run after a deploy: node scripts/indexnow.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "hotgiftlist.com";
const KEY = "0cb1bd5069042c85d9e7ae2d46b60366";
const sitemap = readFileSync(join(root, "sitemap.xml"), "utf8");
// Only pages whose text changed today (honest <lastmod> from build-pages): pinging unchanged pages every day
// teaches search engines to ignore our pings.
const today = new Date().toISOString().slice(0, 10);
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)].filter((m) => m[2] === today).map((m) => m[1]).slice(0, 10000);
if (!urlList.length) { console.log("IndexNow: no pages changed today"); process.exit(0); }
const r = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList })
});
console.log("IndexNow:", r.status, urlList.length, "URLs");
