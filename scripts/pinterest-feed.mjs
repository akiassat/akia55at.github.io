// Daily Pinterest auto-publish feeds: one RSS feed per board at /pins/feeds/<board>.xml.
// Pinterest (Settings > Bulk create Pins > Auto-publish) reads each feed about once a day and makes a Pin
// from every item it hasn't seen. So each day this adds a few NEW items (today's freshly rendered guide pin),
// rotating boards and guides so nothing repeats for days. Captions vary and name today's top picks.
// State: data/pin-feed.json. Re-running on the same day adds nothing.
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { BOARD, boardFor, boardSlug } from "./pin-boards.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://hotgiftlist.com";
const PER_DAY = Number(process.env.PIN_FEED_PER_DAY || 5);   // pins added per day across all boards
const KEEP_DAYS = 10;                                        // items stay in the feed this long
const STATE = join(root, "data", "pin-feed.json");
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { items: [], last: {}, boardCursor: 0 };
const guides = JSON.parse(readFileSync(join(root, "data", "guides.json"), "utf8"));
const gifts = new Map(JSON.parse(readFileSync(join(root, "data", "gifts.json"), "utf8")).gifts.map((g) => [g.id, g]));
const now = process.env.NOW ? new Date(process.env.NOW) : new Date(), today = now.toISOString().slice(0, 10), YEAR = now.getUTCFullYear();
const dayNum = Math.floor(now.getTime() / 864e5);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
const short = (n) => {
  const s = n.split(" - ")[0].split(" | ")[0].split(", ")[0].replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
  return s.length <= 36 ? s : s.slice(0, 36).replace(/\s+\S*$/, "").replace(/(\s+(\S{1,3}|for|with|and|the))+$/i, "");
};
// First run: count the pins already scheduled by the bulk CSV as sent on their dates, so feeds start with other guides.
if (!Object.keys(state.last).length && existsSync(join(root, "pins", "pinterest-bulk.csv")))
  for (const line of readFileSync(join(root, "pins", "pinterest-bulk.csv"), "utf8").split("\n").slice(1)) {
    const m = line.match(/\/pins\/([a-z0-9-]+)\.jpg".*"(\d{4}-\d\d-\d\d)T/);
    if (m) state.last[m[1]] = m[2];
  }

const TITLES = [
  (g) => `${g.h1} ${YEAR}: today's top ${Math.min(10, g.ids.length)}`,
  (g) => `${g.h1}: what people want right now`,
  (g) => `${g.h1}, ranked by what's trending`,
  (g) => `Trending now: ${g.h1.charAt(0).toLowerCase() + g.h1.slice(1)}`,
  (g) => `${g.h1} (updated ${now.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Toronto" })})`
];
const DESCS = [
  (g, p) => `Today's top picks: ${p}. Ranked by daily trend data from gift guides, bestseller lists and search, with prices and stores for each.`,
  (g, p) => `${p} lead the list today. We re-rank every morning from what people are actually searching for and buying. Christmas gift ideas ${YEAR}.`,
  (g, p) => `Stuck on what to get? Start with ${p}. Every pick has today's price and where to buy it.`,
  (g, p) => `Fresh ranking for ${YEAR}: ${p}, and more. Updated daily, so the list moves when trends do.`
];

