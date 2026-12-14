// Secret Santa wish list (questionnaire). Answers live only in the link's #fragment and in this browser:
// nothing is sent to a server. Opening a link shows the list plus trending gifts that match it.
(function () {
  var tool = document.getElementById("wl-tool");
  if (!tool) return;
  var KEY = "hgl-wish";
  var BASE = location.origin + location.pathname;
  var FIELDS = ["n", "e", "b", "c", "h", "s", "d", "sc", "st", "sz", "sh", "no", "i"];
  var LABELS = { c: "Favorite colors", h: "Hobbies and interests", s: "Favorite snacks or treats", d: "Coffee, tea or something else", sc: "Favorite scents",
    st: "Favorite stores or brands", sz: "Top size", sh: "Sock or shoe size", no: "Please no (allergies, dislikes)", i: "Gift ideas I'd love" };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function ev(n, p) { try { if (window.gtag) window.gtag("event", n, p || {}); } catch (e) {} }
  function enc(obj) {
    var b = new TextEncoder().encode(JSON.stringify(obj)), s = "";
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function dec(str) {
    try {
      var s = atob(str.replace(/-/g, "+").replace(/_/g, "/")), b = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      var o = JSON.parse(new TextDecoder().decode(b));
      return o && typeof o === "object" ? o : null;
    } catch (e) { return null; }
  }
  function field(k) { return document.getElementById("wl-" + k); }
  function read() {
    var o = { v: 1 };
    FIELDS.forEach(function (k) { var el = field(k); if (el && el.value.trim()) o[k] = el.value.trim().replace(/[ \t]+/g, " ").slice(0, k === "i" ? 240 : 90); });
    return o;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(read())); } catch (e) {} }
  var draft = null;
  try { draft = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
  if (draft) FIELDS.forEach(function (k) { var el = field(k); if (el && draft[k]) el.value = draft[k]; });
  tool.addEventListener("input", save);
  tool.addEventListener("change", save);

  // ---- matching trending gifts ----
  var GIFTS = null, pending = null;
  var STOP = { with: 1, from: 1, that: 1, this: 1, love: 1, like: 1, anything: 1, things: 1, thing: 1, really: 1, some: 1, very: 1, much: 1, also: 1, just: 1, have: 1, more: 1, your: 1, mine: 1, size: 1, small: 1, medium: 1, large: 1, other: 1, else: 1, none: 1, sure: 1, stuff: 1, gift: 1, gifts: 1 };
  function words(t) { return (t || "").toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return (w.length >= 4 || /^(tea|gin|art|cat|dog|run|ski|yoga|golf|lego|wine|beer)$/.test(w)) && !STOP[w]; }); }
  function stem(w) { return w.replace(/(ies|es|s)$/, ""); }
  function matches(p) {
    var want = {}, avoid = {};
    words([p.h, p.s, p.d, p.sc, p.st, p.i, p.c].join(" ")).forEach(function (w) { want[stem(w)] = 1; });
    words(p.no).forEach(function (w) { avoid[stem(w)] = 1; });
    var max = parseFloat(p.b) || Infinity;
    var pool = GIFTS.filter(function (g) { return (g.category === "her" || g.category === "him") && g.price != null && g.price <= max; });
    var scored = pool.map(function (g) {
      var hay = words([g.name, g.brand, g.blurb, (g.tags || []).join(" ")].join(" ")).map(stem), sc = 0, bad = false;
      hay.forEach(function (w) { if (want[w]) sc++; if (avoid[w]) bad = true; });
      return { g: g, sc: bad ? -1 : sc, t: (g.trend && g.trend.score) || 0 };
    }).filter(function (x) { return x.sc >= 0; });
    scored.sort(function (a, b) { return b.sc - a.sc || b.t - a.t; });
    var hits = scored.filter(function (x) { return x.sc > 0; }).length;
    return { list: scored.slice(0, 6).map(function (x) { return x.g; }), hits: hits, max: max };
  }
  function showGifts(p) {
    var el = document.getElementById("wl-ideas");
    if (!el) return;
    if (!GIFTS) { pending = p; return; }
    var m = matches(p), cap = m.max < Infinity ? " under $" + Math.round(m.max) : "";
    el.innerHTML = '<h2>Gift ideas' + esc(cap) + "</h2><p>" + (m.hits ? "Trending gifts that match words in this list, ranked every morning." : "Trending gifts" + esc(cap) + ", ranked every morning from searches and gift-guide mentions.") + "</p>" +
      (m.list.length ? '<ol class="ss-gifts">' + m.list.map(function (g) {
        return '<li><a href="gift/' + encodeURIComponent(g.id) + '/">' + esc(g.name) + '</a> <span class="ss-p">about $' + Math.round(g.price) + '</span><br><span class="ss-b">' + esc(g.blurb || "") + "</span></li>";
      }).join("") + "</ol>" : "<p>No trending gifts at that price today. Try the guides below.</p>") +
      '<p>More ideas: <a href="guides/secret-santa-gifts-under-25/">Secret Santa gifts under $25</a> · <a href="guides/stocking-stuffers-for-adults/">Stocking stuffers for adults</a> · <a href="guides/gifts-for-coworkers/">Gifts for coworkers</a></p>';
    el.hidden = false;
  }
  fetch("data/site-gifts.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (d) { GIFTS = d.gifts || []; if (pending) showGifts(pending); }).catch(function () {});

  // ---- create the link ----
  var out = document.getElementById("wl-out"), err = document.getElementById("wl-err");
  function asText(p, url) {
    var lines = [(p.n || "My") + "'s Secret Santa wish list" + (p.e ? " (" + p.e + ")" : "")];
    if (p.b) lines.push("Budget: $" + p.b);
    Object.keys(LABELS).forEach(function (k) { if (p[k]) lines.push(LABELS[k] + ": " + p[k]); });
    lines.push("", "See it with gift ideas: " + url);
    return lines.join("\n");
  }
  function copy(text, label) {
    var msg = document.getElementById("wl-msg");
    function done() { if (msg) msg.textContent = label; }
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { window.prompt("Copy this:", text); });
    else window.prompt("Copy this:", text);
  }
  document.getElementById("wl-make").onclick = function () {
    err.textContent = "";
    var p = read();
    if (!p.n) { err.textContent = "Add your name so your Santa knows whose list it is."; field("n").focus(); return; }
    if (Object.keys(LABELS).filter(function (k) { return p[k]; }).length < 2) { err.textContent = "Fill in at least two answers to give your Santa something to go on."; return; }
    var url = BASE + "#w=" + enc(p);
    out.hidden = false;
    out.innerHTML = "<h2>Your wish list link</h2><p>Send it to your group chat or straight to your Santa. Anyone with the link can read your answers, and nothing is saved on our side.</p>" +
      '<p class="ss-bar"><button type="button" class="btn" id="wl-copy">Copy link</button> <button type="button" class="link-btn ss-copy" id="wl-text">Copy as a message</button>' +
      (navigator.share ? ' <button type="button" class="link-btn ss-copy" id="wl-share">Share</button>' : "") +
      ' <a class="link-btn" href="' + esc(url) + '" target="_blank" rel="noopener">Preview</a></p><p class="ss-msg" id="wl-msg" aria-live="polite"></p>';
    document.getElementById("wl-copy").onclick = function () { copy(url, "Link copied. Paste it into your group chat."); };
    document.getElementById("wl-text").onclick = function () { copy(asText(p, url), "Wish list copied as a message."); };
    var sh = document.getElementById("wl-share");
    if (sh) sh.onclick = function () { navigator.share({ title: p.n + "'s Secret Santa wish list", text: "My Secret Santa wish list", url: url }).catch(function () {}); };
    ev("secret_santa_wishlist_create", { budget: p.b || "none", answers: Object.keys(p).length - 2 });
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  document.getElementById("wl-print").onclick = function () { ev("secret_santa_wishlist_print", {}); window.print(); };
  // Printing an untouched form gives a blank handout: hide the default budget so it prints as an empty line.
  window.addEventListener("beforeprint", function () { document.body.classList.toggle("wl-blank", !field("n").value.trim()); });
  window.addEventListener("afterprint", function () { document.body.classList.remove("wl-blank"); });
  document.getElementById("wl-clear").onclick = function () {
    FIELDS.forEach(function (k) { var el = field(k); if (el) el.value = el.tagName === "SELECT" ? "25" : ""; });
    try { localStorage.removeItem(KEY); } catch (e) {}
    out.hidden = true;
  };

  // ---- view a shared list ----
  var mm = location.hash.match(/^#w=([A-Za-z0-9_-]+)/), p = mm && dec(mm[1]);
  if (p && p.n) {
    document.body.classList.add("wl-view-mode");
    var v = document.getElementById("wl-view");
    var rows = Object.keys(LABELS).filter(function (k) { return p[k]; }).map(function (k) {
      return "<dt>" + esc(LABELS[k]) + "</dt><dd>" + esc(p[k]) + "</dd>";
    }).join("");
    v.innerHTML = '<p class="kicker">' + esc(p.e || "Secret Santa") + "</p><h2>" + esc(p.n) + "’s wish list</h2>" +
      (p.b ? '<p class="wl-budget">Budget: <b>$' + esc(p.b) + "</b></p>" : "") + '<dl class="wl-list">' + rows + "</dl>";
    v.hidden = false;
    ev("secret_santa_wishlist_view", {});
    showGifts(p);
  }
})();
