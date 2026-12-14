// Schedules today's Shorts on YouTube and X through Buffer's official API (no browser automation, per the
// spam-safety plan): one post per video per channel, at 11 AM, 5 PM and 8 PM Eastern, each with its own caption.
//
//   BUFFER_API_KEY=...  node scripts/buffer-post.mjs --introspect   # print orgs, channels and the createPost input schema
//   BUFFER_API_KEY=...  BUFFER_LIVE=1 node scripts/buffer-post.mjs  # schedule (without BUFFER_LIVE it only prints the plan)
//
// Videos and captions come from videos/ (scripts/build-shorts.mjs). Public video URLs come from videos/urls.json,
// written by the workflow after it attaches the day's videos to a GitHub release.

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const KEY = process.env.BUFFER_API_KEY;
if (!KEY) { console.log("BUFFER_API_KEY not set; skipping Buffer."); process.exit(0); }
const LIVE = process.env.BUFFER_LIVE === "1";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const VID = join(root, "videos");

async function gql(query, variables = {}) {
  const r = await fetch("https://api.buffer.com", {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) throw new Error(`Buffer ${r.status}: ${JSON.stringify(j.errors || j).slice(0, 600)}`);
  return j.data;
}

const { account } = await gql(`query { account { id timezone organizations { id name } } }`);
const org = account.organizations[0];
const { channels } = await gql(`query($o: OrganizationId!) { channels(input: { organizationId: $o }) { id name displayName service isDisconnected } }`, { o: org.id })
  .catch(() => gql(`query($o: String!) { channels(input: { organizationId: $o }) { id name service } }`, { o: org.id }));
console.log("Organization:", org.name, "| channels:", channels.map((c) => `${c.service}:${c.name}${c.isDisconnected ? " (disconnected)" : ""}`).join(", "));

if (process.argv.includes("--introspect")) {
  const seen = new Set();
  const show = async (name, depth) => {
    if (seen.has(name) || depth > 3) return; seen.add(name);
    const { __type: t } = await gql(`query($n: String!) { __type(name: $n) { name kind inputFields { name type { kind name ofType { kind name ofType { kind name ofType { kind name ofType { kind name } } } } } } enumValues { name } } }`, { n: name });
    if (!t) return console.log(name, ": not found");
    if (t.enumValues) return console.log(`enum ${name}: ${t.enumValues.map((e) => e.name).join(", ")}`);
    const base = (ty) => (ty.name ? ty : base(ty.ofType));
    const sig = (ty) => (ty.kind === "NON_NULL" ? sig(ty.ofType) + "!" : ty.kind === "LIST" ? `[${sig(ty.ofType)}]` : ty.name);
    console.log(`input ${name} { ${(t.inputFields || []).map((f) => `${f.name}: ${sig(f.type)}`).join(", ")} }`);
    for (const f of t.inputFields || []) { const b = base(f.type); if (b.kind === "INPUT_OBJECT" || b.kind === "ENUM") await show(b.name, depth + 1); }
  };
  await show("CreatePostInput", 0);
  for (const n of ["AssetInput", "VideoAssetInput", "ImageAssetInput"]) await show(n, 0);
  process.exit(0);
}

// ---- Plan the day's posts ----
const urls = existsSync(join(VID, "urls.json")) ? JSON.parse(readFileSync(join(VID, "urls.json"), "utf8")) : {};
const vids = readdirSync(VID).filter((f) => f.endsWith(".mp4")).sort();
const section = (txt, head) => { const m = txt.match(new RegExp(`${head}:\\n([\\s\\S]*?)(?=\\n[A-Z][A-Z ]+:\\n|$)`)); return m ? m[1].trim() : ""; };

// 11:00, 17:00 and 20:00 in Toronto/New York today, as UTC ISO strings (handles daylight saving time).
function etToday(hour) {
  const now = new Date();
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  for (const off of [-5, -4]) {
    const d = new Date(`${ymd}T${String(hour).padStart(2, "0")}:00:00${off === -5 ? "-05:00" : "-04:00"}`);
    const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false }).format(d));
    if (h === hour) return d.toISOString();
  }
}
// One Short a day at 2 PM ET (the owner, 2026-11-29) (BUFFER_SLOTS="11,17,20" restores three).
const SLOTS = (process.env.BUFFER_SLOTS || "14").split(",").map(Number).map(etToday);
const yt = channels.find((c) => c.service === "youtube" && !c.isDisconnected);
const x = channels.find((c) => c.service === "twitter" && !c.isDisconnected);
const ig = channels.find((c) => c.service === "instagram" && !c.isDisconnected);
const plan = [];
vids.slice(0, SLOTS.length).forEach((f, i) => {
  const txt = readFileSync(join(VID, f.replace(/\.mp4$/, ".txt")), "utf8");
  const url = urls[f];
  if (!url) return console.warn("No public URL for", f, "- skipped");
  if (Date.parse(SLOTS[i]) < Date.now() + 10 * 60 * 1000) return console.warn("Slot already passed for", f, "- skipped");
  if (yt) plan.push({ channel: yt, dueAt: SLOTS[i], url, title: section(txt, "YOUTUBE TITLE").slice(0, 100), text: section(txt, "YOUTUBE DESCRIPTION") });
  if (x) plan.push({ channel: x, dueAt: SLOTS[i], url, text: section(txt, "X POST") });
  // Older caption files have no Instagram section: reuse the YouTube description without its link.
  const igText = section(txt, "INSTAGRAM CAPTION") || `${section(txt, "YOUTUBE TITLE")}\n\n${section(txt, "YOUTUBE DESCRIPTION").replace(/Prices are approximate[\s\S]*?https:\/\/\S+/, "Full list with prices and stores at hotgiftlist.com")}`;
  // No custom cover: Buffer refuses video thumbnailUrl for every network (Dec 2026: "social networks do not accept
  // custom video thumbnail images"), which cost a refused call each day. The Short's first frame is the finished hook.
  if (ig) plan.push({ channel: ig, dueAt: SLOTS[i], url, text: igText });
});
// BUFFER_ONLY=instagram (comma list) limits a manual run to some channels, e.g. one connected mid-day.
const only = (process.env.BUFFER_ONLY || "").split(",").map((x) => x.trim()).filter(Boolean);
if (only.length) plan.splice(0, plan.length, ...plan.filter((p) => only.includes(p.channel.service)));
for (const p of plan) console.log(`${p.dueAt}  ${p.channel.service}  ${p.title || p.text.split("\n")[0]}  ${p.url}`);
if (!LIVE) { console.log("Dry run (set BUFFER_LIVE=1 to schedule)."); process.exit(0); }

