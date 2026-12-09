// Free FormTrackCheck.ai analysis at /rig/try: one per email. The email unlocks a signed token from /api/rig-demo
// (kept in sessionStorage); the video is analyzed on this device with the portal's engine and is never
// uploaded. "done" is sent once, only after an analysis succeeds, so a video that can't be read
// doesn't use up the free try.
// Namespace import on purpose: engine versions differ in their optional exports (FULL_RANGE_NOTE),
// and a named import of a missing one would stop the whole page.
import * as T from "/app/tracker.js";
import { guideFold } from "/app/move-guide-ui.js";

const M = window.MSP, h = M.h, clear = M.clear;
const flow = document.getElementById("flow");
const KEY = "rig-demo";
const MAX_SECONDS = 60;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const store = {
  get() { try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (e) { return null; } },
  set(v) { try { if (v) sessionStorage.setItem(KEY, JSON.stringify(v)); else sessionStorage.removeItem(KEY); } catch (e) {} },
};

async function api(body, keepalive) {
  const r = await fetch("/api/rig-demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: !!keepalive });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, j };
}

function say(el, text, err, link) {
  el.hidden = !text; el.className = "msg" + (err ? " err" : "");
  el.textContent = text || "";
  if (link) el.append(" ", h("a", { href: link[0], text: link[1] }));
}

// Replace the step on screen. After the first render, move focus to the new heading for screen readers.
let rendered = false;
function show(...cards) {
  clear(flow).append(...cards);
  const head = flow.querySelector("h2");
  if (rendered && head) {
    head.setAttribute("tabindex", "-1"); head.focus({ preventScroll: true });
    const top = flow.getBoundingClientRect().top; // bring the new step into view only when it starts off screen
    if (top < 60 || top > innerHeight * 0.6) flow.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  rendered = true;
}

function clock(s) { s = Math.round(s); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }

// Video length from its metadata: seconds, null when the browser can't tell (some recordings), false if unreadable.
function videoLength(file) {
  return new Promise((res) => {
    const v = document.createElement("video"), url = URL.createObjectURL(file);
    let done = false;
    // detach before revoking, or the element keeps fetching a URL that no longer exists
    const fin = (x) => { if (done) return; done = true; v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); res(x); };
    v.preload = "metadata"; v.muted = true;
    v.onloadedmetadata = () => fin(isFinite(v.duration) && v.duration > 0 ? v.duration : null);
    v.onerror = () => fin(false);
    setTimeout(() => fin(null), 8000);
    v.src = url;
  });
}

// ---------------------------------------------------------------- steps
function emailStep(note, noteErr) {
  const input = h("input", { id: "try-email", type: "email", autocomplete: "email", inputmode: "email", placeholder: "you@example.com", required: true });
  const btn = h("button", { class: "btn go", type: "submit" }, "Unlock my free analysis");
  const msg = h("p", { class: "msg", role: "status", hidden: true });
  const form = h("form", { class: "card narrow", novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const email = input.value.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) { input.focus(); return say(msg, "Enter your email to unlock the free analysis.", true); }
    btn.disabled = true; say(msg, "Checking…");
    try {
      const { status, j } = await api({ email });
      if (status === 409 && j.login) return memberStep();
      if (j.used) { store.set({ email, used: true }); return usedStep(email); }
      if (j.token) { store.set({ token: j.token, email }); return setupStep(email, j.token); }
      say(msg, j.error || "We couldn't unlock the free analysis. Try again in a minute.", true);
    } catch (x) { say(msg, "We couldn't reach the server. Check your connection and try again.", true); }
    btn.disabled = false;
  } },
    h("h2", { text: "Start with your email" }),
    h("p", { class: "muted", text: "Your email unlocks one free analysis. No card, no account." }),
    h("label", { class: "f" }, "Email", input),
    btn, msg,
    h("p", { class: "fine" }, "We keep your email and when you used the free analysis, so it stays one per email. ", h("a", { href: "/privacy.html", text: "Privacy" })));
  show(form);
  if (note) say(msg, note, noteErr);
}

