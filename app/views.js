// Views shared by the client and coach pages.
(function () {
  "use strict";
  var M = window.MSP, h = M.h, clear = M.clear;

  // Weight used in a form video is stored in kg (form_videos.load_kg) and shown in the client's units.
  var LB = 0.45359237;
  function loadText(kg, units) { if (kg == null) return ""; var lb = units !== "metric"; return M.fmtNum(lb ? Number(kg) / LB : Number(kg)) + (lb ? " lb" : " kg"); }

  function setsTable(sets) {
    var rows = sets.slice().sort(function (a, b) { return a.position - b.position; });
    return h("div", { class: "table-scroll" }, h("table", { class: "sets" },
      h("thead", null, h("tr", null, ["Exercise", "Set", "Reps", "Weight", "RPE"].map(function (t) { return h("th", { text: t }); }))),
      h("tbody", null, rows.map(function (st, i) {
        var n = rows.slice(0, i + 1).filter(function (x) { return x.exercise === st.exercise; }).length;
        return h("tr", null,
          h("td", { text: n === 1 ? st.exercise : "" }), h("td", { class: "mono", text: n }),
          h("td", { class: "mono", text: st.reps == null ? "–" : st.reps }),
          h("td", { class: "mono", text: st.unit === "bw" ? "BW" + (st.weight ? " +" + M.fmtNum(st.weight) : "") : st.weight == null ? "–" : M.fmtNum(st.weight) + " " + st.unit }),
          h("td", { class: "mono", text: st.rpe == null ? "–" : st.rpe }));
      }))));
  }

  function workoutList(workouts, opts) {
    opts = opts || {};
    if (!workouts.length) return h("div", { class: "empty", text: opts.emptyText || "No sessions logged yet." });
    return h("div", { class: "list" }, workouts.map(function (w, idx) {
      var exercises = Array.from(new Set((w.workout_sets || []).map(function (s) { return s.exercise; })));
      return h("details", { class: "workout", open: idx === 0 },
        h("summary", null, h("span", null, h("b", { text: w.title }), h("span", { class: "muted", text: " · " + exercises.length + " exercise" + (exercises.length === 1 ? "" : "s") })), h("span", { class: "mono muted", text: M.fmtDate(w.performed_on) })),
        h("div", { class: "body" }, setsTable(w.workout_sets || []),
          w.notes ? h("p", null, h("b", { text: "Notes: " }), w.notes) : null,
          opts.onDelete && (!opts.canDelete || opts.canDelete(w)) ? h("div", { class: "actions" }, h("button", { class: "btn ghost small", type: "button", onclick: function () { opts.onDelete(w); } }, "Delete session")) : null));
    }));
  }

  function progressCard(workouts) {
    var names = {}; workouts.forEach(function (w) { (w.workout_sets || []).forEach(function (s) { if (s.weight != null && s.unit !== "bw") names[s.exercise] = (names[s.exercise] || 0) + 1; }); });
    var list = Object.keys(names).sort(function (a, b) { return names[b] - names[a]; });
    if (!list.length) return null;
    var sel = h("select", { id: "progress-exercise", "aria-label": "Exercise" }, list.map(function (n) { return h("option", { value: n, text: n }); }));
    var holder = h("div");
    function render() { var pts = M.progressPoints(workouts, sel.value); clear(holder).appendChild(M.lineChart(pts, { unit: pts.length ? pts[pts.length - 1].unit : "", label: "Best set weight per session for " + sel.value })); }
    sel.addEventListener("change", render); render();
    return h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", { text: "Progress" }), h("div", { style: "min-width:180px" }, sel)),
      h("p", { class: "muted", text: "Heaviest set per session." }), holder);
  }

  // Form check in 4 steps (FormTrackCheck.ai is upload only: no live or in-app recording):
  // 1. the filming guidelines, right above the button  2. upload the video (saved to the profile in the background)
  // 3. line the sample figure up on the body and place its 3 joints (app/align.js)  4. assess form: the angle at the
  // bottom of a rep against the movement's standard, plus its checklist. Automatic tracking is an optional extra.
  var MOVE_NAMES = { squat: "Squat", hinge: "Hinge", lunge: "Lunge", hpush: "Horizontal push", vpush: "Vertical push", hpull: "Horizontal pull", vpull: "Vertical pull" };
  // one line for a lined-up assessment: "Elbow 66° · full depth"
  function manualText(m) {
    if (!m) return "";
    if (m.placed === false) return (m.name || MOVE_NAMES[m.move] || "Lined up") + " · dots not placed";
    if (m.angle == null) return "";
    return (m.joint || "Angle") + " " + Math.round(m.angle) + "° · " + (m.full ? (m.open ? "full extension" : "full depth") : (m.open ? "not full extension" : "not full depth"));
  }
  // In form_videos.tracking: lineup = the lined-up assessment (app/align.js); coach_review === false = the client
  // didn't ask for a coach review. (manual is the automatic tracker's own record of joints moved by hand.)
  // Both survive when the tracking is replaced by automatic tracking or corrections.
  function keep(from, to) {
    if (from && from.lineup && !to.lineup) to.lineup = from.lineup;
    if (from && from.coach_review === false) to.coach_review = false;
    return to;
  }
  function withLineup(t, lineup) { return Object.assign({ v: 1 }, t || {}, { lineup: lineup }); }
  // Coaching clients: every video gets a coach review unless they turn it off
  var REVIEW_ETA = "within 24 hours";
  function reviewOff(v) { return !!(v.tracking && v.tracking.coach_review === false); }
  function hasAssessment(v) { return !!(v.tracking && (v.tracking.lineup || v.tracking.findings)); }
  var PLACEHOLDER = "FormTrackCheck.ai"; // a video's saved name until its movement is known
  // Videos saved under the product's earlier name still count as unnamed: they show today's name and take the
  // movement once it is picked or found.
  var OLD_PLACEHOLDERS = ["PerfectForm.Ai", "FormTrackCheck.Ai"];
  function unnamed(n) { return n === PLACEHOLDER || OLD_PLACEHOLDERS.indexOf(n) >= 0; }
  function videoName(v) { return unnamed(v.exercise) ? PLACEHOLDER : v.exercise; }
  // Writes to a video's tracking go one after another, each built on the latest saved tracking (from this page,
  // whichever copy of the row made it), so a line-up saved while FormTrackCheck.ai is writing doesn't drop either one.
  // A freshly loaded list replaces that base (see videoSection), so changes saved elsewhere aren't written over.
  // opt: exercise (set it), name (only while the video is still named FormTrackCheck.ai), track (status uploaded ->
  // tracked). Those two are checked on the server, since this copy of the row may be older than a coach's review.
  var writes = {}, latest = {}, pending = {}, seen = new WeakSet(), noop = function () {};
  function writeTracking(sb, row, build, opt) {
    opt = opt || {};
    pending[row.id] = (pending[row.id] || 0) + 1;
    var p = (writes[row.id] || Promise.resolve()).catch(noop).then(async function () {
      var t = build(row.id in latest ? latest[row.id] : row.tracking);
      var f = { tracking: t }; if (opt.exercise) f.exercise = opt.exercise;
      M.check(await sb.from("form_videos").update(f).eq("id", row.id));
      latest[row.id] = t; Object.assign(row, f);
      if (opt.track && row.status === "uploaded") { M.check(await sb.from("form_videos").update({ status: "tracked" }).eq("id", row.id).eq("status", "uploaded")); row.status = "tracked"; }
      if (opt.name && !opt.exercise && unnamed(row.exercise)) { M.check(await sb.from("form_videos").update({ exercise: opt.name }).eq("id", row.id).eq("exercise", row.exercise)); row.exercise = opt.name; }
      return t;
    });
    writes[row.id] = p;
    p.catch(noop).then(function () { pending[row.id]--; });
    return p;
  }
  // runs fn once this video's tracking writes are done (a Save waiting on the upload is queued a moment after it)
  function afterWrites(id, fn) { setTimeout(function () { Promise.resolve(writes[id]).catch(noop).then(fn); }, 0); }
  // A page refresh (the whole list re-rendered) waits while a line-up is in progress (in the uploader, or changed
  // and not saved in the viewer) or the Form tab isn't showing, so a late upload or FormTrackCheck.ai result doesn't
  // wipe it. The last one owed runs when the line-up is done, or when the Form tab is drawn again.
  var lines = [], owed = null, shownList = null, reopen = null;
  function busy() { lines = lines.filter(function (el) { return el.isConnected; }); return lines.length > 0; }
  function hold(el) { if (lines.indexOf(el) < 0) lines.push(el); }
  function unhold(el) { lines = lines.filter(function (x) { return x !== el; }); }
  function later(fn) {
    if (!fn) return;
    if (busy() || (shownList && !shownList.isConnected)) owed = fn; else { owed = null; fn(); }
  }
  function settle() { var fn = owed; owed = null; if (fn) fn(); }
  // line-ups dropped by a redraw (no Done, no other video opened) let go of their video
  var mounted = [];
  function track(el, destroy) { mounted.push({ el: el, destroy: destroy }); }
  function sweep() { mounted = mounted.filter(function (m) { if (m.el.isConnected) return true; try { m.destroy(); } catch (e) {} return false; }); }
  // Optional automatic tracking: reads every frame on this device and counts reps. The lined-up assessment is kept.
  // move: the movement picked in the line-up, or null to let FormTrackCheck.ai find it. One check at a time on the page.
  var aiOn = null, trkMod = null;
  function aiBusy(id) {
    if (!aiOn) return false;
    M.toast(aiOn === id ? "FormTrackCheck.ai is already checking this video." : "FormTrackCheck.ai is checking another video. Try again when it's done.");
    return true;
  }
  async function runAI(sb, row, file, move, vid, btn) {
    if (aiBusy(row.id)) {
      if (vid) import("/app/tracker.js").then(function (m) { m.discard(vid); }).catch(function () {});
      return false;
    }
    aiOn = row.id;
    if (btn) btn.disabled = true;
    try {
      var mod = await import("/app/tracker.js");
      // move: the sample picked in the line-up. One of the 7 movements, or an exercise built on one: that keeps
      // its own name and standard (a Romanian deadlift is a hinge checked at 110°).
      var smp = move ? (await import("/app/move-guide.js")).sampleOf(move) : null;
      var res = smp && MOVE_NAMES[smp.move] ? mod.resolveExercise(smp.major ? "" : smp.name, { move: smp.move }) : null;
      M.status("FormTrackCheck.ai: opening the video…", 0);
      var tracking = await mod.analyze(file, res ? res.name : "", function (p, label) {
        M.status("FormTrackCheck.ai: " + String(label || "reading the video").replace(/^Setting up FormTrackCheck\.(?:ai|Ai) to your video/, "reading the video") + "…", p);
      }, Object.assign(res ? { cfg: res.cfg } : {}, vid ? { video: vid } : {}));
      // a video still named FormTrackCheck.ai takes the movement that was picked or found
      var name = smp && !smp.major ? smp.name : tracking.cfg && MOVE_NAMES[tracking.cfg.move];
      await writeTracking(sb, row, function (cur) { return keep(cur, tracking); }, { track: true, name: name });
      var n = tracking.metrics.reps;
      M.status(null); M.toast("FormTrackCheck.ai tracked " + n + " rep" + (n === 1 ? "" : "s") + (tracking.truncated ? " (the first 60 seconds)" : "") + ". Open the video to see each one.");
      return true;
    } catch (ex) {
      var why = ex && typeof ex.message === "string" && /video|formtrackcheck|film|frame/i.test(ex.message) ? " " + ex.message : "";
      M.status(null); M.toast("FormTrackCheck.ai couldn't track this video. Your line-up is kept." + why);
      return false;
    } finally { aiOn = null; if (btn) btn.disabled = false; }
  }

  function videoUploader(sb, clientId, onSaved, opts) {
    opts = opts || {};
    var who = opts.clientName ? opts.clientName + "'s" : "your";
    var trk = null; // app/tracker.js, loaded once a video is picked (only needed for the optional automatic check)
    // the video being lined up: { file, url, review, up (upload -> row), state ("busy" | "done" | "fail"), al (aligner) }
    var cur = null, stepN = 1, swept = false;
    var steps = h("ol", { class: "pf-steps", "aria-label": "Form check steps" }, ["Guidelines", "Upload", "Line up", "Assess form"].map(function (s, i) {
      return h("li", { "data-step": String(i + 1) }, h("b", { text: String(i + 1) }), h("span", { text: s }));
    }));
    function at(n) {
      stepN = n;
      var up = n > 2 && cur ? cur.state : null;
      Array.prototype.forEach.call(steps.children, function (li) {
        var k = +li.getAttribute("data-step"); li.className = k < n ? "done" : k === n ? "now" : "";
        // step 2 shows the upload as it is while the client lines the video up
        if (k === 2) { if (up) li.className = up === "done" ? "done" : up === "busy" ? "now" : ""; li.lastChild.textContent = up === "fail" ? "Upload failed" : "Upload"; }
        if (k === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
      });
    }
    // 1. the guidelines, right before the button that picks the video
    var RULES = [
      ["From the side", "Camera at hip height, side-on to the body."],
      ["Well lit", "Light from the front, not behind: no bright window or sky in the background."],
      ["Whole body in frame", "Head to feet, plus the weight, for the whole set."],
      ["Starts at the first rep", "Trim it so the video begins as the set starts. On iPhone: Photos › Edit, then drag the start."],
    ];
    var pick = h("input", { id: "fv-file", type: "file", accept: "video/mp4,video/quicktime,video/webm,video/*", "aria-label": "Choose a video" });
    pick.addEventListener("change", function () { var f = pick.files[0]; pick.value = ""; if (f) start(f); });
    // coaching clients: a coach review on top of FormTrackCheck.ai, on unless they turn it off (opts.review)
    var allow = null, reviewBox = null;
    if (opts.review) {
      allow = h("input", { id: "fv-review", type: "checkbox", checked: true });
      var allowNote = h("p", { class: "muted pf-review-off", hidden: true, text: "Off: the video is saved to your profile without a coach review. You can turn it on later from the video." });
      allow.addEventListener("change", function () { allowNote.hidden = allow.checked; reviewBox.classList.toggle("off", !allow.checked); });
      reviewBox = h("div", { class: "pf-review" },
        h("p", { class: "pf-review-h" }, h("b", { text: "Every video gets an extra expert assessment" }), h("span", { class: "pill solid", text: "Coach review · " + REVIEW_ETA })),
        h("p", { text: "On top of FormTrackCheck.ai, Emerson reviews your form and adds cues for your next session." }),
        h("label", { class: "pf-switch", for: "fv-review" }, allow, h("span", { text: "Allow coach review" })), allowNote);
    }
    var before = h("div", { class: "pf-before" },
      h("h3", { text: "Before you upload" }),
      h("ol", { class: "pf-rules" }, RULES.map(function (r) { return h("li", null, h("b", { text: r[0] }), h("span", { text: r[1] })); })),
      reviewBox,
      h("div", { class: "capture-actions" }, h("label", { class: "btn file-btn" }, "Choose video", pick)),
      h("p", { class: "consent", text: "Saved to " + who + " profile. Never used to train AI." }));
    // the sample videos and why the 7 movements, under step 1
    var guideBox = h("div", { class: "ex-guide" }, h("h3", { class: "ex-guide-h", text: "How to film your set · a sample for each exercise" })), guide = null;
    var whyBox = h("div", { class: "pf-why" });
    import("/app/move-guide.js").then(function (m) {
      var W = m.WHY;
      whyBox.append(h("h3", { text: W.title }), h("p", { class: "pf-why-lede", text: W.lede }),
        h("dl", null, W.points.map(function (pt) { return h("div", null, h("dt", { text: pt[0] }), h("dd", { text: pt[1] })); })));
    }).catch(function () {});
    import("/app/move-guide-ui.js").then(function (g) { guide = g.renderGuideTabs(guideBox, { level: 4, start: (function () { try { return localStorage.getItem("msp-last-move") || localStorage.getItem("msp-detected-move"); } catch (e) { return null; } })() || "squat", label: "Sample videos" }); }).catch(function () {});
    var extras = h("div", null, whyBox, guideBox);
    var work = h("div", { class: "pf-work", hidden: true });

    // 2. upload in the background while the client lines the sample up. A retry keeps the same path: a file that
    // was stored isn't sent again, and a row that was saved (its answer lost) isn't added twice.
    async function upload(c) {
      var file = c.file, review = c.review;
      M.status("Uploading to " + who + " profile…", 0.2);
      try {
        var ext = /mp4/.test(file.type) ? "mp4" : /webm/.test(file.type) ? "webm" : /quicktime/.test(file.type) ? "mov" : ((file.name || "").split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
        var path = c.path || (c.path = clientId + "/" + crypto.randomUUID() + "." + ext), row = null;
        if (!c.stored) {
          var st = await sb.storage.from("form-videos").upload(path, file, { contentType: file.type || "video/mp4", upsert: false });
          if (!(st.error && c.tries && /exist|duplicate/i.test(st.error.message || ""))) M.check(st);
          c.stored = true;
        }
        if (c.tries) row = M.check(await sb.from("form_videos").select("*").eq("storage_path", path).maybeSingle());
        if (!row) row = M.check(await sb.from("form_videos").insert({ client_id: clientId, storage_path: path, exercise: PLACEHOLDER, recorded_on: M.today(), status: "uploaded", tracking: review === false ? { v: 1, coach_review: false } : null }).select().single());
        M.status(null); M.toast("Video saved to " + who + " profile." + (review ? " Emerson reviews it " + REVIEW_ETA + "." : ""));
        return row;
      } catch (ex) { M.status(null); M.toast("Couldn't save the video: " + ex.message); throw ex; }
    }
    // the list is refreshed once it's saved (later: it waits for a line-up in progress, and for its writes)
    function refresh(row) { return onSaved ? function () { afterWrites(row.id, function () { onSaved(row); }); } : null; }
    function send(c) {
      c.state = "busy"; if (cur === c) at(stepN);
      c.up = upload(c);
      c.up.then(function (row) { c.state = "done"; if (cur === c) at(stepN); later(refresh(row)); }, function () { c.state = "fail"; c.tries = (c.tries || 0) + 1; if (cur === c) at(stepN); });
    }
    // the saved row; Save or Check tries a failed upload again, so the line-up isn't lost
    function ready(c) { if (c.state === "fail") send(c); return c.up; }
    function drop(c) {
      if (c.al) c.al.destroy();
      setTimeout(function () { try { URL.revokeObjectURL(c.url); } catch (e) {} }, 1000);
    }
    // Done goes back to step 1, so the guidelines come before every upload
    function doneRow() { return h("div", { class: "actions pf-done" }, h("button", { class: "btn ghost", type: "button", onclick: function () { finish(); } }, "Done")); }
    function start(file) {
      if (file.size > 200 * 1024 * 1024) return M.toast("That video is over 200 MB. Trim it to the set itself.");
      if (cur) drop(cur); // a refresh owed to the last one waits for this one
      var c = cur = { file: file, url: URL.createObjectURL(file), review: allow ? allow.checked : undefined };
      hold(work);
      if (!swept) { swept = true; track(work, function () { if (cur) { var o = cur; cur = null; drop(o); } }); }
      before.hidden = true; extras.hidden = true; work.hidden = false;
      send(c); at(3);
      clear(work);
      if (!trk) import("/app/tracker.js").then(function (m) { trk = m; }).catch(function () {});
      import("/app/align.js").then(function (A) {
        if (cur !== c) return;
        c.al = A.mountAligner(work, c.url, { who: who, type: file.type, onStep: at,
          onSave: async function (manual) {
            var row = await ready(c); // the video has to be saved first
            await writeTracking(sb, row, function (t) { return withLineup(t, manual); }, { exercise: manual.name || MOVE_NAMES[manual.move], track: true });
            c.saved = true;
            M.toast("Assessment saved: " + manualText(manual));
          },
          // optional automatic tracking: the video is opened now, while this still counts as the tap (iPhones need that).
          // The returned promise keeps Check off until it's done.
          onAI: function (move, btn) {
            var vid = trk && trk.prepare ? trk.prepare(file) : null;
            return ready(c).then(function (row) {
              return runAI(sb, row, file, move, vid, btn).then(function (ok) { if (ok) later(refresh(row)); });
            }, function () { if (trk && vid) trk.discard(vid); });
          } });
        work.appendChild(doneRow());
      }).catch(function (e) { if (cur !== c) return; work.append(h("p", { class: "error", text: "Couldn't open the line-up: " + e.message }), doneRow()); });
      root.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    // back to step 1; the list is refreshed now (with any refresh that waited), or once a pending upload lands
    function finish() {
      if (!cur) return;
      var c = cur; cur = null; unhold(work);
      drop(c);
      clear(work); work.hidden = true; before.hidden = false; extras.hidden = false; at(1);
      if (c.state === "done" && onSaved) { owed = null; return c.up.then(function (row) { refresh(row)(); }); }
      if (!busy()) settle();
    }
    at(1);
    var root = h("section", { class: "card pf-card" },
      h("div", { class: "card-head" }, h("h2", { text: opts.title || "FormTrackCheck.ai" }), h("span", { class: "pill", "data-no-gloss": true, text: "7 major movements · side view" })),
      steps, before, work, extras);
    return root;
  }

  // Video list + viewer. opts.coach enables the review box.
  function videoSection(sb, videos, opts) {
    opts = opts || {};
    // the client's units, for the weight used
    var ctx = { units: opts.units };
    var viewer = h("div", { class: "grid2", hidden: true });
    var list = h("div", { class: "card" }, h("h2", { text: opts.title || "Videos" }));
    if (!videos.length) list.appendChild(h("div", { class: "empty", text: opts.emptyText || "No videos yet." }));
    var dateEls = {}, pillEls = {};
    function dateText(v) { return M.fmtDate(v.recorded_on) + (v.load_kg != null ? " · " + loadText(v.load_kg, ctx.units) : ""); }
    // opts.review: a coaching client's videos, which get a coach review (RIG members' don't)
    function pillText(v) { return v.status === "reviewed" ? "Reviewed" : opts.review ? (reviewOff(v) ? "No coach review" : "Awaiting review") : hasAssessment(v) ? "Assessed" : "Not lined up"; }
    videos.forEach(function (v) {
      list.appendChild(h("div", { class: "video-item" },
        h("div", null, h("b", { text: videoName(v) }), (dateEls[v.id] = h("div", { class: "muted mono", text: dateText(v) }))),
        h("div", { class: "actions" }, (pillEls[v.id] = h("span", { class: "pill" + (v.status === "reviewed" ? " solid" : ""), text: pillText(v) })),
          h("button", { class: "btn ghost small", type: "button", onclick: function () { open(v); } }, "View"))));
      // rows just loaded are the newest saved tracking, unless this page is still writing to them
      if (!seen.has(v)) { seen.add(v); if (!pending[v.id]) latest[v.id] = v.tracking; }
    });
    // drawn: line-ups the last drawing dropped let go of their video, and a refresh that waited for the Form tab runs
    shownList = list;
    var again = reopen; reopen = null;
    setTimeout(function () {
      sweep();
      if (owed && !busy()) return settle();
      var w = again && videos.filter(function (x) { return x.id === again; })[0];
      if (w && list.isConnected) open(w);
    }, 0);
    // the client turns the coach review on or off for a video Emerson hasn't reviewed yet
    function reviewSwitch(v) {
      var sw = h("input", { id: "review-on-" + v.id, type: "checkbox", checked: !reviewOff(v) });
      var line = h("p", { class: "muted" });
      function say() { line.textContent = sw.checked ? "Emerson reviews it " + REVIEW_ETA + " of upload." : "Not sent for a coach review."; }
      sw.addEventListener("change", async function () {
        var on = sw.checked;
        sw.disabled = true;
        try {
          await writeTracking(sb, v, function (cur) { var t = Object.assign({ v: 1 }, cur || {}); if (on) delete t.coach_review; else t.coach_review = false; return t; });
          say(); pillEls[v.id] && (pillEls[v.id].textContent = pillText(v));
          M.toast(sw.checked ? "Sent to Emerson for review." : "Coach review turned off for this video.");
        } catch (ex) { sw.checked = !sw.checked; M.toast("Couldn't change it: " + ex.message); }
        sw.disabled = false;
      });
      say();
      return h("div", { class: "pf-review compact" }, line, h("label", { class: "pf-switch", for: "review-on-" + v.id }, sw, h("span", { text: "Allow coach review" })));
    }
    var viewAl = null, opened = 0; // the open video's aligner, and which open() is current
    async function open(v) {
      var me = ++opened;
      if (viewAl) { viewAl.destroy(); viewAl = null; }
      clear(viewer); viewer.hidden = false;
      // the last video's unsaved line-up is dropped: a refresh that waited for it runs first, then this one opens
      if (owed && !busy()) { reopen = v.id; return settle(); }
      var left = h("div", { class: "card" }), right = h("div", { class: "card" });
      viewer.append(left, right);
      var canEdit = !!(opts.coach || v.status !== "reviewed"), mod = null, refresh = function () {}, live = null;
      try {
        var signed = M.check(await sb.storage.from("form-videos").createSignedUrl(v.storage_path, 3600));
        // no automatic tracking: the line-up (sample over the video, 3 joints) is the assessment
        if (!(v.tracking && !v.tracking.failed && v.tracking.findings)) {
          var A = await import("/app/align.js");
          if (me !== opened) return; // another video was opened meanwhile
          if (canEdit && !trkMod) import("/app/tracker.js").then(function (m) { trkMod = m; }).catch(function () {});
          var al = viewAl = A.mountAligner(left, signed.signedUrl, { saved: v.tracking && v.tracking.lineup, canEdit: canEdit, who: opts.who || "your",
            move: v.tracking && v.tracking.lineup ? v.tracking.lineup.move : null,
            // changed and not saved: a page refresh waits for it
            onEdit: function () { hold(left); },
            onSave: async function (manual) {
              await writeTracking(sb, v, function (t) { return withLineup(t, manual); }, { exercise: manual.name || MOVE_NAMES[manual.move], track: true });
              pillEls[v.id] && (pillEls[v.id].textContent = pillText(v)); refresh(); M.toast("Assessment saved: " + manualText(manual));
              unhold(left); if (!busy()) settle();
            },
            // The video comes from storage, so it's downloaded as a file first. A hidden video is opened inside the
            // tap (iPhones need that) and gets the file once it's here. The returned promise keeps Check off until done.
            onAI: canEdit ? function (move, btn) {
              if (aiBusy(v.id)) return;
              var vid = trkMod && trkMod.fill ? trkMod.prepare(null) : null;
              aiOn = v.id; // one check at a time, counting the download
              return (async function () {
                var file;
                try {
                  M.status("Getting the video…", 0);
                  var link = M.check(await sb.storage.from("form-videos").createSignedUrl(v.storage_path, 600)); // the page's own link may have run out
                  var res = await fetch(link.signedUrl);
                  if (!res.ok) throw new Error("it didn't download (" + res.status + ")");
                  var blob = await res.blob(); file = new File([blob], "video", { type: blob.type || "video/mp4" });
                } catch (ex) { M.status(null); if (vid) trkMod.discard(vid); return M.toast("Couldn't get the video: " + ex.message); }
                finally { aiOn = null; }
                if (vid) trkMod.fill(vid, file);
                if (await runAI(sb, v, file, move, vid, btn)) later(opts.onChange);
              })();
            } : null });
          track(left, function () { al.destroy(); });
          return finishRight();
        }
        mod = await import("/app/tracker.js");
        // the player edits its own copy: the row's tracking changes only when corrections are saved
        var player = mod.mountPlayer(left, signed.signedUrl, v.tracking && !v.tracking.failed ? JSON.parse(JSON.stringify(v.tracking)) : null, {
          onSave: opts.coach || v.status !== "reviewed" ? async function (t) {
            t.corrected_by = opts.coach ? "coach" : "client";
            // the line-up and the coach review choice come from the saved tracking, not the player's copy
            await writeTracking(sb, v, function (cur) { var n = JSON.parse(JSON.stringify(t)); delete n.lineup; delete n.coach_review; return keep(cur, n); });
            refresh(); M.toast("Corrections saved");
          } : null,
          onChange: function (t) { live = t; refresh(); } });
        var slow = h("input", { type: "checkbox", id: "slow-" + v.id, checked: false, style: "width:auto" });
        player.setSlow(false); slow.addEventListener("change", function () { player.setSlow(slow.checked); });
        left.appendChild(h("label", { class: "actions", for: "slow-" + v.id }, slow, "Slow down the lowering phase"));
      } catch (ex) { left.appendChild(h("p", { class: "error", text: ex.message })); }
      finishRight();
     function finishRight() {
      var tr = v.tracking && !v.tracking.failed ? v.tracking : null, m = tr && tr.metrics;
      right.appendChild(h("div", { class: "card-head" }, h("h2", { text: videoName(v) }), h("span", { class: "mono muted", text: M.fmtDate(v.recorded_on) })));
      var ll = loadLine(v, function () { dateEls[v.id] && (dateEls[v.id].textContent = dateText(v)); renderFindings(); });
      if (ll) right.appendChild(ll);
      var auto = !!(tr && tr.findings);
      right.appendChild(h("p", { class: "eyebrow" }, "FormTrackCheck.ai result", auto ? h("span", { class: "ai-tag", text: "Automated" }) : null));
      var aiBox = h("div"); right.appendChild(aiBox);
      function renderFindings() {
        clear(aiBox); tr = live || (v.tracking && !v.tracking.failed ? v.tracking : null); m = tr && tr.metrics;
        var mn = v.tracking && v.tracking.lineup;
        if (mn) aiBox.appendChild(h("p", { class: "pf-manual" }, h("b", { text: manualText(mn) }), h("span", { class: "muted", text: " · lined up by hand" + (Array.isArray(mn.checked) ? " · " + mn.checked.length + " checklist item" + (mn.checked.length === 1 ? "" : "s") + " ticked" : "") })));
        if (!tr || !tr.findings) { aiBox.appendChild(h("p", { class: "muted", text: v.tracking && v.tracking.failed ? "FormTrackCheck.ai couldn't follow this video (it works best with the whole body in frame)." + (opts.review && !reviewOff(v) ? " Emerson reviews it by eye." : "") : mn ? "Automatic rep tracking wasn't run. It's optional: use Check with FormTrackCheck.ai under the video." : canEdit ? "Not lined up yet. Line the sample up on the video and place the 3 joints to measure the bottom of a rep." : "Not lined up." })); return; }
        // older analyses still hold left vs right lines, which are no longer shown
        var lr = /^(Both sides (tracked|measured)|(Left|Right)[: ]|Strength estimate|No left\/right|Left and right )|left and right aren't compared|left vs right|\(left and right\)|on the (left|right) side[;,.]/i;
        var det = [h("ul", { class: "findings" }, tr.findings.filter(function (f) { return !lr.test(f); }).map(function (f) { return h("li", null, h("span", { text: f })); }))];
        // why the end of every rep is checked (sets with reps only, not holds)
        var nReps = Array.isArray(tr.reps) ? tr.reps.length : Number(tr.reps) || 0;
        if (nReps > 0 && mod && typeof mod.FULL_RANGE_NOTE === "string" && mod.FULL_RANGE_NOTE) det.push(h("p", { class: "range-note", text: mod.FULL_RANGE_NOTE }));
        if (m) det.push(h("p", { class: "muted mono", text: "Tracked " + tr.duration + " s · confidence " + (m.confidence || "") + " (" + m.visibility + "% joint visibility)" + (tr.corrected_at ? " · corrected by " + (tr.corrected_by || "hand") : "") }));
        aiBox.appendChild(mod && typeof mod.simpleView === "function" ? mod.simpleView(tr, det, { open: false }) : h("div", null, det));
      }
      renderFindings(); refresh = renderFindings;
      right.appendChild(h("p", { class: "muted", style: "font-size:.8125rem", text: auto
        ? "FormTrackCheck.ai measurements are estimates from 2D video, not a medical assessment. They can be off when equipment hides a joint or the video isn't filmed from the side; use Configure to correct the skeleton."
        : "Line-up measurements come from where the 3 dots were placed on a 2D video, not a medical assessment. They're most accurate filmed from the side." }));
      // coach review: coaching clients' videos (and any video that already has one)
      var showReview = opts.coach || opts.review || v.status === "reviewed" || !!v.coach_notes;
      if (showReview) right.appendChild(h("p", { class: "eyebrow" }, "Coach review", v.status === "reviewed" ? h("span", { class: "ai-tag verified", text: "Coach-verified" }) : null));
      if (opts.coach) {
        if (opts.review && v.status !== "reviewed" && reviewOff(v)) right.appendChild(h("p", { class: "muted", text: (opts.clientName || "The client") + " turned coach review off for this video. You can still review it." }));
        var notes = h("textarea", { id: "review-" + v.id, placeholder: "Optional: cues for next session" }); notes.value = v.coach_notes || "";
        right.appendChild(notes);
        right.appendChild(h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: async function (e) {
          e.target.disabled = true;
          try { M.check(await sb.from("form_videos").update({ coach_notes: notes.value.trim() || null, status: "reviewed" }).eq("id", v.id)); v.coach_notes = notes.value.trim(); v.status = "reviewed"; M.toast("Review saved"); opts.onChange && opts.onChange(); }
          catch (ex) { M.toast(ex.message); }
          e.target.disabled = false;
        } }, "Mark reviewed"), h("button", { class: "btn ghost", type: "button", onclick: async function () {
          if (!confirm("Delete this video permanently?")) return;
          try { M.check(await sb.storage.from("form-videos").remove([v.storage_path])); M.check(await sb.from("form_videos").delete().eq("id", v.id)); M.toast("Video deleted"); opts.onChange && opts.onChange(); }
          catch (ex) { M.toast(ex.message); }
        } }, "Delete video")));
      } else {
        if (v.coach_notes) right.appendChild(h("p", { style: "white-space:pre-wrap", text: v.coach_notes }));
        else if (v.status === "reviewed") right.appendChild(h("p", { class: "muted", text: "Reviewed by Emerson." }));
        else if (opts.review) right.appendChild(reviewSwitch(v));
        right.appendChild(h("div", { class: "actions" }, h("button", { class: "btn ghost small", type: "button", onclick: async function () {
          if (!confirm("Delete this video and its measurements permanently?")) return;
          try { M.check(await sb.storage.from("form-videos").remove([v.storage_path])); M.check(await sb.from("form_videos").delete().eq("id", v.id)); M.toast("Video deleted"); viewer.hidden = true; opts.onChange && opts.onChange(); }
          catch (ex) { M.toast("Couldn't delete: " + ex.message); }
        } }, "Delete video")));
      }
      viewer.scrollIntoView({ behavior: "smooth", block: "start" });
     }
    }
    // Weight used for this video: editable by the coach, and by the client until the video is reviewed.
    function loadLine(v, onSaved) {
      if (!(opts.coach || v.status !== "reviewed")) return v.load_kg != null ? h("p", { class: "muted mono", text: "Weight used: " + loadText(v.load_kg, ctx.units) }) : null;
      var unit = ctx.units === "metric" ? "kg" : "lb";
      var shown = function (kg, u) { return kg == null ? "" : String(Math.round((u === "lb" ? kg / LB : kg) * 10) / 10); };
      var inp = h("input", { id: "load-" + v.id, type: "number", inputmode: "decimal", min: "0", step: "0.5", placeholder: "Blank = bodyweight", value: shown(v.load_kg, unit) });
      var us = h("select", { "aria-label": "Weight unit" }, ["kg", "lb"].map(function (u) { return h("option", { value: u, selected: u === unit, text: u }); }));
      us.addEventListener("change", function () { var n = M.num(inp.value); if (n != null) inp.value = shown(unit === "lb" ? n * LB : n, us.value); unit = us.value; });
      var btn = h("button", { class: "btn ghost small", type: "button", onclick: async function () {
        var n = M.num(inp.value), kg = n == null ? null : Math.round((unit === "lb" ? n * LB : n) * 1000) / 1000;
        if (kg != null && (kg < 0 || kg > 1000)) return M.toast("Check the weight used.");
        btn.disabled = true;
        try { M.check(await sb.from("form_videos").update({ load_kg: kg }).eq("id", v.id)); v.load_kg = kg; M.toast(kg == null ? "Weight cleared" : "Weight saved"); onSaved(); }
        catch (ex) { M.toast("Couldn't save the weight: " + ex.message); }
        btn.disabled = false;
      } }, "Save weight");
      return h("div", { class: "load-edit" }, h("label", { for: "load-" + v.id, class: "muted", text: "Weight used" }), inp, us, btn);
    }
    return h("div", { class: "list" }, viewer, list);
  }

  function goalProgress(g) {
    var s = Number(g.start_value), c = Number(g.current_value), t = Number(g.target_value);
    if (g.target_value == null || g.start_value == null || g.current_value == null || s === t) return null;
    return Math.max(0, Math.min(1, (c - s) / (t - s)));
  }

  // Log a session: exercises and sets, with "last time" hints. One unit per exercise. The draft is kept on
  // this device so nothing is lost mid-session. opts: key, workouts, saveLabel, onSave(workoutRow, sets), onCleared.
  function sessionForm(opts) {
    function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
    var key = opts.key, data = { workouts: opts.workouts };
    var draft = store(key) || { date: M.today(), title: "Session", notes: "", ex: [newEx()] };
    function newEx() { return { name: "", unit: "lb", sets: [{ reps: "", weight: "", rpe: "" }] }; }
    draft.ex.forEach(function (ex) { if (!ex.unit) ex.unit = (ex.sets[0] && ex.sets[0].unit) || "lb"; });
    var known = Array.from(new Set(data.workouts.flatMap(function (w) { return (w.workout_sets || []).map(function (s) { return s.exercise; }); }))).sort();
    var dl = h("datalist", { id: "ex-names" }, known.map(function (n) { return h("option", { value: n }); }));
    function save() { store(key, draft); }
    var blocks = h("div", { class: "list" });
    function drawBlocks() {
      clear(blocks);
      draft.ex.forEach(function (ex, xi) {
        var name = h("input", { list: "ex-names", placeholder: "Exercise", value: ex.name, "aria-label": "Exercise " + (xi + 1) });
        name.addEventListener("input", function () { ex.name = name.value; save(); });
        var last = lastTime(ex.name);
        var unit = h("select", { "aria-label": "Unit for exercise " + (xi + 1) }, ["lb", "kg", "bw"].map(function (u) { return h("option", { value: u, selected: ex.unit === u, text: u === "bw" ? "BW" : u }); }));
        unit.addEventListener("change", function () { ex.unit = unit.value; save(); });
        var rows = h("div", { class: "list", style: "gap:6px" }, h("div", { class: "set-row set-head" }, h("span"), h("span", { text: "Reps" }), h("span", { text: "Weight" }), h("span", { text: "RPE" }), h("span")));
        ex.sets.forEach(function (st, si) {
          function inp(field, attrs) { var i = h("input", Object.assign({ type: "number", inputmode: "decimal", value: st[field], "aria-label": field + " set " + (si + 1) }, attrs)); i.addEventListener("input", function () { st[field] = i.value; save(); }); return i; }
          rows.appendChild(h("div", { class: "set-row" }, h("span", { class: "n", text: si + 1 }), inp("reps", { min: "0", step: "1" }), inp("weight", { min: "0", step: "0.5" }), inp("rpe", { min: "1", max: "10", step: "0.5" }),
            h("button", { class: "x-btn", type: "button", "aria-label": "Remove set " + (si + 1), onclick: function () { ex.sets.splice(si, 1); if (!ex.sets.length) draft.ex.splice(xi, 1); save(); drawBlocks(); } }, "×")));
        });
        blocks.appendChild(h("div", { class: "ex-block" }, h("div", { class: "ex-top" }, name, unit), last ? h("p", { class: "muted mono", style: "font-size:.8125rem", text: "Last time: " + last }) : null, rows,
          h("div", { class: "actions" }, h("button", { class: "btn ghost small", type: "button", onclick: function () { var prev = ex.sets[ex.sets.length - 1] || {}; ex.sets.push({ reps: prev.reps || "", weight: prev.weight || "", rpe: "" }); save(); drawBlocks(); } }, "+ Add set"))));
      });
    }
    function lastTime(n) {
      if (!n) return ""; n = n.toLowerCase();
      for (var i = 0; i < data.workouts.length; i++) {
        var s = (data.workouts[i].workout_sets || []).filter(function (x) { return x.exercise.toLowerCase() === n; });
        if (s.length) return M.fmtDate(data.workouts[i].performed_on) + " · " + s.map(function (x) { return (x.reps == null ? "?" : x.reps) + "×" + (x.unit === "bw" ? "BW" : M.fmtNum(x.weight)); }).join(", ") + (s[0].unit !== "bw" ? " " + s[0].unit : "");
      }
      return "";
    }
    drawBlocks();
    var date = h("input", { id: "w-date", type: "date", value: draft.date }), title = h("input", { id: "w-title", value: draft.title }), notes = h("textarea", { id: "w-notes", placeholder: "How the session went, cues for next time" });
    notes.value = draft.notes;
    date.addEventListener("input", function () { draft.date = date.value; save(); }); title.addEventListener("input", function () { draft.title = title.value; save(); }); notes.addEventListener("input", function () { draft.notes = notes.value; save(); });
    var saveBtn = h("button", { class: "btn", type: "submit" }, opts.saveLabel || "Save session");
    return h("form", { class: "card", onsubmit: async function (e) {
      e.preventDefault();
      var sets = []; draft.ex.forEach(function (ex) { if (!ex.name.trim()) return; ex.sets.forEach(function (st) { if (st.reps === "" && st.weight === "") return; sets.push({ exercise: ex.name.trim(), reps: M.num(st.reps), weight: M.num(st.weight), unit: ex.unit || "lb", rpe: M.num(st.rpe) }); }); });
      if (!sets.length) return M.toast("Add at least one exercise with a set.");
      if (sets.some(function (s) { return s.rpe != null && (s.rpe < 1 || s.rpe > 10); })) return M.toast("RPE goes from 1 to 10.");
      saveBtn.disabled = true;
      try {
        await opts.onSave({ performed_on: draft.date || M.today(), title: (draft.title || "Session").trim(), notes: draft.notes.trim() || null }, sets);
        store(key, null);
      } catch (ex) { M.toast(ex.message); saveBtn.disabled = false; }
    } }, dl, h("h2", { text: "Log a session" }),
      h("div", { class: "row" }, h("label", { class: "f" }, "Date", date), h("label", { class: "f" }, "Session name", title)),
      blocks, h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: function () { draft.ex.push(newEx()); save(); drawBlocks(); } }, "+ Add exercise")),
      h("label", { class: "f" }, "Session notes", notes),
      h("div", { class: "actions" }, saveBtn, h("button", { class: "btn ghost", type: "button", onclick: function () { store(key, null); opts.onCleared(); } }, "Clear draft")));
  }

  // Saves a workout row plus its sets; removes the workout again if the sets fail.
  async function saveSession(sb, row, sets) {
    var w = M.check(await sb.from("workouts").insert(row).select().single());
    var res = await sb.from("workout_sets").insert(sets.map(function (s, i) { return Object.assign({ workout_id: w.id, position: i }, s); }));
    if (res.error) { await sb.from("workouts").delete().eq("id", w.id); throw new Error(res.error.message); }
    return w;
  }


  // The Emerson Formula: Emerson's training philosophy, shown in every member's workflow.
  var FORMULA_MOVES = ["Squat", "Hip hinge", "Horizontal push", "Vertical push", "Horizontal pull", "Vertical pull", "Core stability"];
  function formula() {
    function step(n, title, body) { return h("section", { class: "formula-step" }, h("span", { class: "formula-n", text: n }), h("div", null, h("h3", { text: title }), body)); }
    function ps(list) { return list.map(function (t) { return h("p", { text: t }); }); }
    return h("article", { class: "card formula" },
      h("p", { class: "eyebrow", text: "Note from Emerson" }),
      h("h2", { class: "formula-title", text: "The Emerson Formula" }),
      h("p", { class: "formula-tag", text: "Explore freely. Train intentionally. Progress sustainably." }),
      h("p", { text: "Fitness is both a science and a deeply personal experience. While scientific principles guide my approach, individuality is at the heart of my philosophy." }),
      h("p", { class: "formula-lead", text: "The objective is not to replicate someone else's physique, but to develop the best version of your own." }),
      step("01", "The Sandbox Phase", ps([
        "Give yourself permission to experiment. Explore different exercises, training styles and routines without the pressure of finding the perfect approach immediately.",
        "The gym should be a space for discovery, not intimidation. Learn what you enjoy, how your body responds and what fits naturally into your lifestyle."])),
      step("02", "Respect Your Individuality", [
        h("figure", { class: "formula-quote" }, h("blockquote", { text: "\u201cWhat muscle looks like on one person won't look the same on another.\u201d" }), h("figcaption", { text: "— Emerson Rocha" }))].concat(ps([
        "Every body is different. Genetics, metabolism, skeletal structure, muscular proportions and lifestyle all influence physical development.",
        "Having a naturally lean frame myself, I've learned that what works for someone else may not necessarily work for me.",
        "Embrace your natural structure and work with your body rather than against it."]))),
      step("03", "Simplify the Fundamentals", [h("p", { text: "Take a less-is-more approach by building your training around seven foundational movement patterns:" }),
        h("ul", { class: "formula-moves" }, FORMULA_MOVES.map(function (m) { return h("li", null, h("b", { text: m })); }))].concat(ps([
        "Master the fundamentals before introducing unnecessary complexity. Adapt your movements to your individual goals, preferences and capabilities."]))),
      step("04", "Progress With Intention", ps([
        "Apply progressive overload gradually and use FormTrackCheck.ai to track your performance, recognize patterns and evaluate your development each week.",
        "Respect the science, but understand that progress is individual and rarely linear.",
        "Consistency, recovery and intelligent adjustments matter more than perfection."])),
      step("05", "Master the Psychology", ps([
        "Fitness is as much a psychological journey as it is a physical one.",
        "Learn to appreciate your body throughout the process, not only when you reach your destination.",
        "Comparison is the thief of joy. Someone else's physique should never become the measuring stick for your self-worth.",
        "Your ambition to improve yourself should come from appreciation, not resentment toward who you currently are."])),
      step("06", "Build for Longevity", ps([
        "Never allow fitness to become an unnecessary source of stress. Challenge yourself, but build habits that you can realistically sustain.",
        "The ultimate goal is to develop a body you appreciate, a mindset that empowers you and a lifestyle you genuinely enjoy."])),
      h("p", { class: "formula-lead formula-close", text: "Respect the science. Embrace your individuality. Trust your progress." }),
      h("p", { class: "formula-sign", text: "— Emerson Rocha Performance" }));
  }

  // Gym terms in the FormTrackCheck.ai tab: a short definition on hover or tap (app/glossary.js), also for the
  // guide and results that are added later.
  function gloss(el) {
    import("/app/glossary.js").then(function (m) { m.glossObserve(el); }).catch(function () {});
    return el;
  }

  window.MSPViews = { gloss: gloss, formula: formula, sessionForm: sessionForm, saveSession: saveSession, setsTable: setsTable, workoutList: workoutList, progressCard: progressCard, videoUploader: videoUploader, videoSection: videoSection, goalProgress: goalProgress };
})();
