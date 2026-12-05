// Animated vertical Shorts (1080x1920, 30fps), voiced with Piper TTS when PIPER_MODEL is set (silent otherwise).
// Each style is one HTML page whose CSS animations are stepped frame by frame in Chromium,
// then piped into ffmpeg. Hook in the first second, fast cuts, progress bar, on-screen prices.
// Usage: node scripts/build-shorts.mjs [--style=ranked|kinetic|guess] [--n=3] [guide-slug ...]
//   default: data/site.json shortStyle (or all three styles for previews), today's guides in rotation.
// Env VIDEO_FAKE_IMAGE=path stands in a local image for product photos (offline tests).
// Needs Playwright (Chromium) and ffmpeg; without them it logs and exits so the daily run continues.
import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawn } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let chromium;
const { createRequire } = await import("node:module");
try { ({ chromium } = await import("playwright").catch(() => createRequire(import.meta.url)("playwright"))); } catch { console.warn("Playwright not installed; skipping shorts."); process.exit(0); }
try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { console.warn("ffmpeg not installed; skipping shorts."); process.exit(0); }

const argv = process.argv.slice(2);
const opt = Object.fromEntries(argv.filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("=")));
const slugs = argv.filter((a) => !a.startsWith("--"));
const site = JSON.parse(readFileSync(join(root, "data", "site.json"), "utf8"));
const STYLES = opt.style ? opt.style.split(",") : site.shortStyle ? [site.shortStyle] : ["ranked", "kinetic", "guess"];
const N = Number(opt.n || 1);

const data = JSON.parse(readFileSync(join(root, "data", "gifts.json"), "utf8"));
const guides = JSON.parse(readFileSync(join(root, "data", "guides.json"), "utf8"));
const byId = new Map(data.gifts.map((g) => [g.id, g]));
const YEAR = new Date().getUTCFullYear();
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const usd = (p) => (p != null ? `$${Math.round(p)}` : "");
// Short display name: drop the brand prefix and anything after a comma or dash.
const shortName = (g) => {
  let n = String(g.name || "");
  // Keep the brand: "Bluey", "Pokemon" and "MrBeast" are often the whole reason a kid wants it.
  n = n.split(/\s[-–|]\s|,\s/)[0];
  return n.length > 42 ? n.slice(0, 40).replace(/\s\S*$/, "") + "…" : n;
};

const usable = guides.map((gd) => ({ ...gd, items: gd.ids.map((id) => byId.get(id)).filter((g) => g && g.image && /^https:/.test(g.image)) }))
  .filter((gd) => gd.items.length >= 5);
const day = Math.floor(Date.now() / 86400000);
const pick = slugs.length ? usable.filter((gd) => slugs.includes(gd.slug))
  : Array.from({ length: Math.min(N, usable.length) }, (_, i) => usable[(day * N + i) % usable.length]);
// Focus topics (data/site.json focusGuides; the owner 2026-11-30: K-beauty / clean beauty): every other day the first
// Short comes from a focus guide that has enough gifts, rotating through them.
const focus = usable.filter((gd) => (site.focusGuides || []).includes(gd.slug));
if (!slugs.length && focus.length && pick.length && day % 2 === 0) pick[0] = focus[Math.floor(day / 2) % focus.length];

