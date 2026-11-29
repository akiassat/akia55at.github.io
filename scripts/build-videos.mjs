// Short vertical videos (1080x1920, ~16s, silent so each platform can add trending audio):
// a "top 5" countdown for one gift guide per day, plus a caption file ready to paste or post.
// Usage: node scripts/build-videos.mjs [guide-slug ...]   (default: today's guide in rotation)
// Needs Playwright (Chromium) and ffmpeg; without them it logs and exits so the daily run continues.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let chromium;
const { createRequire } = await import("node:module");
try { ({ chromium } = await import("playwright").catch(() => createRequire(import.meta.url)("playwright"))); } catch { console.warn("Playwright not installed; skipping videos."); process.exit(0); }
try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { console.warn("ffmpeg not installed; skipping videos."); process.exit(0); }

const data = JSON.parse(readFileSync(join(root, "data", "gifts.json"), "utf8"));
const guides = JSON.parse(readFileSync(join(root, "data", "guides.json"), "utf8"));
const byId = new Map(data.gifts.map((g) => [g.id, g]));
const YEAR = new Date().getUTCFullYear();
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const usd = (p) => (p != null ? `$${Math.round(p)}` : "");

const usable = guides.map((gd) => ({ ...gd, items: gd.ids.map((id) => byId.get(id)).filter((g) => g && g.image && /^https:/.test(g.image)) }))
  .filter((gd) => gd.items.length >= 5);
const args = process.argv.slice(2);
const day = Math.floor(Date.now() / 86400000);
const pick = args.length ? usable.filter((gd) => args.includes(gd.slug)) : [usable[day % usable.length]];

const FONTS = `<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Inter+Tight:wght@600;700&display=swap" rel="stylesheet">`;
const CSS = `*{box-sizing:border-box;margin:0;padding:0}html,body{width:1080px;height:1920px;overflow:hidden}
body{font-family:Inter,sans-serif;background:#fffdf9;color:#211b16;-webkit-font-smoothing:antialiased;border:22px solid #efe8dc;display:flex;flex-direction:column;padding:150px 90px 130px}
h1,.n,.nm{font-family:"Inter Tight",Inter,sans-serif;letter-spacing:-.03em}
.k{font-size:30px;letter-spacing:.3em;text-transform:uppercase;color:#b08a4e;font-weight:600}
.brand{margin-top:auto;display:flex;justify-content:space-between;font-size:34px;color:#7a6f64}.brand b{color:#211b16}
.ph{background:#fff;border-radius:40px;display:flex;align-items:center;justify-content:center;box-shadow:0 30px 60px rgba(60,40,20,.10)}
.ph img{max-width:82%;max-height:82%;object-fit:contain}`;
const page = (inner) => `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>${CSS}</style></head><body>${inner}</body></html>`;

const slides = (gd) => {
  const top = gd.items.slice(0, 5);
  const out = [page(`<div class="k">Trending this week</div>
<h1 style="font-size:150px;font-weight:700;line-height:.98;margin:60px 0 50px">${esc(gd.h1)}</h1>
<div style="font-size:46px;color:#7a6f64;line-height:1.3">The top 5 people are buying right now, counted down.</div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:80px;height:560px">${top.slice(0, 4).map((g) => `<div class="ph"><img src="${esc(g.image)}"></div>`).join("")}</div>
<div class="brand"><b>hotgiftlist.com</b><span>${YEAR}</span></div>`)];
  top.slice().reverse().forEach((g, i) => {
    const rank = 5 - i;
    out.push(page(`<div class="k">${esc(gd.h1)}</div>
<div class="n" style="font-size:230px;font-weight:700;color:#c9a35f;line-height:1;margin:40px 0 10px">#${rank}</div>
<div class="ph" style="height:880px"><img src="${esc(g.image)}"></div>
<div class="nm" style="font-size:66px;font-weight:700;line-height:1.08;margin-top:60px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(g.name)}</div>
${g.price != null ? `<div style="font-size:46px;color:#7a6f64;margin-top:18px">About ${usd(g.price)}</div>` : ""}
<div class="brand"><b>hotgiftlist.com</b><span>Top 5 this week</span></div>`));
  });
  out.push(page(`<div class="k">Want the full list?</div>
<h1 style="font-size:120px;font-weight:700;line-height:1.02;margin:70px 0 50px">${gd.ids.length} trending picks, updated every morning.</h1>
<div style="font-size:50px;color:#7a6f64;line-height:1.35">Prices, stores and our daily trend ranking at</div>
<div style="font-size:78px;font-weight:700;margin-top:40px;color:#211b16">hotgiftlist.com</div>
<div class="brand" style="font-size:32px"><span>Link in bio</span><span>Updated daily</span></div>`));
  return out;
};

