/* HotGiftList generative art. No dependencies.
   GP.aurora(canvas, opts)  – slow, living gradient field for hero backdrops
   GP.art(canvas, seed, palette) – deterministic still artwork used wherever a photo is missing */
(function () {
  "use strict";
  var PALETTES = {
    all:  ["#f2b8c6", "#f6d7a7", "#a8e0d6", "#b9c6f5", "#e6c8f2"],
    kids: ["#9fe3d3", "#ffe1a1", "#a9d3ff", "#ffc2b3", "#c9f2b5"],
    her:  ["#f5b9c8", "#f9dcc4", "#e8c7f0", "#ffd6e0", "#f3c6a5"],
    him:  ["#b6c4f7", "#a9dcea", "#d4d8e6", "#c2b8f2", "#9fd0c7"],
    night:["#5b3df5", "#e04a8b", "#1fb5a8", "#3a6cf0", "#a43cf0"]
  };

  // Themes can supply their own palette via CSS custom properties --gen-1 … --gen-5.
  function themed(name) {
    var cs = getComputedStyle(document.documentElement), out = [];
    for (var i = 1; i <= 5; i++) { var v = cs.getPropertyValue("--gen-" + i).trim(); if (v) out.push(v); }
    if (out.length < 3) return null;
    var cat = cs.getPropertyValue("--gen-" + name).trim();
    return cat ? [cat].concat(out) : out;
  }
  function rng(seed) {
    var h = 1779033703 ^ String(seed).length;
    for (var i = 0; i < String(seed).length; i++) { h = Math.imul(h ^ String(seed).charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
      return ((h ^= h >>> 16) >>> 0) / 4294967296;
    };
  }
  function dark() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t) return t === "dark";
    if (getComputedStyle(document.documentElement).colorScheme === "light") return false;
    return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
  }
  function size(c, scale) {
    var r = c.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2) * (scale || 1);
    c.width = Math.max(1, Math.round(r.width * d)); c.height = Math.max(1, Math.round(r.height * d));
    return { w: c.width, h: c.height };
  }
  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Living aurora: soft blobs drifting on Lissajous paths, plus a whisper of grain.
  function aurora(c, opts) {
    opts = opts || {};
    var pal = themed(opts.palette) || PALETTES[opts.palette] || PALETTES.all, rand = rng(opts.seed || "gp");
    if (dark() && !themed(opts.palette)) pal = PALETTES.night;
    var ctx = c.getContext("2d"), S, blobs = [], t0 = performance.now(), visible = true, raf;
    for (var i = 0; i < 6; i++) blobs.push({ c: pal[i % pal.length], ax: .25 + rand() * .35, ay: .2 + rand() * .3, fx: .00004 + rand() * .00006, fy: .00003 + rand() * .00006, p: rand() * 6.28, r: .28 + rand() * .22 });
    function resize() { S = size(c, .5); }
    function frame(now) {
      var t = now - t0, w = S.w, h = S.h, m = Math.max(w, h);
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
      for (var i = 0; i < blobs.length; i++) {
        var b = blobs[i];
        var x = w * (.5 + b.ax * Math.sin(t * b.fx + b.p)), y = h * (.45 + b.ay * Math.cos(t * b.fy + b.p * 1.3));
        var g = ctx.createRadialGradient(x, y, 0, x, y, m * b.r);
        g.addColorStop(0, hexA(b.c, dark() ? .14 : .85)); g.addColorStop(1, hexA(b.c, 0));
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
      if (!reduce && visible) raf = requestAnimationFrame(frame);
    }
    resize(); frame(t0);
    window.addEventListener("resize", function () { resize(); if (reduce) frame(performance.now()); });
    if ("IntersectionObserver" in window && !reduce) new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting; if (visible) { cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); }
    }).observe(c);
  }

  // Deterministic artwork: mesh gradient + flowing contour lines, seeded by product id.
  function art(c, seed, palette) {
    var pal = themed(palette) || PALETTES[palette] || PALETTES.all, r = rng(seed), S = size(c, 1), w = S.w, h = S.h;
    var ctx = c.getContext("2d"), dk = dark();
    var base = getComputedStyle(document.documentElement).getPropertyValue("--gen-base").trim();
    ctx.fillStyle = base || (dk ? "#141418" : "#f4f1ec"); ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < 5; i++) {
      var x = r() * w, y = r() * h, rad = (.35 + r() * .45) * Math.max(w, h), col = pal[Math.floor(r() * pal.length)];
      var g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, hexA(col, dk ? .45 : .95)); g.addColorStop(1, hexA(col, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    // flow lines
    var k1 = 1 + r() * 2.5, k2 = 1 + r() * 2.5, ph = r() * 6.28, lines = 26;
    ctx.lineWidth = Math.max(1, w / 420);
    for (var L = 0; L < lines; L++) {
      ctx.beginPath();
      var base = (L + .5) / lines * h * 1.3 - h * .15;
      for (var s = 0; s <= 60; s++) {
        var px = s / 60 * w, nx = px / w;
        var py = base + Math.sin(nx * k1 * 3.14 + ph + L * .12) * h * .08 + Math.cos(nx * k2 * 3.14 - ph + L * .07) * h * .05;
        s ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.strokeStyle = dk ? "rgba(255,255,255," + (.05 + .07 * Math.sin(L / lines * 3.14)) + ")" : "rgba(20,18,30," + (.04 + .07 * Math.sin(L / lines * 3.14)) + ")";
      ctx.stroke();
    }
    // a soft glass orb as a focal "object"
    var ox = w * (.35 + r() * .3), oy = h * (.4 + r() * .2), orr = Math.min(w, h) * (.18 + r() * .08);
    var og = ctx.createRadialGradient(ox - orr * .35, oy - orr * .4, orr * .05, ox, oy, orr);
    og.addColorStop(0, "rgba(255,255,255,.95)"); og.addColorStop(.35, hexA(pal[Math.floor(r() * pal.length)], .9)); og.addColorStop(1, hexA(pal[Math.floor(r() * pal.length)], .35));
    ctx.shadowColor = "rgba(0,0,0,.18)"; ctx.shadowBlur = orr * .6; ctx.shadowOffsetY = orr * .25;
    ctx.beginPath(); ctx.arc(ox, oy, orr, 0, 6.283); ctx.fillStyle = og; ctx.fill();
    ctx.shadowColor = "transparent";
  }

  // Paint every <canvas data-gen> and <canvas data-aurora> in a container.
  function hydrate(root) {
    root = root || document;
    Array.prototype.forEach.call(root.querySelectorAll("canvas[data-gen]:not([data-done])"), function (c) {
      c.setAttribute("data-done", "1");
      art(c, c.getAttribute("data-gen"), c.getAttribute("data-pal"));
    });
    Array.prototype.forEach.call(root.querySelectorAll("canvas[data-aurora]:not([data-done])"), function (c) {
      c.setAttribute("data-done", "1");
      aurora(c, { palette: c.getAttribute("data-aurora"), seed: c.getAttribute("data-seed") || location.pathname });
    });
  }

  window.GP = { aurora: aurora, art: art, hydrate: hydrate };
})();
