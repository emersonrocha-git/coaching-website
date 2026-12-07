// FormTrackCheck.ai movement guide, rendered: for one sample (one of the 7 major movements, or one of the exercises
// built on them), the side-view sample video without and with the FormTrackCheck.ai overlay (played in sync, at the
// speed the member picks), the optimal flexion point at the top of a side checklist, how to get into position and
// how to film it. Used in step 1 of a member's upload, with a picker for every sample, and folded under the
// movement picker of the free analysis (the homepage shows one sample video and nothing else). Also the two pieces
// every sample shares: the grouped picker (samplePicker), the speed slider (speedControl) and the three buttons that
// start a sample on the lowering, the hold or the lift of a rep (phaseControl). No dependencies;
// styles are the .mg-* and .sp-* rules in app/styles.css.
import { SAMPLE_GROUPS, sampleOf } from "./move-guide.js";

const VIDEO_DIR = "/img/demo/";
const DRIFT = 0.12; // seconds the rig video may drift from the plain one before it's pulled back
const REP = 3; // seconds one rep of a sample takes at 1× (DEMO_REP in app/move-demo.js)
export const SPEED = { min: 0.5, max: 3, step: 0.05 };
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

// Full-depth angle for a sample: the resolved exercise's own angle when given (cfg.full from resolveExercise),
// else the sample's standard (its movement's, or its own: a Romanian deadlift is a hinge checked at 110°).
function angleOf(key, full) {
  const g = sampleOf(key); const n = Number(full);
  return isFinite(n) && n > 0 ? Math.round(n) : g.angle;
}
// "Knee 90° or less". full: optional resolved full-depth angle (cfg.full).
export function flexionText(key, full) {
  const g = sampleOf(key); if (!g) return "";
  return g.joint + " " + angleOf(key, full) + "° " + g.dir;
}

/* ---------- speed: one slider for every sample ---------- */
export const clampSpeed = (v) => { v = Number(v); return isFinite(v) && v > 0 ? Math.min(SPEED.max, Math.max(SPEED.min, Math.round(v * 100) / 100)) : 1; };
// "1.25× · 2.4 s a rep": the speed, and how long one rep of the sample then takes (to match it to your own tempo)
export const speedText = (v) => String(Math.round(v * 100) / 100) + "× · " + (REP / v).toFixed(1) + " s a rep";
// A labelled slider from 0.5× to 3×. opts: value, label, onInput(speed). Returns { el, set(speed), value() }.
// Its name and reading are kept together (.sp-speed-top), on one line above a full-width slider.
export function speedControl(opts = {}) {
  const id = "sps" + (++uid);
  const input = el("input", { type: "range", id, min: SPEED.min, max: SPEED.max, step: SPEED.step });
  const out = el("output", { class: "sp-speed-v", for: id });
  const set = (v) => { v = clampSpeed(v); input.value = String(v); out.textContent = speedText(v); input.setAttribute("aria-valuetext", String(v) + " times, " + (REP / v).toFixed(1) + " seconds a rep"); return v; };
  input.addEventListener("input", () => { const v = set(input.value); if (opts.onInput) opts.onInput(v); });
  set(opts.value || 1);
  return { el: el("div", { class: "sp-speed" }, el("div", { class: "sp-speed-top" }, el("label", { class: "sp-speed-k", for: id, text: opts.label || "Speed" }), out), input), set, value: () => clampSpeed(input.value) };
}
/* ---------- phase: start the sample on the lowering, the hold or the lift ---------- */
// The three parts of a rep, with the moment each begins in a sample's rep at 1x (DEMO_PHASES in app/move-demo.js).
export const PHASES = [
  { key: "ecc", name: "Eccentric", hint: "lowering", at: 0 },
  { key: "iso", name: "Isometric", hint: "hold", at: 1.2 },
  { key: "con", name: "Concentric", hint: "lifting", at: 1.5 },
];
export const phaseOf = (k) => PHASES.find((p) => p.key === k) || null;
// Three buttons in a row: a tap starts the sample from that part of a rep, and the one last picked stays marked.
// opts: value (a phase key, or none), label, onPick(key). Returns { el, set(key or null), value() }.
export function phaseControl(opts = {}) {
  const id = "spp" + (++uid); let cur = null;
  const btns = PHASES.map((p) => {
    const b = el("button", { type: "button", "data-phase": p.key, "aria-pressed": "false" }, el("b", { text: p.name }), el("span", { text: p.hint }));
    b.addEventListener("click", () => { set(p.key); if (opts.onPick) opts.onPick(p.key); });
    return b;
  });
  function set(k) { cur = phaseOf(k) ? k : null; btns.forEach((b) => b.setAttribute("aria-pressed", b.dataset.phase === cur ? "true" : "false")); }
  set(opts.value);
  return { el: el("div", { class: "sp-phase", role: "group", "aria-labelledby": id }, el("span", { class: "sp-speed-k", id, text: opts.label || "Start at" }), el("div", { class: "sp-phase-row" }, btns)), set, value: () => cur };
}