// Prices in Shorts. A verified drop (g.deal) is one store's sale price next to that store's own "was" price, so
// when we show the drop we show that store's sale price, never the typical price (which can be higher than "was":
// the owner caught "$150 crossed out, $168" on 2026-11-30). Without a real drop we show the typical price alone.
const shownDeal = (g) => (g.deal && g.deal.pct >= 10 && g.deal.now && g.deal.was > g.deal.now * 1.05 ? g.deal : null);
const priceOf = (g) => { const d = shownDeal(g); return d ? d.now : g.price; };
// ---------- shared page frame ----------
const FONTS = `<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700;800&family=Inter+Tight:wght@700;800;900&display=swap" rel="stylesheet">`;
const BASE = `*{box-sizing:border-box;margin:0;padding:0}html,body{width:1080px;height:1920px;overflow:hidden}
body{font-family:Inter,sans-serif;-webkit-font-smoothing:antialiased;position:relative}
.t{font-family:"Inter Tight",Inter,sans-serif;letter-spacing:-.035em}
.sc{position:absolute;inset:0;opacity:0;animation-name:scene;animation-timing-function:linear;animation-fill-mode:both}
@keyframes scene{0%{opacity:0}4%{opacity:1}96%{opacity:1}100%{opacity:0}}
.a{animation-fill-mode:both;animation-timing-function:cubic-bezier(.2,.8,.2,1)}
@keyframes up{from{opacity:0;transform:translateY(80px)}to{opacity:1;transform:none}}
@keyframes pop{0%{opacity:0;transform:scale(.6)}70%{opacity:1;transform:scale(1.06)}100%{opacity:1;transform:scale(1)}}
@keyframes slam{0%{opacity:0;transform:scale(1.8)}100%{opacity:1;transform:scale(1)}}
@keyframes drift{from{transform:scale(1)}to{transform:scale(1.08)}}
@keyframes inL{from{opacity:0;transform:translateX(-160px)}to{opacity:1;transform:none}}
@keyframes bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes flip{0%{opacity:0;transform:rotateX(90deg)}100%{opacity:1;transform:none}}
@keyframes ring{from{stroke-dashoffset:0}to{stroke-dashoffset:540}}
@keyframes fadeout{from{opacity:1}to{opacity:0}}
.prog{position:absolute;left:0;top:0;height:12px;width:100%;transform-origin:left;animation:bar linear both}`;
// a(elementAnim, startSeconds, durationSeconds)
const a = (name, at, dur = 0.5) => `animation-name:${name};animation-delay:${at}s;animation-duration:${dur}s`;
const scene = (at, dur, inner, extra = "") => `<div class="sc" style="animation-delay:${at}s;animation-duration:${dur}s;${extra}">${inner}</div>`;
const page = (css, body, total) => `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>${BASE}${css}</style></head><body>${body}<div class="prog" style="animation-duration:${total}s"></div></body></html>`;

// ---------- style 1: Ranked (matches the Ranked pins: champagne, countdown) ----------
function ranked(gd, T = {}) {
  const top = gd.items.slice(0, gd.count || 5), HOOK = Math.max(2.0, T.hook || 0), END = Math.max(2.4, T.end || 0);
  const cueAt = { hook: 0.2 };
  const css = `body{background:#fffdf9;color:#211b16}.prog{background:#c9a35f}
.k{font-size:32px;letter-spacing:.28em;text-transform:uppercase;color:#b08a4e;font-weight:700}
.ph{background:#fff;border-radius:44px;display:flex;align-items:center;justify-content:center;box-shadow:0 40px 80px rgba(60,40,20,.12);overflow:hidden}
.ph img{width:84%;height:84%;object-fit:contain}
.brand{position:absolute;left:90px;right:90px;bottom:110px;display:flex;justify-content:space-between;font-size:34px;color:#7a6f64}.brand b{color:#211b16}`;
  let t = 0, body = "";
  body += scene(t, HOOK, `<div style="padding:170px 90px">
<div class="k a" style="${a("up", 0.05, .4)}">Trending this week</div>
<h1 class="t a" style="font-size:132px;font-weight:900;line-height:.98;margin:50px 0 0;${a("up", 0.15, .5)}">${esc(gd.h1)}</h1>
<div class="t a" style="font-size:64px;font-weight:800;color:#c9a35f;margin-top:40px;${a("up", 0.45, .5)}">Top ${top.length}, counted down</div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:80px;height:640px">${top.slice(0, 4).map((g, i) => `<div class="ph a" style="${a("pop", 0.5 + i * 0.12, .5)}"><img src="${esc(g.image)}"></div>`).join("")}</div></div>
<div class="brand"><b>hotgiftlist.com</b><span>${YEAR}</span></div>`);
  t += HOOK;
  top.slice().reverse().forEach((g, i) => {
    const rank = top.length - i, s = t, EACH = Math.max(2.3, (T.each || [])[i] || 0);
    cueAt["i" + i] = s + 0.15;
    body += scene(s, EACH, `<div style="padding:150px 90px">
<div style="display:flex;align-items:baseline;gap:30px"><div class="t a" style="font-size:240px;font-weight:900;color:#c9a35f;line-height:1;${a("inL", 0, .45)}">#${rank}</div>
<div class="k a" style="${a("up", .15, .4)}">${esc(gd.h1)}</div></div>
<div class="ph a" style="height:900px;margin-top:30px;${a("pop", .1, .5)}"><img class="a" style="${a("drift", 0, EACH)};animation-timing-function:linear" src="${esc(g.image)}"></div>
<div class="t a" style="font-size:72px;font-weight:800;line-height:1.05;margin-top:56px;${a("up", .3, .45)}">${esc(shortName(g))}</div>
${g.price != null ? `<div class="a" style="display:inline-block;margin-top:26px;background:#211b16;color:#fffdf9;font-size:50px;font-weight:700;padding:14px 34px;border-radius:999px;${a("pop", .55, .4)}">about ${usd(priceOf(g))}</div>` : ""}
</div><div class="brand"><b>hotgiftlist.com</b><span>Top ${top.length} this week</span></div>`.replace(/animation-delay:([\d.]+)s/g, (m, d) => `animation-delay:${(s + Number(d)).toFixed(2)}s`));
    t += EACH;
  });
  body += scene(t, END, `<div style="padding:260px 90px">
<div class="k a" style="${a("up", t + .05, .4)}">Want the full list?</div>
<h1 class="t a" style="font-size:118px;font-weight:900;line-height:1.02;margin:60px 0 50px;${a("up", t + .15, .5)}">${gd.total || gd.ids.length} trending picks, updated every morning.</h1>
<div class="t a" style="font-size:84px;font-weight:900;${a("pop", t + .5, .5)}">hotgiftlist.com</div></div>
<div class="brand"><span>Link in bio</span><span>Prices and stores</span></div>`);
  t += END;
  cueAt.end = t - END + 0.2;
  return { html: page(css, body, t), total: t, cueAt };
}