// Free party tools (not guides). Their pins link to the tool and show gift photos from the `from` guide.
const TOOLS = [
  {
    slug: "secret-santa-generator", url: "/secret-santa-generator.html", from: "gifts-under-25", until: "2026-12-22",
    pinTitle: "Secret Santa generator", sub: "Draw names online in a minute. Free and private.",
    steps: ["Add everyone's names", "Keep couples apart", "Send each person a private link"],
    titles: [
      `Free Secret Santa generator: draw names online (${YEAR})`,
      "Secret Santa name draw with private links, no sign-up",
      "Draw Secret Santa names online in a minute",
      "Office or family Secret Santa? Draw names free online"
    ],
    descs: [
      "Draw Secret Santa names online for free. Add your group, keep couples apart, set a budget and send each person a private link. No sign-up or email needed, plus gift ideas under your budget.",
      "No hat, no spreadsheet: this free Secret Santa generator draws names, keeps partners apart and gives everyone a private link to see who they got. Works for family, friends and the office.",
      "Running Secret Santa this year? Draw names in a minute with private reveal links, then browse trending gifts under $25 and $50."
    ]
  },
  {
    slug: "secret-santa-wish-list", url: "/secret-santa-wish-list.html", from: "gifts-under-25", until: "2026-12-20",
    pinTitle: "Secret Santa wish list", sub: "Tell your Santa what you'd love. One free link.",
    steps: ["Fill in likes and sizes", "Add your no-gos", "Send one link to your Santa"],
    titles: [
      `Secret Santa questionnaire: a free wish list to send (${YEAR})`,
      "25 Secret Santa questions, plus a wish list link to share",
      "Help your Secret Santa: send your likes, sizes and no-gos",
      "Free Secret Santa wish list template, shareable in one link"
    ],
    descs: [
      "A free Secret Santa questionnaire: fill in your likes, sizes and no-gos, then send one link to your Santa. Comes with trending gift ideas that match.",
      "Make Secret Santa easy for everyone. Answer a few quick questions (favorite snacks, sizes, hobbies, hard no's) and share your wish list with one link.",
      "Organizing Secret Santa? Have everyone fill in this free wish list after the draw so nobody ends up with another mug."
    ]
  },
  {
    slug: "white-elephant-game", url: "/white-elephant-game.html", from: "gifts-under-50", until: "2026-12-22",
    pinTitle: "White elephant made easy", sub: "Simple rules and a free helper for your phone.",
    steps: ["Random turn order", "Track steals and locked gifts", "Final swap for player one"],
    titles: [
      `White elephant rules and a free game helper (${YEAR})`,
      "How to play white elephant, plus a free steal tracker",
      "White elephant gift exchange: rules that end the arguments",
      "Hosting white elephant? Use this free turn and steal tracker"
    ],
    descs: [
      "White elephant rules in plain English, plus a free helper that picks the turn order, counts steals and locks gifts. Works on any phone, no sign-up.",
      "Settle the steal rules before the party: a simple white elephant guide with a free game helper for turn order, steal limits and the final swap.",
      "Hosting a white elephant gift exchange? Get the rules, a free steal tracker and trending gift ideas under $50 that people actually fight over."
    ]
  }
];

if (!state.items.some((i) => i.date === today)) {
  const boards = Object.keys(BOARD);
  const ready = guides.filter((g) => existsSync(join(root, "pins", `${g.slug}.jpg`)) && boardFor(g.slug));
  let added = 0;
  for (let k = 0; k < boards.length && added < PER_DAY; k++) {
    const board = boards[(state.boardCursor + k) % boards.length];
    // The guide on this board that went out longest ago (never first).
    // Guides pinned in the last 4 days (or already scheduled ahead) sit out.
    const rest = new Date(now.getTime() - 4 * 864e5).toISOString().slice(0, 10);
    const pick = ready.filter((g) => boardFor(g.slug) === board && !((state.last[g.slug] || "") > rest)).sort((a, b) => (state.last[a.slug] || "").localeCompare(state.last[b.slug] || ""))[0];
    if (!pick) continue;
    const names = pick.ids.map((id) => gifts.get(id)).filter(Boolean).slice(0, 3).map((g) => short(g.name));
    const v = dayNum + added;
    // Rotate designs (Tailwind: a new image to an already-pinned URL keeps ~64% of reach, the same image ~11%).
    const VARIANTS = ["budget", "hero", "spotlight", "gallery", "ranked"];
    const variant = VARIANTS[(dayNum + added * 2) % VARIANTS.length];
    state.items.push({
      guid: `${pick.slug}-${today}`, date: today, board, slug: pick.slug, variant, rank: 1 + ((dayNum + added) % 3),
      title: TITLES[v % TITLES.length](pick).slice(0, 100),
      desc: (DESCS[v % DESCS.length](pick, names.join(", ")) + " We may earn a commission from links on our site.").slice(0, 500)
    });
    state.last[pick.slug] = today;
    added++;
  }
  state.boardCursor = (state.boardCursor + added) % boards.length;
  // Party-season tools get at most one extra pin a day, each tool resting 4+ days between pins.
  const rest = new Date(now.getTime() - 4 * 864e5).toISOString().slice(0, 10);
  const tool = TOOLS.filter((t) => today <= t.until && boardFor(t.slug) && !((state.last[t.slug] || "") > rest))
    .sort((a, b) => (state.last[a.slug] || "").localeCompare(state.last[b.slug] || ""))[0];
  if (tool) {
    state.toolN = state.toolN || {};
    const v = state.toolN[tool.slug] = (state.toolN[tool.slug] || 0) + 1;   // each tool walks its own captions in order
    state.items.push({
      guid: `${tool.slug}-${today}`, date: today, board: boardFor(tool.slug), slug: tool.slug, variant: "tool", tool: true,
      url: tool.url, from: tool.from, pinTitle: tool.pinTitle, sub: tool.sub, steps: tool.steps,
      title: tool.titles[v % tool.titles.length].slice(0, 100),
      desc: (tool.descs[v % tool.descs.length] + " We may earn a commission from links on our site.").slice(0, 500)
    });
    state.last[tool.slug] = today;
    console.log(`Added tool pin ${tool.slug}`);
  }
  console.log(`Added ${added} pin(s) for ${today}`);
} else console.log(`Pins for ${today} already in the feeds`);

