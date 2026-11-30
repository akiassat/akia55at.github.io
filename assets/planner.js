// Christmas gift list planner: rows saved in this browser only (localStorage), printable.
(function () {
  var KEY = "hgl-planner", root = document.getElementById("planner");
  if (!root) return;
  var rows;
  try { rows = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { rows = null; }
  if (!Array.isArray(rows) || !rows.length) rows = [{}, {}, {}, {}, {}, {}];
  if (/[?&]welcome=1\b/.test(location.search)) { var w = document.getElementById("welcome"); if (w) w.hidden = false; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function totals() {
    var b = 0, s = 0, done = 0;
    rows.forEach(function (r) { var v = parseFloat(r.budget) || 0; b += v; if (r.bought) { s += parseFloat(r.spent || r.budget) || 0; done++; } });
    document.getElementById("pl-total").textContent = "Budget $" + Math.round(b) + " · Bought " + done + " of " + rows.filter(function (r) { return r.who; }).length + " · Spent $" + Math.round(s);
  }
  function draw() {
    root.innerHTML = rows.map(function (r, i) {
      return '<tr data-i="' + i + '"><td><input aria-label="Who" data-k="who" value="' + esc(r.who) + '" placeholder="Name"></td>' +
        '<td><input aria-label="Gift idea" data-k="idea" value="' + esc(r.idea) + '" placeholder="Gift idea"></td>' +
        '<td class="num"><input aria-label="Budget" data-k="budget" inputmode="decimal" value="' + esc(r.budget) + '" placeholder="$"></td>' +
        '<td class="chk"><input type="checkbox" aria-label="Bought" data-k="bought"' + (r.bought ? " checked" : "") + "></td>" +
        '<td class="del"><button type="button" aria-label="Remove row" data-del="' + i + '">×</button></td></tr>';
    }).join("");
    totals();
  }
  root.addEventListener("input", function (e) {
    var t = e.target, i = +t.closest("tr").getAttribute("data-i"), k = t.getAttribute("data-k");
    rows[i][k] = t.type === "checkbox" ? t.checked : t.value; save(); totals();
  });
  root.addEventListener("click", function (e) {
    var d = e.target.closest("[data-del]"); if (!d) return;
    rows.splice(+d.getAttribute("data-del"), 1); if (!rows.length) rows.push({}); save(); draw();
  });
  document.getElementById("pl-add").onclick = function () { rows.push({}); save(); draw(); var ins = root.querySelectorAll("tr:last-child input"); if (ins[0]) ins[0].focus(); };
  document.getElementById("pl-print").onclick = function () { if (window.gtag) window.gtag("event", "print_planner"); window.print(); };
  draw();
})();
