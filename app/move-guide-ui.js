// PerfectForm.Ai movement guide, rendered: for one of the 7 movements, the side-view sample video without and
// with the PerfectForm.Ai overlay (played in sync), the optimal flexion point at the top of a side checklist, how to get into
// position and how to film it. Used next to the exercise picker (member upload, free analysis) and, with tabs
// for all 7, on the PerfectForm.Ai page. No dependencies; styles are the .mg-* rules in app/styles.css (and
// copied into perfectform.html, which doesn't load that stylesheet).
import { GUIDE, GUIDE_ORDER } from "./move-guide.js";

const VIDEO_DIR = "/img/demo/";
const DRIFT = 0.12; // seconds the rig video may drift from the plain one before it's pulled back
let uid = 0;

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "text") n.textContent = v;
    else if (k === "class") n.className = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c);
  return n;
}
// Reduced motion, read live: the query object is shared, and each pair listens for changes while it exists.
let RM = null; try { RM = matchMedia("(prefers-reduced-motion: reduce)"); } catch (e) {}
const reducedMotion = () => !!(RM && RM.matches);
function onReducedMotion(fn) {
  if (!RM) return () => {};
  if (RM.addEventListener) { RM.addEventListener("change", fn); return () => RM.removeEventListener("change", fn); }
  if (RM.addListener) { RM.addListener(fn); return () => RM.removeListener(fn); }
  return () => {};
}
const ICON = {
  pause: '<svg viewBox="0 0 14 14" aria-hidden="true"><rect x="2.5" y="1.5" width="3" height="11" rx=".6" fill="currentColor"/><rect x="8.5" y="1.5" width="3" height="11" rx=".6" fill="currentColor"/></svg>',
  play: '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.6v10.8a.6.6 0 0 0 .9.5l8.6-5.4a.6.6 0 0 0 0-1L3.9 1.1a.6.6 0 0 0-.9.5z" fill="currentColor"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

// Full-depth angle for a movement: the resolved exercise's own angle when given (cfg.full from resolveExercise,
// e.g. 110° for an RDL), else the movement's standard.
function angleOf(key, full) {
  const g = GUIDE[key]; const n = Number(full);
  return isFinite(n) && n > 0 ? Math.round(n) : g.angle;
}
// "Knee 90° or less". full: optional resolved full-depth angle (cfg.full).
export function flexionText(key, full) {
  const g = GUIDE[key]; if (!g) return "";
  return g.joint + " " + angleOf(key, full) + "° " + g.dir;
}

// Two videos of the same 9 s loop, kept in step. They load only when on screen, pause off screen or in a hidden
// tab, and under reduced motion show their posters (and fetch nothing) until the member taps play.
function syncedPair(key, name) {
  const mk = (rig) => {
    const v = el("video", {
      muted: true, playsinline: true, "webkit-playsinline": true, loop: true, preload: "none",
      disablepictureinpicture: true, disableremoteplayback: true, width: 720, height: 900,
      poster: VIDEO_DIR + key + (rig ? "-rig" : "") + ".jpg",
      "aria-label": rig
        ? name + " sample, side view, with PerfectForm.Ai: the measured joint angle on every rep and the line it has to reach."
        : name + " sample, side view, without PerfectForm.Ai: the movement as it looks on camera.",
    });
    v.muted = true; v.playsInline = true; v.loop = true;
    v.dataset.src = VIDEO_DIR + key + (rig ? "-rig" : "") + ".mp4";
    return v;
  };
  const a = mk(false), b = mk(true), vids = [a, b];
  // userPaused: paused by the member, or held by reduced motion until they tap play. userChose: they tapped.
  let loaded = false, inView = false, userPaused = reducedMotion(), userChose = false, starting = false, destroyed = false;

  const btn = el("button", { type: "button", class: "mg-play" });
  const btnLabel = el("span");
  btn.append(el("span", { class: "mg-play-i" }), btnLabel);
  function paint() {
    const playing = !a.paused && !userPaused;
    btn.querySelector(".mg-play-i").innerHTML = playing ? ICON.pause : ICON.play;
    btnLabel.textContent = playing ? "Pause" : "Play";
    btn.setAttribute("aria-label", (playing ? "Pause" : "Play") + " both " + name + " sample videos");
  }

  function load() {
    if (loaded) return; loaded = true;
    vids.forEach((v) => { v.preload = "metadata"; v.src = v.dataset.src; });
  }
  const ready = (v) => v.readyState >= 3 ? Promise.resolve() : new Promise((res) => {
    const done = () => { v.removeEventListener("canplay", done); v.removeEventListener("error", done); res(); };
    v.addEventListener("canplay", done); v.addEventListener("error", done);
  });
  // Start both from the same frame once both can play.
  async function start() {
    if (destroyed || userPaused || !inView || document.hidden || starting || !a.isConnected) return;
    load(); starting = true;
    vids.forEach((v) => { v.preload = "auto"; });
    await Promise.all(vids.map(ready));
    starting = false;
    if (destroyed || userPaused || !inView || document.hidden) return paint();
    if (Math.abs(b.currentTime - a.currentTime) > DRIFT) b.currentTime = a.currentTime;
    await Promise.all(vids.map((v) => v.play().catch(() => {})));
    paint();
  }
  function stop() { vids.forEach((v) => { if (!v.paused) v.pause(); }); paint(); }
  // Pull the rig video back to the plain one (modulo the loop, so the wrap-around doesn't count as drift).
  function resync() {
    const d = a.duration; if (!isFinite(d) || !d || b.readyState < 2) return;
    let off = b.currentTime - a.currentTime;
    off = ((off + d / 2) % d + d) % d - d / 2;
    if (Math.abs(off) > DRIFT) b.currentTime = a.currentTime;
  }
  a.addEventListener("timeupdate", resync);
  a.addEventListener("seeked", resync);
  a.addEventListener("playing", resync);
  // one side stalled (buffering): hold the other so they don't drift apart
  a.addEventListener("waiting", () => { if (!b.paused) b.pause(); });
  a.addEventListener("playing", () => { if (b.paused && !userPaused && inView) b.play().catch(() => {}); });
  a.addEventListener("pause", paint); a.addEventListener("play", paint);

  btn.addEventListener("click", () => {
    userChose = true;
    if (!a.paused && !userPaused) { userPaused = true; stop(); }
    else { userPaused = false; inView = true; start(); }
  });
  // The preference can change while the page is open: hold the videos when it turns on (unless the member
  // already pressed play), and let them play when it turns off (unless the member paused them).
  const offRM = onReducedMotion(() => {
    if (userChose) return;
    userPaused = reducedMotion();
    if (userPaused) stop(); else start();
  });
  // tap a video: same as the button
  vids.forEach((v) => v.addEventListener("click", () => btn.click()));

  const onVis = () => { if (document.hidden) stop(); else start(); };
  document.addEventListener("visibilitychange", onVis);
  let io = null;
  function observe(target) {
    if (!("IntersectionObserver" in window)) { inView = true; load(); start(); return; }
    io = new IntersectionObserver((ents) => {
      const e = ents[ents.length - 1];
      const near = e.isIntersecting && e.boundingClientRect.width > 0;
      inView = near; // nothing is fetched until start(): under reduced motion, not until play is tapped
      if (near) start(); else stop();
    }, { rootMargin: "120px 0px" });
    io.observe(target);
  }
  paint();
  return {
    a, b, btn, observe,
    destroy() {
      destroyed = true; if (io) io.disconnect(); document.removeEventListener("visibilitychange", onVis); offRM();
      vids.forEach((v) => { v.pause(); });
    },
  };
}

// Render the guide card for one movement into container. opts.level: heading level for the movement name (2-4,
// default 3). opts.full: the resolved exercise's full-depth angle (cfg.full), shown instead of the movement's
// standard (an RDL is a hinge checked at 110°). Returns { el, key, setFull(full), destroy() }.
export function renderGuide(container, key, opts = {}) {
  const g = GUIDE[key];
  if (!g) throw new Error("No movement guide for " + key);
  const id = "mg" + (++uid);
  const lv = Math.min(5, Math.max(2, opts.level || 3));
  const pair = syncedPair(key, g.name);
  const sign = g.dir === "or more" ? "≥" : "≤";
  const stdB = el("b"), flexB = el("b");
  function setFull(full) {
    stdB.textContent = flexionText(key, full);
    flexB.textContent = sign + " " + angleOf(key, full) + "°";
  }

  const fig = (v, label, cls) => el("figure", { class: "mg-clip " + cls },
    el("figcaption", { class: "mg-tag", text: label }), el("div", { class: "mg-frame" }, v));
  const compare = el("div", { class: "mg-compare" },
    fig(pair.a, "Without PerfectForm.Ai", "is-plain"), fig(pair.b, "With PerfectForm.Ai", "is-rig"));
  const controls = el("div", { class: "mg-controls" }, pair.btn,
    el("p", { class: "mg-cap", text: "Film your set like this: from the side, with your whole body in view. Right: what PerfectForm.Ai then shows." }));

  const steps = el("ol", { class: "mg-steps" }, g.setup.map((s) => el("li", null, el("span", { text: s }))));
  const setup = el("div", { class: "mg-setup" },
    el("h" + (lv + 1), { id: id + "-setup", class: "mg-h", text: "Get into position" }), steps,
    el("p", { class: "mg-film" }, el("b", { text: "Film it: " }), g.film));

  const checks = g.checklist.slice(1).map((c) => {
    const li = el("li"); const i = el("span", { class: "mg-ck" }); i.innerHTML = ICON.check;
    li.append(i, el("span", { text: c })); return li;
  });
  const aside = el("aside", { class: "mg-aside", "aria-labelledby": id + "-check" },
    el("h" + (lv + 1), { id: id + "-check", class: "mg-h", text: "Form checklist" }),
    el("ul", { class: "mg-list" },
      el("li", { class: "mg-flex" },
        el("span", { class: "mg-flex-k", text: "Optimal flexion point" }),
        el("span", { class: "mg-flex-v" }, el("span", { class: "mg-flex-j", text: g.joint }), flexB),
        el("span", { class: "mg-flex-d", text: g.flexion })),
      checks),
    g.variant ? el("p", { class: "mg-note", text: g.variant }) : null,
    el("p", { class: "mg-eg" }, el("span", { class: "mg-eg-k", text: "Sets you up for: " }), g.examples.join(", ") + ". Same position, same muscles: your " + g.muscles + "."));

  const card = el("article", { class: "mg", "data-move": key, "aria-labelledby": id + "-t" },
    el("header", { class: "mg-head" },
      el("p", { class: "mg-eyebrow", text: "How to film it · sample" }),
      el("h" + lv, { id: id + "-t", class: "mg-title", text: g.name }),
      el("p", { class: "mg-std" }, "Optimal flexion point: ", stdB)),
    el("div", { class: "mg-body" },
      el("div", { class: "mg-media" }, compare, controls), aside, setup));
  setFull(opts.full);
  container.append(card);
  pair.observe(compare);
  return { el: card, key, setFull, destroy() { pair.destroy(); card.remove(); } };
}

// Show the guide for one movement at a time in container, keeping guides already built (so switching back
// doesn't reload the videos). show(key, full) with a falsy or unknown key hides them all; full is the resolved
// exercise's full-depth angle (cfg.full), optional. Returns { show, current, destroy }.
export function guideSwitcher(container, opts = {}) {
  const built = new Map(); let cur = null;
  return {
    show(key, full) {
      if (key && !GUIDE[key]) key = null;
      cur = key || null;
      if (key && !built.has(key)) built.set(key, renderGuide(container, key, Object.assign({}, opts, { full })));
      else if (key) built.get(key).setFull(full);
      built.forEach((gd, k) => { gd.el.hidden = k !== key; });
      return cur;
    },
    current: () => cur,
    destroy() { built.forEach((gd) => gd.destroy()); built.clear(); cur = null; },
  };
}

// All 7 as accessible tabs (showcase page). Arrow keys move between tabs; Home/End jump to the ends.
export function renderGuideTabs(container, opts = {}) {
  const id = "mgt" + (++uid);
  const list = el("div", { class: "mg-tabs", role: "tablist", "aria-label": opts.label || "The 7 movements" });
  const panel = el("div", { class: "mg-panel", role: "tabpanel", id: id + "-panel", tabindex: "0" });
  const sw = guideSwitcher(panel, { level: opts.level || 3 });
  const tabs = GUIDE_ORDER.map((k, i) => {
    const g = GUIDE[k];
    const t = el("button", { type: "button", role: "tab", class: "mg-tab", id: id + "-" + k, "aria-controls": id + "-panel", "aria-selected": "false", tabindex: "-1", "data-move": k },
      el("span", { class: "mg-tab-n", text: String(i + 1).padStart(2, "0") }), el("span", { text: g.name }));
    t.addEventListener("click", () => select(k, false));
    return t;
  });
  list.append(...tabs);
  function select(k, focus) {
    tabs.forEach((t) => { const on = t.dataset.move === k; t.setAttribute("aria-selected", on ? "true" : "false"); t.tabIndex = on ? 0 : -1; });
    const t = tabs.find((x) => x.dataset.move === k);
    panel.setAttribute("aria-labelledby", t.id);
    sw.show(k);
    if (focus) t.focus();
    // keep the selected tab visible in the scrolling row (phones) without scrolling the page
    const l = list, tl = t.offsetLeft, tr = tl + t.offsetWidth;
    if (tl < l.scrollLeft) l.scrollLeft = tl - 8; else if (tr > l.scrollLeft + l.clientWidth) l.scrollLeft = tr - l.clientWidth + 8;
  }
  list.addEventListener("keydown", (e) => {
    const i = tabs.indexOf(document.activeElement); if (i < 0) return;
    let j = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") j = 0; else if (e.key === "End") j = tabs.length - 1;
    if (j == null) return;
    e.preventDefault(); select(tabs[j].dataset.move, true);
  });
  const wrap = el("div", { class: "mg-tabbed" }, list, panel);
  container.append(wrap);
  select(opts.start && GUIDE[opts.start] ? opts.start : GUIDE_ORDER[0], false);
  return { el: wrap, select: (k) => select(k, false), destroy() { sw.destroy(); wrap.remove(); } };
}

// The guide next to an exercise picker: a disclosure "How to film a <Movement> + form checklist" that follows
// the picked movement (show(key, full); hidden when there is none). On a wide screen it is open the first time a
// member sees it; on a phone (600px or less) it starts closed so the main buttons stay in view. Once the member
// opens or closes it by hand, that choice is kept.
const FOLD_KEY = "pf-guide-open";
const narrow = () => { try { return matchMedia("(max-width: 600px)").matches; } catch (e) { return false; } };
export function guideFold(opts = {}) {
  const summary = el("summary");
  const body = el("div", { class: "mg-fold-body" });
  const fold = el("details", { class: "mg-fold", hidden: true }, summary, body);
  let pref = null; try { pref = localStorage.getItem(FOLD_KEY); } catch (e) {}
  fold.open = pref === "1" || (pref == null && !narrow());
  // only the member's own open/close is remembered (not the toggle event from setting .open above)
  let byHand = false;
  summary.addEventListener("click", () => { byHand = true; });
  fold.addEventListener("toggle", () => { if (byHand) { byHand = false; try { localStorage.setItem(FOLD_KEY, fold.open ? "1" : "0"); } catch (e) {} } });
  const sw = guideSwitcher(body, { level: opts.level || 3 });
  return {
    el: fold,
    show(key, full) {
      const k = sw.show(key, full);
      fold.hidden = !k;
      if (k) {
        summary.textContent = "How to film a " + GUIDE[k].name + " + form checklist";
        try { if (localStorage.getItem(FOLD_KEY) == null) localStorage.setItem(FOLD_KEY, "seen"); } catch (e) {}
      }
      return k;
    },
    destroy() { sw.destroy(); fold.remove(); },
  };
}