// ---------- style 2: Kinetic (dark, big words that slam in, fast cuts) ----------
function kinetic(gd) {
  const top = gd.items.slice(0, 5), HOOK = 1.8, EACH = 1.9, END = 2.2;
  const css = `body{background:#0e0c0a;color:#fff}.prog{background:#e6c27a}
.cap{position:absolute;left:70px;right:70px;text-align:center}
.word{display:inline-block;margin:0 14px}
.hl{background:#e6c27a;color:#0e0c0a;padding:0 18px;border-radius:14px}
.img{position:absolute;left:0;right:0;top:330px;height:1000px;display:flex;align-items:center;justify-content:center}
.img .card{width:900px;height:1000px;border-radius:60px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden}
.img img{width:86%;height:86%;object-fit:contain}
.rk{position:absolute;left:70px;top:150px;font-size:110px;font-weight:900;color:#e6c27a}
.url{position:absolute;bottom:90px;left:0;right:0;text-align:center;font-size:34px;color:#a99f93;letter-spacing:.08em}`;
  const hookWords = gd.h1.replace(/^Best /, "").split(" ");
  let t = 0, body = "";
  body += scene(t, HOOK, `<div class="cap t" style="top:520px;font-size:150px;font-weight:900;line-height:1.05">
${["Stop", "scrolling."].map((w, i) => `<span class="word a" style="${a("slam", .0 + i * .22, .25)}">${w}</span>`).join("")}</div>
<div class="cap t" style="top:900px;font-size:92px;font-weight:800;line-height:1.1">${hookWords.map((w, i) => `<span class="word a" style="${a("slam", .55 + i * .12, .22)}">${esc(w)}</span>`).join("")}</div>
<div class="cap t a" style="top:1250px;font-size:76px;font-weight:800;${a("pop", 1.0, .35)}"><span class="hl">people are buying now</span></div>
<div class="url">HOTGIFTLIST.COM</div>`);
  t += HOOK;
  top.forEach((g, i) => {
    const s = t;
    const words = shortName(g).split(" ");
    body += scene(s, EACH, `<div class="rk t a" style="${a("slam", s, .25)}">${i + 1}</div>
<div class="img"><div class="card a" style="${a("pop", s, .35)}"><img class="a" style="${a("drift", s, EACH)};animation-timing-function:linear" src="${esc(g.image)}"></div></div>
<div class="cap t" style="top:1400px;font-size:78px;font-weight:900;line-height:1.08">${words.map((w, j) => `<span class="word a" style="${a("slam", s + .15 + j * .08, .2)}">${esc(w)}</span>`).join("")}</div>
${g.price != null ? `<div class="cap t a" style="top:1640px;font-size:84px;font-weight:900;${a("pop", s + .6, .3)}"><span class="hl">${usd(priceOf(g))}</span></div>` : ""}
<div class="url">HOTGIFTLIST.COM</div>`);
    t += EACH;
  });
  body += scene(t, END, `<div class="cap t" style="top:560px;font-size:120px;font-weight:900;line-height:1.05">
<span class="word a" style="${a("slam", t, .25)}">${gd.ids.length}</span><span class="word a" style="${a("slam", t + .2, .25)}">more</span><span class="word a" style="${a("slam", t + .4, .25)}">picks</span></div>
<div class="cap t a" style="top:860px;font-size:70px;font-weight:700;color:#cfc6ba;${a("up", t + .6, .4)}">with prices, updated daily</div>
<div class="cap t a" style="top:1150px;font-size:96px;font-weight:900;${a("pop", t + .9, .35)}"><span class="hl">hotgiftlist.com</span></div>`);
  t += END;
  return { html: page(css, body, t), total: t };
}