// The sample videos on a page share one speed: set on one card, it carries to the next sample that's opened.
let RATE = 1; const rateSubs = new Set();
function setRate(v) { RATE = clampSpeed(v); rateSubs.forEach((f) => f(RATE)); }

/* ---------- the picker: the 7 major movements, then more exercises by Push, Pull, Curl, Hinge and Squat ---------- */
// The 7 are always in view under "The 7 major movements (recommended to master these first)". The other exercises
// sit under 4 groups, one open at a time. Every sample is a radio button with data-move = its key.
// opts: value (start key), onPick(key) (a tap, also on the one already picked), tab (the guide's numbered tab look),
// majorClass (extra class on the row of the 7), label, disabled. Returns { el, select(key), value() }.
export function samplePicker(opts = {}) {
  const id = "sp" + (++uid), tab = !!opts.tab, off = !!opts.disabled;
  const btns = new Map(); let cur = null, open = null;
  const mk = (k, n) => {
    const b = el("button", { type: "button", role: "radio", class: tab ? "mg-tab" : null, "data-move": k, "aria-checked": "false", tabindex: "-1", disabled: off },
      tab && n ? el("span", { class: "mg-tab-n", text: String(n).padStart(2, "0") }) : null, el("span", { text: sampleOf(k).name }));
    b.addEventListener("click", () => { select(k); if (opts.onPick) opts.onPick(k); });
    btns.set(k, b); return b;
  };
  const mkRow = (keys, attrs, cls, numbered) => {
    const r = el("div", Object.assign({ class: "sp-chips" + (tab ? " mg-tabs" : "") + (cls ? " " + cls : ""), role: "radiogroup" }, attrs), keys.map((k, i) => mk(k, numbered ? i + 1 : 0)));
    // arrow keys move through the row and pick, as with radio buttons; Home and End jump to its ends
    r.addEventListener("keydown", (e) => {
      const list = [...r.querySelectorAll("button")], i = list.indexOf(document.activeElement); if (i < 0) return;
      let j = null;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % list.length;
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + list.length) % list.length;
      else if (e.key === "Home") j = 0; else if (e.key === "End") j = list.length - 1;
      if (j == null) return;
      e.preventDefault(); list[j].focus(); list[j].click();
    });
    return r;
  };
  const major = SAMPLE_GROUPS[0], rest = SAMPLE_GROUPS.slice(1);
  const majorH = el("p", { class: "sp-h", id: id + "-m" }, el("b", { text: major.name }), " ", el("span", { class: "sp-note", text: "(" + major.note + ")" }));
  const majorRow = mkRow(major.keys, { "aria-labelledby": id + "-m" }, opts.majorClass, true);
  const cats = rest.map((g) => {
    const row = mkRow(g.keys, { id: id + "-" + g.id, "aria-label": g.name + " exercises", hidden: true });
    const btn = el("button", { type: "button", class: "sp-cat", "data-cat": g.id, "aria-expanded": "false", "aria-controls": id + "-" + g.id, disabled: off }, g.name);
    btn.addEventListener("click", () => setOpen(open === g.id ? null : g.id));
    return { id: g.id, keys: g.keys, row, btn };
  });
  const rows = [majorRow, ...cats.map((c) => c.row)];
  function setOpen(c) {
    open = c;
    cats.forEach((x) => { const on = x.id === c; x.row.hidden = !on; x.btn.setAttribute("aria-expanded", on ? "true" : "false"); });
  }
  function select(k) {
    if (!btns.has(k)) return;
    cur = k;
    btns.forEach((b, key) => b.setAttribute("aria-checked", key === k ? "true" : "false"));
    // one tab stop per row: the picked one, or the row's first
    rows.forEach((r) => { const list = [...r.querySelectorAll("button")], on = list.find((b) => b.getAttribute("aria-checked") === "true") || list[0]; list.forEach((b) => { b.tabIndex = b === on ? 0 : -1; }); });
    const c = cats.find((x) => x.keys.includes(k));
    cats.forEach((x) => x.btn.classList.toggle("on", x === c)); // the group that holds the picked exercise
    if (c && open !== c.id) setOpen(c.id);
    // keep it in view in a scrolling row (phones) without scrolling the page
    const b = btns.get(k), r = b.parentNode, br = b.getBoundingClientRect(), rr = r.getBoundingClientRect();
    if (rr.width > 0) { if (br.left < rr.left) r.scrollLeft -= rr.left - br.left + 8; else if (br.right > rr.right) r.scrollLeft += br.right - rr.right + 8; }
  }
  const root = el("div", { class: "sp" + (tab ? " sp-tabs" : ""), role: "group", "aria-label": opts.label || "Pick the sample" },
    el("div", { class: "sp-major" }, majorH, majorRow),
    el("div", { class: "sp-more" },
      el("div", { class: "sp-cats", role: "group", "aria-labelledby": id + "-x" }, el("p", { class: "sp-h", id: id + "-x" }, el("b", { text: "More exercises" })), cats.map((c) => c.btn)),
      cats.map((c) => c.row)));
  if (opts.open && cats.some((c) => c.id === opts.open)) setOpen(opts.open);
  select(sampleOf(opts.value) ? opts.value : major.keys[0]);
  return { el: root, select, value: () => cur };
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
        ? name + " sample, side view, with FormTrackCheck.ai: the measured joint angle on every rep and the line it has to reach."
        : name + " sample, side view, without FormTrackCheck.ai: the movement as it looks on camera.",
    });
    v.muted = true; v.playsInline = true; v.loop = true;
    v.dataset.src = VIDEO_DIR + key + (rig ? "-rig" : "") + ".mp4";
    return v;
  };
  const a = mk(false), b = mk(true), vids = [a, b];
  // userPaused: paused by the member, or held by reduced motion until they tap play. userChose: they tapped.
  let loaded = false, inView = false, userPaused = reducedMotion(), userChose = false, starting = false, destroyed = false, rate = 1;

  const btn = el("button", { type: "button", class: "mg-play" });
  const btnLabel = el("span");
  btn.append(el("span", { class: "mg-play-i" }), btnLabel);
  function paint() {
    const playing = !a.paused && !userPaused;
    btn.querySelector(".mg-play-i").innerHTML = playing ? ICON.pause : ICON.play;
    btnLabel.textContent = playing ? "Pause" : "Play";
    btn.setAttribute("aria-label", (playing ? "Pause" : "Play") + " both " + name + " sample videos");
  }
  // both videos at the picked speed (a video goes back to its default speed when it loads, so that is set too)
  function setSpeed(v) { rate = v; vids.forEach((x) => { try { x.defaultPlaybackRate = v; x.playbackRate = v; } catch (e) {} }); }

  function load() {
    if (loaded) return; loaded = true;
    vids.forEach((v) => { v.preload = "metadata"; v.src = v.dataset.src; });
    setSpeed(rate);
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
    vids.forEach((v) => { if (v.playbackRate !== rate) { try { v.playbackRate = rate; } catch (e) {} } });
    await Promise.all(vids.map((v) => v.play().catch(() => {})));
    paint();
  }
  function stop() { vids.forEach((v) => { if (!v.paused) v.pause(); }); paint(); }
  // The member picked where the sample starts: both videos go to that moment of the loop, then play from it.
  let seekTo = null;
  async function startAt(t) {
    userChose = true; userPaused = false; inView = true; seekTo = t;
    load();
    await Promise.all(vids.map((v) => v.readyState >= 1 ? null : new Promise((res) => {
      const done = () => { v.removeEventListener("loadedmetadata", done); v.removeEventListener("error", done); res(); };
      v.addEventListener("loadedmetadata", done); v.addEventListener("error", done);
    })));
    if (destroyed || seekTo !== t) return; // picked again since: the later pick wins
    seekTo = null;
    vids.forEach((v) => { try { v.currentTime = t; } catch (e) {} });
    start();
  }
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
  let io = null, pre = null;
  function observe(target) {
    if (!("IntersectionObserver" in window)) { inView = true; load(); start(); return; }
    io = new IntersectionObserver((ents) => {
      const e = ents[ents.length - 1];
      const near = e.isIntersecting && e.boundingClientRect.width > 0;
      inView = near; // nothing is fetched until start(): under reduced motion, not until play is tapped
      if (near) start(); else stop();
    }, { rootMargin: "120px 0px" });
    io.observe(target);
    // fetch the videos well before they scroll into view, so they start moving the moment they're seen
    // (no still poster while they load). Not under reduced motion: nothing loads until play is tapped.
    if (!reducedMotion()) {
      pre = new IntersectionObserver((ents) => {
        if (!ents[ents.length - 1].isIntersecting) return;
        load(); vids.forEach((v) => { v.preload = "auto"; }); pre.disconnect(); pre = null;
      }, { rootMargin: "1200px 0px" });
      pre.observe(target);
    }
  }
  paint();
  return {
    a, b, btn, observe, setSpeed, startAt,
    destroy() {
      destroyed = true; if (io) io.disconnect(); if (pre) pre.disconnect(); document.removeEventListener("visibilitychange", onVis); offRM();
      vids.forEach((v) => { v.pause(); });
    },
  };
}

