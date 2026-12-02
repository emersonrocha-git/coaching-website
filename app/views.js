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

  // Upload + analyze. onSaved(row) after insert.
  function videoUploader(sb, clientId, onSaved) {
    var mod = null;
    var exSel = h("select", { id: "fv-exercise" });
    var date = h("input", { id: "fv-date", type: "date", value: M.today() });
    var file = h("input", { id: "fv-file", type: "file", accept: "video/mp4,video/quicktime,video/webm,video/*" });
    var bar = h("i"), prog = h("div", { class: "progress", hidden: true }, bar), status = h("p", { class: "muted", "aria-live": "polite" });
    var err = h("p", { class: "error", hidden: true, role: "alert" });
    var btn = h("button", { class: "btn", type: "submit" }, "Track my form");
    import("/app/tracker.js").then(function (m) { mod = m; Object.keys(m.EXERCISES).forEach(function (n) { exSel.appendChild(h("option", { value: n, text: n })); }); });
    var form = h("form", { class: "card", onsubmit: async function (e) {
      e.preventDefault(); err.hidden = true;
      var f = file.files[0];
      if (!f) { err.textContent = "Choose a video first."; err.hidden = false; return; }
      if (f.size > 200 * 1024 * 1024) { err.textContent = "That video is over 200 MB. Trim it to the set itself."; err.hidden = false; return; }
      if (!mod) { err.textContent = "The tracker is still loading. Try again in a moment."; err.hidden = false; return; }
      btn.disabled = true; prog.hidden = false;
      try {
        var tracking = await mod.analyze(f, exSel.value, function (p, msg) { bar.style.width = Math.round(p * 85) + "%"; status.textContent = msg; });
        status.textContent = "Uploading the video"; bar.style.width = "90%";
        var ext = (f.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
        var path = clientId + "/" + crypto.randomUUID() + "." + ext;
        M.check(await sb.storage.from("form-videos").upload(path, f, { contentType: f.type || "video/mp4", upsert: false }));
        var row = M.check(await sb.from("form_videos").insert({ client_id: clientId, storage_path: path, exercise: exSel.value, recorded_on: date.value || M.today(), tracking: tracking, status: "tracked" }).select().single());
        bar.style.width = "100%"; status.textContent = "Done. " + tracking.metrics.reps + " reps tracked.";
        file.value = ""; onSaved(row);
      } catch (ex) { err.textContent = ex.message || "Tracking failed."; err.hidden = false; status.textContent = ""; }
      btn.disabled = false; setTimeout(function () { prog.hidden = true; bar.style.width = "0"; }, 1500);
    } },
      h("div", { class: "card-head" }, h("h2", { text: "Track a set" }), h("span", { class: "pill", text: "AI + coach review" })),
      h("p", { class: "muted", text: "Film one set from the side with your whole body in frame. The tracker runs on this device, then the video uploads privately for Emerson to review." }),
      h("div", { class: "row" }, h("label", { class: "f" }, "Exercise", exSel), h("label", { class: "f" }, "Date", date)),
      h("label", { class: "f" }, "Video (up to 60 seconds are tracked)", file), prog, status, err, h("div", { class: "actions" }, btn));
    return form;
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
        h("div", { class: "actions" }, h("span", { class: "pill" + (v.status === "reviewed" ? " solid" : ""), text: v.status === "reviewed" ? "Reviewed" : "Awaiting review" }),
          h("button", { class: "btn ghost small", type: "button", onclick: function () { open(v); } }, "View"))));
    });
    async function open(v) {
      clear(viewer); viewer.hidden = false;
      var left = h("div", { class: "card" }), right = h("div", { class: "card" });
      viewer.append(left, right);
      try {
        var signed = M.check(await sb.storage.from("form-videos").createSignedUrl(v.storage_path, 3600));
        var mod = await import("/app/tracker.js");
        var player = mod.mountPlayer(left, signed.signedUrl, v.tracking);
        var slow = h("input", { type: "checkbox", id: "slow-" + v.id, checked: true, style: "width:auto" });
        slow.addEventListener("change", function () { player.setSlow(slow.checked); });
        left.appendChild(h("label", { class: "actions", for: "slow-" + v.id }, slow, "Slow down the lowering phase"));
      } catch (ex) { left.appendChild(h("p", { class: "error", text: ex.message })); }
      var m = v.tracking && v.tracking.metrics;
      right.appendChild(h("div", { class: "card-head" }, h("h2", { text: v.exercise }), h("span", { class: "mono muted", text: M.fmtDate(v.recorded_on) })));
      right.appendChild(h("p", { class: "eyebrow", text: "AI tracking" }));
      right.appendChild(v.tracking ? h("ul", { class: "findings" }, v.tracking.findings.map(function (f) { return h("li", null, h("span", { text: f })); })) : h("p", { class: "muted", text: "No tracking data." }));
      if (m) right.appendChild(h("p", { class: "muted mono", text: "Tracked " + v.tracking.duration + " s on the " + v.tracking.side + " side · confidence " + m.visibility + "%" }));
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
