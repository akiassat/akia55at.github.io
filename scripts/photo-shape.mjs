// One-off probe: what image sizes does Google's product page (SerpApi google_immersive_product) give us?
//   SERPAPI_KEY=... node scripts/photo-shape.mjs id1,id2,id3
import { readFileSync } from "node:fs";
const KEY = process.env.SERPAPI_KEY;
const data = JSON.parse(readFileSync(new URL("../data/gifts.json", import.meta.url), "utf8"));
const ids = (process.argv[2] || "").split(",").filter(Boolean);
async function serp(params) {
  const u = new URL("https://serpapi.com/search.json");
  u.search = new URLSearchParams({ ...params, api_key: KEY }).toString();
  const r = await fetch(u); return r.ok ? r.json() : (console.log("HTTP", r.status, await r.text()), null);
}
async function size(url) {
  try { const r = await fetch(url); const b = Buffer.from(await r.arrayBuffer());
    // PNG / JPEG / WebP dimension sniff
    if (b[0] === 0x89) return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)} png`;
    if (b.slice(8, 12).toString() === "WEBP") {
      const kind = b.slice(12, 16).toString();
      if (kind === "VP8X") return `${1 + b.readUIntLE(24, 3)}x${1 + b.readUIntLE(27, 3)} webp`;
      if (kind === "VP8 ") return `${b.readUInt16LE(26) & 0x3fff}x${b.readUInt16LE(28) & 0x3fff} webp`;
      if (kind === "VP8L") { const v = b.readUInt32LE(21); return `${(v & 0x3fff) + 1}x${((v >> 14) & 0x3fff) + 1} webp`; }
      return `webp ${b.length}B`;
    }
    for (let i = 2; i < b.length - 9;) { if (b[i] !== 0xff) break; const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xc3) return `${b.readUInt16BE(i + 7)}x${b.readUInt16BE(i + 5)} jpg`; i += 2 + len; }
    return `${r.headers.get("content-type")} ${b.length}B`;
  } catch (e) { return "fetch failed " + e.message; }
}
for (const id of ids) {
  const g = data.gifts.find((x) => x.id === id); if (!g) { console.log("no gift", id); continue; }
  const q = g.search_query || `${g.brand || ""} ${g.name}`;
  const s = await serp({ engine: "google_shopping", q, gl: "us", hl: "en" });
  const r = (s?.shopping_results || [])[0];
  if (!r) { console.log(id, "no shopping results"); continue; }
  console.log(`\n== ${id}: "${r.title}" (${r.source}) list thumb ${await size(r.thumbnail)}`);
  const tok = r.immersive_product_page_token;
  if (!tok) { console.log("no immersive token"); continue; }
  const p = await serp({ engine: "google_immersive_product", page_token: tok });
  const pr = p?.product_results || {};
  console.log(`product: "${pr.title}" brand ${pr.brand}`);
  for (const [i, u] of (pr.thumbnails || []).slice(0, 3).entries()) console.log(`  thumbnails[${i}]`, await size(u));
  console.log("  stores:", (pr.stores || []).slice(0, 4).map((x) => x.name).join(", "));
}
