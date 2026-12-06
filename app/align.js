// PerfectForm.Ai line-up: steps 3 and 4 of a form check. The client's own video, with the sample figure of the
// movement laid over it as a light see-through ghost. They drag it onto their body, set its size and the way it
// faces, pause at the bottom of a rep and drag the 3 white dots onto their own joints. The angle between the dots is
// measured against the movement's full-depth standard (app/move-guide.js), with the rest of the checklist to tick.
// Nothing is downloaded and no frame is read, so it works the same on every phone. The automatic tracking
// (app/tracker.js) is an optional extra on top of it.
//
//   mountAligner(container, src, opts) -> { destroy() }
//   opts: move (start movement), saved (a saved assessment: tracking.lineup), canEdit (default true),
//         onSave(manual) (async), onAI(move, btn) (optional "Check with PerfectForm.Ai"; move is null unless the
//         movement was picked, so the tracker can work it out; may return a promise: the button stays off until
//         it settles), who ("your" / "Jamie's")
import { GUIDE, GUIDE_ORDER } from "/app/move-guide.js";
import { drawDemo, demoTri, DEMO_DURATION, DEMO_STILL_T } from "/app/move-demo.js";

const NS = "http://www.w3.org/2000/svg", W = 1000;
// the 3 measured joints of each movement, in the order the sample measures them (middle one is the angle)
export const JOINT_NAMES = {
  squat: ["hip", "knee", "ankle"], hinge: ["knee", "hip", "shoulder"], lunge: ["hip", "front knee", "ankle"],
  hpush: ["shoulder", "elbow", "wrist"], vpush: ["shoulder", "elbow", "wrist"], hpull: ["shoulder", "elbow", "wrist"], vpull: ["shoulder", "elbow", "hand"],
};
const r1 = (x) => Math.round(x * 10) / 10, r4 = (x) => Math.round(x * 1e4) / 1e4;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const dir = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
export function angleOf(p, j, q) { let d = Math.abs(dir(j, p) - dir(j, q)) % 360; return d > 180 ? 360 - d : d; }
// full depth (or full extension for pulls) against the movement's standard
export function grade(key, angle) {
  const g = GUIDE[key], full = g.open ? angle >= g.angle : angle <= g.angle;
  return { full, gap: Math.round(Math.abs(angle - g.angle)), std: g.angle, open: !!g.open, joint: g.joint };
}
// one line for lists and the coach: "Elbow 66° · full depth"
export function summary(m) {
  if (!m || !GUIDE[m.move]) return "";
  return GUIDE[m.move].joint + " " + Math.round(m.angle) + "° · " + (m.full ? (m.open ? "full extension" : "full depth") : (m.open ? "not full extension" : "not full depth"));
}
const firstSentence = (s) => (String(s || "").match(/^[^.]*\./) || [s])[0];
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const k in attrs || {}) { const v = attrs[k]; if (v == null || v === false) continue; if (k === "text") n.textContent = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v); }
  kids.flat().forEach((c) => { if (c != null && c !== false) n.append(c); });
  return n;
}
const sv = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };
const toast = (m) => { try { window.MSP.toast(m); } catch (e) {} };
const fmt = (s) => (isFinite(s) ? (Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") + "." + String(Math.floor((s % 1) * 10))) : "0:00.0");

export function mountAligner(box, src, opts = {}) {
  const saved = opts.saved && GUIDE[opts.saved.move] ? opts.saved : null;
  const canEdit = opts.canEdit !== false, who = opts.who || "your";
  let key = (saved && saved.move) || (GUIDE[opts.move] ? opts.move : null) || (GUIDE[store("msp-last-move")] ? store("msp-last-move") : "squat");
  // picked: the client chose the movement (or a saved assessment did); otherwise it's only a starting guess
  let picked = !!(saved || GUIDE[opts.move]);
  // a saved assessment keeps the video's shape, so its joints and angle are right before the video loads
  let H = saved && saved.aspect > 0 ? W / saved.aspect : W * 9 / 16; // until the video's own size is known
  // ghost: where the figure's floor point sits (x of the width, y of the height), its size (sample unit per height)
  // and the way it faces (1 right, -1 left). Kept as fractions so it doesn't depend on the video's size.
  let g = saved && saved.ghost ? Object.assign({}, saved.ghost) : null, sBase = null;
  // the 3 dots: they follow the figure until the client moves one, then stay where they put them (fractions)
  // (an older save without placed dots holds the sample's own joints: they follow the figure again)
  const savedJoints = saved && saved.placed !== false && Array.isArray(saved.joints) && saved.joints.length === 3 ? saved.joints.map((p) => p.slice()) : null;
  let joints = savedJoints ? savedJoints.map((p) => p.slice()) : null;
  let moved = !!g, attached = !joints, checked = new Set(saved && saved.checked || []), playing = false, raf = 0, t0 = 0, shown = !!saved, alive = true, aiBusy = false;
  // nothing to show: a video that can't be edited any more and was never lined up
  const blank = !canEdit && !saved;

  const help = el("p", { class: "al-help" });
  const chips = el("div", { class: "al-moves", role: "radiogroup", "aria-label": "Movement" }, GUIDE_ORDER.map((k) =>
    el("button", { type: "button", role: "radio", "data-move": k, disabled: !canEdit, onclick: () => { picked = true; setMove(k); } }, GUIDE[k].name)));
  const video = el("video", { class: "al-video", playsinline: true, "webkit-playsinline": true, muted: true, preload: "auto" });
  video.muted = true;
  const stage = el("div", { class: "al-stage" + (canEdit ? " edit" : "") }, video);
  const over = sv("svg", { class: "al-over", viewBox: "0 0 1000 562.5", preserveAspectRatio: "none" });
  const ghostG = sv("g", { class: "al-ghost" }, over), fig = sv("svg", { width: 360, height: 450, overflow: "visible" }, ghostG);
  const rigG = sv("g", { class: "al-rig" }, over);
  stage.appendChild(over);
  const msg = el("p", { class: "al-msg", hidden: true });
  stage.appendChild(msg);

  // video controls (the overlay takes the touches, so the video has its own buttons)
  const playB = el("button", { type: "button", class: "btn ghost small al-play", "aria-label": "Play", onclick: () => { if (video.paused) { const p = video.play(); if (p && p.catch) p.catch(() => {}); } else video.pause(); } }, "Play");
  const seek = el("input", { type: "range", min: 0, max: 1, step: "any", value: 0, "aria-label": "Position in the video" });
  const step = (d) => { video.pause(); video.currentTime = clamp(video.currentTime + d, 0, video.duration || 0); };
  const back = el("button", { type: "button", class: "btn ghost small", "aria-label": "Back one frame", onclick: () => step(-1 / 30) }, "‹");
  const fwd = el("button", { type: "button", class: "btn ghost small", "aria-label": "Forward one frame", onclick: () => step(1 / 30) }, "›");
  const time = el("span", { class: "mono muted al-time", text: "0:00.0" });
  seek.addEventListener("input", () => { video.pause(); video.currentTime = +seek.value; });
  const ctrl = el("div", { class: "al-ctrl" }, playB, back, seek, fwd, time);

  // line-up tools
  const size = el("input", { type: "range", min: 30, max: 300, step: 1, value: 100, "aria-label": "Figure size" });
  size.addEventListener("input", () => { if (g && sBase) { g.s = sBase * size.value / 100; moved = true; render(); } });
  const flip = el("button", { type: "button", class: "btn ghost small", onclick: () => { if (g) { g.f = -g.f; moved = true; render(); } } }, "Flip ⇄");
  // back to the saved joints (same movement) or onto the figure
  const reset = el("button", { type: "button", class: "btn ghost small", hidden: true, onclick: () => {
    if (savedJoints && saved.move === key) { joints = savedJoints.map((p) => p.slice()); attached = false; } else { attached = true; joints = null; }
    reset.hidden = true; render(); if (shown) renderResult();
  } }, "Reset dots");
  const tools = el("div", { class: "al-tools", hidden: !canEdit }, el("label", { class: "al-size" }, el("span", { class: "muted", text: "Size" }), size), flip, reset);

  const result = el("div", { class: "al-result", "aria-live": "polite", hidden: true });
  const assess = el("button", { type: "button", class: "btn al-assess", hidden: !canEdit, onclick: () => { video.pause(); shown = true; renderResult(); opts.onStep && opts.onStep(4); result.scrollIntoView({ behavior: "smooth", block: "nearest" }); } }, "Assess form");

  const root = el("div", { class: "al" },
    el("p", { class: "eyebrow", text: "3 · Line up the sample" }), canEdit ? chips : null, help, stage, ctrl, tools, assess, result);
  box.appendChild(root);

  /* ---------- geometry ---------- */
  const tri = () => demoTri(key, DEMO_STILL_T);
  function placeDefault() {
    const f = tri().floorY, s = Math.min(0.62 / (f - 62), 0.88 * W / (312 * H));
    g = { x: 0.5, y: 0.88, s, f: 1 }; sBase = s; size.value = 100;
  }
  const T = (p, fl) => [g.x * W + g.f * g.s * H * (p[0] - 180), g.y * H + g.s * H * (p[1] - fl)];
  function dots() { // overlay units
    if (!attached && joints) return joints.map((p) => [p[0] * W, p[1] * H]);
    const t = tri(); return t.tri.map((p) => T(p, t.floorY));
  }
  function detach() { if (attached) { joints = dots().map((p) => [p[0] / W, p[1] / H]); attached = false; } reset.hidden = !canEdit; }
  const angle = () => { const d = dots(); return angleOf(d[0], d[1], d[2]); };

  /* ---------- drawing ---------- */
  function render() {
    if (!alive) return;
    if (blank) { over.setAttribute("viewBox", "0 0 " + W + " " + r1(H)); ghostG.style.display = rigG.style.display = "none"; help.textContent = "Not lined up."; return; }
    if (!g) placeDefault();
    if (!sBase) sBase = g.s;
    over.setAttribute("viewBox", "0 0 " + W + " " + r1(H));
    const t = playing ? (((performance.now() - t0) / 1000) % DEMO_DURATION) : DEMO_STILL_T, fl = tri().floorY;
    drawDemo(fig, key, t, { ghost: true });
    ghostG.setAttribute("transform", "translate(" + r1(g.x * W) + " " + r1(g.y * H) + ") scale(" + r4(g.f * g.s * H) + " " + r4(g.s * H) + ") translate(-180 " + (-fl) + ")");
    rigG.style.display = playing ? "none" : "";
    if (!playing) drawRig();
    chips.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", b.dataset.move === key ? "true" : "false"));
    const n = JOINT_NAMES[key], G = GUIDE[key];
    help.textContent = canEdit
      ? "Drag the figure onto your body, then set its size and the way it faces so the floor lines match. Pause " + (G.open ? "where your arms are straightest" : "at the bottom of a rep") + " and drag the 3 white dots onto your " + n[0] + ", " + n[1] + " and " + n[2] + "."
      : attached ? "The sample lined up on this video. The joints weren't placed." : "The sample lined up on this video, with the joints as they were placed.";
  }
  function drawRig() {
    while (rigG.firstChild) rigG.removeChild(rigG.firstChild);
    const upp = W / Math.max(1, over.getBoundingClientRect().width || 360), d = dots(), [p, J, q] = d, a = angleOf(p, J, q), gr = grade(key, a);
    // angle wedge
    const a1 = dir(J, p), a2 = dir(J, q), sw = ((((a2 - a1) % 360) + 540) % 360) - 180, R = 26 * upp;
    const P = (ang) => [J[0] + Math.cos(ang * Math.PI / 180) * R, J[1] + Math.sin(ang * Math.PI / 180) * R];
    const e1 = P(a1), e2 = P(a1 + sw);
    sv("path", { d: "M" + r1(J[0]) + "," + r1(J[1]) + "L" + r1(e1[0]) + "," + r1(e1[1]) + "A" + r1(R) + " " + r1(R) + " 0 0 " + (sw > 0 ? 1 : 0) + " " + r1(e2[0]) + "," + r1(e2[1]) + "Z",
      fill: gr.full ? "rgba(255,255,255,.3)" : "rgba(255,255,255,.1)", stroke: "#fff", "stroke-width": 1.5, "vector-effect": "non-scaling-stroke", "stroke-dasharray": gr.full ? "none" : "3 3" }, rigG);
    [[p, J], [J, q]].forEach(([u, v]) => {
      sv("line", { x1: r1(u[0]), y1: r1(u[1]), x2: r1(v[0]), y2: r1(v[1]), stroke: "rgba(0,0,0,.6)", "stroke-width": 7, "stroke-linecap": "round", "vector-effect": "non-scaling-stroke" }, rigG);
      sv("line", { x1: r1(u[0]), y1: r1(u[1]), x2: r1(v[0]), y2: r1(v[1]), stroke: "#fff", "stroke-width": 3, "stroke-linecap": "round", "vector-effect": "non-scaling-stroke" }, rigG);
    });
    const names = JOINT_NAMES[key];
    d.forEach((c, i) => {
      sv("circle", { cx: r1(c[0]), cy: r1(c[1]), r: r1(11 * upp), fill: "#000", opacity: ".75" }, rigG);
      sv("circle", { cx: r1(c[0]), cy: r1(c[1]), r: r1(6.5 * upp), fill: "#fff" }, rigG);
      // the joint's name, past the end of its bone (away from the angle label)
      if (canEdit && i !== 1) {
        const ux = c[0] - J[0], uy = c[1] - J[1], un = Math.hypot(ux, uy) || 1, ox = ux / un, oy = uy / un;
        const tg = sv("text", { x: r1(c[0] + ox * 18 * upp), y: r1(c[1] + oy * 18 * upp), "text-anchor": ox > 0.35 ? "start" : ox < -0.35 ? "end" : "middle", "dominant-baseline": "central",
          fill: "#fff", "font-size": r1(10.5 * upp), "font-family": "IBM Plex Mono, ui-monospace, monospace", "paint-order": "stroke", stroke: "rgba(0,0,0,.8)", "stroke-width": r1(3 * upp) }, rigG);
        tg.textContent = names[i];
      }
    });
    // angle label, on the open side of the joint
    const u1 = [p[0] - J[0], p[1] - J[1]], u2 = [q[0] - J[0], q[1] - J[1]], n1 = Math.hypot(...u1) || 1, n2 = Math.hypot(...u2) || 1;
    let v = [-(u1[0] / n1 + u2[0] / n2), -(u1[1] / n1 + u2[1] / n2)], nv = Math.hypot(...v);
    if (nv < .35) { v = [u1[1] / n1, -u1[0] / n1]; nv = 1; }
    v = [v[0] / nv, v[1] / nv];
    const txt = names[1].replace(/^front /, "") + " " + Math.round(a) + "°", w = (txt.length * 7.6 + 14) * upp, h = 24 * upp, dd = 30 * upp + Math.abs(v[0]) * w / 2;
    const cx = clamp(J[0] + v[0] * dd, w / 2 + 4 * upp, W - w / 2 - 4 * upp), cy = clamp(J[1] + v[1] * dd, h / 2 + 4 * upp, H - h / 2 - 4 * upp);
    sv("rect", { x: r1(cx - w / 2), y: r1(cy - h / 2), width: r1(w), height: r1(h), rx: r1(4 * upp), fill: "rgba(0,0,0,.8)" }, rigG);
    const lt = sv("text", { x: r1(cx), y: r1(cy), "text-anchor": "middle", "dominant-baseline": "central", fill: "#fff", "font-size": r1(12.5 * upp), "font-family": "IBM Plex Mono, ui-monospace, monospace" }, rigG);
    lt.textContent = txt;
  }
  function loop() { raf = 0; render(); if (playing && alive) raf = requestAnimationFrame(loop); }

  /* ---------- step 4 ---------- */
  function renderResult() {
    result.hidden = false; while (result.firstChild) result.removeChild(result.firstChild);
    const G = GUIDE[key], a = Math.round(angle()), gr = grade(key, a);
    const items = G.checklist.filter((c) => !/^flexion point/i.test(c));
    const list = el("ul", { class: "al-checks" }, items.map((c, i) => {
      const id = "al-c" + i + "-" + Math.random().toString(36).slice(2, 7);
      const box = el("input", { type: "checkbox", id, disabled: !canEdit, onchange: (e) => { if (e.target.checked) checked.add(c); else checked.delete(c); } });
      box.checked = checked.has(c);
      return el("li", null, box, el("label", { for: id, text: c }));
    }));
    const saveB = canEdit && opts.onSave ? el("button", { type: "button", class: "btn", onclick: async () => {
      if (attached) return toast("Drag the 3 dots onto " + (who === "your" ? "your" : who) + " joints first, then save.");
      saveB.disabled = true;
      try { await opts.onSave(state()); saveB.textContent = "Saved ✓"; } catch (e) { toast("Couldn't save the assessment: " + (e && e.message || e)); saveB.textContent = "Save assessment"; }
      saveB.disabled = false;
    } }, "Save assessment") : null;
    // one automatic check at a time: the button stays off until the last one has finished
    const aiB = opts.onAI ? el("button", { type: "button", class: "btn ghost", disabled: aiBusy, onclick: () => {
      if (aiBusy) return;
      aiBusy = true; aiB.disabled = true;
      let p; try { p = opts.onAI(picked ? key : null, aiB); } catch (e) { p = null; }
      Promise.resolve(p).catch(() => {}).then(() => { aiBusy = false; const b = result.querySelector(".al-ai"); if (b) b.disabled = false; });
    } }, "Check with PerfectForm.Ai") : null;
    if (aiB) aiB.classList.add("al-ai");
    // the dots are still on the sample's own joints: no reading yet (the sample is always at full depth)
    const unplaced = attached;
    result.append(...[
      el("p", { class: "eyebrow", text: "4 · Assess form" }),
      unplaced ? null : el("p", { class: "al-angle" }, el("b", { text: G.joint + " " + a + "°" }), " " + (G.open ? "at full extension" : "at the bottom")),
      unplaced ? null : el("p", { class: "al-verdict " + (gr.full ? "ok" : "short"), text: gr.full ? (G.open ? "Full extension ✓" : "Full depth ✓") : (G.open ? "Not full extension yet: " : "Not full depth yet: ") + gr.gap + "° to go" }),
      el("p", { class: "muted al-std", text: firstSentence(G.flexion) }),
      unplaced ? el("p", { class: "al-note", text: canEdit ? "The dots are still on the sample's joints. Drag them onto " + (who === "your" ? "your" : who) + " own " + JOINT_NAMES[key].join(", ") + " to measure the angle." : "The joints weren't placed on this video, so there's no reading." }) : null,
      el("h4", { text: "Check the rest of " + who + " set" }), list,
      saveB || aiB ? el("div", { class: "actions" }, saveB, aiB) : null,
      aiB ? el("p", { class: "muted al-ai-note", text: "Optional: PerfectForm.Ai can also track every rep automatically. It downloads about 19 MB the first time and can take a few minutes on a phone." }) : null].filter(Boolean));
  }
  function state() {
    const G = GUIDE[key], a = Math.round(angle()), gr = grade(key, a), d = dots();
    return { v: 1, move: key, joint: G.joint, std: G.angle, open: !!G.open, angle: a, full: gr.full, at: Math.round((video.currentTime || 0) * 100) / 100,
      joints: d.map((p) => [r4(p[0] / W), r4(p[1] / H)]), placed: !attached, ghost: { x: r4(g.x), y: r4(g.y), s: +g.s.toPrecision(5), f: g.f },
      checked: [...checked], aspect: r4(W / H), saved_at: new Date().toISOString() };
  }
  function setMove(k) {
    if (!GUIDE[k] || k === key) return;
    key = k; attached = true; joints = null; reset.hidden = true; checked.clear(); store("msp-last-move", k);
    if (!moved) placeDefault(); // once lined up, the figure keeps its place and size
    render(); if (shown) renderResult();
    opts.onMove && opts.onMove(k);
  }

  /* ---------- touch: drag the figure, drag a dot, pinch to size ---------- */
  const pts = new Map(); let drag = null;
  const local = (e) => { const r = over.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
  function hit(p) {
    if (playing) return -1;
    const upp = W / Math.max(1, over.getBoundingClientRect().width), d = dots();
    let best = -1, bd = 26 * upp; d.forEach((c, i) => { const x = dist(c, p); if (x < bd) { bd = x; best = i; } });
    return best;
  }
  if (canEdit) {
    over.addEventListener("pointerdown", (e) => {
      const p = local(e); pts.set(e.pointerId, p);
      try { over.setPointerCapture(e.pointerId); } catch (x) {}
      if (pts.size === 2) { const [a, b] = [...pts.values()]; drag = { pinch: Math.max(1, dist(a, b)), s: g.s }; }
      else if (pts.size === 1) {
        const j = hit(p);
        if (j >= 0) { const c = dots()[j]; detach(); drag = { j, dx: c[0] - p[0], dy: c[1] - p[1] }; }
        else drag = { gx: g.x * W - p[0], gy: g.y * H - p[1] };
      }
      e.preventDefault();
    });
    over.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId) || !drag) return;
      const p = local(e); pts.set(e.pointerId, p);
      if (drag.pinch) { const [a, b] = [...pts.values()]; g.s = clamp(drag.s * dist(a, b) / drag.pinch, sBase * 0.3, sBase * 3); size.value = Math.round(g.s / sBase * 100); moved = true; }
      else if (drag.j != null) joints[drag.j] = [clamp((p[0] + drag.dx) / W, 0, 1), clamp((p[1] + drag.dy) / H, 0, 1)];
      else { g.x = clamp((p[0] + drag.gx) / W, -0.2, 1.2); g.y = clamp((p[1] + drag.gy) / H, 0, 1.3); moved = true; }
      if (!playing) render();
      if (shown && drag.j != null) renderResult();
      e.preventDefault();
    });
    const up = (e) => { pts.delete(e.pointerId); if (!pts.size) { if (shown) renderResult(); drag = null; } else if (drag && drag.pinch) drag = null; };
    over.addEventListener("pointerup", up); over.addEventListener("pointercancel", up);
  }

  /* ---------- the video ---------- */
  const fit = () => {
    if (!video.videoWidth || !video.videoHeight) return;
    const nh = W * video.videoHeight / video.videoWidth;
    if (Math.abs(nh - H) > 0.5) { H = nh; if (!moved) placeDefault(); }
    stage.style.aspectRatio = video.videoWidth + " / " + video.videoHeight;
    stage.style.width = "min(100%, calc(62vh * " + r4(video.videoWidth / video.videoHeight) + "))";
    render();
    if (shown) renderResult(); // the angle depends on the video's shape
  };
  video.addEventListener("loadedmetadata", () => {
    fit(); seek.max = String(video.duration || 1);
    if (saved && isFinite(saved.at) && saved.at > 0) { try { video.currentTime = Math.min(saved.at, (video.duration || saved.at) - 0.01); } catch (x) {} }
    // a picked file (blob) can't take "#t=": asking for the first moment makes iPhones show the first frame
    else if (/^blob:/.test(src)) { try { video.currentTime = 0.001; } catch (x) {} }
  });
  video.addEventListener("durationchange", () => { if (isFinite(video.duration)) seek.max = String(video.duration); });
  video.addEventListener("timeupdate", () => { seek.value = String(video.currentTime); time.textContent = fmt(video.currentTime); });
  video.addEventListener("seeked", () => { seek.value = String(video.currentTime); time.textContent = fmt(video.currentTime); });
  video.addEventListener("play", () => { playing = true; playB.textContent = "Pause"; playB.setAttribute("aria-label", "Pause"); t0 = performance.now() - DEMO_STILL_T * 1000; if (!raf) raf = requestAnimationFrame(loop); });
  const stopped = () => { playing = false; playB.textContent = "Play"; playB.setAttribute("aria-label", "Play"); if (raf) cancelAnimationFrame(raf); raf = 0; render(); if (shown) renderResult(); };
  video.addEventListener("pause", stopped); video.addEventListener("ended", stopped);
  video.addEventListener("error", () => {
    const hevc = /\.(mov|hevc)$/i.test(String(src)) || /quicktime/i.test(opts.type || "");
    msg.hidden = false;
    msg.textContent = hevc ? "This browser can't play this video. It's probably in HEVC, the iPhone default. Open this page in Safari, or set iPhone Settings > Camera > Formats to Most Compatible and film again." : "This video can't be played in this browser. Try an MP4.";
  });
  // iPhones show a blank box until a video is played; asking for the first moment makes them show the first frame
  // (a blob URL is set to that moment once its size is known, above)
  video.src = /^blob:|#/.test(src) ? src : src + "#t=0.001";
  if (/^blob:/.test(src)) { try { video.load(); } catch (x) {} }
  const onResize = () => { if (!playing) render(); };
  window.addEventListener("resize", onResize);
  render();
  if (shown) renderResult();

  return {
    destroy() { if (!alive) return; alive = false; if (raf) cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); try { video.pause(); video.removeAttribute("src"); video.load(); } catch (x) {} root.remove(); },
    get move() { return key; },
    state,
  };
}
