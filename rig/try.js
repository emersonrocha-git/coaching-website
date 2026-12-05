// Free PerfectForm.Ai analysis at /rig/try: one per email. The email unlocks a signed token from /api/rig-demo
// (kept in sessionStorage); the video is analyzed on this device with the portal's engine and is never
// uploaded. "done" is sent once, only after an analysis succeeds, so a video that can't be read
// doesn't use up the free try.
// Namespace import on purpose: engine versions differ in their optional exports (FULL_RANGE_NOTE),
// and a named import of a missing one would stop the whole page.
import * as T from "/app/tracker.js";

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
  // Smart exercise entry (any name; library names match exactly, others are read for keywords) + the library.
  const groups = T.EXERCISE_GROUPS || {};
  const ex = h("input", { id: "try-exercise", list: "try-exercise-list", autocomplete: "off", placeholder: "Type or pick an exercise, e.g. Back squat" });
  const dl = h("datalist", { id: "try-exercise-list" }, Object.keys(groups).flatMap((g) => groups[g].map((n) => h("option", { value: n }))));
  const lib = h("select", { id: "try-library", "aria-label": "Browse the exercise library" }, h("option", { value: "", text: "Or browse the library" }),
    Object.keys(groups).map((g) => h("optgroup", { label: g }, groups[g].map((n) => h("option", { value: n, text: n })))));
  const info = h("p", { class: "muted", "aria-live": "polite" });
  const resolved = () => T.resolveExercise(ex.value);
  function update() {
    const name = ex.value.trim(), r = name ? resolved() : null;
    const what = r && r.cfg && typeof T.describe === "function" ? T.describe(r.cfg) + "." : "";
    info.textContent = !name ? "Pick the exercise so PerfectForm.Ai knows which joint to measure." :
      r.how === "unsupported" ? "PerfectForm.Ai can't measure this movement yet. It reads elbows, shoulders, hips and knees, so pick another exercise." :
      !r.cfg ? "PerfectForm.Ai doesn't know this one yet. Pick the closest exercise from the library." :
      (r.how === "guessed" ? "Recognised from the name. " : "") + what;
    ready();
  }
  ex.addEventListener("input", update);
  lib.addEventListener("change", () => { if (!lib.value) return; ex.value = lib.value; lib.value = ""; update(); });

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
  const progLabel = h("span", { text: "Loading PerfectForm.Ai" }), progPct = h("span", { text: "0%" }), bar = h("i");
  const prog = h("div", { class: "prog", hidden: true, role: "status" }, h("div", { class: "prog-row" }, progLabel, progPct),
    h("div", { class: "progress" }, bar), h("p", { class: "fine", text: "Keep this page open and on screen until it finishes." }));
  function ready() { const r = ex.value.trim() ? resolved() : null; go.disabled = busy || !(file && r && r.cfg); }

  const other = h("button", { class: "btn ghost small", type: "button", onclick: () => { if (busy) return; store.set(null); emailStep(); } }, "Use a different email");
  const hint = h("p", { class: "fine", text: "It takes a minute or two and runs on this device. Your free analysis only counts once it finishes." });
  let busy = false;
  const fields = [ex, lib, pick, other];
  function setBusy(on) {
    busy = on; fields.forEach((x) => { x.disabled = on; }); prog.hidden = !on; go.hidden = on; hint.hidden = on; ready();
    if (on) { bar.style.width = "0%"; progPct.textContent = "0%"; progLabel.textContent = "Loading PerfectForm.Ai"; }
  }
  go.addEventListener("click", async () => {
    const r = resolved();
    if (busy || !file || !r.cfg) return;
    setBusy(true); say(runMsg, "");
    let tracking;
    try {
      tracking = await T.analyze(file, r.name, (p, label) => {
        const pct = Math.max(0, Math.min(100, Math.round((p || 0) * 100)));
        bar.style.width = pct + "%"; progPct.textContent = pct + "%";
        if (label) progLabel.textContent = label;
      }, { duration: secs || undefined, cfg: r.cfg });
    } catch (x) {
      setBusy(false);
      // the engine's own messages are written for people ("Film with your whole body in frame"); anything else isn't
      const why = x && typeof x.message === "string" && /video|form\.ai|frame/i.test(x.message) ? x.message.replace(/^form\.ai/, "PerfectForm.Ai") : "PerfectForm.Ai couldn't analyze this video.";
      return say(runMsg, why + " Your free analysis hasn't been used, so you can try another video.", true);
    }
    // Success: the free analysis now counts. Sent once; the results show without waiting for it.
    store.set({ token, email, used: true });
    api({ token, done: true, exercise: r.name }, true).catch(() => {});
    resultsStep(email, r.name, file, tracking);
  });

  show(h("section", { class: "card narrow" },
      h("div", { class: "who-line" }, h("span", null, "Free analysis for ", h("b", { text: email })), other),
      h("div", { class: "step-head" }, h("span", { class: "n", text: "1" }), h("h2", { text: "Pick the exercise" })),
      h("label", { class: "f" }, "Exercise", ex), dl, lib, info,
      h("div", { class: "step-head" }, h("span", { class: "n", text: "2" }), h("h2", { text: "Choose a video" })),
      h("p", { class: "muted", text: "One set, up to 60 seconds. Film facing the camera with your whole body in frame and good light." }),
      h("div", { class: "file-row" }, h("label", { class: "btn ghost file-btn" }, pickLabel, pick), fileName, fileMsg),
      go, prog, runMsg, hint));
  update();
}

