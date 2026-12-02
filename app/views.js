// Views shared by the client and coach pages.
(function () {
  "use strict";
  var M = window.MSP, h = M.h, clear = M.clear;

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
          opts.onDelete ? h("div", { class: "actions" }, h("button", { class: "btn ghost small", type: "button", onclick: function () { opts.onDelete(w); } }, "Delete session")) : null));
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
    var exSel = h("select", { id: "fv-exercise" });
    try { var lastEx = localStorage.getItem("msp-last-exercise"); } catch (e) {}
    import("/app/tracker.js").then(function (m) { mod = m; Object.keys(m.EXERCISES).forEach(function (n) { exSel.appendChild(h("option", { value: n, text: n, selected: n === lastEx })); }); });
    exSel.addEventListener("change", function () { try { localStorage.setItem("msp-last-exercise", exSel.value); } catch (e) {} });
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
      var exercise = exSel.value || "Biceps curl", row;
      try {
        M.status("Saving to " + who + " profile…", 0.1);
        var ext = /mp4/.test(file.type) ? "mp4" : /webm/.test(file.type) ? "webm" : /quicktime/.test(file.type) ? "mov" : ((file.name || "").split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
        var path = clientId + "/" + crypto.randomUUID() + "." + ext;
        M.check(await sb.storage.from("form-videos").upload(path, file, { contentType: file.type || "video/mp4", upsert: false }));
        row = M.check(await sb.from("form_videos").insert({ client_id: clientId, storage_path: path, exercise: exercise, recorded_on: M.today(), status: "uploaded" }).select().single());
        M.status("Saved to " + who + " profile. Tracking form…", 0.3);
        onSaved && onSaved(row);
      } catch (ex) { M.status(null); return M.toast("Couldn't save the video: " + ex.message); }
      try {
        if (!mod) mod = await import("/app/tracker.js");
        var tracking = await mod.analyze(file, exercise, function (p) { M.status("Saved. Tracking form…", 0.3 + p * 0.65); }, { duration: durationHint });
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
      var time = h("span", { class: "rec-time", text: "0:00" });
      var big = h("button", { class: "rec-btn", type: "button", "aria-label": "Start recording" }, h("i"));
      var flip = h("button", { class: "cam-btn", type: "button" }, "Flip");
      var close = h("button", { class: "cam-btn", type: "button" }, "Cancel");
      var panel = h("div", { class: "camera", role: "dialog", "aria-label": "Record a set" },
        h("div", { class: "camera-top" }, h("span", { text: exSel.value || "Set" }), time),
        preview, h("div", { class: "camera-bar" }, h("div", { class: "side" }, close), big, h("div", { class: "side" }, flip)));
      document.body.appendChild(panel);
      async function startStream() {
        if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }); }
        catch (e) { shut(); return M.toast("Camera access was blocked. Allow the camera for this site, or use Upload a video."); }
        preview.srcObject = stream;
      }
      function shut() { clearInterval(timer); if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); panel.remove(); }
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
      h("div", { class: "card-head" }, h("h2", { text: opts.title || "Record a set" }), h("span", { class: "pill", text: "AI + coach review" })),
      h("p", { class: "muted", text: "Film from the side with the whole body in frame. Tap stop and the video is in " + (opts.clientName ? opts.clientName + "'s" : "your") + " profile right away; the AI tracking follows a few seconds later." }),
      h("label", { class: "f" }, "Exercise", exSel),
      h("div", { class: "capture-actions" }, recBtn, h("label", { class: "btn ghost file-btn" }, "Upload a video", pick)));
  }

  // Video list + viewer. opts.coach enables the review box.
  function videoSection(sb, videos, opts) {
    opts = opts || {};
    var viewer = h("div", { class: "grid2", hidden: true });
    var list = h("div", { class: "card" }, h("h2", { text: opts.title || "Form videos" }));
    if (!videos.length) list.appendChild(h("div", { class: "empty", text: opts.emptyText || "No videos yet." }));
    videos.forEach(function (v) {
      list.appendChild(h("div", { class: "video-item" },
        h("div", null, h("b", { text: v.exercise }), h("div", { class: "muted mono", text: M.fmtDate(v.recorded_on) })),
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
        var player = mod.mountPlayer(left, signed.signedUrl, v.tracking && !v.tracking.failed ? v.tracking : null);
        var slow = h("input", { type: "checkbox", id: "slow-" + v.id, checked: true, style: "width:auto" });
        slow.addEventListener("change", function () { player.setSlow(slow.checked); });
        left.appendChild(h("label", { class: "actions", for: "slow-" + v.id }, slow, "Slow down the lowering phase"));
      } catch (ex) { left.appendChild(h("p", { class: "error", text: ex.message })); }
      var tr = v.tracking && !v.tracking.failed ? v.tracking : null, m = tr && tr.metrics;
      right.appendChild(h("div", { class: "card-head" }, h("h2", { text: v.exercise }), h("span", { class: "mono muted", text: M.fmtDate(v.recorded_on) })));
      right.appendChild(h("p", { class: "eyebrow", text: "AI tracking" }));
      right.appendChild(tr ? h("ul", { class: "findings" }, tr.findings.map(function (f) { return h("li", null, h("span", { text: f })); })) : h("p", { class: "muted", text: v.tracking && v.tracking.failed ? "The tracker couldn't follow this video (it works best filmed from the side with the whole body in frame). Emerson reviews it by eye." : "Tracking is still running. Refresh in a moment." }));
      if (m) right.appendChild(h("p", { class: "muted mono", text: "Tracked " + tr.duration + " s on the " + tr.side + " side · confidence " + m.visibility + "%" }));
      right.appendChild(h("p", { class: "muted", style: "font-size:.8125rem", text: "AI estimates can be off when the bar or plates hide a joint. Emerson checks every video." }));
      right.appendChild(h("p", { class: "eyebrow", text: "Coach review" }));
      if (opts.coach) {
        var notes = h("textarea", { id: "review-" + v.id, placeholder: "Cues for next session" }); notes.value = v.coach_notes || "";
        right.appendChild(notes);
        right.appendChild(h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: async function (e) {
          e.target.disabled = true;
          try { M.check(await sb.from("form_videos").update({ coach_notes: notes.value.trim() || null, status: "reviewed" }).eq("id", v.id)); v.coach_notes = notes.value.trim(); v.status = "reviewed"; M.toast("Review saved"); opts.onChange && opts.onChange(); }
          catch (ex) { M.toast(ex.message); }
          e.target.disabled = false;
        } }, "Save review"), h("button", { class: "btn ghost", type: "button", onclick: async function () {
          try { M.check(await sb.storage.from("form-videos").remove([v.storage_path])); M.check(await sb.from("form_videos").delete().eq("id", v.id)); M.toast("Video deleted"); opts.onChange && opts.onChange(); }
          catch (ex) { M.toast(ex.message); }
        } }, "Delete video")));
      } else {
        right.appendChild(v.coach_notes ? h("p", { style: "white-space:pre-wrap", text: v.coach_notes }) : h("p", { class: "muted", text: "Emerson hasn't reviewed this one yet." }));
      }
      viewer.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    return h("div", { class: "list" }, viewer, list);
  }

  function goalProgress(g) {
    var s = Number(g.start_value), c = Number(g.current_value), t = Number(g.target_value);
    if (g.target_value == null || g.start_value == null || g.current_value == null || s === t) return null;
    return Math.max(0, Math.min(1, (c - s) / (t - s)));
  }

  window.MSPViews = { setsTable: setsTable, workoutList: workoutList, progressCard: progressCard, videoUploader: videoUploader, videoSection: videoSection, goalProgress: goalProgress };
})();