// ---------- style 3: Guess the price (interactive, drives comments) ----------
function guess(gd, T = {}) {
  const top = gd.items.filter((g) => g.price != null).slice(0, 4), HOOK = Math.max(1.8, T.hook || 0), END = Math.max(2.2, T.end || 0);
  const cueAt = { hook: 0.15 };
  const css = `body{background:#f4efe6;color:#211b16}.prog{background:#211b16}
.cap{position:absolute;left:80px;right:80px;text-align:center}
.card{position:absolute;left:90px;right:90px;top:300px;height:1000px;border-radius:56px;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 40px 90px rgba(60,40,20,.14);overflow:hidden}
.card img{width:84%;height:84%;object-fit:contain}
.ring{position:absolute;right:120px;top:330px;width:190px;height:190px}
.price{display:inline-block;background:#211b16;color:#fffdf9;border-radius:28px;padding:16px 46px;font-size:120px;font-weight:900}
.was{font-size:52px;color:#9a8f83;text-decoration:line-through;margin-right:24px}
.url{position:absolute;bottom:90px;left:0;right:0;text-align:center;font-size:34px;color:#7a6f64;letter-spacing:.08em}`;
  let t = 0, body = "";
  body += scene(t, HOOK, `<div class="cap t a" style="top:470px;font-size:150px;font-weight:900;line-height:1;${a("slam", 0, .3)}">Guess<br>the price.</div>
<div class="cap t a" style="top:860px;font-size:68px;font-weight:800;color:#8a6a33;${a("up", .45, .4)}">${esc(gd.h1)}</div>
<div class="cap a" style="top:1050px;font-size:54px;font-weight:600;color:#5d544b;${a("up", .8, .4)}">How many can you get right?</div>
<div style="position:absolute;left:90px;right:90px;top:1230px;display:grid;grid-template-columns:repeat(3,1fr);gap:24px">${top.slice(0, 3).map((g, i) => `<div class="a" style="height:330px;border-radius:40px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;box-shadow:0 30px 60px rgba(60,40,20,.12);${a("pop", .6 + i * .1, .4)}"><img src="${esc(g.image)}" style="width:84%;height:84%;object-fit:contain"></div>`).join("")}</div>
<div class="url">HOTGIFTLIST.COM</div>`);
  t += HOOK;
  top.forEach((g, i) => {
    const R = Math.max(1.5, (T.reveal || [])[i] || 0), EACH = Math.max(3.0, (T.each || [])[i] || 0);
    const s = t, reveal = s + R;
    cueAt["n" + i] = s + 0.1; cueAt["p" + i] = reveal + 0.05;
    const deal = shownDeal(g);
    body += scene(s, EACH, `<div class="cap t a" style="top:130px;font-size:60px;font-weight:800;${a("up", s, .3)}">${i + 1} of ${top.length}</div>
<div class="card a" style="${a("pop", s, .4)}"><img class="a" style="${a("drift", s, EACH)};animation-timing-function:linear" src="${esc(g.image)}"></div>
<svg class="ring a" viewBox="0 0 190 190" style="${a("fadeout", reveal, .2)}"><circle cx="95" cy="95" r="86" fill="#fff" stroke="#e7dfd2" stroke-width="14"/>
<circle cx="95" cy="95" r="86" fill="none" stroke="#211b16" stroke-width="14" stroke-dasharray="540" transform="rotate(-90 95 95)" class="a" style="${a("ring", s, R)};animation-timing-function:linear"/></svg>
<div class="cap t a" style="top:1350px;font-size:70px;font-weight:800;line-height:1.08;${a("up", s + .2, .35)}">${esc(shortName(g))}</div>
<div class="cap a" style="top:1560px;${a("flip", reveal, .35)}">${deal ? `<span class="was">${usd(deal.was)}</span>` : ""}<span class="price t">${usd(priceOf(g))}</span>${deal && deal.store ? `<div style="margin-top:18px;font-size:44px;font-weight:600;color:#5d544b">on sale at ${esc(deal.store)}</div>` : ""}</div>
<div class="url">HOTGIFTLIST.COM</div>`);
    t += EACH;
  });
  body += scene(t, END, `<div class="cap t a" style="top:560px;font-size:120px;font-weight:900;line-height:1.02;${a("slam", t, .3)}">How many<br>did you get?</div>
<div class="cap a" style="top:930px;font-size:58px;font-weight:600;color:#5d544b;${a("up", t + .5, .4)}">${gd.ids.length} more trending gifts, with prices and stores, at</div>
<div class="cap t a" style="top:1150px;font-size:96px;font-weight:900;${a("pop", t + .8, .35)}">hotgiftlist.com</div>`);
  t += END;
  cueAt.end = t - END + 0.2;
  return { html: page(css, body, t), total: t, cueAt };
}

