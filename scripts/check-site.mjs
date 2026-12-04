// Site quality check: run after build-pages.mjs. No dependencies.
// Fails (exit 1) on broken internal links, invalid JSON-LD, missing titles/canonicals,
// sitemap URLs that don't exist or are noindex, and images without alt text.
// Run: node scripts/check-site.mjs
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// pins/ holds Pinterest image templates (screenshotted, not real pages).
const SKIP = new Set([".git", "node_modules", "scripts", "probe", ".github", "pins"]);
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    if (SKIP.has(n)) continue;
    const p = join(d, n), s = statSync(p);
    if (s.isDirectory()) walk(p);
    else if (n.endsWith(".html")) files.push(p);
  }
})(root);

const errors = [], warnings = [];
const err = (f, m) => errors.push(`${relative(root, f)}: ${m}`);
const warn = (f, m) => warnings.push(`${relative(root, f)}: ${m}`);
const exists = (u) => {
  let p = decodeURIComponent(u.split(/[?#]/)[0]).replace(/^\//, "");
  if (p === "" || p.endsWith("/")) p += "index.html";
  const full = join(root, p);
  return existsSync(full) || existsSync(full + ".html") || existsSync(join(full, "index.html"));
};
const noindex = {};

for (const f of files) {
  const html = readFileSync(f, "utf8");
  // Pages that are plain redirects (old gift URLs) only need to point somewhere real.
  const isRedirect = /http-equiv="refresh"/i.test(html);
  const hasBase = /<base href="\/">/.test(html);
  if (!isRedirect) {
    if (!/<html[^>]*\blang=/.test(html)) err(f, "missing <html lang>");
    if (!/<title>[^<]+<\/title>/.test(html)) err(f, "missing <title>");
    const canon = html.match(/<link rel="canonical" href="([^"]+)"/g) || [];
    if (canon.length !== 1 && !/googlee?[0-9a-f]+\.html$/.test(f)) err(f, `expected 1 canonical, found ${canon.length}`);
  }
  noindex[relative(root, f)] = /<meta name="robots" content="[^"]*noindex/.test(html);
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { JSON.parse(m[1]); } catch (e) { err(f, `invalid JSON-LD: ${e.message}`); }
  }
  for (const m of html.matchAll(/<img\b[^>]*>/g)) if (!/\balt=/.test(m[0])) err(f, `img without alt: ${m[0].slice(0, 80)}`);
  // Internal links and assets. With <base href="/"> every relative URL resolves from the site root.
  for (const m of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const u = m[1].replace(/&amp;/g, "&");
    if (!u || /^(https?:|mailto:|tel:|data:|javascript:|#|\/\/)/.test(u) || u.includes("${")) continue;
    const abs = hasBase || u.startsWith("/") ? u : join(relative(root, dirname(f)), u);
    if (!exists(abs)) err(f, `broken link: ${u}`);
  }
}

// Sitemap: every URL must exist and be indexable.
const sm = existsSync(join(root, "sitemap.xml")) ? readFileSync(join(root, "sitemap.xml"), "utf8") : "";
if (!sm) errors.push("sitemap.xml missing");
for (const m of sm.matchAll(/<loc>https:\/\/hotgiftlist\.com\/([^<]*)<\/loc>/g)) {
  let p = m[1].split(/[?#]/)[0];
  if (p === "" || p.endsWith("/")) p += "index.html";
  if (!existsSync(join(root, p))) errors.push(`sitemap.xml: ${m[1] || "/"} does not exist`);
  else if (noindex[p]) errors.push(`sitemap.xml: ${m[1] || "/"} is noindex`);
}

for (const w of warnings) console.log("warn  " + w);
for (const e of errors.slice(0, 200)) console.log("ERROR " + e);
console.log(`Checked ${files.length} pages: ${errors.length} errors, ${warnings.length} warnings.`);
process.exit(errors.length ? 1 : 0);
