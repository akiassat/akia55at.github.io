(function () {
  "use strict";
  var CFG = window.GIFTPULSE_CONFIG || {};
  var CATS = {
    kids: { label: "Kids", url: "kids.html", who: "kids" },
    her: { label: "Women", url: "her.html", who: "her" },
    him: { label: "Men", url: "him.html", who: "him" }
  };
  var IMAGES = {};

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtDate(iso, opts) {
    try { return new Date(iso).toLocaleDateString(undefined, opts || { month: "short", day: "numeric", year: "numeric" }); }
    catch (e) { return iso; }
  }

  // ---------- Retailer-agnostic, affiliate-ready links ----------
  function offerUrl(g, o) {
    var R = (CFG.retailers || {})[o.retailer] || {};
    if (o.tracked && o.url) return o.url; // store-feed link that already carries our affiliate tracking
    var q = encodeURIComponent(g.search_query || (g.brand + " " + g.name));
    var url = o.url || (R.search ? R.search.replace("{q}", q) : "https://www.amazon.com/s?k=" + q);
    if (R.wrap) return R.wrap.replace("{url}", encodeURIComponent(url));
    if (R.param) url += (url.indexOf("?") > -1 ? "&" : "?") + R.param;
    return url;
  }
  function offersFor(g) {
    var R = CFG.retailers || {};
    var list = (g.offers && g.offers.length ? g.offers : [{ retailer: g.retailer || "Amazon" }])
      .filter(function (o) { var r = R[o.retailer]; return r && (o.url || r.search); });
    if (!list.length) list = [{ retailer: "Amazon" }];
    function rank(o) {
      var r = R[o.retailer] || {};
      return (r.wrap || r.param || o.tracked ? 100 : 0) + (o.inStock === false ? -50 : 0) + (o.verified ? 20 : 0) + (o.seen || 0) * 3 + (r.rate || 0);
    }
    return list.slice().sort(function (a, b) { return rank(b) - rank(a); });
  }
  function storeLink(g, o, cls, label) {
    return '<a class="' + (cls || "") + '" href="' + esc(offerUrl(g, o)) + '" target="_blank" rel="sponsored noopener" data-gift="' + esc(g.id) + '" data-store="' + esc(o.retailer) + '">' + label + "</a>";
  }

  // ---------- Media: real photo when we have one, generative art otherwise ----------
  function imageFor(g) {
    if (g.image) return { src: g.image, credit: g.credit };
    var m = IMAGES[g.id];
    if (m && !m.skip && (m.file || m.url)) return { src: m.file || m.url, credit: m.credit ? m.credit + " / " + (m.source || "") : "" };
    return null;
  }
  function media(g, opts) {
    opts = opts || {};
    var im = imageFor(g);
    if (im) return '<img' + (g.image ? ' class="prod"' : "") + ' src="' + esc(im.src) + '" alt="' + esc(g.name) + '" loading="' + (opts.eager ? 'eager" fetchpriority="high' : "lazy") + '" decoding="async" data-seed="' + esc(g.id) + '" data-pal="' + esc(g.category) + '" onerror="GPfallback(this)">' +
      (opts.credit && im.credit ? '<span class="credit">Photo: ' + esc(im.credit) + "</span>" : "");
    return '<canvas data-gen="' + esc(g.id) + '" data-pal="' + esc(g.category) + '" aria-hidden="true"></canvas>';
  }
  function hydrate(el) { if (window.GP) window.GP.hydrate(el); }
  // If a photo fails to load, swap in generative art so nothing ever looks broken.
  window.GPfallback = function (img) {
    var c = document.createElement("canvas");
    c.setAttribute("data-gen", img.getAttribute("data-seed") || img.src);
    c.setAttribute("data-pal", img.getAttribute("data-pal") || "all");
    img.replaceWith(c); hydrate(c.parentNode);
  };

  // ---------- Trend signals ----------
  function trendScore(g) { return (g.trend && g.trend.score) || 0; }
  function byTrend(a, b) { return trendScore(b) - trendScore(a) || ((a.trend && a.trend.rank) || 99) - ((b.trend && b.trend.rank) || 99) || (a.price || 0) - (b.price || 0); }
  function history(g) { return (g.trend && g.trend.history) || []; }
  function delta(g) {
    var h = history(g); if (h.length < 2) return null;
    var a = h[h.length - 2], b = h[h.length - 1];
    return a ? (b - a) / a : null;
  }
  function status(g) {
    var d = delta(g), r = g.trend && g.trend.rank;
    if (g.trend && g.trend.isNew) return { cls: "breaking", label: "Breaking out" };
    if (d != null && d > 0.25) return { cls: "breaking", label: "Breaking out" };
    // Google search momentum (last 7 days vs the 2 weeks before), from search-interest.mjs.
    // Only a reading from the last week; an old one says nothing about "now".
    var se = g.trend && g.trend.search;
    var m = se && se.checked && (Date.now() - Date.parse(se.checked)) < 7 * 864e5 ? se.momentum : null;
    if (m != null && m >= 3) return { cls: "breaking", label: "Searches surging" };
    if (r && r <= 5) return { cls: "hot", label: "Hot" };
    if (m != null && m >= 1.5) return { cls: "hot", label: "Searches rising" };
    if (m != null && m < 0.85) return { cls: "", label: "Cooling off" };
    return { cls: "", label: "Steady" };
  }
  function sparkline(g, w, h) {
    var pts = history(g); w = w || 54; h = h || 16;
    if (pts.length < 2) return "";
    var mn = Math.min.apply(null, pts), mx = Math.max.apply(null, pts), rg = mx - mn || 1;
    var d = pts.map(function (v, i) { return (i ? "L" : "M") + (i / (pts.length - 1) * w).toFixed(1) + " " + (h - 2 - (v - mn) / rg * (h - 4)).toFixed(1); }).join(" ");
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function since(g) {
    var s = g.trend && (g.trend.since || g.trend.added);
    return s ? "Trending since " + fmtDate(s, { month: "short", day: "numeric" }) : "";
  }

  // ---------- Saved list (per browser; shareable as a link) ----------
  var LIST_KEY = "hgl-list";
  function getList() { try { return JSON.parse(localStorage.getItem(LIST_KEY) || "[]").filter(function (x) { return typeof x === "string"; }); } catch (e) { return []; } }
  function setList(ids) { try { localStorage.setItem(LIST_KEY, JSON.stringify(ids.slice(0, 60))); } catch (e) {} updateSaved(); }
  var HEART = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.6 1.1 5 2.9 1.4-1.8 3-2.9 5-2.9 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  function saveBtn(id) {
    var on = getList().indexOf(id) >= 0;
    return '<button type="button" class="save" data-save="' + esc(id) + '" aria-pressed="' + on + '" aria-label="' + (on ? "Remove from" : "Save to") + ' your gift list">' + HEART + "</button>";
  }
  function updateSaved() {
    var ids = getList();
    Array.prototype.forEach.call(document.querySelectorAll("[data-save]"), function (b) {
      var on = ids.indexOf(b.getAttribute("data-save")) >= 0;
      b.setAttribute("aria-pressed", on);
      // The inline "Save to my list" button keeps its visible text as its name (aria-pressed says whether it is saved).
      if (!b.classList.contains("save-inline")) b.setAttribute("aria-label", (on ? "Remove from" : "Save to") + " your gift list");
    });
    var pill = document.getElementById("mylist-pill");
    if (!pill && ids.length && document.body.getAttribute("data-page") !== "mylist") {
      pill = document.createElement("a"); pill.id = "mylist-pill"; pill.className = "mylist-pill"; pill.href = "list.html"; document.body.appendChild(pill);
    }
    if (pill) { pill.style.display = ids.length ? "" : "none"; pill.innerHTML = HEART + "<span>Your list (" + ids.length + ")</span>"; }
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-save]"); if (!b) return;
    e.preventDefault();
    var id = b.getAttribute("data-save"), ids = getList(), i = ids.indexOf(id);
    if (i >= 0) ids.splice(i, 1); else { ids.unshift(id); if (window.gtag) window.gtag("event", "add_to_wishlist", { item_id: id }); }
    setList(ids);
  });
  function renderMyList(data) {
    var params = new URLSearchParams(location.search);
    var shared = (params.get("ids") || "").split(",").filter(Boolean);
    var byId = {}; data.gifts.forEach(function (g) { byId[g.id] = g; });
    var el = document.getElementById("list"), head = document.getElementById("mylist-head");
    function draw() {
      var ids = shared.length ? shared : getList();
      var gifts = ids.map(function (id) { return byId[id]; }).filter(Boolean);
      var total = gifts.reduce(function (t, g) { return t + (g.price || 0); }, 0);
      var link = location.origin + "/list.html?ids=" + gifts.map(function (g) { return encodeURIComponent(g.id); }).join(",");
      head.innerHTML = shared.length
        ? "<h1>A gift list for you</h1><p>Someone shared " + gifts.length + " gift idea" + (gifts.length === 1 ? "" : "s") + " with you" + (total ? ", about $" + Math.round(total) + " in all" : "") + '. Prices are checked every morning.</p><p><button type="button" class="btn" id="keep">Save these to my list</button></p>'
        : "<h1>Your gift list</h1>" + (gifts.length
          ? "<p>" + gifts.length + " gift" + (gifts.length === 1 ? "" : "s") + (total ? ", about $" + Math.round(total) + " in all" : "") + '. Saved in this browser only. Send the link to share it or to open it on your phone.</p><p><button type="button" class="btn" id="share">Share this list</button> <span class="share-msg" id="share-msg" role="status"></span></p>'
          : '<p>Tap the heart on any gift to save it here. Then share the list with your partner, family or Secret Santa group.</p><p><a class="btn" href="all.html">Browse all gifts</a></p>');
      el.innerHTML = gifts.map(card).join("");
      hydrate(el);
      var share = document.getElementById("share");
      if (share) share.onclick = function () {
        var msg = document.getElementById("share-msg");
        if (navigator.share) navigator.share({ title: "My gift list", url: link }).catch(function () {});
        else if (navigator.clipboard) navigator.clipboard.writeText(link).then(function () { msg.textContent = "Link copied."; }, function () { msg.textContent = link; });
        else msg.textContent = link;
      };
      var keep = document.getElementById("keep");
      if (keep) keep.onclick = function () {
        var mine = getList(); gifts.forEach(function (g) { if (mine.indexOf(g.id) < 0) mine.push(g.id); });
        setList(mine); shared = []; window.history.replaceState(null, "", "list.html"); draw();
      };
    }
    draw();
    document.addEventListener("click", function (e) { if (!shared.length && e.target.closest && e.target.closest("[data-save]")) setTimeout(draw, 0); });
  }

  // Readable names for tags whose slug reads badly ("kbeauty").
  function tagName(t) { return { kbeauty: "korean beauty", "stocking-stuffer": "stocking stuffer" }[t] || t.replace(/-/g, " "); }

  // ---------- Card ----------
  function card(g) {
    var st = status(g), offers = offersFor(g), best = offers[0], more = offers.slice(1, 3);
    var r = g.trend && g.trend.rank;
    var badge = g.trend && g.trend.isNew ? '<span class="badge">New this week</span>' : (r && r <= 3 ? '<span class="badge">No. ' + r + " " + ({ kids: "for kids", her: "for women", him: "for men" }[g.category] || "") + "</span>" : "");
    var tags = (g.ages ? '<span class="tag">Ages ' + esc(g.ages) + "</span>" : "") +
      (g.tags || []).filter(function (t) { return t !== "trending"; }).slice(0, 2).map(function (t) { return '<span class="tag">' + esc(tagName(t)) + "</span>"; }).join("");
    var href = "gift/" + encodeURIComponent(g.id) + "/";
    return (
      '<article class="card">' + saveBtn(g.id) +
      '<a class="art" href="' + href + '" tabindex="-1" aria-hidden="true">' + media(g) + badge + "</a>" +
      '<div class="body">' +
      '<div class="meta"><span class="brand">' + esc(g.brand || "Trending") + '</span><span class="status ' + st.cls + '" title="' + esc(since(g)) + '">' + sparkline(g) + esc(st.label) + "</span></div>" +
      '<h3><a href="' + href + '">' + esc(g.name) + "</a></h3>" +
      '<p class="blurb">' + esc(g.blurb) + "</p>" +
      '<div class="tags">' + tags + "</div>" +
      '<div class="row"><span class="price">' + (g.price == null ? "" : "~$" + Math.round(g.price)) + "</span>" +
      storeLink(g, best, "btn", "See best price") + "</div>" +
      (more.length ? '<div class="also">Also at ' + more.map(function (o) { return storeLink(g, o, "", esc(o.retailer)); }).join(", ") + "</div>" : "") +
      "</div></article>"
    );
  }

  // ---------- Ads / affiliate helpers ----------
  function initAds() {
    var slots = document.querySelectorAll(".ad-slot");
    if (!CFG.adsenseClient || !slots.length) return;
    if (!window.__hglAds) {
      window.__hglAds = true;
      var s = document.createElement("script");
      s.async = true; s.crossOrigin = "anonymous";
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
  function autoAffiliate() {
    if (!CFG.autoAffiliateScript) return;
    var s = document.createElement("script"); s.async = true; s.src = CFG.autoAffiliateScript;
    document.body.appendChild(s);
  }
  function trackClicks() {
    document.addEventListener("submit", function (e) {
      if (e.target.classList && e.target.classList.contains("em-f") && window.gtag) window.gtag("event", "sign_up", { method: "price_alerts" });
    }, true);
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a[data-gift]");
      if (a && window.gtag) window.gtag("event", "outbound_gift_click", { gift_id: a.getAttribute("data-gift"), store: a.getAttribute("data-store") });
    });
  }
  function setUpdated(data) {
    Array.prototype.forEach.call(document.querySelectorAll("[data-updated]"), function (el) {
      if (data.updated) el.innerHTML = '<span class="dot"></span>Updated ' + esc(fmtDate(data.updated));
    });
  }

  // ---------- Home ----------
  function daysToXmas() {
    var now = new Date(), x = new Date(now.getFullYear(), 11, 25);
    return now > x ? 0 : Math.ceil((x - now) / 864e5);
  }
  // ---------- Price-drop email sign-up ----------
  // Rows are real: verified drops only (g.deal: 30-day median or a big store's own marked-down price).
  function signupBand(data, g) {
    var preview = /[?&]preview=signup\b/.test(location.search);
    if (!CFG.newsletterForm && !preview) return "";
    var drops = data.gifts.filter(function (x) { return x.deal && x.deal.pct >= 10; })
      .sort(function (a, b) { return b.deal.pct - a.deal.pct; });
    if (g) drops = drops.filter(function (x) { return x.id === g.id; }).concat(drops.filter(function (x) { return x.id !== g.id && x.category === g.category; })).slice(0, 3);
    var rows = drops.slice(0, 3).map(function (x) {
      return '<a class="row" href="gift/' + encodeURIComponent(x.id) + '/"><span class="n">' + esc(x.name) + '</span><span class="pr"><s>$' + Math.round(x.deal.was) + "</s><b>$" + Math.round(x.deal.now) + "</b><i>-" + Math.round(x.deal.pct) + "%</i></span></a>";
    }).join("");
    var h = g ? "Want to know when " + esc(g.name) + " drops in price?" : "Know the moment a trending gift drops in price.";
    return '<section class="signup' + (rows ? "" : " solo") + '"><div class="in"><div><h3>' + h + "</h3>" +
      "<p>We check prices every morning. When something on the list really falls, you hear first. Confirm your email and you also get our free Christmas gift list planner.</p>" +
      '<form class="em-f" method="post" target="signup-frame" action="' + esc(CFG.newsletterForm || "about:blank") + '">' +
      '<input type="email" name="email_address" required placeholder="you@email.com" aria-label="Email address" autocomplete="email">' +
      '<button class="btn" type="submit">Get price alerts</button></form>' +
      '<div class="small">No spam. Only real drops on gifts that are trending. Unsubscribe in one click.</div></div>' +
      (rows ? '<div class="rows"><div class="lbl">Below their usual price now</div>' + rows + "</div>" : "") +
      '</div><iframe name="signup-frame" title="" hidden></iframe></section>';
  }
  function mountSignup(data, after, g) {
    var html = signupBand(data, g); if (!html || !after) return;
    after.insertAdjacentHTML("afterend", html);
    var f = after.nextElementSibling.querySelector("form");
    f.addEventListener("submit", function () {
      setTimeout(function () { f.outerHTML = '<p class="thanks">You\'re on the list. Check your inbox to confirm.</p>'; }, 400);
    });
  }

  function renderHome(data) {
    var gifts = data.gifts.slice().sort(byTrend);
    // Category tiles use the strongest photo we have for that category.
    ["kids", "her", "him"].forEach(function (c) {
      var el = document.getElementById("cat-" + c); if (!el) return;
      var hero = IMAGES["hero-" + c];
      el.innerHTML = hero && (hero.file || hero.url) ? '<img src="' + esc(hero.file || hero.url) + '" alt="" loading="eager" data-seed="cat-' + c + '" data-pal="' + c + '" onerror="GPfallback(this)">' : '<canvas data-gen="cat-' + c + '" data-pal="' + c + '"></canvas>';
    });
    // Rising strip: biggest movers vs yesterday, or newest/hottest until history exists.
    var movers = gifts.filter(function (g) { return delta(g) != null; }).sort(function (a, b) { return delta(b) - delta(a); });
    if (movers.length < 5) movers = movers.concat(gifts.filter(function (g) { return movers.indexOf(g) < 0; }));
    var rs = document.getElementById("rising");
    if (rs) rs.innerHTML = movers.slice(0, 6).map(function (g) {
      var d = delta(g);
      var mv = d == null ? '<span>' + esc(CATS[g.category].label) + "</span>" : '<span class="' + (d >= 0 ? "up" : "down") + '">' + (d >= 0 ? "▲ " : "▼ ") + Math.abs(Math.round(d * 100)) + "%</span>";
      return '<a class="rise" href="gift/' + encodeURIComponent(g.id) + '/"><span class="th">' + media(g) + '</span><span><span class="t">' + esc(g.name) + '</span><span class="m">' + mv + (g.price ? "<span>~$" + Math.round(g.price) + "</span>" : "") + "</span></span></a>";
    }).join("");
    // Each home section shows gifts not already shown above it, so nothing repeats down the page.
    var shown = {};
    var take = function (list, n) { var out = list.filter(function (g) { return !shown[g.id]; }).slice(0, n); out.forEach(function (g) { shown[g.id] = 1; }); return out; };
    var hot = document.getElementById("hot");
    if (hot) hot.innerHTML = take(gifts, 8).map(card).join("");
    ["kids", "her", "him"].forEach(function (c) {
      var el = document.getElementById("top-" + c);
      if (el) el.innerHTML = take(gifts.filter(function (g) { return g.category === c; }), 4).map(card).join("");
    });
    var under = document.getElementById("under25");
    if (under) under.innerHTML = take(gifts.filter(function (g) { return g.price != null && g.price <= 25; }), 4).map(card).join("");
    initPicker(data);
    if (hot) mountSignup(data, hot.closest("section") || hot);
    hydrate(document);
  }
  function initPicker(data) {
    var el = document.getElementById("picker"); if (!el) return;
    var choice = { who: "her", max: "" };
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
      go.textContent = "Show me " + n + " gift" + (n === 1 ? "" : "s");
    }
    update();
    var cd = document.getElementById("countdown"), d = daysToXmas();
    if (cd && d > 0 && d < 60) cd.innerHTML = '<span class="dot"></span>' + d + ' days until Christmas.<span class="cd-x"> The best gifts sell out first.</span>';
    else if (cd) cd.remove();
    var pr = document.getElementById("proof");
    if (pr) pr.innerHTML = "<span><b>" + data.gifts.length + "</b> trending gifts</span><span><b>" + (data.feeds || 10) + "</b> sources scanned daily</span><span>Updated <b>" + esc(fmtDate(data.updated)) + "</b></span>";
  }

  // ---------- Listing ----------
  function renderList(data, cat) {
    var params = new URLSearchParams(location.search);
    var B = document.body.dataset;
    var state = { max: params.get("max") || B.max || "", age: params.get("age") || B.age || "", tag: params.get("tag") || B.tag || "", sort: params.get("sort") || "trending", q: params.get("q") || "" };
    var pool = data.gifts.filter(function (g) { return !cat || g.category === cat; });
    var gl = document.getElementById("list"), ids = gl && gl.getAttribute("data-ids");
    if (ids) {
      var byId = {}; data.gifts.forEach(function (g) { byId[g.id] = g; });
      pool = ids.split(",").map(function (id) { return byId[id]; }).filter(Boolean);
    }
    var tagCount = {};
    pool.forEach(function (g) { (g.tags || []).forEach(function (t) { tagCount[t] = (tagCount[t] || 0) + 1; }); });
    var topTags = Object.keys(tagCount).filter(function (t) { return t !== "trending"; }).sort(function (a, b) { return tagCount[b] - tagCount[a]; }).slice(0, 9);

    var bands = document.getElementById("bands");
    if (bands) bands.addEventListener("click", function (e) {
      var b = e.target.closest(".chip"); if (!b) return; state.max = b.getAttribute("data-max"); sync(); draw();
    });
    var chips = document.getElementById("chips");
    if (chips) {
      chips.innerHTML = '<button class="chip" data-tag="">Everything</button>' + topTags.map(function (t) {
        return '<button class="chip" data-tag="' + esc(t) + '">' + esc(tagName(t)) + "</button>";
      }).join("");
      chips.addEventListener("click", function (e) {
        var b = e.target.closest(".chip"); if (!b) return; state.tag = b.getAttribute("data-tag"); draw();
      });
    }
    var f = document.getElementById("filters");
    function sync() { ["max", "age", "sort", "q"].forEach(function (k) { var el = f && f.querySelector("[name=" + k + "]"); if (el) el.value = state[k]; }); }
    ["max", "age", "sort", "q"].forEach(function (k) {
      var el = f && f.querySelector("[name=" + k + "]"); if (!el) return;
      el.addEventListener(k === "q" ? "input" : "change", function () { state[k] = el.value; draw(); });
    });
    sync();

    function draw() {
      var max = state.max === "200+" ? Infinity : (parseFloat(state.max) || Infinity);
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
      if (state.sort === "low") list.sort(function (a, b) { return (a.price || 0) - (b.price || 0); });
      else if (state.sort === "high") list.sort(function (a, b) { return (b.price || 0) - (a.price || 0); });
      else list.sort(byTrend);
      var grid = document.getElementById("list");
      var html = list.map(card);
      if (html.length > 8) html.splice(8, 0, '<div class="ad-slot" data-slot="list-inline" style="grid-column:1/-1"></div>');
      grid.innerHTML = html.length ? html.join("") : '<div class="empty">Nothing matches those filters yet. Try a wider budget.</div>';
      var cnt = document.getElementById("count"); if (cnt) cnt.textContent = list.length + " gift" + (list.length === 1 ? "" : "s");
      if (chips) Array.prototype.forEach.call(chips.querySelectorAll(".chip"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-tag") === state.tag)); });
      if (bands) Array.prototype.forEach.call(bands.querySelectorAll(".chip"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-max") === state.max)); });
      var p = new URLSearchParams();
      Object.keys(state).forEach(function (k) { if (state[k] && !(k === "sort" && state[k] === "trending")) p.set(k, state[k]); });
      if (!B.guide) history.replaceState(null, "", location.pathname + (p.toString() ? "?" + p : ""));
      hydrate(grid); initAds();
    }
    var history = window.history;
    draw();
  }

  // ---------- Product page ----------
  function tierLabel(p) {
    if (p == null) return "Price varies by store";
    if (p <= 25) return "Under $25"; if (p <= 50) return "Under $50"; if (p <= 100) return "Under $100"; if (p <= 200) return "Under $200";
    return "A true splurge";
  }
  function renderGift(data) {
    var id = new URLSearchParams(location.search).get("id") || document.body.getAttribute("data-id");
    var g = data.gifts.filter(function (x) { return x.id === id; })[0];
    var root = document.getElementById("pdp");
    if (!g) { root.innerHTML = '<div class="hero"><h1>That gift moved on.</h1><p class="lede"><a href="all.html">See what\'s trending now</a></p></div>'; return; }
    if (!document.body.getAttribute("data-id")) { location.replace("gift/" + encodeURIComponent(g.id) + "/"); return; }
    var offers = offersFor(g), best = offers[0], st = status(g);
    var who = { kids: "kids" + (g.ages ? " ages " + g.ages : ""), her: "her", him: "him" }[g.category];
    var r = g.trend && g.trend.rank;
    var price = g.price == null ? "" : "~$" + Math.round(g.price);
    var bestLabel = best.retailer === "Brand site" ? "See best price" : "See price at " + esc(best.retailer);
    var mentions = g.trend && g.trend.mentions, srcs = g.trend && g.trend.sources;
    var se = g.trend && g.trend.search, seFresh = se && se.checked && (Date.now() - Date.parse(se.checked)) < 4 * 864e5, searchLine = seFresh && se.momentum >= 1.25 && se.level >= 0.2 ? "US Google searches for it this week are up " + Math.round((Math.min(se.momentum, 4) - 1) * 100) + "% on earlier this month. " : "";
    var proofLine = searchLine + (srcs > 1 ? "Picked up by " + srcs + " separate gift guides and news sources in the past few weeks." :
      mentions ? "Featured in recent gift coverage, and ranked in our daily scan of guides and news." : "Featured in this season's major gift guides and hot-toy lists.");
    // Similar gifts picked by the embedding model at build time (scripts/similar.mjs), else by shared tags.
    var simIds = (document.body.getAttribute("data-similar") || "").split(",").filter(Boolean);
    var byIdR = {}; data.gifts.forEach(function (x) { byIdR[x.id] = x; });
    var related = simIds.map(function (x) { return byIdR[x]; }).filter(Boolean).slice(0, 4);
    if (related.length < 4) related = related.concat(data.gifts.filter(function (x) { return x.category === g.category && x.id !== g.id; })
      .sort(function (a, b) {
        var ov = function (x) { return (x.tags || []).filter(function (t) { return (g.tags || []).indexOf(t) > -1; }).length; };
        return ov(b) - ov(a) || trendScore(b) - trendScore(a);
      }).filter(function (x) { return related.indexOf(x) < 0; })).slice(0, 4);
    // A store's price shows only while our last check of it is under 14 days old (the same rule as the Product
    // data): an older number may be long gone, so the tile then just links to the store.
    var fresh = function (o) { return !o.checked || Date.now() - Date.parse(o.checked) < 14 * 864e5; };
    var storeNote = function (o, i) {
      if (i === 0) return o.seen ? "Where the buzz is pointing. Check here first." : "Our pick to check first.";
      return o.seen ? "Recent gift coverage linked to this store." : "Compare price and delivery date.";
    };
    var tagsLine = (g.tags || []).filter(function (t) { return t !== "trending"; }).slice(0, 2).map(function (t) { return tagName(t); });

    root.innerHTML =
      '<div class="buybar" id="buybar"><div class="wrap"><span class="n">' + esc(g.name) + '</span><span class="p">' + price + "</span>" + storeLink(g, best, "btn", bestLabel) + "</div></div>" +
      '<section class="pdp-hero"><canvas class="gen" data-aurora="' + esc(g.category) + '" data-seed="' + esc(g.id) + '"></canvas>' +
      '<div class="eyebrow">' + (r && r <= 10 ? "#" + r + " trending gift for " + esc(who) : "Trending gift for " + esc(who)) + (since(g) ? " · " + esc(since(g)) : "") + "</div>" +
      "<h1>" + esc(g.name) + "</h1>" +
      '<p class="sub">' + esc(g.blurb) + "</p>" +
      '<div class="ctas">' + storeLink(g, best, "btn", bestLabel) + '<a class="link-btn" href="' + location.pathname + location.search + '#where">Compare stores</a>' + '<button type="button" class="link-btn save-inline" data-save="' + esc(g.id) + '" aria-pressed="false">' + HEART + "<span>Save to my list</span></button></div>" +
      '<div class="stage" id="stage">' + media(g, { eager: true, credit: true }) + "</div>" +
      "</section>" +
      '<section class="highlights">' +
      '<div class="hl reveal"><div class="k">Price</div><div class="v">' + (price || "Varies") + "</div><p>" + tierLabel(g.price) + ". The store's price at checkout is final.</p></div>" +
      '<div class="hl reveal"><div class="k">Perfect for</div><div class="v">' + esc({ kids: "Kids", her: "Her", him: "Him" }[g.category]) + "</div><p>" + (g.ages ? "Best for ages " + esc(g.ages) + "." : (g.category === "her" ? "Wife, girlfriend or partner." : "Husband, boyfriend or partner.")) + (tagsLine.length ? " Ideal if they love " + esc(tagsLine.join(" and ")) + "." : "") + "</p></div>" +
      '<div class="hl reveal"><div class="k">Trend</div><div class="v">' + (r ? "#" + r : "Rising") + '</div><p><span class="status ' + st.cls + '">' + sparkline(g, 70, 18) + esc(st.label) + "</span> " + esc(proofLine) + "</p></div>" +
      '<div class="hl reveal"><div class="k">Available at</div><div class="v">' + offers.length + " store" + (offers.length > 1 ? "s" : "") + "</div><p>" + esc(offers.map(function (o) { return o.retailer; }).join(", ")) + ".</p></div>" +
      "</section>" +
      '<section class="wtb reveal" id="where"><h2>Where to buy.</h2><p class="lead">Same gift, different stores. Check price and delivery, then grab it before it sells out.</p><div class="stores">' +
      offers.map(function (o, i) {
        return '<div class="store' + (i === 0 ? " best" : "") + '">' + (i === 0 ? '<span class="pill">Start here</span>' : '<span class="pill">Also available</span>') +
          '<span class="nm">' + esc(o.retailer) + "</span>" + (o.price && fresh(o) ? "<b>$" + Math.round(o.price) + "</b>" : "") +
          '<span class="note">' + storeNote(o, i) + "</span>" + storeLink(g, o, "btn", "Check " + esc(o.retailer === "Brand site" ? "price" : o.retailer)) + "</div>";
      }).join("") + '</div><p class="fineprint">We may earn a small commission if you buy through these links. It never costs you more, and it never changes what ranks.</p></section>' +
      '<section class="related reveal"><h2>They might also love.</h2><p class="lead">More trending gifts for ' + esc(who) + '.</p><div class="grid">' + related.map(card).join("") + "</div></section>";
    var notes = document.getElementById("notes");
    if (notes) { notes.classList.add("reveal"); root.insertBefore(notes, root.querySelector(".related")); }
    mountSignup(data, root.querySelector("#where"), g);
    hydrate(root);

    var bar = document.getElementById("buybar"), ctas = root.querySelector(".pdp-hero .ctas");
    var stageMedia = root.querySelector("#stage img, #stage canvas");
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) { bar.classList.toggle("show", !es[0].isIntersecting && es[0].boundingClientRect.top < 0); }).observe(ctas);
      var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }); }, { threshold: 0.12 });
      Array.prototype.forEach.call(root.querySelectorAll(".reveal"), function (el) { io.observe(el); });
    } else Array.prototype.forEach.call(root.querySelectorAll(".reveal"), function (el) { el.classList.add("in"); });
    // Gentle scroll-linked zoom on the hero image.
    if (stageMedia && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) {
      var ticking = false;
      window.addEventListener("scroll", function () {
        if (ticking) return; ticking = true;
        requestAnimationFrame(function () {
          var stage = document.getElementById("stage"); if (!stage) { ticking = false; return; }
          var rect = stage.getBoundingClientRect(), vh = window.innerHeight;
          stageMedia = stage.firstElementChild;
          var p = Math.min(1, Math.max(0, 1 - rect.top / vh));
          stageMedia.style.transform = "scale(" + (1.12 - p * 0.12).toFixed(4) + ")";
          ticking = false;
        });
      }, { passive: true });
      stageMedia.style.transform = "scale(1.08)";
    }
  }

  function start() {
    var page = document.body.getAttribute("data-page");
    var yr = document.getElementById("yr"); if (yr) yr.textContent = new Date().getFullYear();
    trackClicks(); autoAffiliate(); hydrate(document);
    if (page === "static") { initAds(); return; }
    Promise.all([
      fetch("data/site-gifts.json", { cache: "no-cache" }).then(function (r) { return r.json(); }),
      fetch("data/images.json").then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
    ]).then(function (res) {
      var data = res[0]; IMAGES = res[1] || {};
      setUpdated(data);
      if (page === "home") renderHome(data);
      else if (page === "mylist") renderMyList(data);
      else if (page === "gift") renderGift(data);
      else renderList(data, document.body.getAttribute("data-cat") || "");
      initAds(); updateSaved();
    }).catch(function (err) {
      console.error(err);
      var el = document.getElementById("list") || document.getElementById("hot") || document.getElementById("pdp");
      // Keep the pre-rendered cards if they are there; only show the error on an empty page.
      if (el && !el.querySelector(".card, .prose")) el.innerHTML = '<div class="empty">Could not load gifts right now. Please refresh.</div>';
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
