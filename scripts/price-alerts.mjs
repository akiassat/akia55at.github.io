// Price-drop alert emails through Kit (Ali's rule, 2026-11-29): send only when a trending gift NEWLY falls
// at least 10% under its usual price, and never more than 2 emails in any 7 days.
//
//   node scripts/price-alerts.mjs --preview          # write email previews (both styles) to previews/, send nothing
//   KIT_API_KEY=... node scripts/price-alerts.mjs     # create a Kit DRAFT broadcast (nothing is sent)
//   KIT_API_KEY=... KIT_ALERTS_LIVE=1 node scripts/price-alerts.mjs   # schedule it to send now, and remember what was sent
//
// "New" drop = the gift is >=10% under basePrice and we haven't alerted it in 30 days, or it has fallen
// another 5% since the price we last alerted. State lives in data/alerts-state.json.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(root, "data", "gifts.json"), "utf8"));
const STATE_FILE = join(root, "data", "alerts-state.json");
const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : { sent: [], alerted: {} };
const KEY = process.env.KIT_API_KEY;
const LIVE = process.env.KIT_ALERTS_LIVE === "1";
const PREVIEW = process.argv.includes("--preview");
const STYLE = process.env.ALERT_STYLE || "dark";
const DAY = 86400000, now = Date.now();
const ORIGIN = "https://hotgiftlist.com";

const usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// "Usual price" = median of our own daily price checks over the last 30 days once we have 14+ days
// (data/price-history.json), otherwise the list price. A drop must be at least 10% under it.
const HIST = existsSync(join(root, "data", "price-history.json")) ? JSON.parse(readFileSync(join(root, "data", "price-history.json"), "utf8")).items || {} : {};
const usual = (g) => {
  const h = (HIST[g.id] || []).slice(-30).map((r) => r[1]);
  if (h.length < 14) return g.basePrice;
  const s = h.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
for (const g of data.gifts) g.usualPrice = usual(g);
const off = (g) => Math.round((1 - g.price / g.usualPrice) * 100);

const drops = data.gifts.filter((g) => g.trend && g.price != null && g.usualPrice && g.price <= g.usualPrice * 0.9);
const isNew = (g) => { const a = state.alerted[g.id]; return !a || now - Date.parse(a.at) > 30 * DAY || g.price <= a.price * 0.95; };
const fresh = drops.filter(PREVIEW ? () => true : isNew).sort((a, b) => off(b) - off(a) || (b.trend.score || 0) - (a.trend.score || 0)).slice(0, 5);
const recent = state.sent.filter((t) => now - Date.parse(t) < 7 * DAY).length;

if (!PREVIEW) {
  if (!fresh.length) { console.log("No new price drops today; no email."); process.exit(0); }
  if (recent >= 2) { console.log(`Already sent ${recent} alerts in the last 7 days; holding ${fresh.length} drop(s).`); process.exit(0); }
}

const cat = { kids: "Kids", her: "For her", him: "For him" };
const link = (g) => `${ORIGIN}/gift/${encodeURIComponent(g.id)}/?utm_source=kit&utm_medium=email&utm_campaign=price-drop`;
const subject = fresh.length === 1 ? `${fresh[0].name.split(" - ")[0].slice(0, 60)} just dropped to ${usd(fresh[0].price)}`
  : `${fresh.length} trending gifts just dropped in price`;
const preview = fresh.length === 1 ? `${off(fresh[0])}% under its usual price this morning.` : `Up to ${off(fresh[0])}% off. We check prices every morning.`;

const T = STYLE === "dark"
  ? { bg: "#17130f", card: "#221d18", ink: "#f5f1ea", muted: "#a59c90", line: "rgba(255,255,255,.08)", accent: "#d6b47e", btnBg: "#d6b47e", btnInk: "#17130f", up: "#7fd4a5", outer: "#0f0c0a" }
  : { bg: "#f6f4f1", card: "#ffffff", ink: "#141316", muted: "#6e6a72", line: "rgba(20,19,22,.09)", accent: "#a5814a", btnBg: "#1a1a1f", btnInk: "#ffffff", up: "#1f9d61", outer: "#efece7" };
const font = `-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif`;

const row = (g) => `
<tr><td style="padding:0 0 12px">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${T.card};border:1px solid ${T.line};border-radius:18px">
  <tr>
   ${g.image && /^https:/.test(g.image) ? `<td width="84" style="padding:14px 0 14px 14px;vertical-align:top"><a href="${link(g)}"><img src="${esc(g.image)}" width="70" height="70" alt="" style="display:block;width:70px;height:70px;object-fit:contain;background:#ffffff;border-radius:12px"></a></td>` : ""}
   <td style="padding:14px 16px;vertical-align:top;font-family:${font}">
    <div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:${T.muted}">${cat[g.category] || ""}</div>
    <a href="${link(g)}" style="display:block;color:${T.ink};text-decoration:none;font-size:16px;font-weight:600;line-height:1.3;margin:3px 0 6px">${esc(g.name)}</a>
    <div style="white-space:nowrap"><span style="color:${T.muted};text-decoration:line-through;font-size:14px">${usd(g.usualPrice)}</span>
    <span style="color:${T.ink};font-weight:700;font-size:18px;margin-left:6px">${usd(g.price)}</span>
    <span style="color:${T.up};font-weight:600;font-size:14px;margin-left:6px">-${off(g)}%</span></div>
    <a href="${link(g)}" style="display:inline-block;margin-top:10px;background:${T.btnBg};color:${T.btnInk};font-size:13px;font-weight:600;text-decoration:none;padding:8px 16px;border-radius:999px">See today's price</a>
   </td>
  </tr>
 </table>
</td></tr>`;

const html = `<div style="display:none;max-height:0;overflow:hidden">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${T.outer}"><tr><td align="center" style="padding:28px 12px">
 <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:${T.bg};border-radius:28px">
  <tr><td style="padding:30px 24px 8px;font-family:${font}">
   <div style="font-size:15px;font-weight:700;color:${T.ink};letter-spacing:-.02em">HotGiftList</div>
   <div style="font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:${T.accent};margin:26px 0 8px">Price drop alert</div>
   <h1 style="margin:0 0 10px;font-size:28px;line-height:1.15;letter-spacing:-.03em;color:${T.ink}">${fresh.length === 1 ? "A trending gift just got cheaper." : `${fresh.length} trending gifts just got cheaper.`}</h1>
   <p style="margin:0 0 22px;font-size:15px;line-height:1.55;color:${T.muted}">We check prices every morning. These are under their usual price today. Prices can change fast, so check before you buy. We may earn a commission when you buy through these links.</p>
  </td></tr>
  <tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${fresh.map(row).join("")}</table></td></tr>
  <tr><td style="padding:14px 24px 30px;font-family:${font}">
   <a href="${ORIGIN}/guides/cyber-monday-gift-deals/?utm_source=kit&utm_medium=email&utm_campaign=price-drop" style="color:${T.accent};font-size:14px;font-weight:600;text-decoration:none">See every gift under its usual price &rarr;</a>
   <p style="margin:22px 0 0;font-size:12px;line-height:1.5;color:${T.muted}">You're getting this because you asked for price-drop alerts on hotgiftlist.com. We only email when a trending gift really drops, at most twice a week. Prices are approximate and come from major retailers.</p>
  </td></tr>
 </table>
</td></tr></table>`;

if (PREVIEW) {
  mkdirSync(join(root, "previews"), { recursive: true });
  const file = join(root, "previews", `price-alert-${STYLE}.html`);
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title><body style="margin:0">${html}</body>`);
  console.log("Subject:", subject, "\nPreview text:", preview, "\nWrote", file);
  process.exit(0);
}

if (!KEY) { console.log("KIT_API_KEY not set; would send:", subject, fresh.map((g) => g.id).join(", ")); process.exit(0); }

const body = { subject, preview_text: preview, content: html, description: `Price drop ${new Date().toISOString().slice(0, 10)}`, public: false };
if (LIVE) body.send_at = new Date(now + 2 * 60000).toISOString();
const r = await fetch("https://api.kit.com/v4/broadcasts", { method: "POST", headers: { "X-Kit-Api-Key": KEY, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
const j = await r.json().catch(() => ({}));
if (!r.ok) { console.error("Kit", r.status, JSON.stringify(j).slice(0, 500)); process.exit(1); }
console.log(LIVE ? "Scheduled" : "Draft created", j.broadcast && j.broadcast.id, subject);
if (LIVE) {
  state.sent = [...state.sent.filter((t) => now - Date.parse(t) < 30 * DAY), new Date(now).toISOString()];
  for (const g of fresh) state.alerted[g.id] = { price: g.price, at: new Date(now).toISOString() };
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
}
