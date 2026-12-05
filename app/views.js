// Views shared by the client and coach pages.
(function () {
  "use strict";
  var M = window.MSP, h = M.h, clear = M.clear;

  // Weight used in a form video is stored in kg (form_videos.load_kg) and shown in the client's units.
  var LB = 0.45359237;
  function loadText(kg, units) { if (kg == null) return ""; var lb = units !== "metric"; return M.fmtNum(lb ? Number(kg) / LB : Number(kg)) + (lb ? " lb" : " kg"); }
  // Estimated 1-rep max from a set (Epley). An estimate from weight and reps, not a strength test.
  function e1rm(kg, reps) { return reps <= 1 ? kg : kg * (1 + reps / 30); }
  function sideName(s) { return s === "left" ? "Left" : s === "right" ? "Right" : s === "both" ? "Both / no preference" : ""; }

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

  // Record or upload a set. The video is saved to the client's profile first (so it's there
  // instantly), then the AI tracker runs and attaches its measurements a few seconds later.
  // onSaved() is called after each step so the list refreshes.
  function videoUploader(sb, clientId, onSaved, opts) {
    opts = opts || {};
    var mod = null;
    // Smart exercise entry: type any exercise. Library names match exactly; anything else is read for
    // keywords to decide which joint PerfectForm.Ai measures. "What to measure" and "Target angle" override it.
    try { var lastEx = localStorage.getItem("msp-last-exercise"); } catch (e) {}
    var exSel = h("input", { id: "fv-exercise", list: "fv-exercise-list", autocomplete: "off", placeholder: "Type or pick an exercise, e.g. Dip", value: lastEx || "" });
    var exList = h("datalist", { id: "fv-exercise-list" });
    var jointSel = h("select", { id: "fv-joint" }, [["", "Automatic"], ["elbow", "Elbow"], ["shoulder", "Shoulder"], ["hip", "Hip"], ["knee", "Knee"]].map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
    var targetIn = h("input", { id: "fv-target", type: "number", inputmode: "numeric", min: "0", max: "180", placeholder: "Optional, e.g. 90" });
    // Weight used (optional): per hand for dumbbells and single-arm sets, total for a barbell. Saved as kg.
    var loadIn = h("input", { id: "fv-load", type: "number", inputmode: "decimal", min: "0", step: "0.5", placeholder: "Optional" });
    var loadUnit = h("select", { id: "fv-load-unit", "aria-label": "Weight unit" }, ["kg", "lb"].map(function (u) { return h("option", { value: u, selected: u === (opts.units === "metric" ? "kg" : "lb"), text: u }); }));
    var exInfo = h("p", { class: "muted ex-info", "aria-live": "polite" });
    var targetTouched = false;
    function resolved() { return mod ? mod.resolveExercise(exSel.value, { joint: jointSel.value, target: targetIn.value }) : null; }
    function showInfo() {
      var r = resolved(); if (!r) return;
      if (!targetTouched) { var base = mod.resolveExercise(exSel.value, { joint: jointSel.value }); targetIn.value = base.cfg && base.cfg.target != null ? base.cfg.target : ""; r = resolved(); }
      exInfo.textContent = !exSel.value.trim() ? "Pick an exercise so PerfectForm.Ai knows which joint to read." :
        r.how === "unsupported" ? "PerfectForm.Ai can't measure this movement yet (it reads elbows, shoulders, hips and knees). Choose what to measure below, or it will be reviewed by eye." :
        !r.cfg ? "New exercise: choose what to measure below." :
        (r.how === "library" ? "" : r.how === "guessed" ? "Recognised from the name. " : "") + mod.describe(r.cfg) + ".";
    }
    import("/app/tracker.js").then(function (m) { mod = m; Object.keys(m.EXERCISES).forEach(function (n) { exList.appendChild(h("option", { value: n })); }); showInfo(); });
    exSel.addEventListener("input", function () { targetTouched = false; showInfo(); try { localStorage.setItem("msp-last-exercise", exSel.value.trim()); } catch (e) {} });
    jointSel.addEventListener("change", function () { targetTouched = false; showInfo(); });
    targetIn.addEventListener("input", function () { targetTouched = true; showInfo(); });
    var consent = h("input", { type: "checkbox", id: "fv-consent" });
    try { consent.checked = localStorage.getItem("msp-ai-consent") === "1"; } catch (e) {}
    consent.addEventListener("change", function () { try { localStorage.setItem("msp-ai-consent", consent.checked ? "1" : "0"); } catch (e) {} });
    // Explicit consent before any AI analysis. If the box isn't ticked yet, ask once at record/upload time.
    var asked = false;
    function ensureConsent() {
      if (consent.checked || asked) return consent.checked;
      asked = true;
      if (confirm("Use PerfectForm.Ai on this video?\n\nThe skeletal rig and angle tracking run on this device. Only the video and the measurements are saved to your profile, and videos are never used to train AI models.")) {
        consent.checked = true; try { localStorage.setItem("msp-ai-consent", "1"); } catch (e) {}
      }
      return consent.checked;
    }
    var canRecord = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    var pick = h("input", { id: "fv-file", type: "file", accept: "video/mp4,video/quicktime,video/webm,video/*", "aria-label": "Upload a video" });
    pick.addEventListener("change", function () { var f = pick.files[0]; pick.value = ""; if (f) process(f); });
    var nativeRec = h("input", { type: "file", accept: "video/*", capture: "environment", "aria-label": "Record a set" });
    nativeRec.addEventListener("change", function () { var f = nativeRec.files[0]; nativeRec.value = ""; if (f) process(f); });
    var recBtn = canRecord
      ? h("button", { class: "btn", type: "button", onclick: function () { openCamera(); } }, "● Record a set")
      : h("label", { class: "btn file-btn" }, "● Record a set", nativeRec);

    async function process(file, durationHint) {
      var who = opts.clientName ? opts.clientName + "'s" : "your";
      if (file.size > 200 * 1024 * 1024) return M.toast("That video is over 200 MB. Trim it to the set itself.");
      var useAi = ensureConsent(); asked = false;
      var exercise = exSel.value.trim(), row;
      if (!exercise) return M.toast("Pick or type the exercise first.");
      var loadKg = M.num(loadIn.value);
      if (loadKg != null) { loadKg = loadUnit.value === "lb" ? loadKg * LB : loadKg; if (loadKg < 0 || loadKg > 1000) return M.toast("Check the weight used, or leave it blank."); loadKg = Math.round(loadKg * 1000) / 1000; }
      if (!mod) mod = await import("/app/tracker.js");
      var res = mod.resolveExercise(exercise, { joint: jointSel.value, target: targetIn.value });
      exercise = res.name;
      if (!res.cfg) useAi = false;
      try {
        M.status("Saving to " + who + " profile…", 0.1);
        var ext = /mp4/.test(file.type) ? "mp4" : /webm/.test(file.type) ? "webm" : /quicktime/.test(file.type) ? "mov" : ((file.name || "").split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
        var path = clientId + "/" + crypto.randomUUID() + "." + ext;
        M.check(await sb.storage.from("form-videos").upload(path, file, { contentType: file.type || "video/mp4", upsert: false }));
        var ins = { client_id: clientId, storage_path: path, exercise: exercise, recorded_on: M.today(), status: "uploaded" };
        if (loadKg != null) ins.load_kg = loadKg;
        var saved = await sb.from("form_videos").insert(ins).select().single();
        // database not updated yet for the weight column (supabase/profile.sql): save the video without it
        if (saved.error && ins.load_kg != null && /load_kg/.test(saved.error.message)) { delete ins.load_kg; saved = await sb.from("form_videos").insert(ins).select().single(); }
        row = M.check(saved);
        M.status("Saved to " + who + " profile. Tracking form…", 0.3);
        onSaved && onSaved(row);
      } catch (ex) { M.status(null); return M.toast("Couldn't save the video: " + ex.message); }
      if (!useAi) { M.status(null); M.toast(res.cfg ? "Video saved. PerfectForm.Ai analysis is off, so it will be reviewed by eye." : "Video saved. PerfectForm.Ai can't measure this exercise, so it will be reviewed by eye."); return onSaved && onSaved(row); }
      try {
        if (!mod) mod = await import("/app/tracker.js");
        var tracking = await mod.analyze(file, exercise, function (p, label) { M.status("Saved. PerfectForm.Ai: " + (label || "reading your body") + "…", 0.3 + p * 0.65); }, { duration: durationHint, cfg: res.cfg });
        M.check(await sb.from("form_videos").update({ tracking: tracking, status: "tracked" }).eq("id", row.id));
        M.status(null); M.toast("Form tracked: " + tracking.metrics.reps + " rep" + (tracking.metrics.reps === 1 ? "" : "s"));
      } catch (ex) {
        M.status(null); M.toast("Video saved. The tracker couldn't read it, so it will be reviewed by eye.");
        try { await sb.from("form_videos").update({ tracking: { v: 1, failed: true, reason: String(ex.message || ex).slice(0, 200) }, status: "tracked" }).eq("id", row.id); } catch (e) {}
      }
      onSaved && onSaved(row);
    }

    // Full-screen in-page camera: 720p, about 2.5 Mbps, so a 30 s set is roughly 10 MB.
    async function openCamera() {
      var facing = "environment", stream = null, rec = null, chunks = [], t0 = 0, timer = null;
      var preview = h("video", { autoplay: true, muted: true, playsinline: true });
      var rigCanvas = h("canvas"), rigStatus = h("span", { class: "cam-rig-status", text: "" }), stopRig = null, rigOn = ensureConsent();
      var stage = h("div", { class: "cam-stage" }, preview, rigCanvas, rigStatus);
      var time = h("span", { class: "rec-time", text: "0:00" });
      var big = h("button", { class: "rec-btn", type: "button", "aria-label": "Start recording" }, h("i"));
      var flip = h("button", { class: "cam-btn", type: "button" }, "Flip");
      var close = h("button", { class: "cam-btn", type: "button" }, "Cancel");
      var panel = h("div", { class: "camera", role: "dialog", "aria-label": "Record a set" },
        h("div", { class: "camera-top" }, h("span", { text: exSel.value || "Set" }), time),
        stage, h("div", { class: "camera-bar" }, h("div", { class: "side" }, close), big, h("div", { class: "side" }, flip)));
      document.body.appendChild(panel);
      async function startStream() {
        if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }); }
        catch (e) { shut(); return M.toast("Camera access was blocked. Allow the camera for this site, or use Upload a video."); }
        preview.srcObject = stream;
        if (rigOn && !stopRig) startRig();
      }
      // live PerfectForm.Ai rig on the preview, so you can line yourself up and see the angle while you record
      async function startRig() {
        rigStatus.hidden = false; rigStatus.textContent = "Loading PerfectForm.Ai rig…";
        try {
          if (!mod) mod = await import("/app/tracker.js");
          var res = mod.resolveExercise(exSel.value, { joint: jointSel.value, target: targetIn.value });
          if (!res.cfg) { rigStatus.textContent = "PerfectForm.Ai can't measure this exercise live"; return; }
          var stop = await mod.liveRig(preview, rigCanvas, res.cfg);
          if (!document.body.contains(panel)) return stop();
          stopRig = stop; rigStatus.textContent = "PerfectForm.Ai rig live · face the camera";
          setTimeout(function () { rigStatus.hidden = true; }, 4000);
        } catch (e) { rigStatus.textContent = "Live rig unavailable on this device. The video is still analyzed after you stop."; }
      }
      function shut() { if (stopRig) { stopRig(); stopRig = null; } clearInterval(timer); if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); panel.remove(); }
      function mime() {
        var c = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
        for (var i = 0; i < c.length; i++) if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(c[i])) return c[i];
        return "";
      }
      big.addEventListener("click", function () {
        if (rec && rec.state === "recording") { rec.stop(); return; }
        chunks = []; var type = mime();
        try { rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 2500000 } : { videoBitsPerSecond: 2500000 }); }
        catch (e) { rec = new MediaRecorder(stream); }
        rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = function () {
          var secs = (Date.now() - t0) / 1000, t = (rec.mimeType || type || "video/webm").split(";")[0];
          var file = new File(chunks, "set." + (/mp4/.test(t) ? "mp4" : "webm"), { type: t });
          shut(); process(file, secs);
        };
        rec.start(1000); t0 = Date.now(); big.classList.add("on"); big.setAttribute("aria-label", "Stop and save"); time.classList.add("on"); flip.disabled = true; close.textContent = "Discard";
        timer = setInterval(function () { var s = Math.floor((Date.now() - t0) / 1000); time.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); if (s >= 60) rec.stop(); }, 250);
      });
      flip.addEventListener("click", function () { facing = facing === "environment" ? "user" : "environment"; startStream(); });
      close.addEventListener("click", function () { if (rec && rec.state === "recording") { rec.onstop = null; rec.stop(); } shut(); });
      startStream();
    }

    return h("section", { class: "card" },
      h("div", { class: "card-head" }, h("h2", { text: opts.title || "Record a set" }), h("span", { class: "pill", text: "PerfectForm.Ai + coach review" })),
      h("p", { class: "muted", text: "For the best rig, film facing the camera (front-on) with your whole body in frame. Tap stop and the video is in " + (opts.clientName ? opts.clientName + "'s" : "your") + " profile right away; PerfectForm.Ai tracking follows a few seconds later." }),
      h("label", { class: "f" }, "Exercise", exSel), exList, exInfo,
      h("div", { class: "grid2" }, h("label", { class: "f" }, "What to measure", jointSel), h("label", { class: "f" }, "Target angle (°)", targetIn)),
      h("div", { class: "grid2" }, h("div", { class: "load-field" }, h("label", { for: "fv-load", text: "Weight used" }), h("div", { class: "load-row" }, loadIn, loadUnit)),
        h("p", { class: "muted load-hint", text: "Optional. Per hand for dumbbells and single-arm sets, total for a barbell; blank for bodyweight. Single-arm sets on both sides with a weight give an estimated strength per side." })),
      h("label", { class: "consent", for: "fv-consent" }, consent, h("span", { text: "Analyze my videos with PerfectForm.Ai. It runs on this device; only the video and measurements are saved to my profile, and videos are never used to train AI models." })),
      h("div", { class: "capture-actions" }, recBtn, h("label", { class: "btn ghost file-btn" }, "Upload a video", pick)));
  }

  // Video list + viewer. opts.coach enables the review box.
  function videoSection(sb, videos, opts) {
    opts = opts || {};
    // context for the left/right views: the client's units and dominant side (from client details)
    var ctx = { units: opts.units, dominant: opts.profile ? opts.profile.dominant_side : null };
    var viewer = h("div", { class: "grid2", hidden: true });
    var list = h("div", { class: "card" }, h("h2", { text: opts.title || "Form videos" }));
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
          onSave: opts.coach || v.status !== "reviewed" ? async function (t) { t.corrected_by = opts.coach ? "coach" : "client"; M.check(await sb.from("form_videos").update({ tracking: t }).eq("id", v.id)); v.tracking = t; renderFindings(); M.toast("Rig corrections saved"); } : null,
          onChange: function () { renderFindings(); } });
        var slow = h("input", { type: "checkbox", id: "slow-" + v.id, checked: false, style: "width:auto" });
        player.setSlow(false); slow.addEventListener("change", function () { player.setSlow(slow.checked); });
        left.appendChild(h("label", { class: "actions", for: "slow-" + v.id }, slow, "Slow down the lowering phase"));
      } catch (ex) { left.appendChild(h("p", { class: "error", text: ex.message })); }
      var tr = v.tracking && !v.tracking.failed ? v.tracking : null, m = tr && tr.metrics;
      right.appendChild(h("div", { class: "card-head" }, h("h2", { text: v.exercise }), h("span", { class: "mono muted", text: M.fmtDate(v.recorded_on) })));
      var ll = loadLine(v, function () { dateEls[v.id] && (dateEls[v.id].textContent = dateText(v)); renderFindings(); drawHist(); });
      if (ll) right.appendChild(ll);
      right.appendChild(h("p", { class: "eyebrow" }, "PerfectForm.Ai observations", h("span", { class: "ai-tag", text: "Automated" })));
      var aiBox = h("div"); right.appendChild(aiBox);
      function renderFindings() {
        clear(aiBox); tr = v.tracking && !v.tracking.failed ? v.tracking : null; m = tr && tr.metrics;
        aiBox.appendChild(tr && tr.findings ? h("ul", { class: "findings" }, tr.findings.map(function (f) { return h("li", null, h("span", { text: f })); })) : h("p", { class: "muted", text: v.tracking && v.tracking.failed ? "PerfectForm.Ai couldn't follow this video (it works best with the whole body in frame). Emerson reviews it by eye." : v.tracking ? "Tracking is still running. Refresh in a moment." : "This video wasn't analyzed by PerfectForm.Ai. Emerson reviews it by eye." }));
        // why the end of every rep is checked: shown next to the rep verdicts (sets with reps only, not holds)
        var nReps = tr ? (Array.isArray(tr.reps) ? tr.reps.length : Number(tr.reps) || 0) : 0;
        if (nReps > 0 && mod && typeof mod.FULL_RANGE_NOTE === "string" && mod.FULL_RANGE_NOTE) aiBox.appendChild(h("p", { class: "range-note", text: mod.FULL_RANGE_NOTE }));
        if (tr && tr.imbalance) aiBox.appendChild(sidesTable(tr, Object.assign({ load_kg: v.load_kg }, ctx)));
        if (m) aiBox.appendChild(h("p", { class: "muted mono", text: "Tracked " + tr.duration + " s " + (tr.sides && tr.sides.left && tr.sides.right && tr.imbalance && tr.imbalance.status === "ok" ? "on both sides" : "on the " + tr.side + " side") + " · confidence " + (m.confidence || "") + " (" + m.visibility + "% joint visibility)" + (tr.corrected_at ? " · rig corrected by " + (tr.corrected_by || "hand") : "") }));
      }
      renderFindings();
      right.appendChild(h("p", { class: "muted", style: "font-size:.8125rem", text: "PerfectForm.Ai measurements are estimates from 2D video, not a medical assessment. They can be off when equipment hides a joint or the camera angle doesn't suit the movement; use Configure Rig to correct the skeleton. Emerson checks every video." }));
      right.appendChild(h("p", { class: "eyebrow" }, "Coach review", v.status === "reviewed" ? h("span", { class: "ai-tag verified", text: "Coach-verified" }) : null));
      if (opts.coach) {
        var notes = h("textarea", { id: "review-" + v.id, placeholder: "Cues for next session" }); notes.value = v.coach_notes || "";
        right.appendChild(notes);
        right.appendChild(h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: async function (e) {
          e.target.disabled = true;
          try { M.check(await sb.from("form_videos").update({ coach_notes: notes.value.trim() || null, status: "reviewed" }).eq("id", v.id)); v.coach_notes = notes.value.trim(); v.status = "reviewed"; M.toast("Review saved"); opts.onChange && opts.onChange(); }
          catch (ex) { M.toast(ex.message); }
          e.target.disabled = false;
        } }, "Approve & save review"), h("button", { class: "btn ghost", type: "button", onclick: async function () {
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
    var histBox = h("div", { style: "display:contents" });
    function drawHist() { var x = imbalanceHistory(videos, ctx); clear(histBox); if (x) histBox.appendChild(x); }
    drawHist();
    return h("div", { class: "list" }, viewer, histBox, list);
  }

  // Left vs right for one video: range of motion, end position and tempo per side, with the symmetry gap.
  // ctx (optional): units, dominant (the client's dominant side from client details), load_kg (weight used).
  function sidesTable(tr, ctx) {
    ctx = ctx || {};
    var b = tr.imbalance, L = b.left || {}, R = b.right || {}, J = (b.joint || tr.joint || "joint");
    var wrap = h("div", { class: "sides" });
    wrap.appendChild(h("p", { class: "eyebrow" }, "Side-to-side balance · " + J));
    var dom = sideName(ctx.dominant) ? h("p", { class: "muted sides-dom", text: "Dominant side: " + sideName(ctx.dominant).toLowerCase() + " (from client details)." }) : null;
    if (b.status !== "ok" && b.status !== "unilateral") {
      wrap.appendChild(h("p", { class: "muted", text: b.reason || "Both sides couldn't be compared on this video." }));
      // lunges and split squats: which leg led, and its range when the view was good enough to measure it
      if (b.lead === "left" || b.lead === "right") { var LD = b[b.lead] || {}; wrap.appendChild(h("p", { class: "muted mono", text: "Leading leg: " + b.lead + (b.split && LD.rom != null ? " · front " + J + " range of motion " + LD.rom + "°" + (LD.reps != null ? " over " + LD.reps + " reps" : "") : "") })); }
      return wrap;
    }
    // a single-arm or single-leg set: only the working side is measured; it is kept for the history below
    if (b.status === "unilateral") {
      var W = b.moving === "right" ? R : L, reps = W.reps != null ? W.reps : tr.metrics && tr.metrics.reps;
      wrap.appendChild(h("p", { class: "sides-sum", text: b.summary || "" }));
      wrap.appendChild(h("p", { class: "muted mono", text: (b.moving === "right" ? "Right" : "Left") + " " + J + ": " + (W.reps == null ? "—" : W.reps) + " reps · range of motion " + (W.rom == null ? "—" : W.rom + "°") + (W.ecc_s != null ? " · lowering " + W.ecc_s + " s" : "") + (W.con_s != null ? " · lifting " + W.con_s + " s" : "") }));
      if (ctx.load_kg != null && Number(ctx.load_kg) > 0 && reps > 0) wrap.appendChild(h("p", { class: "muted mono", text: loadText(ctx.load_kg, ctx.units) + " × " + reps + " · estimated 1-rep max ≈ " + loadText(e1rm(Number(ctx.load_kg), reps), ctx.units) + " (estimate from weight and reps, not a strength test)" }));
      if (dom) wrap.appendChild(dom);
      return wrap;
    }
    var row = function (label, l, r, gap, flag) {
      return h("tr", { class: flag ? "flag" : "" }, h("th", { scope: "row", text: label }), h("td", { text: l == null ? "—" : String(l) }), h("td", { text: r == null ? "—" : String(r) }), h("td", { class: "gap", text: gap == null ? "—" : String(gap) }));
    };
    var deg = function (x) { return x == null ? null : x + "°"; }, sec = function (x) { return x == null ? null : x + " s"; }, pct = function (x) { return x == null ? null : x + "%"; };
    var f = b.flagged || {};
    if (b.hold) {
      wrap.appendChild(h("div", { class: "sides-scroll" }, h("table", { class: "sides-table" },
        h("thead", null, h("tr", null, h("th", { scope: "col", text: "" }), h("th", { scope: "col", text: "Left" }), h("th", { scope: "col", text: "Right" }), h("th", { scope: "col", text: "Gap" }))),
        h("tbody", null,
          row("Average angle", deg(L.avg), deg(R.avg), b.end_gap == null ? null : b.end_gap + "°"),
          row("Movement (spread)", deg(L.spread), deg(R.spread), null)))));
      if (b.summary) wrap.appendChild(h("p", { class: "sides-sum", text: b.summary }));
      if (dom) wrap.appendChild(dom);
      if (b.note) wrap.appendChild(h("p", { class: "muted sides-note", text: b.note }));
      return wrap;
    }
    wrap.appendChild(h("div", { class: "sides-scroll" }, h("table", { class: "sides-table" },
      h("thead", null, h("tr", null, h("th", { scope: "col", text: "" }), h("th", { scope: "col", text: "Left" }), h("th", { scope: "col", text: "Right" }), h("th", { scope: "col", text: "Gap" }))),
      h("tbody", null,
        row("Reps", L.reps, R.reps, L.reps != null && R.reps != null ? Math.abs(L.reps - R.reps) : null, f.reps),
        row("Range of motion", deg(L.rom), deg(R.rom), b.si && b.si.rom_text ? b.si.rom_text : pct(b.si && b.si.rom), f.rom),
        row(b.end_label || "End position", deg(L.end), deg(R.end), b.end_gap_text || (b.end_gap == null ? null : b.end_gap + "°"), f.end),
        row("Lowering", sec(L.ecc_s), sec(R.ecc_s), pct(b.si && b.si.ecc), f.ecc),
        row("Lifting", sec(L.con_s), sec(R.con_s), pct(b.si && b.si.con), f.con)))));
    if (b.summary) wrap.appendChild(h("p", { class: "sides-sum" + (b.flags && b.flags.length ? " warn" : ""), text: b.summary }));
    (b.flags || []).forEach(function (x) { wrap.appendChild(h("p", { class: "sides-flag", text: x })); });
    if (dom) wrap.appendChild(dom);
    if (b.note) wrap.appendChild(h("p", { class: "muted sides-note", text: b.note }));
    return wrap;
  }

  // Left vs right across every analyzed video, newest first, grouped by exercise.
  // ctx (optional): units, dominant. Single-arm sets with a weight also get an estimated strength per side.
  function imbalanceHistory(videos, ctx) {
    ctx = ctx || {};
    var rows = videos.filter(function (v) { var b = v.tracking && !v.tracking.failed && v.tracking.imbalance; return b && !b.hold && (b.status === "ok" || b.status === "unilateral" || (b.split && (b.lead === "left" || b.lead === "right"))); });
    if (!rows.length) return null;
    var by = {};
    rows.forEach(function (v) { (by[v.exercise] = by[v.exercise] || []).push(v); });
    var card = h("div", { class: "card" }, h("div", { class: "card-head" }, h("h2", { text: "Left vs right history" }), h("span", { class: "pill", text: "PerfectForm.Ai" })),
      h("p", { class: "muted", text: "Range of motion on each side, from every analyzed video filmed with both sides in view, plus single-arm and single-leg sets (one side per video). Lunges and split squats are listed by leading leg, with the front leg\u2019s range, so a set leading with each leg can be compared. A row is highlighted only when the difference was consistent across at least 3 rep pairs. These compare how your two sides moved on video; they don't measure muscle strength and aren't a medical assessment." }));
    Object.keys(by).forEach(function (ex) {
      var list = by[ex].slice().sort(function (a, b) { return String(b.recorded_on).localeCompare(String(a.recorded_on)); });
      card.appendChild(h("h3", { class: "sides-ex", text: ex }));
      var tb = h("tbody"), withLoad = list.some(function (v) { return v.load_kg != null; });
      list.forEach(function (v) {
        var b = v.tracking.imbalance, L = b.left || {}, R = b.right || {}, si = b.si && b.si.rom, split = b.status !== "ok" && b.status !== "unilateral", uni = b.status === "unilateral" || split, one = split ? b.lead : b.moving;
        var showL = !uni || one === "left", showR = !uni || one === "right";
        tb.appendChild(h("tr", { class: b.flagged && b.flagged.rom ? "flag" : "" }, h("td", { class: "mono", text: M.fmtDate(v.recorded_on) }),
          h("td", { text: !showL || L.rom == null ? "—" : L.rom + "°" }), h("td", { text: !showR || R.rom == null ? "—" : R.rom + "°" }),
          h("td", { class: "gap", text: split ? (one === "right" ? "Right" : "Left") + " leg leading" : uni ? (one === "right" ? "Right" : "Left") + " side only" : si == null ? "—" : ((b.si && b.si.rom_text) || si + "%") + (b.flagged && b.flagged.rom && b.lower ? " · " + b.lower + " less" : "") }),
          withLoad ? h("td", { text: v.load_kg == null ? "—" : loadText(v.load_kg, ctx.units) + (setReps(v) ? " × " + setReps(v) : "") }) : null));
      });
      card.appendChild(h("div", { class: "sides-scroll" }, h("table", { class: "sides-table" },
        h("thead", null, h("tr", null, h("th", { scope: "col", text: "Date" }), h("th", { scope: "col", text: "Left ROM" }), h("th", { scope: "col", text: "Right ROM" }), h("th", { scope: "col", text: "Gap" }), withLoad ? h("th", { scope: "col", text: "Weight × reps" }) : null)), tb)));
      var st = strengthBlock(list, ctx);
      if (st) card.appendChild(st);
    });
    return card;
  }

  // Reps in a set: the working side's count on a single-arm set, else both sides' (or the overall count).
  function setReps(v) {
    var t = v.tracking || {}, b = t.imbalance || {}, s = b.status === "unilateral" ? b[b.moving] || {} : null;
    if (s && s.reps != null) return s.reps;
    if (b.status === "ok" && b.left && b.right && b.left.reps === b.right.reps && b.left.reps != null) return b.left.reps;
    return t.metrics && t.metrics.reps != null ? t.metrics.reps : null;
  }

  // Best estimated 1-rep max per side from single-arm sets that have the weight used (Epley: weight × (1 + reps/30)).
  // It compares sets filmed one side at a time; a barbell or two-dumbbell set can't be split per side.
  function strengthBlock(list, ctx) {
    var best = {};
    list.forEach(function (v) {
      var b = v.tracking.imbalance;
      if (b.status !== "unilateral" || (b.moving !== "left" && b.moving !== "right") || v.load_kg == null || Number(v.load_kg) <= 0) return;
      var reps = setReps(v); if (!reps || reps < 1) return;
      var est = e1rm(Number(v.load_kg), reps);
      if (!best[b.moving] || est > best[b.moving].est) best[b.moving] = { est: est, kg: Number(v.load_kg), reps: reps, date: v.recorded_on };
    });
    if (!best.left && !best.right) return null;
    var j = list[0].tracking.joint || (list[0].tracking.imbalance || {}).joint || "", one = /knee|hip/.test(j) ? "single-leg" : "single-arm";
    var both = best.left && best.right, top = both && Math.abs(best.left.est - best.right.est) > 1e-9 ? (best.left.est > best.right.est ? "left" : "right") : null;
    var pct = both ? Math.abs(best.left.est - best.right.est) / Math.min(best.left.est, best.right.est) * 100 : null;
    var even = pct != null && pct < 5;
    function side(k) {
      var x = best[k];
      return h("div", { class: "strength-side" + (top === k && !even ? " top" : "") }, h("span", { class: "eyebrow", text: k === "left" ? "Left" : "Right" }),
        x ? h("b", { text: "≈ " + loadText(x.est, ctx.units) }) : h("b", { class: "muted", text: "—" }),
        h("small", { class: "muted", text: x ? "Best set " + loadText(x.kg, ctx.units) + " × " + x.reps + ", " + M.fmtDate(x.date) : "No " + one + " set with a weight yet" }));
    }
    var wrap = h("div", { class: "strength" }, h("p", { class: "eyebrow", text: "Estimated strength · " + one + " sets" }), h("div", { class: "strength-sides" }, side("left"), side("right")));
    var gap = both ? Math.abs(best.left.est - best.right.est) : 0;
    wrap.appendChild(h("p", { class: "sides-sum", text: !both ? "Only the " + (best.left ? "left" : "right") + " side has a " + one + " set with a weight. Film the " + (best.left ? "right" : "left") + " side with a weight to compare."
      : even ? "About even: the two estimates are within 5% of each other."
      : (top === "left" ? "Left" : "Right") + " is estimated about " + loadText(gap, ctx.units) + " (" + Math.round(pct) + "%) stronger than " + (top === "left" ? "right" : "left") + " on this exercise." }));
    var notes = [];
    if (both) { var days = Math.round(Math.abs(new Date(best.left.date + "T12:00:00") - new Date(best.right.date + "T12:00:00")) / 864e5); if (days > 14) notes.push("The best sets were filmed " + days + " days apart, so training in between can account for part of the gap."); }
    if ((best.left && best.left.reps > 12) || (best.right && best.right.reps > 12)) notes.push("Estimates get less reliable above about 12 reps.");
    if (ctx.dominant === "left" || ctx.dominant === "right") notes.push("Dominant side: " + ctx.dominant + " (from client details).");
    notes.forEach(function (n) { wrap.appendChild(h("p", { class: "muted sides-dom", text: n })); });
    wrap.appendChild(h("p", { class: "muted sides-note", text: "An estimate from weight and reps (Epley formula), not a strength test. It assumes each set was taken close to failure; compare sets with the same weight, tempo and rest on both sides for a fair read." }));
    return wrap;
  }

  function goalProgress(g) {
    var s = Number(g.start_value), c = Number(g.current_value), t = Number(g.target_value);
    if (g.target_value == null || g.start_value == null || g.current_value == null || s === t) return null;
    return Math.max(0, Math.min(1, (c - s) / (t - s)));
  }

  // Log a session: exercises and sets, with "last time" hints. The draft is kept on this device
  // so nothing is lost mid-session. opts: key, workouts, saveLabel, onSave(workoutRow, sets), onCleared.
  function sessionForm(opts) {
    function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
    var key = opts.key, data = { workouts: opts.workouts };
    var draft = store(key) || { date: M.today(), title: "Session", notes: "", ex: [{ name: "", sets: [{ reps: "", weight: "", unit: "lb", rpe: "" }] }] };
    var known = Array.from(new Set(data.workouts.flatMap(function (w) { return (w.workout_sets || []).map(function (s) { return s.exercise; }); }))).sort();
    var dl = h("datalist", { id: "ex-names" }, known.map(function (n) { return h("option", { value: n }); }));
    function save() { store(key, draft); }
    var blocks = h("div", { class: "list" });
    function drawBlocks() {
      clear(blocks);
      draft.ex.forEach(function (ex, xi) {
        var name = h("input", { list: "ex-names", placeholder: "Exercise, e.g. Back squat", value: ex.name, "aria-label": "Exercise " + (xi + 1) });
        name.addEventListener("input", function () { ex.name = name.value; save(); });
        var last = lastTime(ex.name);
        var rows = h("div", { class: "list", style: "gap:6px" }, h("div", { class: "set-row set-head" }, h("span", { text: "Set" }), h("span", { text: "Reps" }), h("span", { text: "Weight" }), h("span", { text: "Unit" }), h("span", { text: "RPE" }), h("span")));
        ex.sets.forEach(function (st, si) {
          function inp(field, attrs) { var i = h("input", Object.assign({ type: "number", inputmode: "decimal", value: st[field], "aria-label": field + " set " + (si + 1) }, attrs)); i.addEventListener("input", function () { st[field] = i.value; save(); }); return i; }
          var unit = h("select", { "aria-label": "unit set " + (si + 1) }, ["lb", "kg", "bw"].map(function (u) { return h("option", { value: u, selected: st.unit === u, text: u === "bw" ? "BW" : u }); }));
          unit.addEventListener("change", function () { st.unit = unit.value; save(); });
          rows.appendChild(h("div", { class: "set-row" }, h("span", { class: "n", text: si + 1 }), inp("reps", { min: "0", step: "1" }), inp("weight", { min: "0", step: "0.5" }), unit, inp("rpe", { min: "1", max: "10", step: "0.5" }),
            h("button", { class: "icon-btn", type: "button", "aria-label": "Remove set " + (si + 1), onclick: function () { ex.sets.splice(si, 1); if (!ex.sets.length) draft.ex.splice(xi, 1); save(); drawBlocks(); } }, "×")));
        });
        blocks.appendChild(h("div", { class: "ex-block" }, name, last ? h("p", { class: "muted mono", style: "font-size:.8125rem", text: "Last time: " + last }) : null, rows,
          h("div", { class: "actions" }, h("button", { class: "btn ghost small", type: "button", onclick: function () { var prev = ex.sets[ex.sets.length - 1] || {}; ex.sets.push({ reps: prev.reps || "", weight: prev.weight || "", unit: prev.unit || "lb", rpe: "" }); save(); drawBlocks(); } }, "+ Add set"))));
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
      var sets = []; draft.ex.forEach(function (ex) { if (!ex.name.trim()) return; ex.sets.forEach(function (st) { if (st.reps === "" && st.weight === "") return; sets.push({ exercise: ex.name.trim(), reps: M.num(st.reps), weight: M.num(st.weight), unit: st.unit || "lb", rpe: M.num(st.rpe) }); }); });
      if (!sets.length) return M.toast("Add at least one exercise with a set.");
      if (sets.some(function (s) { return s.rpe != null && (s.rpe < 1 || s.rpe > 10); })) return M.toast("RPE goes from 1 to 10.");
      saveBtn.disabled = true;
      try {
        await opts.onSave({ performed_on: draft.date || M.today(), title: (draft.title || "Session").trim(), notes: draft.notes.trim() || null }, sets);
        store(key, null);
      } catch (ex) { M.toast(ex.message); saveBtn.disabled = false; }
    } }, dl, h("div", { class: "card-head" }, h("h2", { text: "Log a session" }), h("span", { class: "muted", text: "Draft saves on this device" })),
      h("div", { class: "row" }, h("label", { class: "f" }, "Date", date), h("label", { class: "f" }, "Session name", title)),
      blocks, h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: function () { draft.ex.push({ name: "", sets: [{ reps: "", weight: "", unit: "lb", rpe: "" }] }); save(); drawBlocks(); } }, "+ Add exercise")),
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
        "Apply progressive overload gradually and use RIG to track your performance, recognize patterns and evaluate your development each week.",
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

  window.MSPViews = { formula: formula, sessionForm: sessionForm, saveSession: saveSession, setsTable: setsTable, workoutList: workoutList, progressCard: progressCard, videoUploader: videoUploader, videoSection: videoSection, goalProgress: goalProgress };
})();