// Render the guide card for one sample into container. opts.level: heading level for its name (2-4, default 3).
// opts.full: the resolved exercise's full-depth angle (cfg.full), shown instead of the sample's standard.
// Returns { el, key, setFull(full), destroy() }.
export function renderGuide(container, key, opts = {}) {
  const g = sampleOf(key);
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
    fig(pair.a, "Without FormTrackCheck.ai", "is-plain"), fig(pair.b, "With FormTrackCheck.ai", "is-rig"));
  // speed: both videos together, so the sample can be set to the tempo of your own reps
  const speed = speedControl({ value: RATE, onInput: setRate });
  const onRate = (v) => { speed.set(v); pair.setSpeed(v); };
  rateSubs.add(onRate); pair.setSpeed(RATE);
  // start: both videos from the lowering, the hold or the lift of the first rep
  const from = phaseControl({ onPick: (k) => pair.startAt(phaseOf(k).at) });
  const controls = el("div", { class: "mg-controls" }, pair.btn, speed.el, from.el);
  const cap = el("p", { class: "mg-cap", text: "Film your set like this: from the side, with your whole body in view. Right: what FormTrackCheck.ai then shows. Set the speed to the tempo of your own reps." });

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
    g.major
      ? el("p", { class: "mg-eg" }, el("span", { class: "mg-eg-k", text: "Sets you up for: " }), g.examples.join(", ") + ". Same position, same muscles: your " + g.muscles + ".")
      : el("p", { class: "mg-eg" }, el("span", { class: "mg-eg-k", text: "Built on: " }), g.of + ", one of the 7 major movements. Master that one first. Same muscles: your " + g.muscles + "."));

  const card = el("article", { class: "mg", "data-move": key, "aria-labelledby": id + "-t" },
    el("header", { class: "mg-head" },
      el("p", { class: "mg-eyebrow", text: "How to film it · sample" }),
      el("h" + lv, { id: id + "-t", class: "mg-title", text: g.name }),
      el("p", { class: "mg-std" }, "Optimal flexion point: ", stdB)),
    el("div", { class: "mg-body" },
      el("div", { class: "mg-media" }, compare, controls, cap), aside, setup));
  setFull(opts.full);
  container.append(card);
  pair.observe(compare);
  return { el: card, key, setFull, destroy() { rateSubs.delete(onRate); pair.destroy(); card.remove(); } };
}

