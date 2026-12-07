// FormTrackCheck.ai program builder, member side: 5 quick questions, one per screen, then api/program.js has Claude
// write a program from the answers plus the member's profile, saved as their routines (one per training day).
// The demo builds a labelled sample in the browser instead, since it has no account to call the server with.
(function () {
  "use strict";
  var M = window.MSP, R = window.MSPRoutines, h = M.h, clear = M.clear;

  var GOALS = [["muscle", "Build muscle", "More size and shape"], ["strength", "Get stronger", "Lift more on the big lifts"], ["fat", "Lose fat", "Lean out and keep your muscle"], ["health", "Fit and healthy", "Feel better and move well"]];
  var DAYS = [[2, "2"], [3, "3"], [4, "4"], [5, "5"]];
  var MINUTES = [[30, "30"], [45, "45"], [60, "60"], [75, "75"]];
  var EQUIPMENT = [["gym", "Full gym", "Barbells, dumbbells, machines and cables"], ["dumbbells", "Dumbbells at home", "Dumbbells and a bench, plus a pull-up bar if you have one"], ["bodyweight", "Bodyweight only", "No equipment. A pull-up bar or sturdy table helps"]];
  var SPLITS = [["auto", "Let FormTrackCheck.ai pick", "Fitted to your days a week"], ["full", "Full body", "Every session trains the whole body"], ["upper_lower", "Upper and lower", "Alternate upper-body and lower-body days"], ["ppl", "Push, pull, legs", "One day each for pushing, pulling and legs"]];
  var FOCUS = [["chest", "Chest"], ["back", "Back"], ["shoulders", "Shoulders"], ["arms", "Arms"], ["legs", "Legs"], ["glutes", "Glutes"], ["core", "Core"]];
  var PER_DAY = [[0, "AI picks"], [4, "4"], [5, "5"], [6, "6"]];
  var LEVEL_TXT = { beginner: "Under 1 year of training", intermediate: "1 to 3 years of training", advanced: "3+ years of training" };
  var STATUS = "FormTrackCheck.ai is writing your program…";
  // The build in progress. It's kept here, outside the tab, so leaving Routines and coming back shows it
  // still being written instead of offering a second build. live = the Routines tab on screen now.
  var job = null, live = null, uid = 0;
  function clearStatus() { var el = document.querySelector(".status-chip"); if (el && !el.hidden && el.firstChild && el.firstChild.textContent === STATUS) M.status(null); }
  async function keepAwake() { try { return navigator.wakeLock ? await navigator.wakeLock.request("screen") : null; } catch (e) { return null; } }
  function startBuild(sb, opts, answers, prevAt) {
    var a = { goal: answers.goal, days: answers.days, minutes: answers.minutes, equipment: answers.equipment, split: answers.split || "auto", focus: (answers.focus || []).slice(0, 3), per_day: Number(answers.per_day) || 0, notes: String(answers.notes || "").trim().slice(0, 300) };
    job = { answers: a, note: "", who: opts.forName || "" };
    var me = job;
    me.done = (async function () {
      var lock = await keepAwake();
      M.status(STATUS);
      try {
        var n = M.base ? await demoBuild(sb, opts, a) : await serverBuild(sb, a, { clientId: opts.clientId, coach: !!opts.forName, prevAt: prevAt, onLost: function () { me.note = "The connection dropped while FormTrackCheck.ai was writing. Checking whether your program was saved…"; live && live.refresh(); } });
        job = null; clearStatus();
        M.toast((me.who ? me.who + "'s program is ready: " : "Your program is ready: ") + n + " training days" + (live && live.visible() ? "." : ", in Routines."));
        if (live && live.onBuilt) await live.onBuilt();
      } catch (ex) {
        job = null; clearStatus();
        M.toast((ex && ex.message) || "Couldn't build the program. Try again in a minute.");
        if (live) live.failed(a);
      } finally { if (lock) lock.release().catch(function () {}); }
    })();
  }

  // opts: routines (the member's FormTrackCheck.ai routines), workouts, profile, coaching, onBuilt(), onStart(name, parsed)
  // forName: the coach building for this client (first name); the questions ask about them
  function section(sb, opts) {
    var who = opts.forName || "";
    function you(mine, theirs) { return who ? theirs : mine; }
    var box = h("div", { class: "list pg" });
    var ai = (opts.routines || []).slice().sort(function (a, b) { return a.position - b.position; });
    // the newest program, if two were briefly saved side by side
    var meta = ai.map(function (r) { return R.aiMeta(r.body); }).reduce(function (m, x) { return !m || String(x.at) > String(m.at) ? x : m; }, null);
    if (meta) ai = ai.filter(function (r) { return R.aiMeta(r.body).at === meta.at; });
    var answers = Object.assign({ goal: "", days: 0, minutes: 0, equipment: "", split: "auto", focus: [], per_day: 0, notes: "" }, meta ? meta.q : {});
    var auto = function () {};
    live = { onBuilt: opts.onBuilt, visible: function () { return document.body.contains(box); },
      refresh: function () { if (document.body.contains(box) && job) waiting(); },
      failed: function (a) { if (document.body.contains(box)) { Object.assign(answers, a); ask(steps.length - 1); } } };
    // the build carries on in the background: show it instead of the questions
    function waiting() {
      clear(box).appendChild(h("section", { class: "card ob pg-ob" }, h("div", { class: "pg-wait", role: "status" },
        h("div", { class: "loader-mark", "aria-hidden": "true" }),
        h("h1", { class: "ob-q", text: job.who ? "Writing " + job.who + "'s program" : "Writing your program" }),
        h("p", { class: "muted", text: job.note || "FormTrackCheck.ai is fitting " + R.aiSummary(job.answers).toLowerCase() + (job.who ? " to their details" : " to your details") + ". This can take a minute or two. Keep this page open and your screen on." }))));
    }
    function home() {
      clear(box);
      if (job) return waiting();
      if (!ai.length) {
        if (opts.intro === false) return;
        box.appendChild(h("section", { class: "card pg-intro" },
          h("p", { class: "eyebrow", text: "FormTrackCheck.ai · Program builder" }),
          h("h2", { text: "Build your program" }),
          h("p", { text: "Answer 5 quick questions. FormTrackCheck.ai writes a program around your goal, schedule and equipment, built around the 7 major movements." + (opts.coaching ? " Emerson can see it and adjust it." : "") }),
          h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: function () { ask(0); } }, "Build my program"))));
        return;
      }
      var planned = Number(meta.q.days) || ai.length, moved = Math.max(0, planned - ai.length);
      box.appendChild(h("section", { class: "card pg-head" },
        h("p", { class: "eyebrow", text: "FormTrackCheck.ai · Your program" }),
        h("h2", { text: planned + "-day program" }),
        h("p", { class: "muted mono", text: R.aiSummary(meta.q) + (meta.at ? " · built " + M.fmtDate(meta.at) : "") }),
        moved ? h("p", { class: "muted", text: moved === 1 ? "Emerson has adjusted 1 day. It's with his routines above." : "Emerson has adjusted " + moved + " days. They're with his routines above." }) : null,
        meta.demo ? h("p", { class: "trial-note", text: "Demo: a sample program made in this browser. On the live site, FormTrackCheck.ai writes it from your answers and your profile." }) : null,
        h("p", { class: "muted pg-fine", text: "Written by AI from your answers" + (opts.coaching ? ". Emerson can adjust it." : ".") + " Not medical advice: stop any exercise that causes pain." }),
        h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: function () { if (window.confirm("Answer again? Your new program replaces this one." + (opts.coaching ? " Days Emerson has adjusted stay." : ""))) ask(0); } }, "Answer again"))));
      ai.forEach(function (r) { box.appendChild(R.view(r, { workouts: opts.workouts, onStart: opts.onStart })); });
    }

    // ---------- the questionnaire (same look as the first-time questions)
    var steps = [goal, days, minutes, equipment, split, focus, perDay, notes, review];
    // back: from the review, go back to it once the changed step is answered
    function ask(start, back2review) {
      var i = start, cur = null, busy = false, timer = null;
      var bar = h("i"), count = h("span", { class: "eyebrow ob-count" }), stage = h("div", { class: "ob-stage" });
      function stop() { clearTimeout(timer); timer = null; }
      var back = h("button", { class: "btn ghost", type: "button", onclick: function () { stop(); if (i > 0) go(i - 1); else home(); } }, "Back");
      var next = h("button", { class: "btn", type: "submit" });
      var form = h("form", { class: "card ob pg-ob", novalidate: true, onsubmit: function (e) { e.preventDefault(); advance(); } },
        h("div", { class: "ob-top" }, h("div", { class: "ob-prog", "aria-hidden": "true" }, bar), count), stage, h("div", { class: "ob-nav" }, back, next));
      function go(n, focus) {
        stop(); i = n; cur = steps[i]();
        clear(stage).appendChild(cur.el); cur.el.classList.add("ob-in");
        bar.style.width = ((i + 1) / steps.length * 100) + "%";
        count.textContent = (i + 1) + " of " + steps.length;
        back.textContent = i ? "Back" : "Cancel";
        next.textContent = cur.last ? you("Build my program", "Build the program") : "Next";
        // keyboard and screen reader users land on the new question (the notes box opens the keyboard on phones)
        var f = cur.el.querySelector("textarea") || (focus && (cur.el.querySelector('[aria-checked="true"]') || cur.el.querySelector(".ob-choice")));
        if (f) try { f.focus({ preventScroll: true }); } catch (e) {}
      }
      function advance() {
        stop();
        if (busy || !cur || job) return;
        var err = cur.check && cur.check(); if (err) { form.classList.remove("shake"); void form.offsetWidth; form.classList.add("shake"); return M.toast(err); }
        if (back2review && i < steps.length - 1) return go(steps.length - 1, true);
        if (i < steps.length - 1) return go(i + 1, true);
        busy = true; startBuild(sb, opts, answers, meta ? meta.at : ""); waiting();
      }
      // picking a choice moves on by itself, once, from the question it was picked on
      auto = function () { stop(); var at = i; timer = setTimeout(function () { timer = null; if (!busy && i === at && i < steps.length - 1) advance(); }, 260); };
      clear(box).appendChild(form);
      go(start, true);
      try { form.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {}
    }
    // q = the question's heading id, so the choices and the notes box are named by the question
    function choices(list, key, q, cls) {
      var group = h("div", { class: "ob-choices " + (cls || ""), role: "radiogroup", "aria-labelledby": q });
      list.forEach(function (o) {
        var b = h("button", { type: "button", role: "radio", class: "ob-choice", "aria-checked": String(answers[key] === o[0]), onclick: function () {
          answers[key] = o[0]; group.querySelectorAll(".ob-choice").forEach(function (x) { x.setAttribute("aria-checked", String(x === b)); });
          auto();
        } }, h("b", { text: o[1] }), o[2] ? h("small", { text: o[2] }) : null);
        group.appendChild(b);
      });
      // arrow keys move between the choices
      group.addEventListener("keydown", function (e) {
        var d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return;
        var all = [].slice.call(group.querySelectorAll(".ob-choice")), k = all.indexOf(document.activeElement);
        if (k < 0) return; e.preventDefault(); all[(k + d + all.length) % all.length].focus();
      });
      return group;
    }
    function head(t, sub) { var id = "pg-q" + (++uid); return { id: id, el: [h("h1", { class: "ob-q", id: id, text: t }), sub ? h("p", { class: "muted ob-sub", text: sub }) : null] }; }
    function goal() { var q = head(you("What's your main goal?", "What's " + who + "'s main goal?")); return { el: h("div", null, q.el, choices(GOALS, "goal", q.id)), check: function () { if (!answers.goal) return "Pick a goal."; } }; }
    function days() { var q = head(you("How many days a week can you train?", "How many days a week can " + who + " train?")); return { el: h("div", null, q.el, choices(DAYS, "days", q.id, "row4"), h("p", { class: "muted ob-sub pg-unit", text: "days a week" })), check: function () { if (!answers.days) return "Pick how many days."; } }; }
    function minutes() { var q = head("How long can a session be?", "Including a short warm-up."); return { el: h("div", null, q.el, choices(MINUTES, "minutes", q.id, "row4"), h("p", { class: "muted ob-sub pg-unit", text: "minutes" })), check: function () { if (!answers.minutes) return "Pick how long a session can be."; } }; }
    function equipment() { var q = head(you("What equipment do you have?", "What equipment does " + who + " have?")); return { el: h("div", null, q.el, choices(EQUIPMENT, "equipment", q.id)), check: function () { if (!answers.equipment) return "Pick your equipment."; } }; }
    function notes() {
      var q = head("Anything else?", you("Muscles to focus on, exercises you like or skip, your schedule. Optional.", "Muscles to focus on, exercises they like or skip, their schedule. Optional."));
      var t = h("textarea", { id: "pg-notes", maxlength: "300", "aria-labelledby": q.id, placeholder: you("e.g. Bring up my legs. No barbell squats. I run on Saturdays.", "e.g. Bring up legs. No barbell squats. Runs on Saturdays.") }); t.value = answers.notes || "";
      t.addEventListener("input", function () { answers.notes = t.value; });
      var p = opts.profile || {}, age = window.MSPProfile && MSPProfile.age ? MSPProfile.age(p.birth_date) : null;
      var uses = [LEVEL_TXT[p.experience], age != null && age > 0 ? age + " years old" : "", p.injuries ? you("the injuries you noted", "the injuries they noted") : ""].filter(Boolean);
      return { el: h("div", null, q.el, t,
        uses.length ? h("p", { class: "muted pg-uses", text: you("Also using your details: ", "Also using their details: ") + uses.join(" · ") + "." }) : null) };
    }
    function split() { var q = head("How should the week be split?"); return { el: h("div", null, q.el, choices(SPLITS, "split", q.id)) }; }
    function focus() {
      var q = head("Any muscles to bring up?", "Pick up to 3, or none for a balanced program.");
      var group = h("div", { class: "ob-choices chips", role: "group", "aria-labelledby": q.id });
      FOCUS.forEach(function (o) {
        var b = h("button", { type: "button", class: "ob-choice", "aria-pressed": String(answers.focus.indexOf(o[0]) >= 0), onclick: function () {
          var k = answers.focus.indexOf(o[0]);
          if (k >= 0) answers.focus.splice(k, 1); else if (answers.focus.length < 3) answers.focus.push(o[0]); else return M.toast("Pick up to 3.");
          b.setAttribute("aria-pressed", String(answers.focus.indexOf(o[0]) >= 0));
        } }, h("b", { text: o[1] }));
        group.appendChild(b);
      });
      return { el: h("div", null, q.el, group) };
    }
    function perDay() { var q = head("How many exercises per session?"); return { el: h("div", null, q.el, choices(PER_DAY, "per_day", q.id, "row4"), h("p", { class: "muted ob-sub pg-unit", text: "exercises" })) }; }
    function txt(list, v) { var x = list.find(function (o) { return o[0] === v; }); return x ? x[1] : "—"; }
    function review() {
      var q = head("Check your answers", "Change any step, then build.");
      var rows = [["Goal", txt(GOALS, answers.goal), 0], ["Days a week", answers.days, 1], ["Session length", answers.minutes + " min", 2], ["Equipment", txt(EQUIPMENT, answers.equipment), 3],
        ["Split", txt(SPLITS, answers.split), 4], ["Focus", answers.focus.length ? answers.focus.map(function (f) { return txt(FOCUS, f); }).join(", ") : "Balanced", 5],
        ["Exercises per session", answers.per_day ? answers.per_day : "AI picks", 6], ["Notes", answers.notes ? answers.notes : "None", 7]];
      return { last: true, el: h("div", null, q.el, h("dl", { class: "pg-review" }, rows.map(function (r) {
        return h("div", { class: "pg-row" }, h("dt", { text: r[0] }), h("dd", { text: String(r[1]) }), h("button", { class: "btn ghost small", type: "button", onclick: function () { ask(r[2], true); } }, "Change"));
      }))) };
    }
    home();
    box.start = function () { ask(0); };
    return box;
  }

  // ---------- live: the server asks Claude, checks the program and saves it
  // o: clientId, prevAt (when the current program was built), onLost()
  async function serverBuild(sb, answers, o) {
    var s = (await sb.auth.getSession()).data.session;
    if (!s) throw new Error("Sign in again to build a program.");
    var started = Date.now(), ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 295000); // the server gives up at 4 minutes (api/_program.js)
    try {
      var r = await fetch("/api/program", { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json", Authorization: "Bearer " + s.access_token }, body: JSON.stringify(o.coach ? { answers: answers, clientId: o.clientId } : { answers: answers }) });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(j.error || "Couldn't build the program (error " + r.status + "). Try again in a minute.");
      return j.days;
    } catch (ex) {
      if (ex && ex.name === "AbortError") throw new Error("FormTrackCheck.ai took too long. Try again in a minute.");
      if (!(ex instanceof TypeError)) throw ex;
      // The connection dropped (a locked screen, another app, a weak signal). The server carries on, so look for
      // the program in the routines until it would have finished.
      if (o.coach) throw new Error("The connection dropped. Check Routines in a minute before you build again.");
      o.onLost && o.onLost();
      var n = await savedSince(sb, o.clientId, o.prevAt, started + 270000);
      if (n) return n;
      throw new Error("The connection dropped and the program didn't arrive. Check Routines again in a minute before you answer again.");
    } finally { clearTimeout(timer); }
  }
  // training days of a program newer than the one built at prevAt, or 0 if none turns up by the deadline
  async function savedSince(sb, clientId, prevAt, deadline) {
    for (;;) {
      try {
        var res = await sb.from("routines").select("body").eq("client_id", clientId);
        var news = (res.data || []).map(function (x) { return R.aiMeta(x.body); }).filter(function (m) { return m && m.at && m.at !== prevAt && !m.demo; });
        if (news.length) { var at = news.reduce(function (a, m) { return m.at > a ? m.at : a; }, ""); return news.filter(function (m) { return m.at === at; }).length; }
      } catch (e) {}
      if (Date.now() > deadline) return 0;
      await new Promise(function (r) { setTimeout(r, 8000); });
    }
  }

  // ---------- demo: a sample built in the browser from simple rules, clearly labelled as a demo
  var LIB = {
    gym: { squat: ["Back squat", "Goblet squat"], hinge: ["Romanian deadlift", "Hip thrust"], lunge: ["Bulgarian split squat", "Walking lunge"], hpush: ["Bench press", "Incline dumbbell press"], vpush: ["Overhead press", "Dumbbell shoulder press"], hpull: ["Barbell row", "Seated cable row"], vpull: ["Lat pulldown", "Pull-up"] },
    dumbbells: { squat: ["Goblet squat", "Goblet squat"], hinge: ["Dumbbell Romanian deadlift", "Single-leg Romanian deadlift"], lunge: ["Reverse lunge", "Bulgarian split squat"], hpush: ["Dumbbell bench press", "Push-up"], vpush: ["Dumbbell shoulder press", "Dumbbell shoulder press"], hpull: ["Dumbbell row", "Dumbbell row"], vpull: ["Pull-up", "Chin-up"] },
    bodyweight: { squat: ["Bodyweight squat", "Bodyweight squat"], hinge: ["Glute bridge", "Single-leg Romanian deadlift"], lunge: ["Reverse lunge", "Step-up"], hpush: ["Push-up", "Push-up"], vpush: ["Pike push-up", "Pike push-up"], hpull: ["Inverted row", "Inverted row"], vpull: ["Pull-up", "Chin-up"] },
  };
  var SPLIT = {
    full: [["squat", "hpush", "hpull", "hinge", "vpush", "vpull"], ["hinge", "vpush", "vpull", "lunge", "hpush", "hpull"]],
    upper: ["hpush", "hpull", "vpush", "vpull"], lower: ["squat", "hinge", "lunge"], push: ["hpush", "vpush", "hpush"], pull: ["hpull", "vpull", "hpull"],
  };
  function demoProgram(a) {
    var lib = LIB[a.equipment], plan;
    if (a.days <= 3) plan = [["Full body A", SPLIT.full[0], 0], ["Full body B", SPLIT.full[1], 1], ["Full body C", SPLIT.full[0], 1]].slice(0, a.days);
    else if (a.days === 4) plan = [["Upper", SPLIT.upper, 0], ["Lower", SPLIT.lower, 0], ["Upper", SPLIT.upper, 1], ["Lower", SPLIT.lower, 1]];
    else plan = [["Upper", SPLIT.upper, 0], ["Lower", SPLIT.lower, 0], ["Push", SPLIT.push, 1], ["Pull", SPLIT.pull, 1], ["Legs", SPLIT.lower, 1]];
    var reps = { muscle: "8-12", strength: "4-6", fat: "10-15", health: "8-12" }[a.goal], sets = { muscle: 3, strength: 4, fat: 3, health: 3 }[a.goal];
    var week = plan.map(function (d, i) {
      var seen = {}, items = d[1].map(function (k, j) { var n = lib[k][(d[2] + j) % 2 === 1 && lib[k][1] ? 1 : 0]; if (seen[n]) n = lib[k][0] === n ? lib[k][1] : lib[k][0]; seen[n] = 1;
        var rp = j === 0 ? reps : a.goal === "strength" ? "6-10" : reps;
        return { name: n, sets: sets, reps: rp, load: a.equipment === "bodyweight" ? "BW" : "", rest: R.restFor(rp), note: "Full range: all the way down, all the way up." }; });
      return { name: "Day " + (i + 1) + " · " + d[0], items: items };
    });
    // fit each session in the time, taking off first the exercises whose movement is also trained on another day
    var move = {}; Object.keys(lib).forEach(function (k) { lib[k].forEach(function (n) { move[n] = k; }); });
    week.forEach(function (d) {
      while (d.items.length > 3 && minutesOf(d.items) > a.minutes + 2) {
        var c = {}; week.forEach(function (w) { w.items.forEach(function (x) { c[move[x.name]] = (c[move[x.name]] || 0) + 1; }); });
        var k = d.items.length - 1;
        for (var j = d.items.length - 1; j >= 0; j--) if (c[move[d.items[j].name]] > 1) { k = j; break; }
        d.items.splice(k, 1);
      }
    });
    return week;
  }
  function minutesOf(items) { var s = 300; items.forEach(function (x) { s += x.sets * 45 + Math.max(0, x.sets - 1) * x.rest + 60; }); return s / 60; }
  async function demoBuild(sb, opts, a) {
    await new Promise(function (r) { setTimeout(r, 1200); });
    var at = new Date().toISOString(), q = { goal: a.goal, days: a.days, minutes: a.minutes, equipment: a.equipment, notes: String(a.notes || "").trim().slice(0, 300) };
    var rows = demoProgram(q).map(function (d, i) {
      return { client_id: opts.clientId, name: d.name, position: 100 + i, updated_at: at, body: R.TAG + JSON.stringify({ items: d.items, notes: i === 0 ? "Warm up with a light set of the first exercise. When every set reaches the top of the rep range, add a little weight next time. Film one set from the side so FormTrackCheck.ai can check your depth." : "", src: "ai", demo: true, at: at, q: q }) };
    });
    M.check(await sb.from("routines").insert(rows));
    for (var k = 0; k < (opts.routines || []).length; k++) M.check(await sb.from("routines").delete().eq("id", opts.routines[k].id));
    return rows.length;
  }

  window.MSPProgram = { section: section, demoProgram: demoProgram, serverBuild: serverBuild };
})();