function setupStep(email, token) {
  // Auto-detect by default: FormTrackCheck.ai reads which of the 7 movements the set is. Picking one overrides it.
  const ex = h("select", { id: "try-exercise", "aria-label": "Movement" },
    h("option", { value: "", text: "Auto-detect (recommended)" }), ...T.MOVE_KEYS.map((k) => h("option", { value: k, text: T.MOVES[k].name })));
  const info = h("p", { class: "muted", "aria-live": "polite", hidden: true });
  const resolved = () => (ex.value ? T.resolveExercise("", { move: ex.value }) : null);
  // The movement guide under the picker: sample videos without/with FormTrackCheck.ai, the flexion point (the
  // exercise's own, e.g. 110° for an RDL), how to get into position. Closed by default on phones.
  const guide = guideFold();
  function update() {
    const r = resolved();
    guide.show(r ? r.move : null, r && r.cfg ? r.cfg.full : undefined);
    info.textContent = r ? "Full depth: " + T.stdOf(r.cfg) + "." : ""; info.hidden = !r;
    ready();
  }
  ex.addEventListener("change", update);

  // The video: one set, up to 60 seconds. It is read on this device only.
  let file = null, secs = null;
  const pickLabel = h("span", { text: "Choose a video" });
  const pick = h("input", { id: "try-file", type: "file", accept: "video/*", "aria-label": "Choose a video" });
  const fileName = h("p", { class: "file-name", hidden: true });
  const fileMsg = h("p", { class: "msg", role: "status", hidden: true });
  pick.addEventListener("change", async () => {
    const f = pick.files[0]; pick.value = "";
    if (!f) return;
    file = null; secs = null; fileName.hidden = true; say(fileMsg, ""); say(runMsg, ""); ready();
    if (f.type && !/^video\//.test(f.type)) return say(fileMsg, "That file isn't a video. Choose an MP4, MOV or WebM.", true);
    const d = await videoLength(f);
    if (d === false) return say(fileMsg, "This video can't be read in this browser. Try an MP4.", true);
    if (d != null && d > MAX_SECONDS + 0.5) return say(fileMsg, "This video is " + clock(d) + " long. Trim it to one set of 60 seconds or less, then choose it again.", true);
    file = f; secs = d;
    fileName.textContent = (f.name || "Video") + (d != null ? " · " + clock(d) : "");
    fileName.hidden = false; pickLabel.textContent = "Choose a different video";
    ready();
  });

  const go = h("button", { class: "btn go", type: "button", disabled: true }, "Analyze my set");
  const runMsg = h("p", { class: "msg", role: "status", hidden: true });
  const progLabel = h("span", { text: "Setting up FormTrackCheck.ai to your video" }), progPct = h("span", { text: "0%" }), bar = h("i");
  const prog = h("div", { class: "prog", hidden: true, role: "status" }, h("div", { class: "prog-row" }, progLabel, progPct),
    h("div", { class: "progress" }, bar), h("p", { class: "fine", text: "Keep this page open and on screen until it finishes." }));
  function ready() { go.disabled = busy || !file; }

  const other = h("button", { class: "btn ghost small", type: "button", onclick: () => { if (busy) return; store.set(null); emailStep(); } }, "Use a different email");
  const hint = h("p", { class: "fine", text: "It takes a minute or two and runs on this device. Your free analysis only counts once it finishes." });
  let busy = false;
  const fields = [ex, pick, other];
  function setBusy(on) {
    busy = on; fields.forEach((x) => { x.disabled = on; }); prog.hidden = !on; go.hidden = on; hint.hidden = on; ready();
    if (on) { bar.style.width = "0%"; progPct.textContent = "0%"; progLabel.textContent = "Setting up FormTrackCheck.ai to your video"; }
  }
  go.addEventListener("click", async () => {
    const r = resolved();
    if (busy || !file) return;
    setBusy(true); say(runMsg, "");
    let tracking;
    try {
      // a picked movement is used as is; otherwise FormTrackCheck.ai sets itself up to the video
      tracking = await T.analyze(file, r ? r.name : "", (p, label) => {
        const pct = Math.max(0, Math.min(100, Math.round((p || 0) * 100)));
        bar.style.width = pct + "%"; progPct.textContent = pct + "%";
        if (label) progLabel.textContent = label;
      }, r ? { duration: secs || undefined, cfg: r.cfg } : { duration: secs || undefined });
    } catch (x) {
      setBusy(false);
      // the engine's own messages are written for people ("Film with your whole body in frame"); anything else isn't
      const why = x && typeof x.message === "string" && /video|formtrackcheck|frame/i.test(x.message) ? x.message : "FormTrackCheck.ai couldn't analyze this video.";
      return say(runMsg, why + " Your free analysis hasn't been used, so you can try another video.", true);
    }
    // Success: the free analysis now counts. Sent once; the results show without waiting for it.
    store.set({ token, email, used: true });
    const mv = tracking.cfg && T.MOVES[tracking.cfg.move], name = r ? r.name : mv ? mv.name : "Your set";
    api({ token, done: true, exercise: name }, true).catch(() => {});
    resultsStep(email, name, file, tracking);
  });

  show(h("section", { class: "card narrow" },
      h("div", { class: "who-line" }, h("span", null, "Free analysis for ", h("b", { text: email })), other),
      h("h2", { text: "Choose a video" }),
      h("p", { class: "muted", text: "One set, up to 60 seconds, filmed from the side. Camera at hip height, whole body in view." }),
      h("div", { class: "file-row" }, h("label", { class: "btn ghost file-btn" }, pickLabel, pick), fileName, fileMsg),
      h("label", { class: "f" }, "Movement", ex), info, guide.el,
      go, prog, runMsg, hint));
  update();
}

function resultsStep(email, name, file, tracking) {
  const url = URL.createObjectURL(file);
  const left = h("div", { class: "card" }), right = h("div", { class: "card" });
  try {
    const player = T.mountPlayer(left, url, tracking, { lockedText: "Corrections aren't saved on a free analysis.", onChange: () => renderFindings() });
    if (player && typeof player.setSlow === "function") {
      const slow = h("input", { type: "checkbox", id: "try-slow", style: "width:auto" });
      player.setSlow(false); slow.addEventListener("change", () => player.setSlow(slow.checked));
      left.appendChild(h("label", { class: "actions", for: "try-slow" }, slow, "Slow down the lowering phase"));
    }
  } catch (x) { left.appendChild(h("p", { class: "msg err", text: "Playback couldn't start in this browser. Your results are below." })); }

  const aiBox = h("div", { style: "display:grid;gap:12px" });
  function renderFindings() {
    clear(aiBox);
    const f = tracking.findings || [], m = tracking.metrics, det = [];
    det.push(f.length ? h("ul", { class: "findings" }, f.map((x) => h("li", null, h("span", { text: x })))) : h("p", { class: "muted", text: "FormTrackCheck.ai tracked the video but has no notes on this set." }));
    if (typeof T.FULL_RANGE_NOTE === "string" && T.FULL_RANGE_NOTE && !(tracking.cfg && tracking.cfg.hold)) det.push(h("p", { class: "range-note", text: T.FULL_RANGE_NOTE }));
    if (m) det.push(h("p", { class: "muted mono", style: "font-size:.8125rem", text: "Tracked " + tracking.duration + " s · confidence " + (m.confidence || "") + " (" + m.visibility + "% joint visibility)" }));
    aiBox.append(typeof T.simpleView === "function" ? T.simpleView(tracking, det) : h("div", null, ...det));
  }
  renderFindings();
  right.append(h("p", { class: "eyebrow" }, "FormTrackCheck.ai result", h("span", { class: "ai-tag", text: "Automated" })), aiBox);
  right.append(h("p", { class: "fine", text: "FormTrackCheck.ai measurements are estimates from 2D video, not a medical assessment. They can be off when equipment hides a joint or the video isn't filmed from the side." }));

  show(h("div", { class: "card-head" }, h("div", { style: "display:grid;gap:6px" }, h("p", { class: "eyebrow", text: "Your free analysis" }), h("h2", { text: name }))),
    h("div", { class: "grid2 results" }, left, right),
    h("p", { class: "gone", text: "That was your free analysis. Your video wasn't uploaded or saved, so these results are gone when you leave this page. FormTrackCheck.ai members keep every video and its results." }),
    joinCard(email, "Use FormTrackCheck.ai on every set"));
}

function usedStep(email) {
  show(h("section", { class: "card narrow" },
      h("h2", { text: "You've used your free analysis" }),
      h("p", { class: "muted", text: "Each email gets one free FormTrackCheck.ai analysis" + (email ? ", and " + email + " has used its one." : ".") + " Join FormTrackCheck.ai to use it on every set and keep your results." })),
    joinCard(email, "Use FormTrackCheck.ai on every set"));
}

function memberStep() {
  show(h("section", { class: "card narrow" },
    h("h2", { text: "You're already a member" }),
    h("p", { class: "muted", text: "FormTrackCheck.ai is part of your membership. Log in to use it on every set." }),
    h("a", { class: "btn go", href: "/login/" }, "Log in"),
    h("p", { class: "fine" }, "Not your email? ", h("button", { class: "btn ghost small", type: "button", onclick: () => { store.set(null); emailStep(); } }, "Use a different email"))));
}

// Christmas sale (same end as api/_rig.js): $15.99/month for anyone joining before midnight Eastern on New Year's.
const SALE = Date.now() < Date.UTC(2027, 0, 1, 5, 0, 0);
// FormTrackCheck.ai membership: $19.99/month, billed from the day you join. Email -> Stripe Checkout, as on the homepage.
function joinCard(email, title) {
  const input = h("input", { id: "join-email", type: "email", autocomplete: "email", inputmode: "email", placeholder: "you@example.com", value: email || "" });
  const btn = h("button", { class: "btn", type: "submit" }, "Join FormTrackCheck.ai");
  const msg = h("p", { class: "msg", role: "status", hidden: true });
  const form = h("form", { class: "join-form", novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const v = input.value.trim().toLowerCase();
    if (!EMAIL_RE.test(v)) { input.focus(); return say(msg, "Enter your email to join FormTrackCheck.ai.", true); }
    btn.disabled = true; say(msg, "Opening secure checkout…");
    try {
      const out = await window.ERPCheckout.start("/api/rig-checkout", { email: v });
      if (out.embedded) { btn.disabled = false; msg.hidden = true; }
    } catch (x) {
      btn.disabled = false; const j = x.data;
      if (j && j.login) return say(msg, j.error || "This email already has a membership.", false, ["/login/", "Log in"]);
      say(msg, j ? x.message : "We couldn't reach checkout. Check your connection and try again.", true);
    }
  } }, h("label", { class: "f" }, "Email", input), btn, msg);
  return h("section", { class: "card join", id: "join" },
    h("div", { class: "join-copy" },
      h("p", { class: "eyebrow", text: "FormTrackCheck.ai membership" }),
      h("h2", { text: title }),
      h("p", { class: "muted", text: "FormTrackCheck.ai on every video, workout logging, goals and habits, and your progress over time. Self-guided, on phone and desktop." }),
      h("div", { class: "price" }, SALE ? h("s", { class: "was", text: "$19.99" }) : null, h("b", { text: SALE ? "$15.99" : "$19.99" }), h("span", { text: "/ month" })),
      SALE ? h("p", { class: "sale", text: "Christmas sale: join before New Year's and keep $15.99/month for as long as you stay." }) : null,
      h("p", { class: "fine", text: "Billed monthly from the day you join, until you cancel. Cancel any time from your account and keep access to the end of the month you've paid for." })),
    h("div", { class: "join-copy" }, form,
      h("p", { class: "fine" }, "Payments are processed securely by Stripe. Want a coach instead? ", h("a", { href: "/#programs", text: "See personalized coaching" }), ".")));
}

// ---------------------------------------------------------------- start
(async function start() {
  const s = store.get();
  if (s && s.used) return usedStep(s.email);
  if (!s || !s.token) return emailStep();
  show(h("section", { class: "card narrow" }, h("p", { class: "muted", role: "status", text: "Checking your free analysis…" })));
  try {
    const { status, j } = await api({ token: s.token });
    if (j.used) { store.set({ email: s.email, used: true }); return usedStep(s.email); }
    if (j.ok) return setupStep(j.email || s.email, s.token);
    if (status === 400) { store.set(null); return emailStep(j.error || "Enter your email to start again."); }
    emailStep(j.error || "We couldn't check your free analysis. Try again in a minute.", true);
  } catch (x) { emailStep("We couldn't reach the server. Check your connection and try again.", true); }
})();