const BUILD = { ranked, kinetic, guess };
// Captions vary by day and slot so no two posts read alike (YouTube "repetitive/templated" and
// X "duplicative / copypasta" rules). At most 3 hashtags, all relevant. Writes a YouTube title,
// a YouTube description and a separate X post.
const pickOf = (arr, seed) => arr[Math.abs(seed) % arr.length];
const seedOf = (str) => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
const caption = (gd, style, slot) => {
  const top = style === "guess" ? gd.items.filter((g) => g.price != null).slice(0, 4) : gd.items.slice(0, gd.count || 5);
  const n = top.length;
  const seed = seedOf(gd.slug) + day * 7 + slot;
  const topic = gd.h1.replace(/^Best /, "").replace(/^./, (c) => c.toLowerCase());
  const who = /kids|toddler|toys/.test(gd.slug) ? "giftsforkids" : /her|mom/.test(gd.slug) ? "giftsforher" : /him|dad/.test(gd.slug) ? "giftsforhim" : "giftguide";
  const tags = ["giftideas", pickOf(["christmasgifts", "holidaygifts", "christmasshopping"], seed), who].slice(0, 3);
  const lead = top[0];
  const fact = lead && lead.trend && lead.trend.sources > 1 ? `${shortName(lead)} showed up in ${lead.trend.sources} different gift guides and trend sources this week.` : "";
  const title = style === "guess"
    ? pickOf([`Guess the price: ${topic}`, `Can you guess these prices? ${gd.h1}`, `${gd.h1}: guess what they cost`, `How well do you know prices? ${topic}`], seed)
    : gd.weekly ? pickOf([`Top ${n} gifts everyone wants this week`, `This week's ${n} most wanted gifts, ranked`, `The ${n} hottest gifts right now, counted down`, `Top ${n} trending gifts this week (${YEAR})`], seed)
    : pickOf([`${gd.h1}: top ${n} trending right now`, `Top ${n} ${topic} people are buying this week`, `${gd.h1}, ranked by this week's trend data`, `The ${n} most wanted ${topic} right now`], seed);
  const ask = style === "guess" ? pickOf(["How many did you get right?", "Which price surprised you most?", "Drop your score below.", "Which one would you actually gift?"], seed + 1)
    : pickOf(["Which one would you pick?", "Did your favorite make the list?", "Agree with No. 1?", "Which one is going on your list?"], seed + 1);
  const list = top.map((g, i) => `${i + 1}. ${shortName(g)}${g.price != null ? ` (about ${usd(priceOf(g))})` : ""}`).join("\n");
  const url = gd.url || `https://hotgiftlist.com/guides/${gd.slug}/`;
  const yt = `${ask}${fact ? " " + fact : ""}

${list}

Prices are approximate and change often. We may earn a commission from links on the site. Full list with stores, updated every morning:
${url}

${tags.map((t) => "#" + t).join(" ")}`;
  const x = `${title}

${ask}${fact ? "\n" + fact : ""}

${pickOf(["Full list with prices:", "All the picks, with prices and stores:", "The whole list, updated daily:"], seed + 2)} ${url}?utm_source=x&utm_medium=social (we may earn from links)

${tags.slice(0, 2).map((t) => "#" + t).join(" ")}`;
  // Instagram captions can't hold clickable links, so name the site in plain text.
  const ig = `${title}

${ask}

${list}

${pickOf(["Full list with prices and stores at hotgiftlist.com", "Prices and where to buy each one: hotgiftlist.com", "The whole list, updated every morning, at hotgiftlist.com"], seed + 3)} (we may earn from links there)

${tags.map((t) => "#" + t).join(" ")}`;
  return `YOUTUBE TITLE:\n${title.slice(0, 100)}\n\nYOUTUBE DESCRIPTION:\n${yt}\n\nX POST:\n${x}\n\nINSTAGRAM CAPTION:\n${ig}\n`;
};

