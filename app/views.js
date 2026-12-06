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

  // Upload a set (PerfectForm.Ai is upload only: no live or in-app recording). The simple process: upload the video,
  // PerfectForm.Ai sets itself up to it (finds the movement among the 7), then checks form and depth. The video is
  // saved to the client's profile first (so it's there instantly), then the measurements are attached.
  // onSaved() is called after each step so the list refreshes.
  function videoUploader(sb, clientId, onSaved, opts) {
    opts = opts || {};
    var mod = null;
    // Auto-detect by default; the 7 movements below it override it (no free typing).
    var MOVE_LIST = [["squat", "Squat"], ["hinge", "Hinge"], ["lunge", "Lunge"], ["hpush", "Horizontal push"], ["vpush", "Vertical push"], ["hpull", "Horizontal pull"], ["vpull", "Vertical pull"]];
    var PLACEHOLDER = "PerfectForm.Ai"; // the saved name until the movement is read from the video
    try { var lastMove = localStorage.getItem("msp-last-move"); } catch (e) {}
    var exSel = h("select", { id: "fv-exercise", "aria-label": "Movement" },
      [h("option", { value: "", text: "Auto-detect (recommended)" })].concat(MOVE_LIST.map(function (m) { return h("option", { value: m[0], text: m[1] }); })));
    if (lastMove && MOVE_LIST.some(function (m) { return m[0] === lastMove; })) exSel.value = lastMove;
    var exInfo = h("p", { class: "muted ex-info", "aria-live": "polite" });
    function resolved() { return mod && exSel.value ? mod.resolveExercise("", { move: exSel.value }) : null; }
    // Sample videos below the Upload button (so they stay on the first screen): all 7 movements as tabs,
    // each without and with PerfectForm.Ai, plus the flexion point, checklist and setup. Always shown; it follows
    // a picked movement, or the movement read from the last upload.
    var guideBox = h("div", { class: "ex-guide" }, h("h3", { class: "ex-guide-h", text: "How to film your set · a sample for each movement" })), guide = null;
    // Why the 7, from the side, at full range: shown only here, in the PerfectForm.Ai tab, above the samples.
    var whyBox = h("div", { class: "pf-why" });
    import("/app/move-guide.js").then(function (m) {
      var W = m.WHY;
      whyBox.append(h("h3", { text: W.title }), h("p", { class: "pf-why-lede", text: W.lede }),
        h("dl", null, W.points.map(function (pt) { return h("div", null, h("dt", { text: pt[0] }), h("dd", { text: pt[1] })); })));
    }).catch(function () {});
    import("/app/move-guide-ui.js").then(function (g) { guide = g.renderGuideTabs(guideBox, { level: 4, start: exSel.value || (function () { try { return localStorage.getItem("msp-detected-move"); } catch (e) { return null; } })() || "squat", label: "Sample videos for the 7 movements" }); }).catch(function () {});
    function showInfo() {
      var r = resolved();
      if (guide && r) guide.select(r.move);
      exInfo.textContent = r ? "Full depth: " + mod.stdOf(r.cfg) + "." : "";
      exInfo.hidden = !r;
    }
    import("/app/tracker.js").then(function (m) { mod = m; showInfo(); });
    exSel.addEventListener("change", function () {
      showInfo();
      // only a movement picked by hand is remembered; Auto-detect clears it
      try { if (exSel.value) localStorage.setItem("msp-last-move", exSel.value); else localStorage.removeItem("msp-last-move"); } catch (e) {}
    });
    var pick = h("input", { id: "fv-file", type: "file", accept: "video/mp4,video/quicktime,video/webm,video/*", "aria-label": "Upload a video" });
    pick.addEventListener("change", function () { var f = pick.files[0]; pick.value = ""; if (f) process(f); });

    async function process(file) {
      var who = opts.clientName ? opts.clientName + "'s" : "your";
      if (file.size > 200 * 1024 * 1024) return M.toast("That video is over 200 MB. Trim it to the set itself.");
      // start opening the video now, while this still counts as the tap that picked it (iPhones need that)
      var vid = mod && mod.prepare ? mod.prepare(file) : null;
      var row;
      if (!mod) mod = await import("/app/tracker.js");
      // a movement picked by hand is used as is; otherwise PerfectForm.Ai reads it from the video
      var res = exSel.value ? mod.resolveExercise("", { move: exSel.value }) : null;
      var exercise = res ? mod.MOVES[res.move].name : PLACEHOLDER;
      try {
        M.status("Uploading to " + who + " profile…", 0.1);
        var ext = /mp4/.test(file.type) ? "mp4" : /webm/.test(file.type) ? "webm" : /quicktime/.test(file.type) ? "mov" : ((file.name || "").split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
        var path = clientId + "/" + crypto.randomUUID() + "." + ext;
        M.check(await sb.storage.from("form-videos").upload(path, file, { contentType: file.type || "video/mp4", upsert: false }));
        var ins = { client_id: clientId, storage_path: path, exercise: exercise, recorded_on: M.today(), status: "uploaded" };
        var saved = await sb.from("form_videos").insert(ins).select().single();
        row = M.check(saved);
        M.status("Saved. Setting up PerfectForm.Ai to " + who + " video…", 0.3);
        onSaved && onSaved(row);
      } catch (ex) { if (mod && mod.discard) mod.discard(vid); M.status(null); return M.toast("Couldn't save the video: " + ex.message); }
      try {
        var tracking = await mod.analyze(file, res ? exercise : "", function (p, label) { M.status("Saved. " + (label || "Setting up PerfectForm.Ai to the video").replace("your video", "the video") + "…", 0.3 + p * 0.65); }, Object.assign(res ? { cfg: res.cfg } : {}, vid ? { video: vid } : {}));
        // auto-detect: the saved name becomes the movement read from the video
        var upd = { tracking: tracking, status: "tracked" }, mv = !res && tracking.cfg && tracking.cfg.move && mod.MOVES[tracking.cfg.move];
        if (mv) { upd.exercise = mv.name; row.exercise = mv.name; }
        if (!res && !mv) { upd.exercise = "Unknown movement"; row.exercise = upd.exercise; }
        M.check(await sb.from("form_videos").update(upd).eq("id", row.id));
        if (mv) { try { localStorage.setItem("msp-detected-move", tracking.cfg.move); } catch (e) {} if (guide) guide.select(tracking.cfg.move); }
        var n = tracking.metrics.reps;
        M.status(null); M.toast((!res && !mv ? n + " rep" + (n === 1 ? "" : "s") + " counted. It didn't look like one of the 7 movements, so depth wasn't checked." : (mv ? mv.name + ": " : "Form checked: ") + n + " rep" + (n === 1 ? "" : "s")) + (tracking.truncated ? ". Only the first 60 seconds were checked." : ""));
      } catch (ex) {
        // the engine's own messages are written for people ("Film from the side…"); anything else isn't
        var why = ex && typeof ex.message === "string" && /video|perfectform|film|frame/i.test(ex.message) ? " " + ex.message : "";
        M.status(null); M.toast("Video saved, but PerfectForm.Ai couldn't read it." + why);
        try { await sb.from("form_videos").update({ tracking: { v: 1, failed: true, reason: String(ex.message || ex).slice(0, 200) }, status: "tracked" }).eq("id", row.id); } catch (e) {}
      }
      onSaved && onSaved(row);
    }

    return h("section", { class: "card" },
      h("div", { class: "card-head" }, h("h2", { text: opts.title || "PerfectForm.Ai" }), h("span", { class: "pill", "data-no-gloss": true, text: "7 major movements · side view" })),
      h("p", { class: "muted fv-steps", text: opts.clientName ? "Upload a video of one of " + opts.clientName + "'s sets, filmed from the side. PerfectForm.Ai sets itself up to the video, then checks form and depth." : "Upload a video of one set filmed from the side. PerfectForm.Ai sets itself up to your video, then checks your form and depth." }),
      h("div", { class: "capture-actions" }, h("label", { class: "btn file-btn" }, "Upload a video", pick)),
      h("label", { class: "f" }, "Movement", exSel), exInfo,
      h("p", { class: "consent", text: "Analyzed on this device and saved to " + (opts.clientName ? opts.clientName + "'s" : "your") + " profile. Never used to train AI." }),
      whyBox, guideBox);
  }

  // Video list + viewer. opts.coach enables the review box.
  function videoSection(sb, videos, opts) {
    opts = opts || {};
    // the client's units, for the weight used
    var ctx = { units: opts.units };
    var viewer = h("div", { class: "grid2", hidden: true });
    var list = h("div", { class: "card" }, h("h2", { text: opts.title || "Videos" }));
    if (!videos.length) list.appendChild(h("div", { class: "empty", text: opts.emptyText || "No videos yet." }));
    var dateEls = {};
    function dateText(v) { return M.fmtDate(v.recorded_on) + (v.load_kg != null ? " · " + loadText(v.load_kg, ctx.units) : ""); }
    videos.forEach(function (v) {
      list.appendChild(h("div", { class: "video-item" },
        h("div", null, h("b", { text: v.exercise }), (dateEls[v.id] = h("div", { class: "muted mono", text: dateText(v) }))),
        h("div", { class: "actions" }, h("span", { class: "pill" + (v.status === "reviewed" ? " solid" : ""), text: v.status === "reviewed" ? "Reviewed" : v.status === "uploaded" && !v.tracking ? "Saved · tracking" : "Awaiting review" }),
          h("button", { class: "btn ghost small", type: "button", onclick: function () { open(v); } }, "View"))));
    });
    async function open(v) {
      clear(viewer); viewer.hidden = false;
      var left = h("div", { class: "card" }), right = h("div", { class: "card" });
      viewer.append(left, right);
      try {
        var signed = M.check(await sb.storage.from("form-videos").createSignedUrl(v.storage_path, 3600));
        var mod = await import("/app/tracker.js");
        var player = mod.mountPlayer(left, signed.signedUrl, v.tracking && !v.tracking.failed ? v.tracking : null, {
          onSave: opts.coach || v.status !== "reviewed" ? async function (t) { t.corrected_by = opts.coach ? "coach" : "client"; M.check(await sb.from("form_videos").update({ tracking: t }).eq("id", v.id)); v.tracking = t; renderFindings(); M.toast("Corrections saved"); } : null,
          onChange: function () { renderFindings(); } });
        var slow = h("input", { type: "checkbox", id: "slow-" + v.id, checked: false, style: "width:auto" });
        player.setSlow(false); slow.addEventListener("change", function () { player.setSlow(slow.checked); });
        left.appendChild(h("label", { class: "actions", for: "slow-" + v.id }, slow, "Slow down the lowering phase"));
      } catch (ex) { left.appendChild(h("p", { class: "error", text: ex.message })); }
      var tr = v.tracking && !v.tracking.failed ? v.tracking : null, m = tr && tr.metrics;
      right.appendChild(h("div", { class: "card-head" }, h("h2", { text: v.exercise }), h("span", { class: "mono muted", text: M.fmtDate(v.recorded_on) })));
      var ll = loadLine(v, function () { dateEls[v.id] && (dateEls[v.id].textContent = dateText(v)); renderFindings(); });
      if (ll) right.appendChild(ll);
      right.appendChild(h("p", { class: "eyebrow" }, "PerfectForm.Ai result", h("span", { class: "ai-tag", text: "Automated" })));
      var aiBox = h("div"); right.appendChild(aiBox);
      function renderFindings() {
        clear(aiBox); tr = v.tracking && !v.tracking.failed ? v.tracking : null; m = tr && tr.metrics;
        if (!tr || !tr.findings) { aiBox.appendChild(h("p", { class: "muted", text: v.tracking && v.tracking.failed ? "PerfectForm.Ai couldn't follow this video (it works best with the whole body in frame). Emerson reviews it by eye." : v.tracking ? "Tracking is still running. Refresh in a moment." : "This video wasn't analyzed by PerfectForm.Ai. Emerson reviews it by eye." })); return; }
        // older analyses still hold left vs right lines, which are no longer shown
        var lr = /^(Both sides (tracked|measured)|(Left|Right)[: ]|Strength estimate|No left\/right|Left and right )|left and right aren't compared|left vs right|\(left and right\)|on the (left|right) side[;,.]/i;
        var det = [h("ul", { class: "findings" }, tr.findings.filter(function (f) { return !lr.test(f); }).map(function (f) { return h("li", null, h("span", { text: f })); }))];
        // why the end of every rep is checked (sets with reps only, not holds)
        var nReps = Array.isArray(tr.reps) ? tr.reps.length : Number(tr.reps) || 0;
        if (nReps > 0 && mod && typeof mod.FULL_RANGE_NOTE === "string" && mod.FULL_RANGE_NOTE) det.push(h("p", { class: "range-note", text: mod.FULL_RANGE_NOTE }));
        if (m) det.push(h("p", { class: "muted mono", text: "Tracked " + tr.duration + " s · confidence " + (m.confidence || "") + " (" + m.visibility + "% joint visibility)" + (tr.corrected_at ? " · corrected by " + (tr.corrected_by || "hand") : "") }));
        aiBox.appendChild(mod && typeof mod.simpleView === "function" ? mod.simpleView(tr, det, { open: false }) : h("div", null, det));
      }
      renderFindings();
      right.appendChild(h("p", { class: "muted", style: "font-size:.8125rem", text: "PerfectForm.Ai measurements are estimates from 2D video, not a medical assessment. They can be off when equipment hides a joint or the video isn't filmed from the side; use Configure to correct the skeleton. Emerson checks every video." }));
      right.appendChild(h("p", { class: "eyebrow" }, "Coach review", v.status === "reviewed" ? h("span", { class: "ai-tag verified", text: "Coach-verified" }) : null));
      if (opts.coach) {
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
        right.appendChild(v.coach_notes ? h("p", { style: "white-space:pre-wrap", text: v.coach_notes }) : h("p", { class: "muted", text: "Emerson hasn't reviewed this one yet." }));
        right.appendChild(h("div", { class: "actions" }, h("button", { class: "btn ghost small", type: "button", onclick: async function () {
          if (!confirm("Delete this video and its measurements permanently?")) return;
          try { M.check(await sb.storage.from("form-videos").remove([v.storage_path])); M.check(await sb.from("form_videos").delete().eq("id", v.id)); M.toast("Video deleted"); viewer.hidden = true; opts.onChange && opts.onChange(); }
          catch (ex) { M.toast("Couldn't delete: " + ex.message); }
        } }, "Delete video")));
      }
      viewer.scrollIntoView({ behavior: "smooth", block: "start" });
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
        "Apply progressive overload gradually and use PerfectForm.Ai to track your performance, recognize patterns and evaluate your development each week.",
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

  // Gym terms in the PerfectForm.Ai tab: a short definition on hover or tap (app/glossary.js), also for the
  // guide and results that are added later.
  function gloss(el) {
    import("/app/glossary.js").then(function (m) { m.glossObserve(el); }).catch(function () {});
    return el;
  }

  window.MSPViews = { gloss: gloss, formula: formula, sessionForm: sessionForm, saveSession: saveSession, setsTable: setsTable, workoutList: workoutList, progressCard: progressCard, videoUploader: videoUploader, videoSection: videoSection, goalProgress: goalProgress };
})();