const caption = (gd) => {
  const top = gd.items.slice(0, 5);
  const tags = ["giftideas", "christmasgifts", "giftguide", `giftideas${YEAR}`, "holidaygifts"]
    .concat(/kids|toddler|toys/.test(gd.slug) ? ["toys", "giftsforkids"] : /her|mom/.test(gd.slug) ? ["giftsforher"] : /him|dad/.test(gd.slug) ? ["giftsforhim"] : []);
  return `${gd.h1}: the top 5 trending right now 🎁
${top.map((g, i) => `${i + 1}. ${g.name}${g.price != null ? ` (~${usd(g.price)})` : ""}`).join("\n")}
Full list with prices: hotgiftlist.com/guides/${gd.slug}/
${tags.map((t) => "#" + t).join(" ")}
`;
};

const outDir = join(root, "videos");
const tmp = join(root, ".video-tmp");
mkdirSync(outDir, { recursive: true }); mkdirSync(tmp, { recursive: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
// Offline test mode: stand in a local image for product photos (for machines that can't reach the image CDN).
if (process.env.VIDEO_FAKE_IMAGE) {
  const img = readFileSync(process.env.VIDEO_FAKE_IMAGE);
  await tab.route(/gstatic\.com|googleusercontent\.com/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: img }));
}
const HOLD = 2.4, FADE = 0.35;
for (const gd of pick) {
  const frames = [];
  let broken = 0;
  for (const [i, html] of slides(gd).entries()) {
    await tab.setContent(html, { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
    await tab.evaluate(() => document.fonts.ready);
    broken += await tab.evaluate(() => [...document.images].filter((im) => !im.complete || !im.naturalWidth).length);
    const f = join(tmp, `${gd.slug}-${i}.png`);
    writeFileSync(f, await tab.screenshot({ type: "png" }));
    frames.push(f);
  }
  if (broken) { console.warn(`video ${gd.slug}: ${broken} photo(s) failed to load, skipped`); continue; }
  // Each slide holds HOLD seconds with a slow push-in; slides cross-fade into each other.
  // One still per input; zoompan turns it into a (HOLD + FADE)-second clip.
  const inputs = frames.flatMap((f) => ["-i", f]);
  const zoom = frames.map((_, i) => `[${i}:v]scale=1188:2112,zoompan=z='min(zoom+0.0009,1.06)':d=${Math.round((HOLD + FADE) * 30)}:s=1080x1920:fps=30,setsar=1[v${i}]`);
  let chain = "", last = "v0";
  for (let i = 1; i < frames.length; i++) {
    const o = i === frames.length - 1 ? "out" : `x${i}`;
    chain += `;[${last}][v${i}]xfade=transition=fade:duration=${FADE}:offset=${(HOLD * i).toFixed(2)}[${o}]`;
    last = o;
  }
  const mp4 = join(outDir, `${gd.slug}.mp4`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", zoom.join(";") + chain, "-map", "[out]",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "21", "-movflags", "+faststart", mp4]);
  writeFileSync(join(outDir, `${gd.slug}.txt`), caption(gd));
  console.log(`video ${gd.slug}: ${frames.length} slides -> videos/${gd.slug}.mp4`);
}
await browser.close();