// Show the guide for one sample at a time in container, keeping guides already built (so switching back
// doesn't reload the videos). show(key, full) with a falsy or unknown key hides them all; full is the resolved
// exercise's full-depth angle (cfg.full), optional. Returns { show, current, destroy }.
export function guideSwitcher(container, opts = {}) {
  const built = new Map(); let cur = null;
  return {
    show(key, full) {
      if (key && !sampleOf(key)) key = null;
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

// Every sample behind the grouped picker (step 1 of an upload): the 7 major movements, then
// more exercises by Push, Pull, Curl, Hinge and Squat. opts: start (a sample key), level, label.
export function renderGuideTabs(container, opts = {}) {
  const id = "mgt" + (++uid);
  const panel = el("div", { class: "mg-panel", role: "region", id: id + "-panel" });
  const sw = guideSwitcher(panel, { level: opts.level || 3 });
  const show = (k) => { sw.show(k); panel.setAttribute("aria-label", sampleOf(k).name + ": sample videos and form checklist"); };
  const start = sampleOf(opts.start) ? opts.start : SAMPLE_GROUPS[0].keys[0];
  // the first group of more exercises starts open, so it's plain there is more than the 7
  const picker = samplePicker({ tab: true, value: start, onPick: show, label: opts.label || "Pick a sample", open: SAMPLE_GROUPS[1] && SAMPLE_GROUPS[1].id });
  const wrap = el("div", { class: "mg-tabbed" }, picker.el, panel);
  container.append(wrap);
  show(start);
  return { el: wrap, select: (k) => { if (sampleOf(k)) { picker.select(k); show(k); } }, destroy() { sw.destroy(); wrap.remove(); } };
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
        summary.textContent = "How to film a " + sampleOf(k).name + " + form checklist";
        try { if (localStorage.getItem(FOLD_KEY) == null) localStorage.setItem(FOLD_KEY, "seen"); } catch (e) {}
      }
      return k;
    },
    destroy() { sw.destroy(); fold.remove(); },
  };
}