// ---------- voiceover ----------
// Kokoro (KOKORO_MODEL + KOKORO_VOICES, natural voice; the owner 2026-11-30: "way more human") or Piper (PIPER_MODEL, older fallback).
// Without either (or if TTS fails) the Short stays silent apart from the music bed.
const ELEVEN = process.env.ELEVENLABS_API_KEY || "";   // paid, most human voice; takes priority when the secret is set
const KOKORO = process.env.KOKORO_MODEL && existsSync(process.env.KOKORO_MODEL) && process.env.KOKORO_VOICES && existsSync(process.env.KOKORO_VOICES);
const VOICE = ELEVEN ? "elevenlabs" : process.env.TTS_ENGINE === "chatterbox" ? "chatterbox" : KOKORO ? process.env.KOKORO_MODEL : process.env.PIPER_MODEL && existsSync(process.env.PIPER_MODEL) ? process.env.PIPER_MODEL : "";
// Kokoro voice per day so the channel doesn't sound like one synthetic narrator on repeat (all warm American voices).
const VOICES = (process.env.KOKORO_VOICE || "af_heart").split(",");   // Kokoro's best-rated voice only (the owner: others sounded robotic)
const sayUsd = (p) => `${Math.round(p)} dollars`;
const sayName = (g) => shortName(g).replace(/…$/, "").replace(/\bIII\b/g, "3").replace(/\bII\b/g, "2").replace(/\bUGG\b/g, "Ugg").replace(/\bCOSRX\b/gi, "Cos R X").replace(/(\d+)\s?GB\b/g, "$1 gigabyte").replace(/(\d+)\s?oz\b/gi, "$1 ounce").replace(/\b([A-Z]{2,})\b/g, (w) => (/^(LEGO|NASA)$/.test(w) ? w : w.length <= 3 ? w.split("").join(" ") : w[0] + w.slice(1).toLowerCase())).replace(/&/g, "and").replace(/\boz\b/gi, "ounce").replace(/\bpk\b/gi, "pack").replace(/\s*\(.*?\)/g, "");
const sayTopic = (gd) => gd.h1.replace(/^Best /, "").replace(/^Gifts for your /, "gifts for your ").replace(/^./, (c) => c.toLowerCase());
// Lines are written the way a person talks: contractions, varied openers, no "Number 1. Number 2." drone.
function narration(gd, style) {
  const v = day + gd.slug.length;
  if (style === "guess") {
    const top = gd.items.filter((g) => g.price != null).slice(0, 4);
    const lead = ["First up", "Next", "Okay, this one", "And last"];
    const hook = pickOf([`Okay, guess the price. ${sayTopic(gd)}, let's go.`, `Bet you can't guess what these cost. ${sayTopic(gd)}.`,
      `Quick game: guess the price. These are ${sayTopic(gd)}.`], v);
    return [{ id: "hook", text: hook },
      ...top.flatMap((g, i) => {
        const deal = shownDeal(g);
        return [{ id: "n" + i, text: `${lead[i] || "Next"}, the ${sayName(g)}.` },
          { id: "p" + i, text: deal ? `It was ${sayUsd(deal.was)}${deal.store ? ` at ${deal.store}` : ""}, now it's about ${sayUsd(deal.now)}.` : pickOf([`It's about ${sayUsd(g.price)}.`, `About ${sayUsd(g.price)}.`, `Around ${sayUsd(g.price)}.`], v + i) }];
      }),
      { id: "end", text: pickOf([`How'd you do? There are ${gd.ids.length} more, with today's prices, at hot gift list dot com.`,
        `How many did you get? See all ${gd.ids.length}, with prices, at hot gift list dot com.`], v) }];
  }
  const top = gd.items.slice(0, gd.count || 5);
  return [{ id: "hook", text: pickOf([`Here are this week's top ${top.length} ${sayTopic(gd)}, counted down.`, `The ${top.length} ${sayTopic(gd)} everyone's buying this week. Let's count down.`], v) },
    ...top.slice().reverse().map((g, i) => {
      const rank = top.length - i, price = g.price != null ? `, about ${sayUsd(priceOf(g))}` : "";
      return { id: "i" + i, text: rank === 1 ? `And number one: the ${sayName(g)}${price}.` : `${pickOf(["At number", "Number"], v + i)} ${rank}, the ${sayName(g)}${price}.` };
    }),
    { id: "end", text: `All ${gd.total || gd.ids.length} picks are updated every morning at hot gift list dot com.` }];
}
function voiceTimings(style, d) {
  if (style === "guess") {
    const n = Object.keys(d).filter((k) => /^n\d+$/.test(k)).length;
    const reveal = Array.from({ length: n }, (_, i) => d["n" + i] + 0.35);
    return { hook: d.hook + 0.5, reveal, each: reveal.map((r, i) => r + d["p" + i] + 0.6), end: d.end + 0.6 };
  }
  const n = Object.keys(d).filter((k) => /^i\d+$/.test(k)).length;
  return { hook: d.hook + 0.5, each: Array.from({ length: n }, (_, i) => d["i" + i] + 0.5), end: d.end + 0.6 };
}
function speak(cues, dir) {
  // Free voice order: Chatterbox (TTS_ENGINE=chatterbox, most natural) -> Kokoro -> silent.
  if (process.env.TTS_ENGINE === "chatterbox" && !ELEVEN) {
    try {
      const out = execFileSync("python3", [join(root, "scripts", "tts.py")], { input: JSON.stringify({ engine: "chatterbox", seed: day, out: dir, cues }), maxBuffer: 1 << 20, timeout: 20 * 60 * 1000 });
      return JSON.parse(String(out).trim().split("\n").pop());
    } catch (e) { console.warn("Chatterbox failed, trying Kokoro:", String(e.message || e).slice(0, 300)); }
  }
  try {
    const req = ELEVEN ? { eleven_key: ELEVEN, voice: process.env.ELEVENLABS_VOICE_ID || "", out: dir, cues } : KOKORO ? { model: process.env.KOKORO_MODEL, voices: process.env.KOKORO_VOICES, voice: pickOf(VOICES, day), out: dir, cues } : { model: VOICE, out: dir, cues };
    const out = execFileSync("python3", [join(root, "scripts", "tts.py")], { input: JSON.stringify(req), maxBuffer: 1 << 20 });
    return JSON.parse(String(out).trim().split("\n").pop());
  } catch (e) { console.warn("Voiceover failed, keeping the Short silent:", String(e.message || e).slice(0, 200)); return null; }
}

