// Routines: a structured builder for the coach and a clear plan for the client.
// A routine is stored in routines.body as "#routine v1" + JSON, so no database change is needed; routines
// written before this as plain text still open (the text becomes the routine's notes).
// Automation: start from a split, exercise names from the client's history, a suggested load from their last
// session (a small step up when they hit the top of the rep range or it felt easy), rest set from the reps, and
// the session's length worked out. Clients can start a routine, which fills in Log workout for them.
(function () {
  "use strict";
  var M = window.MSP, h = M.h, clear = M.clear;
  var TAG = "#routine v1\n";

  // Starting points built on the 7 major movements: exercise, sets, reps
  var SPLITS = [
    ["Full body", [["Back squat", 3, "6-8"], ["Bench press", 3, "6-8"], ["Barbell row", 3, "8-10"], ["Romanian deadlift", 3, "8-10"], ["Overhead press", 2, "8-10"], ["Lat pulldown", 2, "10-12"]]],
    ["Upper", [["Bench press", 4, "6-8"], ["Barbell row", 4, "8-10"], ["Overhead press", 3, "8-10"], ["Lat pulldown", 3, "10-12"], ["Incline dumbbell press", 2, "10-12"]]],
    ["Lower", [["Back squat", 4, "5-6"], ["Romanian deadlift", 3, "8-10"], ["Walking lunge", 3, "10-12"], ["Leg press", 2, "10-12"]]],
    ["Push", [["Bench press", 4, "6-8"], ["Overhead press", 3, "8-10"], ["Incline dumbbell press", 3, "10-12"], ["Dips", 2, "8-12"]]],
    ["Pull", [["Pull-up", 4, "6-10"], ["Barbell row", 3, "8-10"], ["Lat pulldown", 3, "10-12"], ["Face pull", 2, "12-15"]]],
    ["Legs", [["Back squat", 4, "5-6"], ["Romanian deadlift", 3, "8-10"], ["Bulgarian split squat", 3, "8-10"], ["Hip thrust", 3, "10-12"]]]
  ];
  var COMMON = ["Back squat", "Front squat", "Goblet squat", "Leg press", "Deadlift", "Romanian deadlift", "Hip thrust", "Walking lunge", "Bulgarian split squat", "Reverse lunge",
    "Bench press", "Incline dumbbell press", "Push-up", "Dips", "Overhead press", "Dumbbell shoulder press", "Barbell row", "Dumbbell row", "Seated cable row", "Pull-up", "Chin-up", "Lat pulldown", "Face pull"];
  var RESTS = [[60, "1 min"], [90, "90 s"], [120, "2 min"], [150, "2.5 min"], [180, "3 min"], [240, "4 min"]];

  function parse(body) {
    var b = String(body || "");
    if (b.indexOf(TAG) === 0) { try { var o = JSON.parse(b.slice(TAG.length)); if (o && Array.isArray(o.items)) return { items: o.items, notes: o.notes || "" }; } catch (e) {} }
    return { items: [], notes: b.trim(), legacy: !!b.trim() };
  }
  function serialize(r) {
    var items = r.items.filter(function (x) { return x.name.trim(); }).map(function (x) { return { name: x.name.trim(), sets: x.sets, reps: String(x.reps || "").trim(), load: String(x.load || "").trim(), rest: x.rest, note: String(x.note || "").trim() }; });
    return TAG + JSON.stringify({ items: items, notes: (r.notes || "").trim() });
  }
  // A routine from the FormTrackCheck.ai program builder (api/program.js) carries src "ai", when it was built (at)
  // and the questionnaire answers (q). Saving it in the builder drops these, so a coach's edit makes it a normal routine.
  function aiMeta(body) {
    var b = String(body || "");
    if (b.indexOf(TAG) !== 0) return null;
    try { var o = JSON.parse(b.slice(TAG.length)); return o && o.src === "ai" ? { at: o.at || "", q: o.q || {}, demo: !!o.demo } : null; } catch (e) { return null; }
  }
  function isAI(rt) { return !!aiMeta(rt && rt.body); }
  // a routine the member built themselves ("Build your own", saved by api/my-routine.js)
  function isSelf(rt) {
    var b = String(rt && rt.body || ""); if (b.indexOf(TAG) !== 0) return false;
    try { return JSON.parse(b.slice(TAG.length)).src === "self"; } catch (e) { return false; }
  }
  var GOAL_TXT = { muscle: "Build muscle", strength: "Get stronger", fat: "Lose fat", health: "Fit and healthy" };
  var EQUIP_TXT = { gym: "Full gym", dumbbells: "Dumbbells at home", bodyweight: "Bodyweight only" };
  // "Build muscle · 3 days a week · 45 min · Full gym"
  function aiSummary(q) {
    q = q || {};
    return [GOAL_TXT[q.goal], q.days ? q.days + " days a week" : "", q.minutes ? q.minutes + " min" : "", EQUIP_TXT[q.equipment]].filter(Boolean).join(" · ");
  }
  function lowReps(reps) { var m = String(reps || "").match(/\d+/); return m ? Number(m[0]) : null; }
  function highReps(reps) { var m = String(reps || "").match(/\d+/g); return m ? Number(m[m.length - 1]) : null; }
  // heavier sets need longer rest
  function restFor(reps) { var r = lowReps(reps); return r == null ? 90 : r <= 5 ? 180 : r <= 8 ? 120 : r <= 12 ? 90 : 60; }
  function restLabel(s) { var x = RESTS.find(function (o) { return o[0] === Number(s); }); return x ? x[1] : s ? Math.round(s / 60 * 2) / 2 + " min" : ""; }
  function parseLoad(t) { var m = String(t || "").match(/(\d+(?:\.\d+)?)\s*(kg|lb)?/i); if (/bw|body/i.test(t || "") && !m) return { weight: null, unit: "bw" }; return m ? { weight: Number(m[1]), unit: (m[2] || "lb").toLowerCase() } : null; }

  // The client's last session of an exercise: top set, and a load to use next time.
  function lastOf(workouts, name) {
    if (!name) return null; var n = name.trim().toLowerCase();
    for (var i = 0; i < (workouts || []).length; i++) {
      var s = (workouts[i].workout_sets || []).filter(function (x) { return x.exercise.toLowerCase() === n; });
      if (!s.length) continue;
      var top = s.slice().sort(function (a, b) { return (Number(b.weight) || 0) - (Number(a.weight) || 0); })[0];
      return { date: workouts[i].performed_on, weight: top.weight == null ? null : Number(top.weight), reps: top.reps, unit: top.unit || "lb", rpe: top.rpe == null ? null : Number(top.rpe), sets: s.length };
    }
    return null;
  }
  function suggest(last, reps) {
    if (!last) return "";
    if (last.unit === "bw") return "BW";
    if (last.weight == null) return "";
    var hi = highReps(reps), step = last.unit === "kg" ? 2.5 : 5;
    var up = (hi != null && last.reps != null && last.reps >= hi) || (last.rpe != null && last.rpe <= 7);
    return M.fmtNum(last.weight + (up ? step : 0)) + " " + last.unit;
  }
  function lastLine(last) {
    if (!last) return "";
    return "Last " + M.fmtDate(last.date) + ": " + (last.unit === "bw" ? "BW" : M.fmtNum(last.weight) + " " + last.unit) + " × " + (last.reps == null ? "?" : last.reps) + (last.rpe != null ? " @ RPE " + M.fmtNum(last.rpe) : "");
  }
  // about 45 s of work per set plus rest, and 5 minutes to warm up
  function summary(items) {
    var it = items.filter(function (x) { return x.name.trim(); }), sets = 0, secs = 300;
    it.forEach(function (x) { var n = Number(x.sets) || 0; sets += n; secs += n * 45 + Math.max(0, n - 1) * (Number(x.rest) || 0) + 60; });
    if (!it.length) return "";
    return it.length + (it.length === 1 ? " exercise · " : " exercises · ") + sets + " sets · about " + Math.max(10, Math.round(secs / 60 / 5) * 5) + " min";
  }

  // A routine as a Log workout draft: one block per exercise, its sets with the planned load filled in.
  function toDraft(name, r) {
    return { date: M.today(), title: name || "Session", notes: "", ex: r.items.filter(function (x) { return x.name.trim(); }).map(function (x) {
      var l = parseLoad(x.load), unit = l ? l.unit : "lb", n = Math.max(1, Math.min(12, Number(x.sets) || 1)), reps = lowReps(x.reps);
      var sets = []; for (var i = 0; i < n; i++) sets.push({ reps: reps == null ? "" : String(reps), weight: l && l.weight != null ? String(l.weight) : "", rpe: "" });
      return { name: x.name, unit: unit, sets: sets };
    }) };
  }
  function startDraft(key, name, r) {
    try {
      var old = JSON.parse(localStorage.getItem(key) || "null");
      if (old && old.ex && old.ex.some(function (e) { return e.name || e.sets.some(function (s) { return s.reps || s.weight; }); }) && !window.confirm("Replace the session you started in Log workout?")) return false;
      localStorage.setItem(key, JSON.stringify(toDraft(name, r)));
    } catch (e) { return false; }
    return true;
  }

  // ---------- coach: the builder. opts: routine ({id,name,body} or a new one), workouts, onSave(name, body), onDelete, onLog(name, parsed)
  var dlSeq = 0;
  function editor(opts) {
    var rt = opts.routine || {}, r = parse(rt.body), wk = opts.workouts || [];
    var listId = "rt-names-" + (++dlSeq);
    var known = Array.from(new Set(wk.flatMap(function (w) { return (w.workout_sets || []).map(function (s) { return s.exercise; }); }).concat(COMMON)));
    var dl = h("datalist", { id: listId }, known.map(function (n) { return h("option", { value: n }); }));
    var name = h("input", { value: rt.name || "", placeholder: "e.g. Upper A", "aria-label": "Routine name" });
    var notes = h("textarea", { placeholder: "Warm-up, how to progress, anything else (optional)", "aria-label": "Routine notes" }); notes.value = r.notes;
    notes.addEventListener("input", function () { r.notes = notes.value; });
    // a rest the coach changed by hand stays put when the reps change
    r.items.forEach(function (x) { x.restSet = Number(x.rest) !== restFor(x.reps); });
    var sum = h("p", { class: "muted mono rt-sum" }), list = h("div", { class: "list" }), chips = h("div", { class: "rt-chips" });
    var splits = h("div", { class: "rt-splits" }, h("p", { class: "eyebrow", text: "Start from" }), chips);

    function item(name, sets, reps) {
      var last = lastOf(wk, name);
      return { name: name || "", sets: sets || 3, reps: reps || "8-10", load: suggest(last, reps || "8-10"), rest: restFor(reps || "8-10"), note: "", restSet: false };
    }
    function draw() {
      clear(list);
      r.items.forEach(function (x, i) {
        var last = lastOf(wk, x.name);
        var hint = h("p", { class: "muted mono rt-hint" });
        function showHint() { last = lastOf(wk, x.name); var s = suggest(last, x.reps); hint.textContent = last ? lastLine(last) + (s && s !== x.load ? " → try " + s : "") : ""; hint.hidden = !hint.textContent; }
        var nm = h("input", { value: x.name, list: listId, placeholder: "Exercise", "aria-label": "Exercise " + (i + 1) });
        var sets = h("input", { type: "number", inputmode: "numeric", min: "1", max: "12", value: x.sets, "aria-label": "Sets, exercise " + (i + 1) });
        var reps = h("input", { value: x.reps, placeholder: "8-10", "aria-label": "Reps, exercise " + (i + 1) });
        var load = h("input", { value: x.load, placeholder: "lb / kg / BW", "aria-label": "Load, exercise " + (i + 1) });
        var rest = h("select", { "aria-label": "Rest, exercise " + (i + 1) }, RESTS.map(function (o) { return h("option", { value: o[0], selected: Number(x.rest) === o[0], text: o[1] }); }));
        var note = h("input", { value: x.note, placeholder: "Cue or tempo (optional)", "aria-label": "Note, exercise " + (i + 1) });
        nm.addEventListener("change", function () {
          x.name = nm.value;
          // a load from their history, unless one was typed in already
          var s = suggest(lastOf(wk, x.name), x.reps); if (!x.load && s) { x.load = s; load.value = s; }
          showHint(); upd();
        });
        nm.addEventListener("input", function () { x.name = nm.value; upd(); });
        sets.addEventListener("input", function () { x.sets = Math.max(1, Math.min(12, Number(sets.value) || 1)); upd(); });
        reps.addEventListener("input", function () { x.reps = reps.value; if (!x.restSet) { x.rest = restFor(x.reps); rest.value = String(x.rest); } showHint(); upd(); });
        load.addEventListener("input", function () { x.load = load.value; showHint(); });
        rest.addEventListener("change", function () { x.rest = Number(rest.value); x.restSet = true; upd(); });
        note.addEventListener("input", function () { x.note = note.value; });
        showHint();
        list.appendChild(h("div", { class: "ex-block rt-ex" },
          h("div", { class: "rt-top" }, h("span", { class: "rt-n mono", text: i + 1 }), nm,
            i ? h("button", { class: "x-btn", type: "button", "aria-label": "Move up", title: "Move up", onclick: function () { r.items.splice(i - 1, 0, r.items.splice(i, 1)[0]); draw(); } }, "↑") : h("span"),
            h("button", { class: "x-btn", type: "button", "aria-label": "Remove exercise " + (i + 1), onclick: function () { r.items.splice(i, 1); draw(); } }, "×")),
          h("div", { class: "rt-grid" }, h("label", { class: "f" }, "Sets", sets), h("label", { class: "f" }, "Reps", reps), h("label", { class: "f" }, "Load", load), h("label", { class: "f" }, "Rest", rest)),
          note, hint));
      });
      splits.hidden = r.items.length > 0;
      upd();
    }
    function upd() { sum.textContent = summary(r.items); sum.hidden = !sum.textContent; }
    SPLITS.forEach(function (sp) {
      chips.appendChild(h("button", { class: "btn ghost small", type: "button", onclick: function () {
        r.items = sp[1].map(function (e) { return item(e[0], e[1], e[2]); });
        if (!name.value.trim()) name.value = sp[0];
        draw();
      } }, sp[0]));
    });
    var add = h("button", { class: "btn ghost", type: "button", onclick: function () { r.items.push(item("", 3, "8-10")); draw(); var all = list.querySelectorAll('input[list]'); if (all.length) all[all.length - 1].focus(); } }, "+ Add exercise");
    var saveBtn = h("button", { class: "btn", type: "submit" }, rt.id ? "Save" : "Add routine");
    draw();
    return h("form", { class: "card rt", onsubmit: async function (e) {
      e.preventDefault();
      if (!name.value.trim()) return M.toast("Give the routine a name.");
      if (!r.items.some(function (x) { return x.name.trim(); }) && !r.notes.trim()) return M.toast("Add at least one exercise.");
      saveBtn.disabled = true;
      try { await opts.onSave(name.value.trim(), serialize(r)); } catch (ex) { M.toast(ex.message); } finally { saveBtn.disabled = false; }
    } }, dl,
      h("div", { class: "card-head" }, h("h2", { text: rt.id ? rt.name : "New routine" }), sum),
      opts.note ? h("p", { class: "muted rt-ai-note", text: opts.note }) : null,
      h("label", { class: "f" }, "Name", name),
      r.legacy ? h("p", { class: "muted", text: "Written before the builder: the text is kept in the notes below. Add the exercises to make it a plan." }) : null,
      splits, list, h("div", { class: "actions" }, add),
      h("label", { class: "f" }, "Notes", notes),
      h("div", { class: "actions" }, saveBtn,
        rt.id && opts.onLog ? h("button", { class: "btn ghost", type: "button", onclick: function () { opts.onLog(name.value.trim() || rt.name, r); } }, "Log this routine") : null,
        rt.id && opts.onDelete ? h("button", { class: "btn ghost", type: "button", onclick: opts.onDelete }, "Delete") : null));
  }

  // ---------- client: the plan. opts: workouts, onStart(name, parsed)
  function view(rt, opts) {
    opts = opts || {}; var r = parse(rt.body), wk = opts.workouts || [];
    var items = r.items.filter(function (x) { return x.name.trim(); });
    return h("section", { class: "card rt-view" },
      h("div", { class: "card-head" }, h("h2", { text: rt.name }), items.length ? h("span", { class: "muted mono", text: summary(items) }) : null),
      items.length ? h("ol", { class: "rt-list" }, items.map(function (x) {
        var last = lastOf(wk, x.name);
        return h("li", null,
          h("div", { class: "rt-li-top" }, h("b", { text: x.name }), h("span", { class: "mono", text: (x.sets || "?") + " × " + (x.reps || "?") })),
          h("div", { class: "rt-li-meta muted mono" }, [x.load ? x.load : null, x.rest ? "rest " + restLabel(x.rest) : null, last ? lastLine(last) : null].filter(Boolean).join(" · ")),
          x.note ? h("p", { class: "rt-li-note", text: x.note }) : null);
      })) : null,
      r.notes ? h("p", { style: "white-space:pre-wrap", text: r.notes }) : null,
      items.length && opts.onStart ? h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: function () { opts.onStart(rt.name, r); } }, "Start this routine")) : null);
  }

  window.MSPRoutines = { parse: parse, serialize: serialize, editor: editor, view: view, toDraft: toDraft, startDraft: startDraft, suggest: suggest, restFor: restFor, summary: summary, SPLITS: SPLITS, TAG: TAG,
    aiMeta: aiMeta, isAI: isAI, isSelf: isSelf, aiSummary: aiSummary, GOAL_TXT: GOAL_TXT, EQUIP_TXT: EQUIP_TXT };
})();
