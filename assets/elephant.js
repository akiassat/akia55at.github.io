// White elephant game helper: random turn order, open/steal tracker with a steal limit. Saved in this browser only.
(function () {
  var root = document.getElementById("we-tool");
  if (!root) return;
  var KEY = "hgl-elephant";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function ev(n, p) { try { if (window.gtag) window.gtag("event", n, p || {}); } catch (e) {} }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  var S = null;
  try { S = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}

  var setup = document.getElementById("we-setup"), game = document.getElementById("we-game"), rows = document.getElementById("we-names"), err = document.getElementById("we-err");
  function addRow(v) {
    var li = document.createElement("li");
    li.innerHTML = '<input class="ss-in" aria-label="Player name" placeholder="Name" maxlength="40" value="' + esc(v || "") + '"><button type="button" class="ss-x" aria-label="Remove">×</button>';
    rows.appendChild(li); return li.querySelector("input");
  }
  ["", "", "", "", "", ""].forEach(addRow);
  document.getElementById("we-add").onclick = function () { addRow("").focus(); };
  rows.addEventListener("click", function (e) { if (e.target.classList.contains("ss-x") && rows.children.length > 3) e.target.parentNode.remove(); });
  rows.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && e.target.classList.contains("ss-in")) { e.preventDefault(); var nx = e.target.parentNode.nextElementSibling; (nx ? nx.querySelector("input") : addRow("")).focus(); }
  });

  document.getElementById("we-start").onclick = function () {
    err.textContent = "";
    var names = Array.prototype.map.call(rows.querySelectorAll("input"), function (i) { return i.value.trim().replace(/\s+/g, " "); }).filter(Boolean);
    var seen = {}, dup = names.filter(function (n) { var k = n.toLowerCase(); if (seen[k]) return true; seen[k] = 1; return false; });
    if (names.length < 3) { err.textContent = "Add at least 3 players."; return; }
    if (dup.length) { err.textContent = "Each name needs to be different: " + dup.join(", ") + "."; return; }
    S = { order: shuffle(names), next: 1, active: null, gifts: [], maxSteals: parseInt(document.getElementById("we-max").value, 10) || 0,
      finalTurn: document.getElementById("we-final").checked, noBack: null, done: false, finalDone: false, log: [] };
    S.active = S.order[0];
    ev("white_elephant_start", { players: names.length });
    save(); draw();
  };

  function holder(name) { for (var i = 0; i < S.gifts.length; i++) if (S.gifts[i].owner === name) return S.gifts[i]; return null; }
  function locked(g) { return S.maxSteals > 0 && g.steals >= S.maxSteals; }
  function advance() {
    // Turn passes to the next player in the order who has no gift yet.
    while (S.next < S.order.length && holder(S.order[S.next])) S.next++;
    if (S.next < S.order.length) { S.active = S.order[S.next]; S.next++; S.noBack = null; }
    else if (S.finalTurn && !S.finalDone) { S.active = S.order[0]; S.noBack = null; S.finalDone = true; S.final = true; }
    else { S.active = null; S.done = true; }
  }
  function open(name) {
    S.gifts.push({ name: name || "Gift " + (S.gifts.length + 1), owner: S.active, steals: 0 });
    S.log.unshift(S.active + " opened " + (name || "a gift") + ".");
    advance(); save(); draw();
  }
  function steal(i) {
    var g = S.gifts[i], victim = g.owner, mine = holder(S.active);
    if (S.final) {
      // Final turn: the first player swaps their gift for any unlocked gift.
      if (mine) { mine.owner = victim; }
      g.owner = S.active; g.steals++;
      S.log.unshift(S.active + " swapped for " + g.name + " (from " + victim + ").");
      S.active = null; S.done = true; S.final = false; save(); draw(); return;
    }
    g.owner = S.active; g.steals++;
    S.log.unshift(S.active + " stole " + g.name + " from " + victim + (locked(g) ? ". It's now locked." : "."));
    S.active = victim; S.noBack = i;
    save(); draw();
  }

  function draw() {
    if (!S) { setup.hidden = false; game.hidden = true; return; }
    setup.hidden = true; game.hidden = false;
    var html = '<div class="we-order"><b>Turn order</b><ol>' + S.order.map(function (n) {
      var g = holder(n);
      return "<li" + (n === S.active ? ' class="on"' : "") + ">" + esc(n) + (g ? ' <span class="ss-p">· ' + esc(g.name) + "</span>" : "") + "</li>";
    }).join("") + "</ol></div>";
    if (S.done) {
      html += '<div class="we-now"><p class="kicker">Game over</p><h2>Everyone has a gift.</h2><p>Final results are below. Have fun unwrapping!</p></div>';
    } else {
      var stealable = S.gifts.map(function (g, i) { return [g, i]; }).filter(function (x) { return x[0].owner !== S.active && !locked(x[0]) && x[1] !== S.noBack; });
      html += '<div class="we-now"><p class="kicker">' + (S.final ? "Final turn" : "Now playing") + "</p><h2>" + esc(S.active) + (S.final ? " can swap or keep" : "’s turn") + "</h2>" +
        (S.final ? '<p>The first player gets one last chance to swap their gift for any unlocked gift.</p><p class="ss-bar"><button type="button" class="btn" id="we-keep">Keep my gift</button></p>' :
          '<p class="ss-bar"><input id="we-giftname" class="ss-in" maxlength="50" placeholder="What did they open? (optional)"><button type="button" class="btn" id="we-open">Open a new gift</button></p>') +
        (stealable.length ? '<p class="ss-label">' + (S.final ? "Swap for:" : "Or steal:") + '</p><div class="chips">' + stealable.map(function (x) {
          return '<button type="button" class="chip" data-steal="' + x[1] + '">' + esc(x[0].name) + ' <span class="ss-p">(' + esc(x[0].owner) + (S.maxSteals ? ", " + x[0].steals + "/" + S.maxSteals : "") + ")</span></button>";
        }).join("") + "</div>" : "") +
        (S.noBack != null && S.gifts[S.noBack] ? '<p class="note">No stealing ' + esc(S.gifts[S.noBack].name) + " straight back.</p>" : "") + "</div>";
    }
    html += '<div class="we-gifts"><b>Gifts</b>' + (S.gifts.length ? "<ul>" + S.gifts.map(function (g) {
      return "<li>" + esc(g.name) + ' <span class="ss-p">· ' + esc(g.owner) + (g.steals ? " · stolen " + g.steals + "x" : "") + (locked(g) ? " · locked" : "") + "</span></li>";
    }).join("") + "</ul>" : "<p>No gifts opened yet.</p>") + "</div>" +
      (S.log.length ? '<details class="ss-more"><summary>Game log</summary><ul>' + S.log.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul></details>" : "") +
      '<p class="ss-bar"><button type="button" class="link-btn ss-add" id="we-reset">New game</button></p>';
    game.innerHTML = html;
  }
  game.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.id === "we-open") open(document.getElementById("we-giftname").value.trim().slice(0, 50));
    else if (b.id === "we-keep") { S.log.unshift(S.active + " kept their gift."); S.active = null; S.done = true; S.final = false; save(); draw(); }
    else if (b.hasAttribute("data-steal")) steal(+b.getAttribute("data-steal"));
    else if (b.id === "we-reset") { S = null; try { localStorage.removeItem(KEY); } catch (er) {} draw(); }
  });
  game.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.id === "we-giftname") { e.preventDefault(); document.getElementById("we-open").click(); } });
  draw();
})();
