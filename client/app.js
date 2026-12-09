// Member portal. Coaching clients: everything Emerson logs plus their own tracking and messages.
// FormTrackCheck.ai members (plan "rig", self-guided, $19.99/month): their own dashboard, workouts, goals, habits, nutrition
// and form tracking, plus membership billing. No messaging (that's part of coaching).
(function () {
  "use strict";
  var M = window.MSP, V = window.MSPViews, h = M.h, clear = M.clear;
  var root = document.getElementById("app");
  var sb, me, data = {}, tab = "dashboard", session;
  try { tab = localStorage.getItem("msp-client-tab") || tab; } catch (e) {}

  var COACHING_TABS = [["dashboard", "Dashboard"], ["workouts", "Workouts"], ["messages", "Messages"], ["log", "Log workout"], ["routines", "Routines"], ["nutrition", "Nutrition"], ["health", "Health"], ["goals", "Goals"], ["habits", "Habits"], ["form", "FormTrackCheck.ai"], ["formula", "The Formula"], ["account", "Account"]];
  var RIG_TABS = [["dashboard", "Dashboard"], ["log", "Log workout"], ["routines", "Routines"], ["workouts", "Workouts"], ["goals", "Goals"], ["habits", "Habits"], ["nutrition", "Nutrition"], ["health", "Health"], ["form", "FormTrackCheck.ai"], ["formula", "The Formula"], ["account", "Account"]];
  var LIVE = ["trialing", "active", "past_due"];
  function isRig() { return me.plan === "rig"; }
  function live() { return !isRig() || LIVE.indexOf(me.sub_status) >= 0; }
  // Health shows once supabase/health.sql has been run (and health.js is loaded: in the first visit after a release
  // an old cached page may not have it yet)
  function tabs() { var t = isRig() ? RIG_TABS : COACHING_TABS; return window.MSPHealth && !data.healthMissing ? t : t.filter(function (x) { return x[0] !== "health"; }); }

  async function start() {
    try { sb = await M.connect(); } catch (e) { return fatal(e.message); }
    var s = session = (await sb.auth.getSession()).data.session;
    if (!s) return location.replace(M.base ? M.base + "/" : "/login/");
    var aal = (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data || {};
    if (aal.currentLevel !== "aal2") return location.replace(M.base ? M.base + "/" : "/login/");
    await sb.rpc("link_client");
    var rows = M.check(await sb.from("clients").select("*").limit(1));
    if (!rows.length) { if ((await sb.rpc("is_coach")).data) return location.replace(M.base + "/coach/"); return notSetUp(s.user.email); }
    me = rows[0];
    if (!live()) return lapsed();
    if (!tabs().some(function (t) { return t[0] === tab; })) tab = "dashboard";
    await load();
    if (needsSetup()) return setup();
    await begin();
  }

  // New members set their starting point (height, weight, birth date, years training) before anything else,
  // so progress is measured from day one. Skipped if the client_profiles table isn't set up yet.
  function needsSetup() { return !data.profileMissing && !MSPProfile.complete(data.profile, data.logs); }
  function setup() {
    clear(root).append(M.topbar(isRig() ? "FormTrackCheck.ai" : "Client portal", signOut, me.email), h("main", { class: "wrap setup" },
      MSPProfile.onboard(sb, me.id, { profile: data.profile, logs: data.logs, onDone: async function () {
        await load();
        if (needsSetup()) return setup();
        welcome();
      } })));
  }
  // A short hello between the questionnaire and the workflow, shown once.
  function welcome() {
    var items = [["Log", "Every set you lift, with last time's numbers right beside it."],
      ["Check", "FormTrackCheck.ai reads your form from a side-view video, rep by rep."],
      [isRig() ? "Progress" : "Coach", isRig() ? "Weight, strength and goals, measured from today." : "Emerson builds your program, reviews your form and answers your messages."]];
    var go = h("button", { class: "btn", type: "button", onclick: async function () { go.disabled = true; tab = "dashboard"; try { localStorage.setItem("msp-client-tab", tab); } catch (e) {} await begin(); } }, "Enter your workflow");
    clear(root).append(M.topbar(isRig() ? "FormTrackCheck.ai" : "Client portal", signOut, me.email), h("main", { class: "wrap setup" },
      h("section", { class: "card welcome" },
        h("p", { class: "eyebrow", text: "Starting point saved" }),
        h("h1", { class: "ob-hero" }, "Welcome to ", h("span", { class: "shine-text", text: "Emerson Rocha Performance." })),
        h("p", { class: "ob-lead" }, h("b", { text: "Your digital gym." }), " Every session, weigh-in, form video and goal you log is stored here, so you can always see how far you've come."),
        h("ul", { class: "welcome-list" }, items.map(function (x) { return h("li", null, h("b", { text: x[0] }), h("span", { text: x[1] })); })),
        h("div", { class: "actions" }, go))));
    try { go.focus({ preventScroll: true }); } catch (e) {}
  }

  async function begin() {
    if (!isRig()) {
      await loadUnread();
      MSPMessages.subscribe(sb, "coach", async function (m) {
        MSPMessages.notify("New message from Emerson", m.body);
        if (openThread) await openThread.refresh();
        await loadUnread(); updateBadge();
      }, async function () { await loadUnread(); updateBadge(); });
    }
    render();
  }

  async function load() {
    var id = me.id;
    var res = await Promise.all([
      sb.from("workouts").select("*, workout_sets(*)").eq("client_id", id).order("performed_on", { ascending: false }).limit(200),
      sb.from("routines").select("*").eq("client_id", id).order("position"),
      sb.from("nutrition_targets").select("*").eq("client_id", id).maybeSingle(),
      sb.from("nutrition_logs").select("*").eq("client_id", id).order("logged_on", { ascending: false }).limit(60),
      sb.from("goals").select("*").eq("client_id", id).order("updated_at", { ascending: false }),
      sb.from("form_videos").select("*").eq("client_id", id).order("created_at", { ascending: false }),
      sb.from("habits").select("*, habit_checks(done_on)").eq("client_id", id).eq("active", true).order("created_at"),
      sb.from("client_profiles").select("*").eq("client_id", id).maybeSingle(),
      sb.from("health_days").select("*").eq("client_id", id).order("day", { ascending: false }).limit(400),
    ]);
    data = { workouts: M.check(res[0]), routines: M.check(res[1]), targets: M.check(res[2]), logs: M.check(res[3]), goals: M.check(res[4]), videos: M.check(res[5]), habits: res[6].error ? [] : res[6].data,
      // client details need supabase/profile.sql; until it's run the portal works as before
      profile: res[7].error ? null : res[7].data, profileMissing: !!res[7].error,
      // health data needs supabase/health.sql; until it's run there is no Health tab
      health: res[8].error ? [] : res[8].data || [], healthMissing: !!res[8].error };
  }

  function fatal(msg) { clear(root).appendChild(h("div", { class: "wrap signin" }, h("div", { class: "card" }, h("h1", { text: "Can't open the portal" }), h("p", { text: msg })))); }
  // Signed in, but this email has no membership: join RIG with it (checkout uses the same email,
  // so the membership links to this login) or try FormTrackCheck.ai once for free first.
  function notSetUp(email) {
    var join = h("button", { class: "btn", type: "button", onclick: function () { checkout(join, email); } }, "Join FormTrackCheck.ai");
    clear(root).append(M.topbar("Client portal", signOut, email), h("main", { class: "wrap" }, h("div", { class: "card" },
      h("h1", { text: "No membership on this email yet" }),
      h("p", null, "You're signed in as ", h("b", { text: email }), "."),
      h("p", { class: "muted", text: "Joined FormTrackCheck.ai? Log in with the same email you used at checkout. Coaching client? Ask Emerson to add this email to your profile, then sign in again." }),
      h("p", { text: "The FormTrackCheck.ai membership is " + (Date.now() < Date.UTC(2027, 0, 1, 5, 0, 0) ? "$15.99/month in the Christmas sale (kept while you stay)" : "$19.99/month") + ", billed from the day you join until you cancel. Want to see it first? Run one free analysis on a video of your own." }),
      h("div", { class: "actions" }, join, h("a", { class: "btn ghost", href: "/rig/try" }, "Try one free analysis"), h("button", { class: "btn ghost", type: "button", onclick: signOut }, "Use a different email")))));
  }
  var unread = 0, openThread = null;
  async function loadUnread() { var r = await sb.from("messages").select("id").eq("client_id", me.id).eq("sender", "coach").is("read_at", null); unread = (r.data || []).length; }
  function updateBadge() {
    var t = document.querySelector('.tab[data-tab="messages"]'); if (t) t.textContent = "Messages" + (unread ? " (" + unread + ")" : "");
    document.title = (unread ? "(" + unread + ") " : "") + (me && isRig() ? "FormTrackCheck.ai" : "Client Portal") + " · Emerson Rocha Performance";
  }
  function messagesTab(p) {
    openThread = MSPMessages.thread(sb, me.id, "client", { title: "Message Emerson", subtitle: "Replies show up here", onChange: async function () { await loadUnread(); updateBadge(); } });
    p.appendChild(openThread.el);
    var nb = MSPMessages.notifyButton(); if (nb) p.appendChild(h("div", { class: "actions" }, nb, h("span", { class: "muted", text: "Get a notification when Emerson replies." })));
  }

  async function signOut() { await sb.auth.signOut(); location.replace(M.base ? M.base + "/" : "/login/"); }

  // The tab strip is built again on every draw, which puts it back at its start: on a phone, bring the open tab
  // back into view.
  function showTab(bar) { var s = bar && bar.querySelector('[aria-selected="true"]'); if (s) bar.scrollLeft += s.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.clientWidth - s.offsetWidth) / 2; }

  var slideDir = 0;
  function tabIndex(k) { return tabs().map(function (t) { return t[0]; }).indexOf(k); }
  function render() {
    if (!tabs().some(function (t) { return t[0] === tab; })) tab = "dashboard";
    var tabBar = h("div", { class: "tabs", role: "tablist" }, tabs().map(function (t) {
      return h("button", { class: "tab", role: "tab", type: "button", "data-tab": t[0], "aria-selected": String(tab === t[0]), onclick: function () { window.MSPLoader && MSPLoader.flash(); slideDir = tabIndex(t[0]) >= tabIndex(tab) ? 1 : -1; tab = t[0]; try { localStorage.setItem("msp-client-tab", tab); } catch (e) {} render(); } }, t[1]);
    }));
    openThread = null;
    var panel = h("div", { class: "list" });
    // the new tab's content slides in from the side of the tab that was tapped (left or right of the open one)
    if (slideDir) { panel.classList.add("pane-in"); panel.style.setProperty("--dir", slideDir); slideDir = 0; }
    ({ formula: function (p) { p.appendChild(V.formula()); }, dashboard: dashboardTab, log: logTab, habits: habitsTab, account: accountTab, messages: messagesTab, workouts: workoutsTab, routines: routinesTab, nutrition: nutritionTab, health: healthTab, goals: goalsTab, form: formTab })[tab](panel);
    var label = isRig() ? "FormTrackCheck.ai" : "Client portal";
    clear(root).append(M.topbar(label, signOut, me.email),
      h("main", { class: "wrap" }, h("div", null, h("p", { class: "eyebrow", text: isRig() ? "FormTrackCheck.ai · Self-guided" : "Your workflow" }), h("h1", { text: "Hi, " + me.full_name.split(" ")[0] })), memberNote(), tabBar, panel));
    showTab(tabBar);
    updateBadge();
  }

  function workoutsTab(p) {
    var pc = V.progressCard(data.workouts); if (pc) p.appendChild(pc);
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Sessions" }), V.workoutList(data.workouts, {
      emptyText: isRig() ? "No sessions yet. Tap Log workout to add your first." : "Your sessions show up here as soon as you or Emerson log them.",
      canDelete: function (w) { return w.created_by === "client"; },
      onDelete: async function (w) { if (!confirmIt("Delete the " + M.fmtDate(w.performed_on) + " session?")) return; try { M.check(await sb.from("workouts").delete().eq("id", w.id)); M.toast("Session deleted"); await load(); render(); } catch (ex) { M.toast(ex.message); } } })));
  }

  // Emerson's routines first (coaching), then the program FormTrackCheck.ai built from the member's answers.
  function routinesTab(p) {
    function onStart(name, parsed) {
      if (!MSPRoutines.startDraft("msp-draft-self-" + me.id, name, parsed)) return;
      tab = "log"; try { localStorage.setItem("msp-client-tab", tab); } catch (e) {} render(); M.toast("Routine loaded. Fill in what you actually did.");
    }
    // isAI / isSelf are missing only from an old cached routines.js in the first visit after a release: show plain routines then
    var isAI = MSPRoutines.isAI || function () { return false; }, isSelf = MSPRoutines.isSelf || function () { return false; };
    var coachMade = data.routines.filter(function (r) { return !isAI(r) && !isSelf(r); }), mine = data.routines.filter(isSelf), ai = data.routines.filter(isAI);
    var slot = h("div", { class: "list" });

    // ---------- Build your own: saved through api/my-routine.js (members can only read routines in the database)
    async function saveOwn(rt, name, body) {
      if (M.base) { // demo: straight into the demo database
        var b2 = body.replace(/\}\s*$/, ',"src":"self"}');
        if (rt.id) M.check(await sb.from("routines").update({ name: name, body: b2 }).eq("id", rt.id));
        else M.check(await sb.from("routines").insert({ client_id: me.id, name: name, body: b2, position: data.routines.length + 1 }));
      } else {
        var tok = (await sb.auth.getSession()).data.session.access_token;
        var r = await fetch("/api/my-routine", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", id: rt.id || null, name: name, body: body }) });
        var j = await r.json().catch(function () { return {}; });
        if (!r.ok) throw new Error(j.error || "Couldn't save. Try again.");
      }
      M.toast(rt.id ? "Routine saved" : "Routine added"); await load(); render();
    }
    async function deleteOwn(rt) {
      if (!window.confirm("Delete " + rt.name + "?")) return;
      try {
        if (M.base) M.check(await sb.from("routines").delete().eq("id", rt.id));
        else {
          var tok = (await sb.auth.getSession()).data.session.access_token;
          var r = await fetch("/api/my-routine", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", id: rt.id }) });
          if (!r.ok) throw new Error(((await r.json().catch(function () { return {}; })).error) || "Couldn't delete.");
        }
        M.toast("Deleted"); await load(); render();
      } catch (ex) { M.toast(ex.message); }
    }
    function openEditor(rt) {
      var ed = MSPRoutines.editor({ routine: rt || {}, workouts: data.workouts, onSave: function (name, body) { return saveOwn(rt || {}, name, body); } });
      var cancel = h("button", { class: "btn ghost", type: "button", onclick: function () { render(); } }, "Cancel");
      var acts = ed.querySelectorAll(".actions"); acts[acts.length - 1].appendChild(cancel);
      clear(slot).appendChild(ed); M.reveal && M.reveal(ed);
      try { ed.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) {}
    }

    var program = window.MSPProgram && MSPRoutines.aiSummary ? MSPProgram.section(sb, { clientId: me.id, routines: ai, workouts: data.workouts, profile: data.profile, coaching: !isRig(), onStart: onStart, intro: false,
      // the build can finish while another tab is open: refresh the data, and redraw only if Routines is showing
      onBuilt: async function () { await load(); if (tab === "routines") render(); } }) : null;

    p.appendChild(h("section", { class: "card rt-choose" },
      h("p", { class: "eyebrow", text: "New routine" }),
      h("h2", { text: "Build a routine" }),
      h("div", { class: "rt-options" },
        h("button", { class: "rt-option", type: "button", onclick: function () { openEditor(null); } },
          h("b", { text: "Build your own" }), h("small", { text: "Pick each exercise, then set the sets, reps, load and rest." })),
        program ? h("button", { class: "rt-option", type: "button", onclick: function () { clear(slot); program.start(); } },
          h("b", { text: "Use AI" }), h("small", { text: "FormTrackCheck.ai builds it from your goal. You choose every step: days, time, equipment, split, focus and exercises per session." })) : null)));
    p.appendChild(slot);
    if (program) p.appendChild(program);
    mine.forEach(function (r) {
      var v = MSPRoutines.view(r, { workouts: data.workouts, onStart: onStart });
      var acts = v.querySelector(".actions") || v.appendChild(h("div", { class: "actions" }));
      acts.append(h("button", { class: "btn ghost", type: "button", onclick: function () { openEditor(r); } }, "Edit"), h("button", { class: "btn ghost", type: "button", onclick: function () { deleteOwn(r); } }, "Delete"));
      p.appendChild(v);
    });
    if (coachMade.length) p.appendChild(h("p", { class: "eyebrow rt-from", text: "From Emerson" }));
    coachMade.forEach(function (r) { p.appendChild(MSPRoutines.view(r, { workouts: data.workouts, onStart: onStart })); });
  }

  function nutritionTab(p) {
    var t = data.targets;
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Daily targets" }),
      t ? h("div", { class: "macros" }, [["Calories", t.calories, ""], ["Protein", t.protein_g, "g"], ["Carbs", t.carbs_g, "g"], ["Fat", t.fat_g, "g"]].map(function (m) {
        return h("div", { class: "macro" }, h("span", { class: "eyebrow", text: m[0] }), h("b", { text: m[1] == null ? "–" : M.fmtNum(m[1]) + m[2] }));
      })) : h("p", { class: "muted", text: isRig() ? "Set your daily targets below." : "Emerson will set your targets after your first check-in." }),
      t && t.notes ? h("p", { style: "white-space:pre-wrap", text: t.notes }) : null));
    if (isRig()) p.appendChild(targetsForm(t || {}));

    var f = { date: h("input", { id: "nl-date", type: "date", value: M.today() }), cal: h("input", { id: "nl-cal", type: "number", inputmode: "numeric", min: "0" }), pro: h("input", { id: "nl-pro", type: "number", inputmode: "numeric", min: "0" }),
      bw: h("input", { id: "nl-bw", type: "number", inputmode: "decimal", step: "0.1", min: "0" }), unit: h("select", { id: "nl-unit" }, h("option", { text: "lb" }), h("option", { text: "kg" })), notes: h("input", { id: "nl-notes", placeholder: "Optional" }) };
    p.appendChild(h("form", { class: "card", onsubmit: async function (e) {
      e.preventDefault();
      if (!f.cal.value && !f.pro.value && !f.bw.value) return M.toast("Add calories, protein or bodyweight.");
      try {
        M.check(await sb.from("nutrition_logs").insert({ client_id: me.id, logged_on: f.date.value || M.today(), calories: M.num(f.cal.value), protein_g: M.num(f.pro.value), bodyweight: M.num(f.bw.value), bw_unit: f.unit.value, notes: f.notes.value.trim() || null }));
        M.toast("Check-in saved"); await load(); render();
      } catch (ex) { M.toast(ex.message); }
    } }, h("h2", { text: "Daily check-in" }),
      h("div", { class: "row" }, h("label", { class: "f" }, "Date", f.date), h("label", { class: "f" }, "Calories", f.cal), h("label", { class: "f" }, "Protein (g)", f.pro)),
      h("div", { class: "row" }, h("label", { class: "f" }, "Bodyweight", f.bw), h("label", { class: "f" }, "Unit", f.unit), h("label", { class: "f" }, "Notes", f.notes)),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Save check-in"))));

    // weigh-ins can be in lb or kg (check-ins and your details): chart them all in the latest one's unit
    var bwLogs = data.logs.filter(function (l) { return l.bodyweight != null; }), bwU = bwLogs.length ? bwLogs[0].bw_unit || "lb" : "lb";
    var bwPts = bwLogs.map(function (l) { var v = Number(l.bodyweight), u = l.bw_unit || "lb"; return { date: l.logged_on, value: u === bwU ? v : bwU === "kg" ? v * 0.45359237 : v / 0.45359237, unit: bwU }; }).reverse();
    if (bwPts.length) p.appendChild(h("section", { class: "card" }, h("h2", { text: "Bodyweight" }), M.lineChart(bwPts, { unit: bwU, label: "Bodyweight over time" })));
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Recent check-ins" }), data.logs.length ? h("div", { class: "table-scroll" }, h("table", { class: "sets" },
      h("thead", null, h("tr", null, ["Date", "Calories", "Protein", "Bodyweight", "Notes", ""].map(function (x) { return h("th", { text: x }); }))),
      h("tbody", null, data.logs.map(function (l) {
        return h("tr", null, h("td", { text: M.fmtDate(l.logged_on) }), h("td", { class: "mono", text: M.fmtNum(l.calories) }), h("td", { class: "mono", text: l.protein_g == null ? "–" : l.protein_g + "g" }),
          h("td", { class: "mono", text: l.bodyweight == null ? "–" : M.fmtNum(l.bodyweight) + " " + l.bw_unit }), h("td", { text: l.notes || "" }),
          h("td", null, h("button", { class: "btn ghost small", type: "button", "aria-label": "Delete check-in", onclick: async function () { try { M.check(await sb.from("nutrition_logs").delete().eq("id", l.id)); await load(); render(); } catch (ex) { M.toast(ex.message); } } }, "Delete")));
      })))) : h("p", { class: "muted", text: "No check-ins yet." })));
  }

  // Steps, sleep, resting heart rate and active calories: typed in, or imported from an Apple Health export
  function healthTab(p) {
    p.appendChild(MSPHealth.member(sb, me.id, { days: data.health, note: isRig() ? "Private to you. Emerson can see it for support." : "Only you and Emerson can see this.",
      onChange: async function () { await load(); render(); } }));
  }

  function goalsTab(p) {
    p.appendChild(goalForm());
    var card = h("section", { class: "card" }, h("h2", { text: "Goals" }));
    if (!data.goals.length) card.appendChild(h("div", { class: "empty", text: isRig() ? "Add your first goal above." : "Add a goal above, or set them with Emerson at your first session." }));
    data.goals.forEach(function (g) {
      var pr = V.goalProgress(g);
      var inp = h("input", { id: "goal-" + g.id, type: "number", step: "0.1", inputmode: "decimal", value: g.current_value == null ? "" : g.current_value, style: "max-width:120px" });
      card.appendChild(h("div", { class: "goal" },
        h("div", { class: "goal-top" }, h("b", { text: g.title }), h("span", { class: "pill" + (g.status === "achieved" ? " solid" : ""), text: g.status })),
        pr == null ? null : h("div", { class: "bar", role: "img", "aria-label": Math.round(pr * 100) + "% of the way" }, h("i", { style: "width:" + Math.round(pr * 100) + "%" })),
        h("p", { class: "muted mono", text: "Start " + M.fmtNum(g.start_value) + " · now " + M.fmtNum(g.current_value) + " · target " + M.fmtNum(g.target_value) + (g.unit ? " " + g.unit : "") + (g.due_on ? " · by " + M.fmtDate(g.due_on) : "") }),
        g.status === "active" ? h("div", { class: "actions" }, h("label", { class: "f", for: "goal-" + g.id, style: "font-weight:500" }, "Update progress"), inp,
          h("button", { class: "btn small", type: "button", onclick: async function () { try { var ch = { current_value: M.num(inp.value) }; if (g.created_by === "client" && g.target_value != null && ch.current_value != null && (g.target_value >= g.start_value ? ch.current_value >= g.target_value : ch.current_value <= g.target_value)) ch.status = "achieved"; M.check(await sb.from("goals").update(ch).eq("id", g.id)); M.toast(ch.status ? "Goal achieved. Nice work." : "Progress saved"); await load(); render(); } catch (ex) { M.toast(ex.message); } } }, "Save")) : null,
        g.created_by === "client" ? h("div", { class: "actions" },
          g.status !== "active" ? h("button", { class: "btn ghost small", type: "button", onclick: async function () { try { M.check(await sb.from("goals").update({ status: "active" }).eq("id", g.id)); await load(); render(); } catch (ex) { M.toast(ex.message); } } }, "Reopen") : null,
          h("button", { class: "btn ghost small", type: "button", onclick: async function () { if (!confirmIt("Delete this goal?")) return; try { M.check(await sb.from("goals").delete().eq("id", g.id)); await load(); render(); } catch (ex) { M.toast(ex.message); } } }, "Delete")) : h("p", { class: "muted", style: "font-size:.8125rem", text: "Set with Emerson" })));
    });
    p.appendChild(card);
  }

  function confirmIt(msg) { try { return window.confirm(msg); } catch (e) { return true; } }
  function dayISO(d) { var x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); }
  function fmtLong(iso) { return iso ? new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" }) : ""; }

  // RIG has no free trial: members are billed from the day they join. Stripe can still report
  // "trialing" on old test memberships; those read as active, with the first payment date.
  function legacyTrial(c) { return c.sub_status === "trialing" && c.trial_ends_at ? c.trial_ends_at : null; }

  // Payment or ending reminder under the greeting for RIG members.
  function memberNote() {
    if (!isRig()) return null;
    var first = legacyTrial(me), ends = first || me.period_ends_at;
    var msg = me.sub_status === "past_due" ? "We couldn't take your last payment. Update your card in Account to keep FormTrackCheck.ai."
      : me.cancel_at_period_end && ends ? "Your membership ends on " + fmtLong(ends) + "."
      : first ? "Your first $19.99 payment is on " + fmtLong(first) + "." : "";
    return msg ? h("p", { class: "trial-note" + (me.sub_status === "past_due" ? " warn" : ""), role: "status" }, msg, " ", h("button", { class: "linkish", type: "button", onclick: function () { tab = "account"; render(); } }, "Manage")) : null;
  }

  // ---------- Dashboard
  function dashboardTab(p) {
    var today = M.today(), d = new Date(), week = new Date(d); week.setDate(d.getDate() - 6);
    var weekISO = dayISO(week), month = today.slice(0, 7);
    var wk = data.workouts.filter(function (w) { return w.performed_on >= weekISO; }).length;
    var mo = data.workouts.filter(function (w) { return w.performed_on.slice(0, 7) === month; }).length;
    var sets = data.workouts.filter(function (w) { return w.performed_on >= weekISO; }).reduce(function (n, w) { return n + (w.workout_sets || []).length; }, 0);
    var days = {}; data.workouts.forEach(function (w) { days[w.performed_on] = 1; }); data.habits.forEach(function (x) { (x.habit_checks || []).forEach(function (c) { days[c.done_on] = 1; }); });
    var streak = 0, c = new Date(d); if (!days[today]) c.setDate(c.getDate() - 1);
    while (days[dayISO(c)]) { streak++; c.setDate(c.getDate() - 1); }
    var bw = data.logs.filter(function (l) { return l.bodyweight != null; });
    var active = data.goals.filter(function (g) { return g.status === "active"; });
    function stat(label, value, sub) { return h("div", { class: "stat" }, h("span", { class: "eyebrow", text: label }), h("b", { text: value }), sub ? h("small", { class: "muted", text: sub }) : null); }
    p.appendChild(h("section", { class: "stats" },
      stat("This week", String(wk), wk === 1 ? "session" : "sessions"),
      stat("This month", String(mo), mo === 1 ? "session" : "sessions"),
      stat("Sets this week", String(sets)),
      stat("Streak", String(streak), streak === 1 ? "day active" : "days active"),
      bw.length ? stat("Bodyweight", M.fmtNum(bw[0].bodyweight) + " " + bw[0].bw_unit, M.fmtDate(bw[0].logged_on)) : null));
    var todo = data.habits.filter(function (x) { return !(x.habit_checks || []).some(function (c) { return c.done_on === today; }); });
    p.appendChild(h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", { text: "Today" }), h("span", { class: "muted mono", text: M.fmtDate(today) })),
      data.habits.length ? habitChecklist(today) : h("p", { class: "muted", text: "Add a habit to track each day." }),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: function () { tab = "log"; render(); } }, "Log a workout"),
        h("button", { class: "btn ghost", type: "button", onclick: function () { tab = "habits"; render(); } }, data.habits.length ? (todo.length ? todo.length + " habit" + (todo.length === 1 ? "" : "s") + " left today" : "All habits done today") : "Add a habit"))));
    var pc = V.progressCard(data.workouts); if (pc) p.appendChild(pc);
    p.appendChild(h("section", { class: "card formula-teaser" }, h("p", { class: "eyebrow", text: "Note from Emerson" }), h("h2", { text: "The Emerson Formula" }),
      h("p", { class: "muted", text: "Explore freely. Train intentionally. Progress sustainably. Six principles for building the best version of your own physique." }),
      h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: function () { tab = "formula"; try { localStorage.setItem("msp-client-tab", tab); } catch (e) {} render(); window.scrollTo(0, 0); } }, "Read the Formula"))));
    if (active.length) p.appendChild(h("section", { class: "card" }, h("h2", { text: "Goals in progress" }), active.slice(0, 4).map(function (g) {
      var pr = V.goalProgress(g);
      return h("div", { class: "goal" }, h("div", { class: "goal-top" }, h("b", { text: g.title }), h("span", { class: "mono muted", text: pr == null ? "" : Math.round(pr * 100) + "%" })),
        pr == null ? null : h("div", { class: "bar", role: "img", "aria-label": Math.round(pr * 100) + "% of the way" }, h("i", { style: "width:" + Math.round(pr * 100) + "%" })));
    })));
    if (!data.workouts.length && !data.goals.length && isRig()) p.appendChild(h("section", { class: "card" }, h("h2", { text: "Get started" }),
      h("ol", { class: "steps-list" }, h("li", { text: "Log your first workout." }), h("li", { text: "Set a goal with a target and a date." }), h("li", { text: "Add one or two daily habits." }), h("li", { text: "Upload a set filmed from the side in FormTrackCheck.ai to see if every rep reaches full depth." }))));
  }

  // ---------- Log workout (same logger Emerson uses)
  function logTab(p) {
    p.appendChild(V.sessionForm({ key: "msp-draft-self-" + me.id, workouts: data.workouts, saveLabel: "Save session", onCleared: render,
      onSave: async function (row, sets) {
        await V.saveSession(sb, Object.assign({ client_id: me.id, created_by: "client" }, row), sets);
        try { localStorage.removeItem("msp-draft-self-" + me.id); } catch (e) {}
        M.toast("Session saved"); tab = "workouts"; try { localStorage.setItem("msp-client-tab", tab); } catch (e) {} await load(); render();
      } }));
  }

  // ---------- Habits
  function habitChecklist(day) {
    return h("div", { class: "habit-list" }, data.habits.map(function (x) {
      var done = (x.habit_checks || []).some(function (c) { return c.done_on === day; });
      var box = h("input", { type: "checkbox", checked: done, id: "hb-" + x.id + "-" + day });
      box.addEventListener("change", async function () {
        box.disabled = true;
        try {
          if (box.checked) M.check(await sb.from("habit_checks").insert({ habit_id: x.id, done_on: day }));
          else M.check(await sb.from("habit_checks").delete().eq("habit_id", x.id).eq("done_on", day));
          await load(); render();
        } catch (ex) { box.checked = !box.checked; box.disabled = false; M.toast(ex.message); }
      });
      return h("label", { class: "habit" + (done ? " done" : ""), for: "hb-" + x.id + "-" + day }, box, h("span", { text: x.title }));
    }));
  }
  function habitStreak(x) {
    var set = {}; (x.habit_checks || []).forEach(function (c) { set[c.done_on] = 1; });
    var n = 0, c = new Date(); if (!set[M.today()]) c.setDate(c.getDate() - 1);
    while (set[dayISO(c)]) { n++; c.setDate(c.getDate() - 1); }
    return n;
  }
  function habitsTab(p) {
    var title = h("input", { id: "hb-new", placeholder: "e.g. 10k steps, sleep 8 hours, 3 L water", maxlength: "120" });
    p.appendChild(h("form", { class: "card", onsubmit: async function (e) {
      e.preventDefault(); if (!title.value.trim()) return M.toast("Name the habit.");
      try { M.check(await sb.from("habits").insert({ client_id: me.id, title: title.value.trim(), active: true })); M.toast("Habit added"); await load(); render(); } catch (ex) { M.toast(ex.message); }
    } }, h("h2", { text: "Add a habit" }), h("label", { class: "f" }, "Habit", title), h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Add habit"))));
    if (!data.habits.length) return p.appendChild(h("div", { class: "empty", text: "Small daily habits add up. Add one above and tick it off each day." }));
    var days = []; for (var i = 6; i >= 0; i--) { var d = new Date(); d.setDate(d.getDate() - i); days.push(dayISO(d)); }
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Today" }), habitChecklist(M.today())));
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Last 7 days" }), h("div", { class: "table-scroll" }, h("table", { class: "sets habit-week" },
      h("thead", null, h("tr", null, h("th", { text: "Habit" }), days.map(function (d) { return h("th", { class: "mono", text: new Date(d + "T12:00").toLocaleDateString(undefined, { weekday: "narrow" }) }); }), h("th", { text: "Streak" }), h("th"))),
      h("tbody", null, data.habits.map(function (x) {
        var set = {}; (x.habit_checks || []).forEach(function (c) { set[c.done_on] = 1; });
        return h("tr", null, h("td", { text: x.title }), days.map(function (d) { return h("td", { class: "hcell" + (set[d] ? " on" : ""), "aria-label": d + (set[d] ? " done" : " not done") }); }),
          h("td", { class: "mono", text: habitStreak(x) + "d" }),
          h("td", null, h("button", { class: "btn ghost small", type: "button", "aria-label": "Remove " + x.title, onclick: async function () { if (!confirmIt("Remove " + x.title + "? Its history is kept.")) return; try { M.check(await sb.from("habits").update({ active: false }).eq("id", x.id)); await load(); render(); } catch (ex) { M.toast(ex.message); } } }, "Remove")));
      }))))));
  }

  // ---------- Goals and targets the member sets themselves
  function goalForm() {
    var f = { title: h("input", { id: "g-title", placeholder: "e.g. Bench 185 lb for 5", maxlength: "120" }), start: h("input", { id: "g-start", type: "number", step: "0.1", inputmode: "decimal" }), target: h("input", { id: "g-target", type: "number", step: "0.1", inputmode: "decimal" }), unit: h("input", { id: "g-unit", placeholder: "lb, kg, in, %" }), due: h("input", { id: "g-due", type: "date" }) };
    return h("form", { class: "card", onsubmit: async function (e) {
      e.preventDefault(); if (!f.title.value.trim()) return M.toast("Name the goal.");
      try { M.check(await sb.from("goals").insert({ client_id: me.id, created_by: "client", title: f.title.value.trim(), start_value: M.num(f.start.value), current_value: M.num(f.start.value), target_value: M.num(f.target.value), unit: f.unit.value.trim() || null, due_on: f.due.value || null })); M.toast("Goal added"); await load(); render(); }
      catch (ex) { M.toast(ex.message); }
    } }, h("h2", { text: "Set a goal" }), h("label", { class: "f" }, "Goal", f.title),
      h("div", { class: "row" }, h("label", { class: "f" }, "Where you are now", f.start), h("label", { class: "f" }, "Target", f.target), h("label", { class: "f" }, "Unit", f.unit), h("label", { class: "f" }, "By", f.due)),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Add goal")));
  }
  function targetsForm(t) {
    var f = { cal: h("input", { id: "t-cal", type: "number", inputmode: "numeric", value: t.calories ?? "" }), pro: h("input", { id: "t-pro", type: "number", inputmode: "numeric", value: t.protein_g ?? "" }), carb: h("input", { id: "t-carb", type: "number", inputmode: "numeric", value: t.carbs_g ?? "" }), fat: h("input", { id: "t-fat", type: "number", inputmode: "numeric", value: t.fat_g ?? "" }) };
    return h("form", { class: "card", onsubmit: async function (e) {
      e.preventDefault();
      try { M.check(await sb.from("nutrition_targets").upsert({ client_id: me.id, calories: M.num(f.cal.value), protein_g: M.num(f.pro.value), carbs_g: M.num(f.carb.value), fat_g: M.num(f.fat.value), updated_at: new Date().toISOString() })); M.toast("Targets saved"); await load(); render(); }
      catch (ex) { M.toast(ex.message); }
    } }, h("h2", { text: "Your daily targets" }), h("div", { class: "row" }, h("label", { class: "f" }, "Calories", f.cal), h("label", { class: "f" }, "Protein (g)", f.pro), h("label", { class: "f" }, "Carbs (g)", f.carb), h("label", { class: "f" }, "Fat (g)", f.fat)),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Save targets")));
  }

  // ---------- Account: membership and billing
  async function openBilling(btn) {
    if (M.base) return M.toast("Billing opens Stripe on the real site.");
    btn.disabled = true;
    try {
      var tok = (await sb.auth.getSession()).data.session.access_token;
      var r = await fetch("/api/billing-portal", { method: "POST", headers: { Authorization: "Bearer " + tok } });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok || !j.url) throw new Error(j.error || "Error " + r.status);
      location.assign(j.url);
    } catch (ex) { btn.disabled = false; M.toast(ex.message); }
  }
  // Stripe Checkout for RIG ($19.99 today, then monthly). Joining and restarting both come here.
  async function checkout(btn, email) {
    if (M.base) return M.toast("Checkout opens Stripe on the real site.");
    btn.disabled = true;
    try {
      var out = await window.ERPCheckout.start("/api/rig-checkout", { email: email });
      if (out.embedded) btn.disabled = false;
    } catch (ex) { btn.disabled = false; M.toast(ex.message); }
  }
  function accountTab(p) {
    var status = { trialing: "Active", active: "Active", past_due: "Payment due", canceled: "Ended", unpaid: "Unpaid", incomplete: "Incomplete", incomplete_expired: "Expired", paused: "Paused" }[me.sub_status] || "—";
    var first = legacyTrial(me);
    function row(k, v) { return v ? h("div", { class: "kv" }, h("span", { class: "muted", text: k }), h("b", { text: v })) : null; }
    p.appendChild(MSPProfile.card(sb, me.id, { profile: data.profile, logs: data.logs, missing: data.profileMissing,
      note: isRig() ? "Private to you. Emerson can see it for support." : "Only you and Emerson can see this.", onSaved: async function () { await load(); render(); } }));
    var billBtn = h("button", { class: "btn", type: "button", onclick: function () { openBilling(billBtn); } }, "Manage membership");
    if (isRig()) {
      p.appendChild(h("section", { class: "card" }, h("p", { class: "eyebrow", text: "Membership" }), h("h2", { text: "FormTrackCheck.ai membership" }),
        row("Status", status),
        row(me.cancel_at_period_end ? "Ends on" : first ? "First payment" : "Renews on", fmtLong(first || me.period_ends_at)),
        row("Email", me.email),
        h("p", { class: "muted", text: "Billed monthly until you cancel. Change your card, see receipts or cancel in Stripe's secure billing page. If you cancel, you keep FormTrackCheck.ai until the end of the month you've paid for." }),
        h("div", { class: "actions" }, billBtn)));
      p.appendChild(h("section", { class: "card upgrade" }, h("p", { class: "eyebrow", text: "Want a coach?" }), h("h2", { text: "Upgrade to personalized coaching" }),
        h("p", { text: "Emerson builds your program, reviews your form, checks in every week and answers your messages. FormTrackCheck.ai stays included, and everything you've logged comes with you." }),
        h("div", { class: "actions" }, h("a", { class: "btn", href: (M.base || "") + "/#programs" }, "Explore Personalized Coaching"))));
    } else {
      p.appendChild(h("section", { class: "card" }, h("p", { class: "eyebrow", text: "Membership" }), h("h2", { text: "Personalized coaching" }),
        h("p", { class: "muted", text: "FormTrackCheck.ai is included with your coaching at no extra cost. Billing for coaching is handled directly with Emerson." }),
        row("Email", me.email), me.stripe_customer_id ? h("div", { class: "actions" }, billBtn) : null));
    }
    if (window.MSPSupport) p.appendChild(MSPSupport.card({ sb: sb, email: me.email }));
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Your login" }), h("p", { class: "muted", text: "Signed in as " + me.email + ". To change your password, sign out and use Forgot password." }),
      h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: signOut }, "Sign out"))));
  }

  // RIG membership ended or unpaid: data is kept, access pauses until they restart.
  function lapsed() {
    var go = h("button", { class: "btn", type: "button", onclick: function () { checkout(go, me.email); } }, "Restart membership");
    var bill = h("button", { class: "btn ghost", type: "button", onclick: function () { openBilling(bill); } }, "Billing and receipts");
    clear(root).append(M.topbar("FormTrackCheck.ai", signOut, me.email), h("main", { class: "wrap" }, h("div", { class: "card" },
      h("p", { class: "eyebrow", text: "FormTrackCheck.ai membership" }), h("h1", { text: me.sub_status === "unpaid" || me.sub_status === "past_due" ? "Your payment didn't go through" : "Your membership has ended" }),
      h("p", { text: "Everything you logged is saved. Restart FormTrackCheck.ai for " + (Date.now() < Date.UTC(2027, 0, 1, 5, 0, 0) ? "$15.99/month (Christmas sale)" : "$19.99/month") + " to pick up where you left off, or apply for personalized coaching, which includes FormTrackCheck.ai." }),
      h("div", { class: "actions" }, go, bill, h("a", { class: "btn ghost", href: (M.base || "") + "/#programs" }, "Explore Personalized Coaching")))));
  }

  function formTab(p) {
    var u = MSPProfile.units(data.profile, data.logs);
    p.appendChild(V.videoUploader(sb, me.id, async function () { await load(); render(); }, { units: u, review: !isRig() }));
    p.appendChild(V.videoSection(sb, data.videos, { units: u, profile: data.profile, review: !isRig(), title: "Your videos", emptyText: "Track your first set above." + (isRig() ? " FormTrackCheck.ai checks every rep for full depth. (Coach reviews are part of personalized coaching.)" : ""), onChange: async function () { await load(); render(); } }));
    V.gloss(p);
  }

  start();
})();
