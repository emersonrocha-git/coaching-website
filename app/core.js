// Shared code for the client and coach pages: Supabase connection, sign-in with an
// emailed code, small DOM helpers and the progress chart.
(function () {
  "use strict";

  var LOGO = '<svg viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><path d="M10 27C10 19 13.5 14.5 19 14.5C22.8 14.5 25 17.2 26.4 21.5M54 27C54 19 50.5 14.5 45 14.5C41.2 14.5 39 17.2 37.6 21.5" fill="none" stroke="currentColor" stroke-width="7.6"/><path d="M22.74 19.98L29.21 18.71L33.08 49.79L30.92 50.21ZM34.79 18.71L41.26 19.98L33.08 50.21L30.92 49.79Z"/><path d="M6.2 26.6H13.8L11.8 58.2A1.8 1.8 0 0 1 8.2 58.2ZM50.2 26.6H57.8L55.8 58.2A1.8 1.8 0 0 1 52.2 58.2Z"/><circle cx="32" cy="8.6" r="5.4"/></svg>';

  // ---------- DOM helpers
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "text") el.textContent = v;
      else if (k === "html") el.innerHTML = v; // only ever used with our own constant markup
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else el.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      (Array.isArray(c) ? c : [c]).forEach(function (x) { if (x != null && x !== false) el.appendChild(typeof x === "string" || typeof x === "number" ? document.createTextNode(String(x)) : x); });
    }
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  var toastTimer;
  function toast(msg) {
    var t = document.querySelector(".toast") || document.body.appendChild(h("div", { class: "toast", role: "status" }));
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  // Persistent status chip for background work (uploads, tracking) that outlives page re-renders.
  function status(msg, frac) {
    var el = document.querySelector(".status-chip");
    if (!msg) { if (el) el.hidden = true; return; }
    if (!el) el = document.body.appendChild(h("div", { class: "status-chip", role: "status" }, h("span"), h("div", { class: "progress" }, h("i"))));
    el.hidden = false; el.firstChild.textContent = msg;
    el.lastChild.hidden = frac == null; if (frac != null) el.lastChild.firstChild.style.width = Math.round(frac * 100) + "%";
  }

  function loading(root, label) {
    clear(root).appendChild(h("div", { class: "loader", role: "status", "aria-label": label || "Loading" }, h("div", { class: "loader-mark" })));
  }

  function fmtDate(d) {
    if (!d) return "";
    var dt = new Date(d.length === 10 ? d + "T12:00:00" : d);
    return dt.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: dt.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
  }
  function today() { var d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
  function num(v) { if (v === "" || v == null) return null; var n = Number(v); return isFinite(n) ? n : null; }
  function fmtNum(n) { return n == null ? "–" : (Math.round(n * 10) / 10).toLocaleString(); }

  // ---------- Supabase
  var client = null;
  async function connect() {
    if (client) return client;
    var cfg = window.MSP_CONFIG;
    if (!cfg) {
      var r = await fetch("/api/config", { cache: "no-store" });
      cfg = await r.json().catch(function () { return {}; });
      if (!r.ok || !cfg.url) throw new Error(cfg.error || "The client workflow isn't connected yet.");
    }
    client = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    return client;
  }
  function check(res) { if (res.error) throw new Error(res.error.message); return res.data; }

  // ---------- topbar + sign-in screen
  function topbar(label, onSignOut, email) {
    return h("header", { class: "topbar" }, h("div", { class: "wrap" },
      h("a", { class: "brand", href: (window.MSP_BASE ? window.MSP_BASE + "/" : "/"), "aria-label": "Emerson Rocha Performance home" },
        h("span", { html: LOGO }), h("span", null, h("b", { text: "Emerson Rocha" }), h("small", { text: label }))),
      email ? h("div", { class: "who" }, installButton(), h("span", { text: email }), h("button", { class: "btn ghost small", type: "button", onclick: onSignOut }, "Sign out")) : null));
  }

  function signInScreen(root, opts) {
    var step = "email", email = "";
    var err = h("p", { class: "error", hidden: true, role: "alert" });
    var input = h("input", { id: "signin-email", type: "email", autocomplete: "email", required: true, placeholder: "you@example.com" });
    var code = h("input", { id: "signin-code", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "10", placeholder: "6-digit code" });
    var codeField = h("label", { class: "f", hidden: true }, "Code from your email", code);
    var note = h("p", { class: "muted", text: opts.intro });
    var btn = h("button", { class: "btn", type: "submit" }, "Email me a sign-in code");
    var back = h("button", { class: "btn ghost", type: "button", hidden: true, onclick: function () { step = "email"; codeField.hidden = true; input.disabled = false; back.hidden = true; btn.textContent = "Email me a sign-in code"; note.textContent = opts.intro; } }, "Use a different email");
    function fail(m) { err.textContent = m; err.hidden = false; btn.disabled = false; }
    var form = h("form", { class: "card", novalidate: true, onsubmit: async function (e) {
      e.preventDefault(); err.hidden = true; btn.disabled = true;
      try {
        var sb = await connect();
        if (step === "email") {
          email = input.value.trim().toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter the email you signed up with.");
          check(await sb.auth.signInWithOtp({ email: email, options: { shouldCreateUser: true } }));
          step = "code"; codeField.hidden = false; input.disabled = true; back.hidden = false;
          note.textContent = "We sent a code to " + email + ". It expires in an hour.";
          btn.textContent = "Sign in"; btn.disabled = false; code.focus();
        } else {
          var token = code.value.replace(/\s/g, "");
          if (!/^\d{6,10}$/.test(token)) return fail("Enter the code from the email.");
          check(await sb.auth.verifyOtp({ email: email, token: token, type: "email" }));
          opts.onSignedIn();
        }
      } catch (ex) { fail(ex.message || "Something went wrong. Try again."); }
    } },
      h("p", { class: "eyebrow", text: opts.eyebrow }), h("h1", { text: opts.title }), note,
      h("label", { class: "f" }, "Email", input), codeField, err, h("div", { class: "actions" }, btn, back));
    clear(root).appendChild(h("div", { class: "wrap signin" }, form));
    input.focus();
  }

  // Three even steps of a round size (1, 2 or 5 times a power of ten) that cover lo..hi, never below zero.
  function roundAxis(lo, hi) {
    if (hi - lo < 1e-9) { var by = Math.max(1, Math.abs(hi) * 0.05); lo -= by; hi += by; }
    lo = Math.max(0, lo);
    var mag = Math.pow(10, Math.floor(Math.log(Math.max(hi - lo, 1e-9) / 3) / Math.LN10)), sizes = [1, 2, 5, 10, 20];
    for (var i = 0; i < sizes.length; i++) { var st = sizes[i] * mag, a = Math.floor(lo / st + 1e-9) * st; if (a + 3 * st >= hi - 1e-9) return [a, a + 3 * st]; }
    return [lo, hi];
  }

  // ---------- progress chart: one series (the best weight per session, a bodyweight, a day's steps)
  // opts: unit, label (read out), empty (what to say with fewer than two points), round (round numbers on the
  // axis, for values that aren't weights), fmt(value) (how a value reads in the label and the tooltip).
  // A point may carry label: what the tooltip calls it in place of its date ("Week to Dec 7").
  function lineChart(points, opts) {
    opts = opts || {};
    var say = opts.fmt || function (v) { return fmtNum(v) + (opts.unit ? " " + opts.unit : ""); };
    var W = Math.max(320, Math.min(640, (window.innerWidth || 640) - 80)), H = W < 480 ? 200 : 220, L = 44, R = 16, T = 16, B = 30;
    var wrap = h("div", { class: "chart" });
    if (points.length < 2) { wrap.appendChild(h("p", { class: "muted", text: opts.empty || "Log this exercise in two sessions to see a trend." })); return wrap; }
    var xs = points.map(function (p) { return new Date(p.date + "T12:00:00").getTime(); });
    var ys = points.map(function (p) { return p.value; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys);
    if (opts.round) { var ax = roundAxis(lo, hi); lo = ax[0]; hi = ax[1]; }
    else { var pad = Math.max(5, (hi - lo) * 0.15); lo = Math.max(0, Math.floor((lo - pad) / 5) * 5); hi = Math.ceil((hi + pad) / 5) * 5; }
    var sx = function (v) { return L + (x1 === x0 ? (W - L - R) / 2 : (v - x0) / (x1 - x0) * (W - L - R)); };
    var sy = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
    var NS = "http://www.w3.org/2000/svg";
    function s(tag, a) { var e = document.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { e.setAttribute(k, a[k]); }); return e; }
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": opts.label || "Progress chart" });
    for (var i = 0; i <= 3; i++) {
      var v = lo + (hi - lo) * i / 3, y = sy(v);
      svg.appendChild(s("line", { x1: L, x2: W - R, y1: y, y2: y, stroke: "var(--line)", "stroke-width": 1 }));
      var t = s("text", { x: L - 8, y: y + 4, "text-anchor": "end", fill: "var(--muted)", "font-size": 11, "font-family": "var(--f-mono)" }); t.textContent = !opts.round ? Math.round(v) : hi >= 10000 ? (v ? fmtNum(v / 1000) + "k" : "0") : fmtNum(v); svg.appendChild(t);
    }
    [0, points.length - 1].forEach(function (k, j) {
      var t = s("text", { x: sx(xs[k]), y: H - 8, "text-anchor": j ? "end" : "start", fill: "var(--muted)", "font-size": 11, "font-family": "var(--f-mono)" });
      t.textContent = new Date(xs[k]).toLocaleDateString(undefined, { month: "short", day: "numeric" }); svg.appendChild(t);
    });
    var d = points.map(function (p, k) { return (k ? "L" : "M") + sx(xs[k]).toFixed(1) + " " + sy(p.value).toFixed(1); }).join("");
    svg.appendChild(s("path", { d: d, fill: "none", stroke: "var(--ink)", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
    var last = points.length - 1;
    svg.appendChild(s("circle", { cx: sx(xs[last]), cy: sy(ys[last]), r: 5, fill: "var(--ink)", stroke: "var(--surface)", "stroke-width": 2 }));
    // the outline in the card's colour keeps the number readable where a busy line runs behind it
    var lab = s("text", { x: sx(xs[last]) - 8, y: sy(ys[last]) - 10, "text-anchor": "end", fill: "var(--ink)", "font-size": 12, "font-weight": 600, "font-family": "var(--f-mono)", stroke: "var(--surface)", "stroke-width": 4, "stroke-linejoin": "round", "paint-order": "stroke" });
    lab.textContent = say(ys[last]); svg.appendChild(lab);
    var cross = s("line", { y1: T, y2: H - B, stroke: "var(--muted)", "stroke-width": 1, "stroke-dasharray": "3 3", visibility: "hidden" });
    var dot = s("circle", { r: 4.5, fill: "var(--ink)", stroke: "var(--surface)", "stroke-width": 2, visibility: "hidden" });
    svg.appendChild(cross); svg.appendChild(dot);
    var tip = h("div", { class: "tip", hidden: true });
    var hit = s("rect", { x: L, y: T, width: W - L - R, height: H - T - B, fill: "transparent" });
    function move(ev) {
      var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W, best = 0;
      for (var k = 1; k < xs.length; k++) if (Math.abs(sx(xs[k]) - px) < Math.abs(sx(xs[best]) - px)) best = k;
      var cx = sx(xs[best]), cy = sy(ys[best]);
      cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("visibility", "visible");
      dot.setAttribute("cx", cx); dot.setAttribute("cy", cy); dot.setAttribute("visibility", "visible");
      tip.hidden = false; tip.textContent = (points[best].label || fmtDate(points[best].date)) + " · " + say(ys[best]);
      tip.style.left = (cx / W * 100) + "%"; tip.style.top = (cy / H * r.height) + "px";
    }
    function out() { cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); tip.hidden = true; }
    hit.addEventListener("pointermove", move); hit.addEventListener("pointerleave", out);
    svg.appendChild(hit);
    wrap.appendChild(svg); wrap.appendChild(tip);
    return wrap;
  }

  // Best set per session for one exercise: heaviest weight (ties broken by reps).
  function progressPoints(workouts, exercise) {
    var pts = [];
    workouts.slice().sort(function (a, b) { return a.performed_on < b.performed_on ? -1 : 1; }).forEach(function (w) {
      var best = null;
      (w.workout_sets || []).forEach(function (st) {
        if (st.exercise.toLowerCase() !== exercise.toLowerCase() || st.weight == null) return;
        if (!best || st.weight > best.weight || (st.weight === best.weight && (st.reps || 0) > (best.reps || 0))) best = st;
      });
      if (best) pts.push({ date: w.performed_on, value: Number(best.weight), unit: best.unit });
    });
    return pts;
  }

  // ---------- installable app (service worker + "Install app" button)
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "127.0.0.1" || location.hostname === "localhost")) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("/sw.js").catch(function () {}); });
  }
  var installEvt = null;
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); installEvt = e; document.querySelectorAll(".install-btn").forEach(function (b) { b.hidden = false; }); });
  window.addEventListener("appinstalled", function () { installEvt = null; document.querySelectorAll(".install-btn").forEach(function (b) { b.hidden = true; }); });
  function isStandalone() { try { return matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; } catch (e) { return false; } }
  function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  function iosHelp() {
    var close = function () { sheet.remove(); };
    var sheet = h("div", { class: "install-sheet", role: "dialog", "aria-label": "Install the app", onclick: function (e) { if (e.target === sheet) close(); } },
      h("div", { class: "card" },
        h("img", { src: "/icons/icon-192.png", alt: "", width: 56, height: 56 }),
        h("h2", { text: "Add to your Home Screen" }),
        h("ol", null,
          h("li", null, "Tap the ", h("b", { text: "Share" }), " button (the square with an arrow) in Safari."),
          h("li", null, "Scroll down and tap ", h("b", { text: "Add to Home Screen" }), "."),
          h("li", null, "Tap ", h("b", { text: "Add" }), ". The app opens from your Home Screen like any other.")),
        h("button", { class: "btn", type: "button", onclick: close }, "Got it")));
    document.body.appendChild(sheet);
  }
  function installButton(cls) {
    if (isStandalone()) return null;
    var b = h("button", { class: "btn ghost small install-btn" + (cls ? " " + cls : ""), type: "button", onclick: async function () {
      if (installEvt) { installEvt.prompt(); try { await installEvt.userChoice; } catch (e) {} installEvt = null; b.hidden = true; }
      else if (isIOS()) iosHelp();
      else toast("Open this site in Chrome or Safari on your phone, then use \"Add to Home Screen\".");
    } }, "Install app");
    b.hidden = !(installEvt || isIOS());
    return b;
  }

  window.MSP = { base: window.MSP_BASE || "", loading: loading, h: h, clear: clear, toast: toast, status: status, fmtDate: fmtDate, today: today, num: num, fmtNum: fmtNum,
    connect: connect, check: check, topbar: topbar, signInScreen: signInScreen, lineChart: lineChart, progressPoints: progressPoints, LOGO: LOGO, installButton: installButton };
})();
