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
      '<a class="art ' + esc(g.category) + '" href="gift.html?id=' + encodeURIComponent(g.id) + '" aria-hidden="true" tabindex="-1">' + emojiFor(g) + badge + "</a>" +
      '<div class="body">' +
      (g.brand ? '<div class="brand">' + esc(g.brand) + "</div>" : "") +
      '<h3><a href="gift.html?id=' + encodeURIComponent(g.id) + '">' + esc(g.name) + "</a></h3>" +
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

  // ---------- Home: 2-tap gift picker + honest urgency ----------
  function daysToXmas() {
    var now = new Date(), y = now.getFullYear(), x = new Date(y, 11, 25);
    if (now > x) return 0;
    return Math.ceil((x - now) / 864e5);
  }
  function initPicker(data) {
    var el = document.getElementById("picker"); if (!el) return;
    var choice = { who: "kids", max: "" };
    el.addEventListener("click", function (e) {
      var b = e.target.closest(".chip"); if (!b) return;
      var k = b.getAttribute("data-k"); choice[k] = b.getAttribute("data-v");
      Array.prototype.forEach.call(el.querySelectorAll('.chip[data-k="' + k + '"]'), function (c) { c.setAttribute("aria-pressed", String(c === b)); });
      update();
    });
    function update() {
      var n = data.gifts.filter(function (g) {
        if (g.category !== choice.who) return false;
        if (!choice.max) return true;
        if (choice.max === "200+") return g.price >= 200;
        return g.price != null && g.price <= +choice.max;
      }).length;
      var go = el.querySelector(".go");
      go.href = CATS[choice.who].url + (choice.max ? "?max=" + encodeURIComponent(choice.max) : "");
      go.textContent = "Show me " + n + " gift" + (n === 1 ? "" : "s") + " →";
    }
    update();
    var cd = document.getElementById("countdown"), d = daysToXmas();
    if (cd && d > 0 && d < 60) cd.textContent = "🎄 " + d + " days until Christmas. Popular gifts sell out first.";
    else if (cd) cd.remove();
    var pr = document.getElementById("proof");
    if (pr) pr.innerHTML = "<span><b>" + data.gifts.length + "</b> trending gifts tracked</span><span><b>" + (data.feeds || 10) + "</b> sources scanned daily</span><span>Updated <b>" + esc(fmtDate(data.updated)) + "</b></span><span><b>0</b> sign-ups needed</span>";
  }

  // ---------- Product page ----------
  function tierLabel(p) {
    if (p == null) return "See price";
    if (p <= 25) return "Under $25"; if (p <= 50) return "Under $50"; if (p <= 100) return "Under $100"; if (p <= 200) return "Under $200";
    return "Splurge";
  }
  function renderGift(data) {
    var id = new URLSearchParams(location.search).get("id");
    var g = data.gifts.filter(function (x) { return x.id === id; })[0];
    var root = document.getElementById("pdp");
    if (!g) { root.innerHTML = '<div class="hero"><h1>That gift moved on. 🎁</h1><p><a href="all.html">See what\'s trending now →</a></p></div>'; return; }
    document.title = g.name + " | " + (CFG.siteName || "GiftPulse");
    var offers = offersFor(g), best = offers[0];
    var who = { kids: "kids" + (g.ages ? " ages " + g.ages : ""), her: "her", him: "him" }[g.category];
    var catRank = g.trend && g.trend.rank;
    var price = g.price == null ? "See price" : "~$" + Math.round(g.price);
    var bestBtn = function (cls) {
      return '<a class="btn ' + (cls || "") + '" href="' + esc(offerUrl(g, best)) + '" target="_blank" rel="sponsored noopener" data-gift="' + esc(g.id) + '" data-store="' + esc(best.retailer) + '">' +
        (best.retailer === "Brand site" ? "Check price" : "Check price at " + esc(best.retailer)) + "</a>";
    };
    var mentions = g.trend && g.trend.mentions, srcs = g.trend && g.trend.sources;
    var proofLine = mentions ? "Mentioned " + mentions + " times across " + srcs + " sources in the last few weeks." :
      "Picked from this season's major gift guides and hot-toy lists.";
    var related = data.gifts.filter(function (x) { return x.category === g.category && x.id !== g.id; })
      .sort(function (a, b) {
        var ta = (a.tags || []).filter(function (t) { return (g.tags || []).indexOf(t) > -1; }).length;
        var tb = (b.tags || []).filter(function (t) { return (g.tags || []).indexOf(t) > -1; }).length;
        return tb - ta || trendScore(b) - trendScore(a);
      }).slice(0, 4);
    var storeNote = function (o, i) {
      if (i === 0) return "Our top pick to check first" + (o.seen ? ", and it's where the buzz is pointing." : ".");
      if (o.seen) return "Spotted here in recent coverage.";
      return "Also likely in stock. Compare price and delivery.";
    };

    root.innerHTML =
      '<div class="buybar" id="buybar"><div class="wrap"><span class="n">' + esc(g.name) + '</span><span class="p">' + price + "</span>" + bestBtn() + "</div></div>" +
      '<section class="pdp-hero">' +
      '<div class="eyebrow">' + (catRank && catRank <= 10 ? "🔥 #" + catRank + " trending gift for " + esc(who) : "Trending gift for " + esc(who)) + "</div>" +
      "<h1>" + esc(g.name) + "</h1>" +
      '<p class="sub">' + esc(g.blurb) + "</p>" +
      '<div class="ctas">' + bestBtn() + '<a class="link-btn" href="#where">Compare stores ›</a></div>' +
      '<div class="stage ' + esc(g.category) + '"><span>' + emojiFor(g) + "</span></div>" +
      "</section>" +
      '<section class="highlights">' +
      '<div class="hl reveal"><div class="k">Price</div><div class="v">' + price + "</div><p>" + tierLabel(g.price) + ". Final price is set at checkout.</p></div>" +
      '<div class="hl reveal"><div class="k">Perfect for</div><div class="v">' + esc({ kids: "Kids", her: "Her", him: "Him" }[g.category]) + "</div><p>" + (g.ages ? "Best for ages " + esc(g.ages) + "." : (g.category === "her" ? "Wife, girlfriend or partner." : "Husband, boyfriend or partner.")) + "</p></div>" +
      '<div class="hl reveal"><div class="k">Trend rank</div><div class="v">' + (catRank ? "#" + catRank : "Rising") + "</div><p>" + esc(proofLine) + "</p></div>" +
      '<div class="hl reveal"><div class="k">Where to get it</div><div class="v">' + offers.length + " store" + (offers.length > 1 ? "s" : "") + "</div><p>" + esc(offers.map(function (o) { return o.retailer; }).join(", ")) + ".</p></div>" +
      "</section>" +
      '<p class="statement reveal">The gift they\'ve been <em>hinting at</em>, without the guesswork. ' + (g.tags && g.tags.length ? "Great if they love " + esc(g.tags.slice(0, 2).join(" and ")) + "." : "") + "</p>" +
      '<section class="wtb reveal" id="where"><h2>Where to buy.</h2><p class="lead">Same gift, different stores. Check price and delivery date, then grab it before it sells out.</p><div class="stores">' +
      offers.map(function (o, i) {
        return '<div class="store' + (i === 0 ? " best" : "") + '">' + (i === 0 ? '<span class="pill">Start here</span>' : "") +
          '<span class="nm">' + esc(o.retailer) + "</span>" + (o.price ? "<b>$" + Math.round(o.price) + "</b>" : "") +
          '<span class="note">' + storeNote(o, i) + "</span>" +
          '<a class="btn" href="' + esc(offerUrl(g, o)) + '" target="_blank" rel="sponsored noopener" data-gift="' + esc(g.id) + '" data-store="' + esc(o.retailer) + '">Check ' + esc(o.retailer === "Brand site" ? "price" : o.retailer) + " →</a></div>";
      }).join("") + "</div></section>" +
      '<section class="faq reveal"><h2>Quick answers.</h2><p class="lead">So you can buy with confidence.</p>' +
      "<details><summary>Will it arrive in time?</summary><p>Each store shows a delivery date before you pay. Popular gifts sell out closer to the holidays, so it's safest to order early and check the date at checkout.</p></details>" +
      "<details><summary>Is this the best price?</summary><p>Prices change daily. That's why we list several stores. Open two and compare in seconds.</p></details>" +
      "<details><summary>What if they don't like it?</summary><p>You buy directly from the store, so their return policy applies, and most big retailers extend returns over the holidays. Ask for a gift receipt.</p></details>" +
      "<details><summary>Why is it trending?</summary><p>" + esc(proofLine) + " We rescan gift guides, news and social feeds every day.</p></details>" +
      "</section>" +
      '<section class="related reveal"><h2>They might also love.</h2><p class="lead" style="text-align:center;color:var(--muted)">More trending gifts for ' + esc(who) + '.</p><div class="grid">' + related.map(card).join("") + "</div></section>";

    var bar = document.getElementById("buybar"), hero = root.querySelector(".pdp-hero .ctas");
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) { bar.classList.toggle("show", !es[0].isIntersecting && es[0].boundingClientRect.top < 0); }).observe(hero);
      var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }); }, { threshold: 0.15 });
      Array.prototype.forEach.call(root.querySelectorAll(".reveal"), function (el) { io.observe(el); });
    } else Array.prototype.forEach.call(root.querySelectorAll(".reveal"), function (el) { el.classList.add("in"); });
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
        if (page === "home") { renderHome(data); initPicker(data); initAds(); }
        else if (page === "gift") { renderGift(data); initAds(); }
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
