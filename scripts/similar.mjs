// "Similar gifts" from a small open embedding model, computed at build time.
// Model: all-MiniLM-L6-v2 (Apache-2.0, ~23 MB quantized), run on CPU with transformers.js.
// Each gift's text (brand, name, blurb, who it's for, tags) becomes a 384-number vector; gifts whose
// vectors point the same way are similar. Vectors are cached in data/embeddings.json by a hash of the
// text, so a daily run only embeds new or changed gifts.
// Output: data/similar.json { "<gift id>": ["<id>", ...] } (up to 6, best first).
// Needs (CPU only): ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm install --no-save --no-package-lock @huggingface/transformers@3.7.5
// If the library or model can't load, it keeps yesterday's files and exits 0, so the build never breaks.
// Run: node scripts/similar.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MODEL = "Xenova/all-MiniLM-L6-v2";
const N = 6;
const read = (f, d) => { try { return JSON.parse(readFileSync(join(root, "data", f), "utf8")); } catch { return d; } };
const gifts = read("gifts.json", { gifts: [] }).gifts;
const cache = read("embeddings.json", { model: MODEL, vectors: {} });
if (cache.model !== MODEL) cache.vectors = {};

const WHO = { her: "a gift for women", him: "a gift for men", kids: "a gift for kids" };
const text = (g) => [
  [g.brand, g.name].filter(Boolean).join(" "),
  (g.blurb || "").replace(/A top-rated pick right now:.*$/, ""),
  WHO[g.category] || "",
  (g.tags || []).filter((t) => t !== "trending").join(", ")
].filter(Boolean).join(". ");
const hash = (t) => createHash("md5").update(t).digest("hex").slice(0, 10);

const todo = gifts.filter((g) => { const c = cache.vectors[g.id]; return !c || c.h !== hash(text(g)); });
if (todo.length) {
  let embed;
  try {
    const { pipeline } = await import("@huggingface/transformers");
    embed = await pipeline("feature-extraction", MODEL, { dtype: "q8" });
  } catch (e) {
    console.log(`similar: model unavailable (${e.message.split("\n")[0]}); keeping existing similar.json`);
    process.exit(0);
  }
  for (let i = 0; i < todo.length; i += 32) {
    const batch = todo.slice(i, i + 32);
    const out = await embed(batch.map(text), { pooling: "mean", normalize: true });
    const dim = out.dims[1];
    batch.forEach((g, j) => {
      const v = Array.from(out.data.slice(j * dim, (j + 1) * dim), (x) => Math.round(x * 1e4) / 1e4);
      cache.vectors[g.id] = { h: hash(text(g)), v };
    });
  }
}
// Drop vectors for gifts that left the list.
const live = new Set(gifts.map((g) => g.id));
for (const id of Object.keys(cache.vectors)) if (!live.has(id)) delete cache.vectors[id];

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const ids = gifts.map((g) => g.id).filter((id) => cache.vectors[id]);
const cat = Object.fromEntries(gifts.map((g) => [g.id, g.category]));
const cos = {};
for (const a of ids) cos[a] = Object.fromEntries(ids.filter((b) => b !== a).map((b) => [b, dot(cache.vectors[a].v, cache.vectors[b].v)]));
// Some generic items (crayons, candy) sit close to everything and would show up on every page.
// Discount each candidate by how close it is to its own 10 nearest neighbours (a CSLS-style hubness fix).
const hub = Object.fromEntries(ids.map((x) => [x, Object.values(cos[x]).sort((p, q) => q - p).slice(0, 10).reduce((t, v) => t + v, 0) / 10]));
const similar = {};
for (const a of ids) {
  similar[a] = ids
    .filter((x) => x !== a && cos[a][x] > 0.3)
    // Same audience first: a gift for him shouldn't suggest a kids' toy unless it's a very close match.
    .map((x) => ({ id: x, s: cos[a][x] - 0.5 * hub[x] + (cat[x] === cat[a] ? 0.15 : 0) }))
    .sort((p, q) => q.s - p.s)
    .slice(0, N)
    .map((x) => x.id);
}
writeFileSync(join(root, "data", "embeddings.json"), JSON.stringify(cache));
writeFileSync(join(root, "data", "similar.json"), JSON.stringify(similar, null, 1) + "\n");
console.log(`similar: embedded ${todo.length} new/changed of ${gifts.length}; wrote similar.json for ${Object.keys(similar).length} gifts`);