const cutoff = new Date(now.getTime() - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
// Pinterest rejects (and may later disconnect) an empty feed, so each board keeps at least its newest item.
const newest = new Set(Object.keys(BOARD).map((b) => state.items.filter((i) => i.board === b).sort((x, y) => y.date.localeCompare(x.date))[0]).filter(Boolean));
state.items = state.items.filter((i) => i.date >= cutoff || newest.has(i));
writeFileSync(STATE, JSON.stringify(state, null, 1));

mkdirSync(join(root, "pins", "feeds"), { recursive: true });
for (const board of Object.keys(BOARD)) {
  const items = state.items.filter((i) => i.board === board).sort((a, b) => b.date.localeCompare(a.date));
  // A tool pin has no guide image to fall back on, so it waits until its own image exists.
  const xml = items.filter((i) => !i.tool || existsSync(join(root, "pins", "v", `${i.guid}.jpg`))).map((i) => {
    const own = join(root, "pins", "v", `${i.guid}.jpg`);
    const file = existsSync(own) ? own : join(root, "pins", `${i.slug}.jpg`);
    const img = existsSync(own) ? `${ORIGIN}/pins/v/${i.guid}.jpg` : `${ORIGIN}/pins/${i.slug}.jpg?d=${i.date.replace(/-/g, "")}`;
    const len = existsSync(file) ? statSync(file).size : 0;
    const link = `${ORIGIN}${i.url || `/guides/${i.slug}/`}?utm_source=pinterest&utm_medium=social&utm_campaign=autopin`;
    return `<item><title>${esc(i.title)}</title><link>${esc(link)}</link><guid isPermaLink="false">${esc(i.guid)}</guid>` +
      `<pubDate>${new Date(i.date + "T10:00:00Z").toUTCString()}</pubDate><description>${esc(i.desc)}</description>` +
      `<enclosure url="${esc(img)}" type="image/jpeg" length="${len}"/><media:content url="${esc(img)}" medium="image" type="image/jpeg" width="1000" height="1500"/></item>`;
  }).join("\n");
  writeFileSync(join(root, "pins", "feeds", `${boardSlug(board)}.xml`),
    `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>` +
    `<title>HotGiftList: ${esc(board)}</title><link>${ORIGIN}/</link><description>Trending ${esc(board.toLowerCase())}, re-ranked every morning.</description><language>en-us</language>\n${xml}\n</channel></rss>\n`);
}
console.log("Feeds:", Object.keys(BOARD).map((b) => `${ORIGIN}/pins/feeds/${boardSlug(b)}.xml`).join(" "));