const CREATE = `mutation($input: CreatePostInput!) { createPost(input: $input) {
  ... on PostActionSuccess { post { id dueAt } }
  ... on MutationError { message } } }`;
let ok = 0;
for (const p of plan) {
  const input = { text: p.text, channelId: p.channel.id, schedulingType: "automatic", mode: "customScheduled", needsApproval: false, dueAt: p.dueAt, assets: [{ video: p.cover ? { url: p.url, thumbnailUrl: p.cover } : { url: p.url } }] };
  // X shows posts with outside links to fewer people, so the link goes in a reply under the video post.
  if (p.channel.service === "twitter") {
    const linkLine = p.text.split("\n").find((l) => /https?:\/\//.test(l));
    if (linkLine) {
      const main = p.text.replace(linkLine + "\n", "").replace(linkLine, "").replace(/\n{3,}/g, "\n\n").trim();
      input.text = main;
      input.metadata = { twitter: { thread: [{ text: main, assets: input.assets }, { text: linkLine, assets: [] }] } };
    }
  }
  if (p.channel.service === "instagram") input.metadata = { instagram: { type: "reel", shouldShareToFeed: true, isAiGenerated: false } };
  if (p.channel.service === "youtube") input.metadata = { youtube: { title: p.title, privacy: "public", madeForKids: false, notifySubscribers: true, embeddable: true, type: "short", isAiGenerated: false, categoryId: "26" } };
  try {
    let { createPost: res } = await gql(CREATE, { input }).catch((e) => ({ createPost: { message: e.message } }));
    if (!res.post && input.metadata?.twitter) {
      // Thread refused: fall back to a single post with the link in it.
      console.warn("X thread refused, posting without the reply:", res.message);
      delete input.metadata; input.text = p.text;
      ({ createPost: res } = await gql(CREATE, { input }));
    }
    if (!res.post && p.cover) {
      // Cover image refused: post without it (the video's first frame is already the finished hook).
      console.warn("Cover refused, posting without it:", res.message);
      input.assets = [{ video: { url: p.url } }];
      ({ createPost: res } = await gql(CREATE, { input }));
    }
    if (res.post) { ok++; console.log("Scheduled", p.channel.service, res.post.id, res.post.dueAt); } else console.warn("Buffer refused", p.channel.service, res.message);
  } catch (e) { console.warn("Buffer error", p.channel.service, e.message); }
}
console.log(`Scheduled ${ok} of ${plan.length} posts.`);
