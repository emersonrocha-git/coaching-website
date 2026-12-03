// Client portal: a client's own workouts, routines, nutrition, goals and form videos.
(function () {
  "use strict";
  var M = window.MSP, V = window.MSPViews, h = M.h, clear = M.clear;
  var root = document.getElementById("app");
  var sb, me, data = {}, tab = "workouts";
  try { tab = localStorage.getItem("msp-client-tab") || tab; } catch (e) {}

  var TABS = [["workouts", "Workouts"], ["messages", "Messages"], ["routines", "Routines"], ["nutrition", "Nutrition"], ["goals", "Goals"], ["form", "Form check"]];

  async function start() {
    try { sb = await M.connect(); } catch (e) { return fatal(e.message); }
    var s = (await sb.auth.getSession()).data.session;
    if (!s) return location.replace(M.base ? M.base + "/" : "/login/");
    var aal = (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data || {};
    if (aal.currentLevel !== "aal2") return location.replace(M.base ? M.base + "/" : "/login/");
    await sb.rpc("link_client");
    var rows = M.check(await sb.from("clients").select("*").limit(1));
    if (!rows.length) { if ((await sb.rpc("is_coach")).data) return location.replace(M.base + "/coach/"); return notSetUp(s.user.email); }
    me = rows[0];
    await load(); await loadUnread();
    MSPMessages.subscribe(sb, "coach", async function (m) {
      MSPMessages.notify("New message from Emerson", m.body);
      if (openThread) await openThread.refresh();
      await loadUnread(); updateBadge();
    }, async function () { await loadUnread(); updateBadge(); });
    render();
    window.MSPMilo && MSPMilo.mount(sb);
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
    ]);
    data = { workouts: M.check(res[0]), routines: M.check(res[1]), targets: M.check(res[2]), logs: M.check(res[3]), goals: M.check(res[4]), videos: M.check(res[5]) };
  }

  function fatal(msg) { clear(root).appendChild(h("div", { class: "wrap signin" }, h("div", { class: "card" }, h("h1", { text: "Can't open the portal" }), h("p", { text: msg })))); }
  function notSetUp(email) {
    clear(root).append(M.topbar("Client portal", signOut, email), h("main", { class: "wrap" }, h("div", { class: "card" },
      h("h1", { text: "Your workflow isn't set up yet" }),
      h("p", null, "You're signed in as ", h("b", { text: email }), ". Ask Emerson to add this email to your client profile, then sign in again."))));
  }
  var unread = 0, openThread = null;
  async function loadUnread() { var r = await sb.from("messages").select("id").eq("client_id", me.id).eq("sender", "coach").is("read_at", null); unread = (r.data || []).length; }
  function updateBadge() {
    var t = document.querySelector('.tab[data-tab="messages"]'); if (t) t.textContent = "Messages" + (unread ? " (" + unread + ")" : "");
    document.title = (unread ? "(" + unread + ") " : "") + "Client Portal · Emerson Rocha Performance";
  }
  function messagesTab(p) {
    openThread = MSPMessages.thread(sb, me.id, "client", { title: "Message Emerson", subtitle: "Replies show up here", onChange: async function () { await loadUnread(); updateBadge(); } });
    p.appendChild(openThread.el);
    var nb = MSPMessages.notifyButton(); if (nb) p.appendChild(h("div", { class: "actions" }, nb, h("span", { class: "muted", text: "Get a notification when Emerson replies." })));
  }

  async function signOut() { await sb.auth.signOut(); location.replace(M.base ? M.base + "/" : "/login/"); }

  function render() {
    var tabs = h("div", { class: "tabs", role: "tablist" }, TABS.map(function (t) {
      return h("button", { class: "tab", role: "tab", type: "button", "data-tab": t[0], "aria-selected": String(tab === t[0]), onclick: function () { window.MSPLoader && MSPLoader.flash(); tab = t[0]; try { localStorage.setItem("msp-client-tab", tab); } catch (e) {} render(); } }, t[1]);
    }));
    openThread = null;
    var panel = h("div", { class: "list" });
    ({ messages: messagesTab, workouts: workoutsTab, routines: routinesTab, nutrition: nutritionTab, goals: goalsTab, form: formTab })[tab](panel);
    clear(root).append(M.topbar("Client portal", signOut, me.email),
      h("main", { class: "wrap" }, h("div", null, h("p", { class: "eyebrow", text: "Your workflow" }), h("h1", { text: "Hi, " + me.full_name.split(" ")[0] })), tabs, panel));
    updateBadge();
  }

  function workoutsTab(p) {
    var pc = V.progressCard(data.workouts); if (pc) p.appendChild(pc);
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Sessions" }), V.workoutList(data.workouts, { emptyText: "Your sessions show up here as soon as Emerson logs them." })));
  }

  function routinesTab(p) {
    if (!data.routines.length) return p.appendChild(h("div", { class: "empty", text: "Emerson will add routines for the days you train on your own." }));
    data.routines.forEach(function (r) { p.appendChild(h("section", { class: "card" }, h("h2", { text: r.name }), h("p", { style: "white-space:pre-wrap", text: r.body }))); });
  }

  function nutritionTab(p) {
    var t = data.targets;
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Daily targets" }),
      t ? h("div", { class: "macros" }, [["Calories", t.calories, ""], ["Protein", t.protein_g, "g"], ["Carbs", t.carbs_g, "g"], ["Fat", t.fat_g, "g"]].map(function (m) {
        return h("div", { class: "macro" }, h("span", { class: "eyebrow", text: m[0] }), h("b", { text: m[1] == null ? "–" : M.fmtNum(m[1]) + m[2] }));
      })) : h("p", { class: "muted", text: "Emerson will set your targets after your first check-in." }),
      t && t.notes ? h("p", { style: "white-space:pre-wrap", text: t.notes }) : null));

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

    var bwPts = data.logs.filter(function (l) { return l.bodyweight != null; }).map(function (l) { return { date: l.logged_on, value: Number(l.bodyweight), unit: l.bw_unit }; }).reverse();
    if (bwPts.length) p.appendChild(h("section", { class: "card" }, h("h2", { text: "Bodyweight" }), M.lineChart(bwPts, { unit: bwPts[bwPts.length - 1].unit, label: "Bodyweight over time" })));
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Recent check-ins" }), data.logs.length ? h("div", { class: "table-scroll" }, h("table", { class: "sets" },
      h("thead", null, h("tr", null, ["Date", "Calories", "Protein", "Bodyweight", "Notes", ""].map(function (x) { return h("th", { text: x }); }))),
      h("tbody", null, data.logs.map(function (l) {
        return h("tr", null, h("td", { text: M.fmtDate(l.logged_on) }), h("td", { class: "mono", text: M.fmtNum(l.calories) }), h("td", { class: "mono", text: l.protein_g == null ? "–" : l.protein_g + "g" }),
          h("td", { class: "mono", text: l.bodyweight == null ? "–" : M.fmtNum(l.bodyweight) + " " + l.bw_unit }), h("td", { text: l.notes || "" }),
          h("td", null, h("button", { class: "btn ghost small", type: "button", "aria-label": "Delete check-in", onclick: async function () { try { M.check(await sb.from("nutrition_logs").delete().eq("id", l.id)); await load(); render(); } catch (ex) { M.toast(ex.message); } } }, "Delete")));
      })))) : h("p", { class: "muted", text: "No check-ins yet." })));
  }

  function goalsTab(p) {
    var card = h("section", { class: "card" }, h("h2", { text: "Goals" }));
    if (!data.goals.length) card.appendChild(h("div", { class: "empty", text: "You'll set goals with Emerson at your first session." }));
    data.goals.forEach(function (g) {
      var pr = V.goalProgress(g);
      var inp = h("input", { id: "goal-" + g.id, type: "number", step: "0.1", inputmode: "decimal", value: g.current_value == null ? "" : g.current_value, style: "max-width:120px" });
      card.appendChild(h("div", { class: "goal" },
        h("div", { class: "goal-top" }, h("b", { text: g.title }), h("span", { class: "pill" + (g.status === "achieved" ? " solid" : ""), text: g.status })),
        pr == null ? null : h("div", { class: "bar", role: "img", "aria-label": Math.round(pr * 100) + "% of the way" }, h("i", { style: "width:" + Math.round(pr * 100) + "%" })),
        h("p", { class: "muted mono", text: "Start " + M.fmtNum(g.start_value) + " · now " + M.fmtNum(g.current_value) + " · target " + M.fmtNum(g.target_value) + (g.unit ? " " + g.unit : "") + (g.due_on ? " · by " + M.fmtDate(g.due_on) : "") }),
        g.status === "active" ? h("div", { class: "actions" }, h("label", { class: "f", for: "goal-" + g.id, style: "font-weight:500" }, "Update progress"), inp,
          h("button", { class: "btn small", type: "button", onclick: async function () { try { M.check(await sb.from("goals").update({ current_value: M.num(inp.value) }).eq("id", g.id)); M.toast("Progress saved"); await load(); render(); } catch (ex) { M.toast(ex.message); } } }, "Save")) : null));
    });
    p.appendChild(card);
  }

  function formTab(p) {
    p.appendChild(V.videoUploader(sb, me.id, async function () { await load(); render(); }));
    p.appendChild(V.videoSection(sb, data.videos, { title: "Your form videos", emptyText: "Track your first set above." }));
  }

  start();
})();