const FPS = 30;
const outDir = join(root, "videos");
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
if (process.env.VIDEO_FAKE_IMAGE) {
  const img = readFileSync(process.env.VIDEO_FAKE_IMAGE);
  await tab.route(/gstatic\.com|googleusercontent\.com/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: img }));
}
// "mix" (the owner's pick, 2026-11-29): Guess the price, with every third Short a Ranked countdown.
let jobs = STYLES[0] === "mix" ? pick.map((gd, i) => [gd, (day * N + i) % 3 === 2 ? "ranked" : "guess"])
  : pick.flatMap((gd) => STYLES.map((st) => [gd, st]));
// Sundays (US Eastern): the day's Short is a longer Top 10 across every category, built from the same ranking.
const etDay = new Date(Date.now() - 5 * 36e5).getUTCDay();
if ((etDay === 0 && !slugs.length && !opt.style) || opt.weekly) {
  const score = (g) => (g.trend && g.trend.score) || 0;
  const items = data.gifts.filter((g) => g.image && /^https:/.test(g.image)).sort((x, y) => score(y) - score(x));
  const mixCats = [];   // keep it varied: no more than 4 from one category
  for (const g of items) { if (mixCats.filter((x) => x.category === g.category).length < 4) mixCats.push(g); if (mixCats.length === 10) break; }
  const weekly = { slug: "top-10-gifts-this-week", h1: "Top 10 gifts this week", items: mixCats, ids: mixCats.map((g) => g.id), count: 10, total: data.gifts.length, weekly: true, url: "https://hotgiftlist.com/all.html" };
  jobs = [[weekly, "ranked"], ...(opt.weekly ? jobs : [])].slice(0, Math.max(1, opt.weekly ? jobs.length + 1 : N));
}
for (const [gd, style] of jobs) {
  const cues = VOICE ? narration(gd, style) : [];
  const vdir = join(outDir, ".voice", `${gd.slug}-${style}`);
  const durs = cues.length ? speak(cues, vdir) : null;
  const { html, total, cueAt } = BUILD[style](gd, durs ? voiceTimings(style, durs) : {});
  await tab.setContent(html, { waitUntil: "networkidle", timeout: 30000 }).catch(() => {});
  await tab.evaluate(() => document.fonts.ready);
  const broken = await tab.evaluate(() => [...document.images].filter((im) => !im.complete || !im.naturalWidth).length);
  if (broken) { console.warn(`short ${gd.slug} (${style}): ${broken} photo(s) failed, skipped`); continue; }
  await tab.evaluate(() => document.getAnimations().forEach((x) => x.pause()));
  const file = `${gd.slug}-${style}`;
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "20", "-movflags", "+faststart", join(outDir, `${file}.mp4`)], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((res, rej) => ff.on("close", (c) => (c ? rej(new Error(`ffmpeg exited ${c}`)) : res())));
  const frames = Math.round(total * FPS);
  // Cover frame: the opening hook is shown fully built from frame 0 (Instagram and others use the first frame as the
  // thumbnail, which used to be a blank cream page). It holds until the build-in would have finished, then plays on.
  const COVER_MS = 1400;
  await tab.evaluate((ms) => document.getAnimations().forEach((x) => { x.currentTime = ms; }), COVER_MS);
  writeFileSync(join(outDir, `${file}-cover.jpg`), await tab.screenshot({ type: "jpeg", quality: 90 }));   // explicit Reel cover for Buffer
  for (let f = 0; f < frames; f++) {
    await tab.evaluate(([ms, cover]) => document.getAnimations().forEach((x) => {
      const bar = x.effect && x.effect.target && x.effect.target.classList.contains("prog");
      x.currentTime = bar ? ms : Math.max(ms, cover);
    }), [(f * 1000) / FPS, COVER_MS]);
    const buf = await tab.screenshot({ type: "jpeg", quality: 90 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await done;
  // Audio: each spoken line laid at its scene's start, over a quiet synthesized music bed (scripts/music.py,
  // a new key/tempo each day) that ducks under the voice. Either part can be missing; the video is never lost.
  const vid = join(outDir, `${file}.mp4`), tmp = join(outDir, `${file}.mixed.mp4`), bed = join(outDir, `${file}.music.wav`);
  let music = false;
  try { execFileSync("python3", [join(root, "scripts", "music.py"), bed, String(total.toFixed(2)), String(day * 7 + gd.slug.length)]); music = existsSync(bed); }
  catch (e) { console.warn("Music bed failed, continuing without it:", String(e.message || e).slice(0, 200)); }
  const ids = durs ? cues.map((c) => c.id).filter((id) => cueAt[id] != null && existsSync(join(vdir, id + ".wav"))) : [];
  if (ids.length || music) {
    const ins = [...ids.flatMap((id) => ["-i", join(vdir, id + ".wav")]), ...(music ? ["-i", bed] : [])];
    const m = ids.length + 1;   // input index of the music bed
    const parts = ids.map((id, k) => `[${k + 1}:a]adelay=${Math.round(cueAt[id] * 1000)}:all=1[a${k}]`);
    if (ids.length) parts.push(`${ids.map((_, k) => `[a${k}]`).join("")}amix=inputs=${ids.length}:normalize=0,apad,asplit=2[vo][sc]`);
    if (music && ids.length) parts.push(`[${m}:a]volume=0.25[bg]`, `[bg][sc]sidechaincompress=threshold=0.03:ratio=5:attack=25:release=400[duck]`, `[vo][duck]amix=inputs=2:normalize=0[aout]`);
    else if (music) parts.push(`[${m}:a]volume=0.45[aout]`);
    else parts[parts.length - 1] = parts[parts.length - 1].replace(",asplit=2[vo][sc]", "[aout]");
    // Social apps play around -14 LUFS; normalize so the Short isn't quieter than the ones around it.
    const graph = parts.map((x) => x.replace("[aout]", "[pre]")).concat("[pre]loudnorm=I=-14:TP=-1.5:LRA=11,aresample=44100[aout]").join(";");
    try {
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", vid, ...ins, "-filter_complex", graph, "-map", "0:v", "-map", "[aout]",
        "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", tmp]);
      renameSync(tmp, vid);
    } catch (e) { console.warn("Audio mix failed, keeping the video as rendered:", String(e.message || e).slice(0, 300)); }
    rmSync(bed, { force: true });
  }
  writeFileSync(join(outDir, `${file}.txt`), caption(gd, style, jobs.findIndex((j) => j[0] === gd && j[1] === style)));
  console.log(`short ${file}: ${total.toFixed(1)}s, ${frames} frames -> videos/${file}.mp4`);
}
await browser.close();
rmSync(join(outDir, ".voice"), { recursive: true, force: true });
