// Pinterest pin templates (1000x1500, the 2:3 ratio Pinterest recommends).
// pinHTML(variant, { title, sub, items }) returns a standalone HTML page; build-pins.mjs screenshots it.
// items: [{ name, price, image }], already filtered to ones with photos, best first.

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const price = (p) => (p != null ? `$${Math.round(p)}` : "");
const FONTS = `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Inter+Tight:wght@600;700&display=swap" rel="stylesheet">`;
const BASE = `*{box-sizing:border-box;margin:0;padding:0}html,body{width:1000px;height:1500px;overflow:hidden}
body{font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
h1{font-family:"Inter Tight",Inter,sans-serif;font-weight:700;letter-spacing:-.03em;line-height:1.02}
.ph{background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden}
.ph img{max-width:84%;max-height:84%;object-fit:contain}`;

const VARIANTS = {
  // A: Gallery. Cream page, four product photos on white tiles, price on each.
  gallery: ({ title, sub, items }) => `<style>${BASE}
body{background:#f7f3ec;color:#211b16;padding:78px 70px 64px;display:flex;flex-direction:column}
.k{font-size:20px;letter-spacing:.32em;text-transform:uppercase;color:#b08a4e;font-weight:600}
h1{font-size:92px;margin:26px 0 20px}
.s{font-size:28px;color:#7a6f64}
.g{display:grid;grid-template-columns:1fr 1fr;gap:22px;margin:52px 0 0;flex:1}
.t{position:relative;border-radius:26px;box-shadow:0 18px 40px rgba(60,40,20,.09)}
.t span{position:absolute;left:18px;bottom:16px;background:#211b16;color:#fbf6ee;font-weight:600;font-size:24px;padding:8px 16px;border-radius:999px}
.f{margin-top:40px;display:flex;justify-content:space-between;font-size:24px;color:#7a6f64}.f b{color:#211b16;letter-spacing:.02em}</style>
<div class="k">Trending now</div><h1>${esc(title)}</h1><div class="s">${esc(sub)}</div>
<div class="g">${items.slice(0, 4).map((g) => `<div class="t ph"><img src="${esc(g.image)}">${g.price != null ? `<span>${price(g.price)}</span>` : ""}</div>`).join("")}</div>
<div class="f"><b>hotgiftlist.com</b><span>Updated daily</span></div>`,

  // B: Spotlight. Deep espresso with a soft champagne glow, one hero product and three thumbnails.
  spotlight: ({ title, sub, items }) => `<style>${BASE}
body{background:radial-gradient(900px 700px at 70% 18%,rgba(214,180,124,.30),transparent 60%),radial-gradient(800px 800px at 10% 95%,rgba(176,138,78,.18),transparent 60%),#16120e;color:#f6efe3;padding:84px 70px 64px;display:flex;flex-direction:column}
.k{display:inline-block;align-self:flex-start;font-size:20px;letter-spacing:.28em;text-transform:uppercase;font-weight:600;color:#2a2016;background:linear-gradient(135deg,#f1e2c4,#d6b47c);padding:10px 20px;border-radius:999px}
h1{font-size:96px;margin:34px 0 18px}
.s{font-size:28px;color:rgba(246,239,227,.66)}
.hero{margin-top:46px;height:660px;border-radius:34px;position:relative;box-shadow:0 30px 70px rgba(0,0,0,.45)}
.hero span{position:absolute;left:24px;bottom:22px;right:24px;display:flex;justify-content:space-between;font-size:26px;color:#211b16;font-weight:600}
.row{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:22px;height:270px}.row .ph{border-radius:24px}
.f{margin-top:auto;font-size:26px;font-weight:600;letter-spacing:.02em;color:#e9d3a8}</style>
<div class="k">Hot right now</div><h1>${esc(title)}</h1><div class="s">${esc(sub)}</div>
<div class="hero ph"><img src="${esc(items[0].image)}"><span><em style="font-style:normal;max-width:72%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(items[0].name)}</em><b>${price(items[0].price)}</b></span></div>
<div class="row">${items.slice(1, 4).map((g) => `<div class="ph"><img src="${esc(g.image)}"></div>`).join("")}</div>
<div class="f">hotgiftlist.com</div>`,

  // C: Ranked list. Cream page, numbered top five with photo, name and price, like a magazine sidebar.
  ranked: ({ title, sub, items }) => `<style>${BASE}
body{background:#fffdf9;color:#211b16;padding:80px 70px 60px;display:flex;flex-direction:column;border:18px solid #efe8dc}
.k{font-size:20px;letter-spacing:.32em;text-transform:uppercase;color:#b08a4e;font-weight:600}
h1{font-size:86px;margin:24px 0 18px}
.s{font-size:27px;color:#7a6f64;margin-bottom:34px}
ol{list-style:none;display:flex;flex-direction:column;gap:16px;flex:1}
li{display:grid;grid-template-columns:64px 160px 1fr;align-items:center;gap:26px;padding:12px 0;border-top:1px solid rgba(33,27,22,.10)}
.n{font-family:"Inter Tight";font-weight:700;font-size:54px;color:#c9a35f}
li .ph{height:150px;border-radius:20px;background:#f3eee6}
.nm{font-size:31px;font-weight:600;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.p{font-size:26px;color:#7a6f64;margin-top:6px}
.f{display:flex;justify-content:space-between;font-size:24px;color:#7a6f64;margin-top:18px}.f b{color:#211b16}</style>
<div class="k">This week's top 5</div><h1>${esc(title)}</h1><div class="s">${esc(sub)}</div>
<ol>${items.slice(0, 5).map((g, i) => `<li><div class="n">${i + 1}</div><div class="ph"><img src="${esc(g.image)}"></div><div><div class="nm">${esc(g.name)}</div><div class="p">${price(g.price) ? "About " + price(g.price) : ""}</div></div></li>`).join("")}</ol>
<div class="f"><b>hotgiftlist.com</b><span>Ranked daily by real buzz</span></div>`,

  // D: Budget. Big price badge (from the guide title, e.g. "Under $25") over a six-photo grid.
  budget: ({ title, sub, items, badge }) => `<style>${BASE}
body{background:#efe6d8;color:#211b16;padding:70px 64px 58px;display:flex;flex-direction:column}
.top{display:flex;align-items:center;gap:30px}
.b{flex:none;width:250px;height:250px;border-radius:50%;background:#211b16;color:#f3dfb8;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-family:"Inter Tight";font-weight:700;line-height:1}
.b small{font-size:30px;letter-spacing:.12em;text-transform:uppercase;font-family:Inter;font-weight:600;margin-bottom:6px}.b b{font-size:${(badge || "").length > 6 ? 64 : 92}px}
h1{font-size:72px}
.s{font-size:27px;color:#6f6458;margin:26px 0 30px}
.g{display:grid;grid-template-columns:1fr 1fr 1fr;grid-auto-rows:1fr;gap:16px;flex:1}
.t{position:relative;border-radius:22px}
.t span{position:absolute;right:12px;bottom:12px;background:#fffaf2;color:#211b16;font-weight:700;font-size:22px;padding:6px 13px;border-radius:999px;box-shadow:0 4px 10px rgba(0,0,0,.08)}
.f{margin-top:30px;display:flex;justify-content:space-between;font-size:24px;color:#6f6458}.f b{color:#211b16}</style>
<div class="top"><div class="b"><small>${esc((badge || "").startsWith("$") || /^under/i.test(badge || "") ? "Gifts" : "Top")}</small><b>${esc(badge || "Picks")}</b></div><h1>${esc(title)}</h1></div>
<div class="s">${esc(sub)}</div>
<div class="g">${items.slice(0, 6).map((g) => `<div class="t ph"><img src="${esc(g.image)}">${g.price != null ? `<span>${price(g.price)}</span>` : ""}</div>`).join("")}</div>
<div class="f"><b>hotgiftlist.com</b><span>Prices checked every morning</span></div>`,

  // E: Hero. One featured product filling the pin, with its rank and price; the featured pick rotates.
  hero: ({ title, items, rank = 1 }) => `<style>${BASE}
body{background:#fbf8f3;color:#211b16;display:flex;flex-direction:column}
.img{height:940px;margin:0;border-radius:0 0 46px 46px;box-shadow:0 24px 60px rgba(60,40,20,.10)}
.img img{width:66%;height:auto;max-width:none;max-height:86%;object-fit:contain;border-radius:18px}
.c{padding:50px 70px 56px;display:flex;flex-direction:column;flex:1}
.k{font-size:21px;letter-spacing:.28em;text-transform:uppercase;color:#b08a4e;font-weight:600}
h1{font-size:64px;margin:18px 0 14px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.m{font-size:30px;color:#6f6458}.m b{color:#211b16}
.also{margin-top:26px;padding-top:22px;border-top:1px solid rgba(33,27,22,.12);font-size:24px;color:#6f6458;line-height:1.4}
.f{margin-top:auto;display:flex;justify-content:space-between;font-size:24px;color:#6f6458}.f b{color:#211b16}</style>
<div class="img ph"><img src="${esc(items[0].image)}"></div>
<div class="c"><div class="k">No. ${rank} in ${esc(title.toLowerCase())}</div><h1>${esc(items[0].name)}</h1>
<div class="m">${items[0].price != null ? `About <b>${price(items[0].price)}</b> today` : "Trending now"}</div>
${items.length > 2 ? `<div class="also">Also trending: ${esc(items.slice(1, 3).map((g) => g.name.split(" - ")[0].slice(0, 38)).join(" · "))}</div>` : ""}
<div class="f"><b>hotgiftlist.com</b><span>See the full list</span></div></div>`,

  // G: Gift. One product, large on white, with who it's for, its price and a one-line reason.
  gift: ({ item, who = "everyone" }) => `<style>${BASE}
body{background:#fbf8f3;color:#211b16;display:flex;flex-direction:column}
.img{height:930px;border-radius:0 0 46px 46px;box-shadow:0 24px 60px rgba(60,40,20,.10)}
.img img{max-width:78%;max-height:82%}
.c{padding:48px 70px 54px;display:flex;flex-direction:column;flex:1}
.k{font-size:21px;letter-spacing:.28em;text-transform:uppercase;color:#b08a4e;font-weight:600}
h1{font-size:62px;margin:18px 0 16px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.b{font-size:29px;line-height:1.38;color:#5f554b;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.f{margin-top:auto;display:flex;justify-content:space-between;align-items:center;font-size:24px;color:#6f6458}.f b{color:#211b16}
.p{background:#211b16;color:#f3dfb8;font-weight:700;font-size:28px;padding:10px 22px;border-radius:999px}</style>
<div class="img ph"><img src="${esc(item.image)}"></div>
<div class="c"><div class="k">Trending gift for ${esc(who)}</div><h1>${esc(item.name)}</h1>
${item.blurb ? `<div class="b">${esc(item.blurb)}</div>` : ""}
<div class="f"><b>hotgiftlist.com</b>${item.price != null ? `<span class="p">About ${price(item.price)}</span>` : "<span>See today's price</span>"}</div></div>`,

  // F: Tool. For the free party tools (Secret Santa draw, white elephant helper): three steps, then a gift-photo strip.
  tool: ({ title, sub, items, steps = [], badge = "Free tool" }) => `<style>${BASE}
body{background:radial-gradient(900px 700px at 80% 10%,rgba(214,180,124,.26),transparent 60%),#16120e;color:#f6efe3;padding:84px 70px 64px;display:flex;flex-direction:column}
.k{display:inline-block;align-self:flex-start;font-size:20px;letter-spacing:.28em;text-transform:uppercase;font-weight:600;color:#2a2016;background:linear-gradient(135deg,#f1e2c4,#d6b47c);padding:10px 20px;border-radius:999px}
h1{font-size:108px;margin:38px 0 24px}
.s{font-size:32px;color:rgba(246,239,227,.7);line-height:1.35}
ol{list-style:none;margin:60px 0 0;display:flex;flex-direction:column;gap:30px}
li{display:grid;grid-template-columns:84px 1fr;align-items:center;gap:26px;font-size:38px;font-weight:500}
li b{width:84px;height:84px;border-radius:50%;border:2px solid #d6b47c;color:#e9d3a8;display:flex;align-items:center;justify-content:center;font-family:"Inter Tight";font-size:34px}
.row{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;height:340px}.row .ph{border-radius:22px;position:relative}
.row span{position:absolute;right:12px;bottom:12px;background:#16120e;color:#f3dfb8;font-weight:600;font-size:22px;padding:6px 13px;border-radius:999px}
.cap{font-size:22px;letter-spacing:.2em;text-transform:uppercase;color:rgba(246,239,227,.55);margin:0 0 16px}
.f{margin-top:30px;display:flex;justify-content:space-between;font-size:26px;color:rgba(246,239,227,.66)}.f b{color:#e9d3a8;letter-spacing:.02em}</style>
<div class="k">${esc(badge)}</div><h1>${esc(title)}</h1><div class="s">${esc(sub)}</div>
<ol>${steps.slice(0, 3).map((t, i) => `<li><b>${i + 1}</b><span>${esc(t)}</span></li>`).join("")}</ol>
<div class="cap" style="margin-top:auto">Gift ideas people want this week</div>
<div class="row">${items.slice(0, 3).map((g) => `<div class="ph"><img src="${esc(g.image)}">${g.price != null ? `<span>${price(g.price)}</span>` : ""}</div>`).join("")}</div>
<div class="f"><b>hotgiftlist.com</b><span>No sign-up needed</span></div>`
};

export const PIN_VARIANTS = Object.keys(VARIANTS);
export function pinHTML(variant, data) {
  return `<!doctype html><html><head><meta charset="utf-8">${FONTS}</head><body>${VARIANTS[variant](data)}</body></html>`;
}
