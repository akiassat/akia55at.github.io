// Builds a Pinterest bulk-create CSV (Business Hub > Create Pins in bulk) from the guide pins.
// One pin per guide that has an image in /pins, spread over the coming days at a few posts a day.
// Usage: node scripts/pinterest-csv.mjs [perDay=5] [startISO]   -> pins/pinterest-bulk.csv
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://hotgiftlist.com";
const YEAR = new Date().getUTCFullYear();
const perDay = Number(process.argv[2] || 5);
const start = process.argv[3] ? new Date(process.argv[3]) : new Date(Date.now() + 30 * 60000);

// Board names must match the boards on pinterest.com/hotgiftlist exactly.
const BOARD = {
  "Gift Ideas for Her": /for-her|^beauty-|^fragrance/,
  "Gift Ideas for Him": /for-him|^fitness/,
  "Gift Ideas for Kids": /kids|toddler|stem-toys|interactive-toys|^games-gifts/,
  "Gifts Under $50": /^gifts-under-(25|50)$|white-elephant/,
  "Stocking Stuffer Ideas": /stocking/,
  "Gifts for Mom": /mom|self-care|cozy|^home-|kitchen|sleep/,
  "Gifts for Dad": /dad|outdoor/,
  "Tech Gift Ideas": /^tech-gifts$|gamers|gifts-under-100/
};
const boardFor = (slug) => Object.keys(BOARD).find((b) => BOARD[b].test(slug));

const guides = JSON.parse(readFileSync(join(root, "data", "guides.json"), "utf8"));
const csvEsc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const rows = [];
// Interleave boards so consecutive pins don't all land on the same board.
const queue = guides.filter((g) => existsSync(join(root, "pins", `${g.slug}.jpg`)) && boardFor(g.slug));
const byBoard = {};
for (const g of queue) (byBoard[boardFor(g.slug)] ||= []).push(g);
const order = [];
while (Object.values(byBoard).some((a) => a.length)) for (const a of Object.values(byBoard)) if (a.length) order.push(a.shift());

// Post times (Eastern): late morning, lunch, evening, night: when gift shoppers browse.
const SLOTS = [11, 13, 17, 20, 22].slice(0, perDay);
order.forEach((g, i) => {
  const day = Math.floor(i / SLOTS.length), hour = SLOTS[i % SLOTS.length];
  const t = new Date(start); t.setUTCDate(t.getUTCDate() + day); t.setUTCHours(hour + 5, 7 * (i % 8), 0, 0);
  if (t < start) t.setUTCDate(t.getUTCDate() + 1);
  const title = `${g.h1} ${YEAR}: ${g.ids.length} trending picks`.slice(0, 100);
  const desc = `${g.h1} that people actually want right now, ranked by daily trend data from gift guides, bestseller lists and search. Prices and stores for every pick, updated every morning. Christmas gift ideas ${YEAR}.`.slice(0, 500);
  rows.push([title, `${ORIGIN}/pins/${g.slug}.jpg`, boardFor(g.slug), "", desc,
    `${ORIGIN}/guides/${g.slug}/?utm_source=pinterest&utm_medium=social`, t.toISOString().slice(0, 19), `${g.h1.toLowerCase()}, gift ideas, christmas gifts ${YEAR}`]);
});
writeFileSync(join(root, "pins", "pinterest-bulk.csv"),
  ["Title,Media URL,Pinterest board,Thumbnail,Description,Link,Publish date,Keywords"].concat(rows.map((r) => r.map(csvEsc).join(","))).join("\n") + "\n");
// A .txt twin opens as a page in a browser (the .csv downloads), which makes manual uploads easier.
writeFileSync(join(root, "pins", "pinterest-bulk.txt"), readFileSync(join(root, "pins", "pinterest-bulk.csv")));
console.log(`Wrote ${rows.length} pins to pins/pinterest-bulk.csv (${perDay}/day from ${start.toISOString().slice(0, 16)}Z)`);