function resultsStep(email, name, file, tracking) {
  const url = URL.createObjectURL(file);
  const left = h("div", { class: "card" }), right = h("div", { class: "card" });
  try {
    const player = T.mountPlayer(left, url, tracking, { lockedText: "Rig changes aren't saved on a free analysis.", onChange: () => renderFindings() });
    if (player && typeof player.setSlow === "function") {
      const slow = h("input", { type: "checkbox", id: "try-slow", style: "width:auto" });
      player.setSlow(false); slow.addEventListener("change", () => player.setSlow(slow.checked));
      left.appendChild(h("label", { class: "actions", for: "try-slow" }, slow, "Slow down the lowering phase"));
    }
  } catch (x) { left.appendChild(h("p", { class: "msg err", text: "Playback couldn't start in this browser. Your results are below." })); }

  const aiBox = h("div", { style: "display:grid;gap:12px" });
  function renderFindings() {
    clear(aiBox);
    const f = tracking.findings || [], m = tracking.metrics;
    aiBox.append(f.length ? h("ul", { class: "findings" }, f.map((x) => h("li", null, h("span", { text: x })))) : h("p", { class: "muted", text: "PerfectForm.Ai tracked the video but has no notes on this set." }));
    if (m) {
      const both = tracking.sides && tracking.sides.left && tracking.sides.right && tracking.imbalance && tracking.imbalance.status === "ok";
      aiBox.append(h("p", { class: "muted mono", style: "font-size:.8125rem", text: "Tracked " + tracking.duration + " s " + (both ? "on both sides" : "on the " + tracking.side + " side") + " · confidence " + (m.confidence || "") + " (" + m.visibility + "% joint visibility)" }));
    }
  }
  renderFindings();
  right.append(h("p", { class: "eyebrow" }, "PerfectForm.Ai observations", h("span", { class: "ai-tag", text: "Automated" })), aiBox);
  if (typeof T.FULL_RANGE_NOTE === "string" && T.FULL_RANGE_NOTE && !(tracking.cfg && tracking.cfg.hold)) right.append(h("p", { class: "range-note", text: T.FULL_RANGE_NOTE }));
  right.append(h("p", { class: "fine", text: "PerfectForm.Ai measurements are estimates from 2D video, not a medical assessment. They can be off when equipment hides a joint or the camera angle doesn't suit the movement." }));

  show(h("div", { class: "card-head" }, h("div", { style: "display:grid;gap:6px" }, h("p", { class: "eyebrow", text: "Your free analysis" }), h("h2", { text: name }))),
    h("div", { class: "grid2 results" }, left, right),
    h("p", { class: "gone", text: "That was your free analysis. Your video wasn't uploaded or saved, so these results are gone when you leave this page. RIG members keep every video and its results." }),
    joinCard(email, "Use PerfectForm.Ai on every set"));
}

function usedStep(email) {
  show(h("section", { class: "card narrow" },
      h("h2", { text: "You've used your free analysis" }),
      h("p", { class: "muted", text: "Each email gets one free PerfectForm.Ai analysis" + (email ? ", and " + email + " has used its one." : ".") + " Join RIG to run PerfectForm.Ai on every set and keep your results." })),
    joinCard(email, "Use PerfectForm.Ai on every set"));
}

function memberStep() {
  show(h("section", { class: "card narrow" },
    h("h2", { text: "You're already a member" }),
    h("p", { class: "muted", text: "PerfectForm.Ai is part of your membership. Log in to use it on every set." }),
    h("a", { class: "btn go", href: "/login/" }, "Log in"),
    h("p", { class: "fine" }, "Not your email? ", h("button", { class: "btn ghost small", type: "button", onclick: () => { store.set(null); emailStep(); } }, "Use a different email"))));
}

// RIG: $19.99/month, billed from the day you join. Email -> Stripe Checkout, as on the homepage.
function joinCard(email, title) {
  const input = h("input", { id: "join-email", type: "email", autocomplete: "email", inputmode: "email", placeholder: "you@example.com", value: email || "" });
  const btn = h("button", { class: "btn", type: "submit" }, "Join RIG");
  const msg = h("p", { class: "msg", role: "status", hidden: true });
  const form = h("form", { class: "join-form", novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const v = input.value.trim().toLowerCase();
    if (!EMAIL_RE.test(v)) { input.focus(); return say(msg, "Enter your email to join RIG.", true); }
    btn.disabled = true; say(msg, "Opening secure checkout…");
    try {
      const r = await fetch("/api/rig-checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: v }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.url) return location.assign(j.url);
      btn.disabled = false;
      if (j.login) return say(msg, j.error || "This email already has a membership.", false, ["/login/", "Log in"]);
      say(msg, j.error || "We couldn't start checkout. Try again in a minute.", true);
    } catch (x) { btn.disabled = false; say(msg, "We couldn't reach checkout. Check your connection and try again.", true); }
  } }, h("label", { class: "f" }, "Email", input), btn, msg);
  return h("section", { class: "card join", id: "join" },
    h("div", { class: "join-copy" },
      h("p", { class: "eyebrow", text: "RIG membership" }),
      h("h2", { text: title }),
      h("p", { class: "muted", text: "PerfectForm.Ai on every video, workout logging, goals and habits, and your progress over time. Self-guided, on phone and desktop." }),
      h("div", { class: "price" }, h("b", { text: "$19.99" }), h("span", { text: "/ month" })),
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
