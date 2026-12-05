// Social profile art (YouTube + X) in three looks for the owner to choose from.
// Usage: node scripts/brand-art.mjs <outDir>  -> <look>-avatar.png (800x800), <look>-yt-banner.png (2560x1440),
//        <look>-x-header.png (1500x500), plus <look>-preview.png showing all three together.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
const { chromium } = await import("playwright").catch(() => createRequire(import.meta.url)("playwright"));

const out = process.argv[2] || "brand-art";
mkdirSync(out, { recursive: true });
const FONTS = `<link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;600&family=Inter+Tight:wght@700;800;900&display=swap" rel="stylesheet">`;
const C = { bg: "#f7f3ec", surface: "#fffdf9", ink: "#211b16", muted: "#7a6f64", gold: "#c9a35f", gold2: "#b08a4e", sand: "#e9d6b3" };
const TAG = "The gifts people actually want right now, ranked every morning.";

// The site's logo mark: a champagne conic orb.
const orb = (size, glow = true) => `<div style="width:${size}px;height:${size}px;border-radius:50%;background:conic-gradient(from 210deg,#b08a4e,#e9d6b3,#8a7560,#c9a35f,#b08a4e);${glow ? `box-shadow:0 0 ${size * 0.6}px rgba(201,163,95,.55)` : ""}"></div>`;
const blobs = (w, h, dark) => `<div style="position:absolute;inset:0;overflow:hidden;filter:blur(${Math.round(h * 0.09)}px);opacity:${dark ? .55 : .9}">
<div style="position:absolute;left:${w * .05}px;top:${h * .1}px;width:${h * .9}px;height:${h * .9}px;border-radius:50%;background:${dark ? "#6b4e1f" : "#ecd9ae"}"></div>
<div style="position:absolute;right:${w * .08}px;top:${h * .25}px;width:${h * 1.1}px;height:${h * .8}px;border-radius:50%;background:${dark ? "#4a3a2a" : "#e7c9a6"}"></div>
<div style="position:absolute;left:${w * .45}px;bottom:-${h * .3}px;width:${h * .8}px;height:${h * .8}px;border-radius:50%;background:${dark ? "#8a6a33" : "#cdbba3"}"></div></div>`;

const LOOKS = {
  // 1. Orb: the site's own mark, dark and glowing.
  orb: {
    avatar: (s) => `<div style="width:${s}px;height:${s}px;background:${C.ink};display:flex;align-items:center;justify-content:center">${orb(s * 0.5)}</div>`,
    banner: (w, h, safeW, safeH) => `<div style="overflow:hidden;width:${w}px;height:${h}px;background:${C.ink};position:relative;display:flex;align-items:center;justify-content:center">${blobs(w, h, true)}
<div style="position:relative;display:flex;align-items:center;gap:${safeH * .12}px">${orb(safeH * .34)}<div>
<div class="t" style="font-size:${safeH * .3}px;font-weight:800;color:${C.surface};line-height:1">HotGiftList</div>
<div style="font-size:${safeH * .085}px;color:#d9cbb4;margin-top:${safeH * .06}px;font-weight:500">${TAG}</div></div></div></div>`
  },
  // 2. Monogram: cream, a bold H with a gold dot.
  monogram: {
    avatar: (s) => `<div style="width:${s}px;height:${s}px;background:${C.surface};display:flex;align-items:center;justify-content:center;position:relative">
<div class="t" style="font-size:${s * .62}px;font-weight:900;color:${C.ink};line-height:1;letter-spacing:-.06em">H</div>
<div style="position:absolute;width:${s * .11}px;height:${s * .11}px;border-radius:50%;background:${C.gold};right:${s * .24}px;top:${s * .25}px"></div></div>`,
    banner: (w, h, safeW, safeH) => `<div style="overflow:hidden;width:${w}px;height:${h}px;background:${C.bg};position:relative;display:flex;align-items:center;justify-content:center">${blobs(w, h, false)}
<div style="position:relative;text-align:center">
<div style="font-size:${safeH * .075}px;letter-spacing:.3em;text-transform:uppercase;color:${C.gold2};font-weight:600">Trending gifts, tracked daily</div>
<div class="t" style="font-size:${safeH * .34}px;font-weight:900;color:${C.ink};line-height:1.05;margin-top:${safeH * .05}px">HotGiftList<span style="color:${C.gold}">.</span></div>
<div style="font-size:${safeH * .08}px;color:${C.muted};margin-top:${safeH * .05}px;font-weight:500">${TAG}</div></div></div>`
  },
  // 3. Ranked: echoes the Ranked pins and Shorts, gold #1 badge.
  ranked: {
    avatar: (s) => `<div style="width:${s}px;height:${s}px;background:${C.gold};display:flex;align-items:center;justify-content:center">
<div class="t" style="font-size:${s * .44}px;font-weight:900;color:${C.ink};letter-spacing:-.05em">#1</div></div>`,
    banner: (w, h, safeW, safeH) => `<div style="overflow:hidden;width:${w}px;height:${h}px;background:${C.surface};position:relative;display:flex;align-items:center;justify-content:center;border-bottom:${h * .03}px solid ${C.gold}">
<div style="position:relative;display:flex;align-items:center;gap:${safeH * .16}px">
<div style="display:flex;gap:${safeH * .05}px">${["#1", "#2", "#3"].map((r, i) => `<div class="t" style="width:${safeH * .42}px;height:${safeH * .42}px;border-radius:${safeH * .08}px;background:${i ? C.bg : C.gold};display:flex;align-items:center;justify-content:center;font-size:${safeH * .17}px;font-weight:900;color:${C.ink}">${r}</div>`).join("")}</div>
<div><div class="t" style="font-size:${safeH * .27}px;font-weight:900;color:${C.ink};line-height:1">HotGiftList</div>
<div style="font-size:${safeH * .08}px;color:${C.muted};margin-top:${safeH * .05}px;font-weight:500;white-space:nowrap">${TAG}</div></div></div></div>`
  }
};

const page = (inner) => `<!doctype html><html><head><meta charset="utf-8">${FONTS}<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:Inter,sans-serif;-webkit-font-smoothing:antialiased}.t{font-family:"Inter Tight",Inter,sans-serif;letter-spacing:-.035em}</style></head><body>${inner}</body></html>`;
const browser = await chromium.launch();
const shot = async (html, w, h, file) => {
  const p = await browser.newPage({ viewport: { width: w, height: h } });
  await p.setContent(page(html), { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(out, file) });
  await p.close();
};
for (const [name, L] of Object.entries(LOOKS)) {
  await shot(L.avatar(800), 800, 800, `${name}-avatar.png`);
  // YouTube: 2560x1440, text inside the 1546x423 area that shows on every device.
  await shot(L.banner(2560, 1440, 1546, 423), 2560, 1440, `${name}-yt-banner.png`);
  // X: 1500x500; the avatar covers the lower left, so content stays centered.
  await shot(L.banner(1500, 500, 1100, 330), 1500, 500, `${name}-x-header.png`);
  // Preview: X header with the round avatar overlapping, as it appears on the profile.
  await shot(`<div style="width:1500px;background:#fff;position:relative;padding-bottom:120px">${L.banner(1500, 500, 1100, 330)}
<div style="position:absolute;left:60px;top:400px;width:220px;height:220px;border-radius:50%;overflow:hidden;border:8px solid #fff">${L.avatar(204)}</div></div>`, 1500, 620, `${name}-preview.png`);
  console.log("wrote", name);
}
await browser.close();
