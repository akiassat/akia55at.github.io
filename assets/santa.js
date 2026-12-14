// Secret Santa generator + gift picker. Everything runs in the browser: names are never sent anywhere.
// Each person gets a private link whose #fragment holds their match (scrambled so it can't be read at a glance).
(function () {
  var tool = document.getElementById("ss-tool");
  if (!tool) return;
  var KEY = "hgl-santa", SALT = "hotgiftlist-santa";
  var BASE = location.origin + location.pathname;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function ev(name, p) { try { if (window.gtag) window.gtag("event", name, p || {}); } catch (e) {} }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
  function save(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }

  // --- encode / decode a private link ---
  function xor(bytes) { var out = new Uint8Array(bytes.length); for (var i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ SALT.charCodeAt(i % SALT.length); return out; }
  function enc(obj) {
    var b = xor(new TextEncoder().encode(JSON.stringify(obj))), s = "";
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function dec(str) {
    try {
      var s = atob(str.replace(/-/g, "+").replace(/_/g, "/")), b = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(xor(b)));
    } catch (e) { return null; }
  }

  // --- the draw ---
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function draw(names, apart) {
    var blocked = {};
    apart.forEach(function (p) { blocked[p[0] + "\u0000" + p[1]] = 1; blocked[p[1] + "\u0000" + p[0]] = 1; });
    for (var tries = 0; tries < 5000; tries++) {
      var r = shuffle(names.slice()), ok = true;
      for (var i = 0; i < names.length; i++) if (r[i] === names[i] || blocked[names[i] + "\u0000" + r[i]]) { ok = false; break; }
      if (ok) return names.map(function (n, i) { return [n, r[i]]; });
    }
    return null;
  }
  function norm(s) { return s.trim().replace(/\s+/g, " "); }
  function parseApart(text, names) {
    var lower = {}; names.forEach(function (n) { lower[n.toLowerCase()] = n; });
    return text.split(/\n/).map(function (line) {
      var parts = line.split(/\s*(?:&|\+|,|\/|\band\b)\s*/i).map(norm).filter(Boolean);
      return parts.length === 2 && lower[parts[0].toLowerCase()] && lower[parts[1].toLowerCase()] ? [lower[parts[0].toLowerCase()], lower[parts[1].toLowerCase()]] : null;
    }).filter(Boolean);
  }

  // --- names form ---
  var rowsEl = document.getElementById("ss-names"), out = document.getElementById("ss-out"), err = document.getElementById("ss-err");
  function addRow(v) {
    var li = document.createElement("li");
    li.innerHTML = '<input class="ss-in" aria-label="Name" placeholder="Name" maxlength="40" value="' + esc(v || "") + '"><button type="button" class="ss-x" aria-label="Remove">×</button>';
    rowsEl.appendChild(li);
    return li.querySelector("input");
  }
  var saved = load();
  (saved && saved.names && saved.names.length ? saved.names : ["", "", "", ""]).forEach(addRow);
  if (saved) {
    if (saved.event) document.getElementById("ss-event").value = saved.event;
    if (saved.budget) document.getElementById("ss-budget").value = saved.budget;
    if (saved.apart) document.getElementById("ss-apart").value = saved.apart;
  }
  document.getElementById("ss-add").onclick = function () { addRow("").focus(); };
  rowsEl.addEventListener("click", function (e) { if (e.target.classList.contains("ss-x") && rowsEl.children.length > 3) e.target.parentNode.remove(); });
  rowsEl.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.classList.contains("ss-in")) { e.preventDefault(); var nx = e.target.parentNode.nextElementSibling; (nx ? nx.querySelector("input") : addRow("")).focus(); }
  });

  function showLinks(pairs, meta) {
    out.hidden = false;
    out.innerHTML = '<h2>Your private links</h2><p>Send each person only their own link. It shows who they are buying for and nobody else’s match. Don’t open the links yourself unless you want to know.</p>' +
      '<ul class="ss-links">' + pairs.map(function (p) {
        var url = BASE + "#s=" + enc({ v: 1, g: p[0], r: p[1], b: meta.budget, e: meta.event });
        return '<li><b>' + esc(p[0]) + '</b><button type="button" class="link-btn ss-copy" data-url="' + esc(url) + '" data-name="' + esc(p[0]) + '">Copy link</button></li>';
      }).join("") + "</ul>" +
      '<p class="ss-bar"><button type="button" class="btn" id="ss-copyall">Copy all as one message</button> <span class="ss-msg" id="ss-msg" aria-live="polite"></span></p>' +
      '<p class="note">Lost a link? Open this page again on this device: the draw stays here until you draw again.</p>';
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function copy(text, label) {
    var msg = document.getElementById("ss-msg");
    function done() { if (msg) msg.textContent = label; }
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { window.prompt("Copy this:", text); });
    else window.prompt("Copy this:", text);
  }
  out.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.classList.contains("ss-copy")) { copy(b.getAttribute("data-url"), "Copied " + b.getAttribute("data-name") + "’s link."); b.textContent = "Copied"; }
    if (b.id === "ss-copyall") {
      var lines = Array.prototype.map.call(out.querySelectorAll(".ss-copy"), function (x) { return x.getAttribute("data-name") + ": " + x.getAttribute("data-url"); });
      copy("Secret Santa! Open only your own link to see who you're buying for.\n\n" + lines.join("\n") + "\n\nHelp your Santa: fill in your wish list and share the link here: " + location.origin + "/secret-santa-wish-list.html", "All links copied. Paste them into your group chat or send them one by one.");
    }
  });

  document.getElementById("ss-draw").onclick = function () {
    err.textContent = "";
    var names = Array.prototype.map.call(rowsEl.querySelectorAll("input"), function (i) { return norm(i.value); }).filter(Boolean);
    var seen = {}, dup = names.filter(function (n) { var k = n.toLowerCase(); if (seen[k]) return true; seen[k] = 1; return false; });
    if (names.length < 3) { err.textContent = "Add at least 3 names."; return; }
    if (dup.length) { err.textContent = "Each name needs to be different (add a last initial): " + dup.join(", ") + "."; return; }
    var apartText = document.getElementById("ss-apart").value, apart = parseApart(apartText, names);
    var meta = { event: norm(document.getElementById("ss-event").value).slice(0, 60), budget: document.getElementById("ss-budget").value };
    var pairs = draw(names, apart);
    if (!pairs) { err.textContent = "No draw can keep all those people apart. Remove a pair and try again."; return; }
    save({ names: names, event: meta.event, budget: meta.budget, apart: apartText, pairs: pairs });
    ev("secret_santa_draw", { people: names.length, budget: meta.budget || "none" });
    showLinks(pairs, meta);
    pick(meta.budget);
  };
  if (saved && saved.pairs && !/^#s=/.test(location.hash)) showLinks(saved.pairs, { event: saved.event || "", budget: saved.budget || "" });

  // --- gift picker (trending gifts for adults under the budget) ---
  var GIFTS = null, who = "", max = (saved && saved.budget) || "25";
  var res = document.getElementById("ss-gifts");
  function render() {
    if (!GIFTS) return;
    var m = parseFloat(max) || 25;
    var list = GIFTS.filter(function (g) { return (g.category === "her" || g.category === "him") && (!who || g.category === who) && g.price != null && g.price <= m; })
      .sort(function (a, b) { return ((b.trend && b.trend.score) || 0) - ((a.trend && a.trend.score) || 0); }).slice(0, 8);
    res.innerHTML = list.length ? list.map(function (g) {
      return '<li><a href="gift/' + encodeURIComponent(g.id) + '/">' + esc(g.name) + "</a> <span class=\"ss-p\">about $" + Math.round(g.price) + "</span><br><span class=\"ss-b\">" + esc(g.blurb || "") + "</span></li>";
    }).join("") : "<li>No trending gifts at that price today. Try a higher budget.</li>";
  }
  function pick(b) {
    if (b) max = b;
    Array.prototype.forEach.call(document.querySelectorAll("#ss-pick [data-max]"), function (c) { c.setAttribute("aria-pressed", String(c.getAttribute("data-max") === String(max))); });
    render();
  }
  document.getElementById("ss-pick").addEventListener("click", function (e) {
    var c = e.target.closest(".chip"); if (!c) return;
    if (c.hasAttribute("data-max")) pick(c.getAttribute("data-max"));
    if (c.hasAttribute("data-who")) {
      who = c.getAttribute("data-who");
      Array.prototype.forEach.call(document.querySelectorAll("#ss-pick [data-who]"), function (x) { x.setAttribute("aria-pressed", String(x === c)); });
      render();
    }
  });
  fetch("data/site-gifts.json", { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (d) { GIFTS = d.gifts || []; pick(); }).catch(function () {});

  // --- reveal view for a private link ---
  var m = location.hash.match(/^#s=([A-Za-z0-9_-]+)/), p = m && dec(m[1]);
  if (p && p.g && p.r) {
    document.body.classList.add("ss-reveal-mode");
    var rv = document.getElementById("ss-reveal");
    rv.hidden = false;
    rv.innerHTML = '<p class="kicker">' + esc(p.e || "Secret Santa") + '</p><h2>Hi ' + esc(p.g) + ', you’re a Secret Santa.</h2>' +
      '<p>Tap to see who you’re buying for. Keep it secret!</p><button type="button" class="btn" id="ss-show">Reveal my person</button>' +
      '<p class="ss-who" id="ss-who" hidden>You’re buying for <b>' + esc(p.r) + "</b>" + (p.b ? ". Budget: <b>$" + esc(p.b) + "</b>" : "") + '.<br><span class="ss-b">Not sure what they like? Ask the group to share their <a href="secret-santa-wish-list.html">Secret Santa wish lists</a>.</span></p>';
    document.getElementById("ss-show").onclick = function () {
      this.style.display = "none"; document.getElementById("ss-who").hidden = false;
      ev("secret_santa_reveal", {});
      if (p.b) pick(p.b);
      document.getElementById("ss-picker").scrollIntoView({ behavior: "smooth", block: "start" });
    };
    if (p.b) max = p.b;
  }
})();
