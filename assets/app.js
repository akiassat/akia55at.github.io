(function () {
  "use strict";
  var CFG = window.GIFTPULSE_CONFIG || {};
  var CATS = {
    kids: { label: "Kids", emoji: "🧸", url: "kids.html" },
    her: { label: "For Her", emoji: "💐", url: "her.html" },
    him: { label: "For Him", emoji: "🎧", url: "him.html" }
  };
  var TAG_EMOJI = {
    tech: "📱", beauty: "💄", cozy: "🧣", outdoors: "🏕️", games: "🎲", fitness: "🏋️",
    home: "🏠", fashion: "👜", experience: "🎟️", stem: "🔬", plush: "🧸", building: "🧱",
    kitchen: "🍳", audio: "🎧", gaming: "🎮", jewelry: "💍", wellness: "🧘", art: "🎨",
    books: "📚", travel: "✈️", coffee: "☕", tools: "🛠️", grooming: "🪒", music: "🎵",
    pets: "🐾", collectible: "✨", collectibles: "✨", lego: "🧱", pokemon: "⚡", fragrance: "🌸", sleep: "😴", food: "🍫", sneakers: "👟", photography: "📷", slime: "🟢", puzzle: "🧩", crafts: "✂️", creative: "🖍️", reading: "📖", vehicles: "🚗", "pretend-play": "🎭", sensory: "🌈", entertaining: "🥂", sleepwear: "🩳", trending: "🔥", "stocking-stuffer": "🧦", sentimental: "💌", family: "👨‍👩‍👧", interactive: "🤖", dollhouse: "🏡", playset: "🏰", "room-decor": "🛋️", organization: "🗂️", sports: "⚽", baby: "🍼", ride: "🛴", dolls: "🪆"
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---- Retailer-agnostic, affiliate-ready links ----
  // Each gift carries "offers" (stores that carry it, found by the trend pipeline).
  function offerUrl(g, o) {
    var R = (CFG.retailers || {})[o.retailer] || {};
    var q = encodeURIComponent(g.search_query || (g.brand + " " + g.name));
    var url = o.url || (R.search ? R.search.replace("{q}", q) : "https://www.amazon.com/s?k=" + q);
    if (R.wrap) return R.wrap.replace("{url}", encodeURIComponent(url));
    if (R.param) url += (url.indexOf("?") > -1 ? "&" : "?") + R.param;
    return url;
  }
  function offersFor(g) {
    var list = (g.offers && g.offers.length ? g.offers : [{ retailer: g.retailer || "Amazon" }])
      .filter(function (o) { var R = (CFG.retailers || {})[o.retailer]; return R && (o.url || R.search); });
    if (!list.length) list = [{ retailer: "Amazon" }];
    var R = CFG.retailers || {};
    function rank(o) {
      var r = R[o.retailer] || {};
      var live = r.wrap || r.param ? 100 : 0; // stores where we're already approved win
      return live + (o.verified ? 20 : 0) + (o.seen || 0) * 3 + (r.rate || 0);
    }
    return list.slice().sort(function (a, b) { return rank(b) - rank(a); });
  }

  function emojiFor(g) {
    if (g.emoji) return g.emoji;
    var tags = g.tags || [];
    for (var i = 0; i < tags.length; i++) if (TAG_EMOJI[tags[i]]) return TAG_EMOJI[tags[i]];
    return CATS[g.category] ? CATS[g.category].emoji : "🎁";
  }

  function card(g) {
    var badge = "";
    if (g.trend && g.trend.rank && g.trend.rank <= 10) badge = '<span class="badge">🔥 Trending #' + g.trend.rank + "</span>";
    else if (g.trend && g.trend.isNew) badge = '<span class="badge">New this week</span>';
    var tags = (g.tags || []).slice(0, 3).map(function (t) { return '<span class="tag">' + esc(t) + "</span>"; }).join("");
    if (g.ages) tags = '<span class="tag">Ages ' + esc(g.ages) + "</span>" + tags;
    var offers = offersFor(g), best = offers[0], more = offers.slice(1, 4);
    return (
      '<article class="card">' +
      '<div class="art ' + esc(g.category) + '" aria-hidden="true">' + emojiFor(g) + badge + "</div>" +
      '<div class="body">' +
      (g.brand ? '<div class="brand">' + esc(g.brand) + "</div>" : "") +
      "<h3>" + esc(g.name) + "</h3>" +
      '<p class="blurb">' + esc(g.blurb) + "</p>" +
      '<div class="tags">' + tags + "</div>" +
      '<div class="row"><span class="price">' + (g.price == null ? "See price" : "~$" + Math.round(g.price)) + "</span>" +
      '<a class="btn" href="' + esc(offerUrl(g, best)) + '" target="_blank" rel="sponsored noopener" data-gift="' + esc(g.id) + '" data-store="' + esc(best.retailer) + '">' +
      (best.retailer === "Brand site" ? "Shop it" : "See at " + esc(best.retailer)) + " →</a></div>" +
      (more.length ? '<div class="also">Also at ' + more.map(function (o) {
        return '<a href="' + esc(offerUrl(g, o)) + '" target="_blank" rel="sponsored noopener" data-gift="' + esc(g.id) + '" data-store="' + esc(o.retailer) + '">' + esc(o.retailer) + "</a>";
      }).join(" · ") + "</div>" : "") +
      "</div></article>"
    );
  }

  function trendScore(g) { return (g.trend && g.trend.score) || 0; }
  function byTrend(a, b) { return trendScore(b) - trendScore(a) || (a.price || 0) - (b.price || 0); }

  function initAds() {
    var slots = document.querySelectorAll(".ad-slot");
    if (!CFG.adsenseClient || !slots.length) return;
    if (!window.__gpAds) {
    window.__gpAds = true;
    var s = document.createElement("script");
    s.async = true;
    s.crossOrigin = "anonymous";
    s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(CFG.adsenseClient);
    document.head.appendChild(s);
    }
    Array.prototype.forEach.call(slots, function (el) {
      if (el.classList.contains("on")) return;
      var id = (CFG.adSlots || {})[el.getAttribute("data-slot")] || "";
      el.classList.add("on");
      el.innerHTML = '<ins class="adsbygoogle" style="display:block" data-ad-client="' + esc(CFG.adsenseClient) +
        '" data-ad-slot="' + esc(id) + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    });
  }

  function fmtDate(iso) {
    try { return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }); }
    catch (e) { return iso; }
  }

  function setUpdated(data) {
    var el = document.getElementById("updated");
    if (el && data.updated) el.innerHTML = '<span class="dot"></span>Trends refreshed ' + esc(fmtDate(data.updated)) +
      (data.sources ? " from " + data.sources + " sources" : "");
  }

  function renderHome(data) {
    var gifts = data.gifts.slice().sort(byTrend);
    var hot = document.getElementById("hot");
    if (hot) hot.innerHTML = gifts.slice(0, 8).map(card).join("");
    ["kids", "her", "him"].forEach(function (c) {
      var el = document.getElementById("top-" + c);
      if (el) el.innerHTML = gifts.filter(function (g) { return g.category === c; }).slice(0, 4).map(card).join("");
    });
    var under = document.getElementById("under25");
    if (under) under.innerHTML = gifts.filter(function (g) { return g.price <= 25; }).slice(0, 8).map(card).join("");
  }

  function renderList(data, cat) {
    var params = new URLSearchParams(location.search);
    var state = {
      max: params.get("max") || "",
      age: params.get("age") || "",
      tag: params.get("tag") || "",
      sort: params.get("sort") || "trending",
      q: params.get("q") || ""
    };
    var pool = data.gifts.filter(function (g) { return !cat || g.category === cat; });

    // Build tag chips from data.
    var tagCount = {};
    pool.forEach(function (g) { (g.tags || []).forEach(function (t) { tagCount[t] = (tagCount[t] || 0) + 1; }); });
    var topTags = Object.keys(tagCount).sort(function (a, b) { return tagCount[b] - tagCount[a]; }).slice(0, 10);
    var chips = document.getElementById("chips");
    if (chips) {
      chips.innerHTML = '<button class="chip" data-tag="">All</button>' + topTags.map(function (t) {
        return '<button class="chip" data-tag="' + esc(t) + '">' + (TAG_EMOJI[t] || "") + " " + esc(t) + "</button>";
      }).join("");
      chips.addEventListener("click", function (e) {
        var b = e.target.closest(".chip"); if (!b) return;
        state.tag = b.getAttribute("data-tag"); draw();
      });
    }
    var f = document.getElementById("filters");
    ["max", "age", "sort", "q"].forEach(function (k) {
      var el = f && f.querySelector("[name=" + k + "]");
      if (!el) return;
      el.value = state[k];
      el.addEventListener(k === "q" ? "input" : "change", function () { state[k] = el.value; draw(); });
    });

    function draw() {
      var max = parseFloat(state.max) || Infinity;
      var q = state.q.trim().toLowerCase();
      var list = pool.filter(function (g) {
        if (state.max && g.price == null) return false;
        if (g.price > max) return false;
        if (state.max === "200+" && g.price < 200) return false;
        if (state.age && g.ages !== state.age) return false;
        if (state.tag && (g.tags || []).indexOf(state.tag) < 0) return false;
        if (q && (g.name + " " + g.brand + " " + g.blurb + " " + (g.tags || []).join(" ")).toLowerCase().indexOf(q) < 0) return false;
        return true;
      });
      if (state.sort === "low") list.sort(function (a, b) { return a.price - b.price; });
      else if (state.sort === "high") list.sort(function (a, b) { return b.price - a.price; });
      else list.sort(byTrend);

      var grid = document.getElementById("list");
      var html = list.map(card);
      if (html.length > 8) html.splice(8, 0, '<div class="ad-slot" data-slot="list-inline" style="grid-column:1/-1"></div>');
      grid.innerHTML = html.length ? html.join("") : '<div class="empty">No gifts match those filters yet. Try widening the budget.</div>';
      document.getElementById("count").textContent = list.length + " gift" + (list.length === 1 ? "" : "s");
      if (chips) Array.prototype.forEach.call(chips.querySelectorAll(".chip"), function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-tag") === state.tag));
      });
      var p = new URLSearchParams();
      Object.keys(state).forEach(function (k) { if (state[k] && !(k === "sort" && state[k] === "trending")) p.set(k, state[k]); });
      history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : ""));
      initAds();
    }
    draw();
  }

  function trackClicks() {
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a[data-gift]");
      if (a && window.gtag) window.gtag("event", "outbound_gift_click", { gift_id: a.getAttribute("data-gift"), store: a.getAttribute("data-store") });
    });
  }

  function autoAffiliate() {
    if (!CFG.autoAffiliateScript) return;
    var s = document.createElement("script"); s.async = true; s.src = CFG.autoAffiliateScript;
    document.body.appendChild(s);
  }

  function start() {
    var page = document.body.getAttribute("data-page");
    var yr = document.getElementById("yr"); if (yr) yr.textContent = new Date().getFullYear();
    trackClicks();
    autoAffiliate();
    if (page === "static") { initAds(); return; }
    fetch("data/gifts.json", { cache: "no-cache" })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        setUpdated(data);
        if (page === "home") { renderHome(data); initAds(); }
        else renderList(data, document.body.getAttribute("data-cat") || "");
      })
      .catch(function (err) {
        console.error(err);
        var el = document.getElementById("list") || document.getElementById("hot");
        if (el) el.innerHTML = '<div class="empty">Could not load gifts right now. Please refresh.</div>';
      });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
