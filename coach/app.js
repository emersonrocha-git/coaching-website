// Coach dashboard: manage clients and log everything that shows up in their workflow.
(function () {
  "use strict";
  var M = window.MSP, V = window.MSPViews, h = M.h, clear = M.clear;
  var root = document.getElementById("app");
  var sb, email, clients = [], cur = null, data = {}, tab = "log", apps = [], view = "client", unread = {}, openThread = null;
  var TABS = [["messages", "Messages"], ["log", "Log workout"], ["history", "History"], ["routines", "Routines"], ["nutrition", "Nutrition"], ["goals", "Goals"], ["form", "Form videos"]];
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }

  async function start() {
    try { sb = await M.connect(); } catch (e) { return fatal(e.message); }
    var s = (await sb.auth.getSession()).data.session;
    if (!s) return location.replace(M.base ? M.base + "/" : "/login/");
    var aal = (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data || {};
    if (aal.currentLevel !== "aal2") return location.replace(M.base ? M.base + "/" : "/login/");
    email = s.user.email;
    var ok = (await sb.rpc("is_coach")).data;
    if (!ok) return location.replace(M.base + "/client/");
    await loadClients(); await loadApps(); await loadUnread();
    MSPMessages.subscribe(sb, "client", onClientMessage, async function () { await loadUnread(); updateBadges(); });
    var last = store("msp-coach-client"); cur = clients.find(function (c) { return c.id === last; }) || clients[0] || null;
    tab = store("msp-coach-tab") || tab;
    if (cur) await loadClient();
    render();
  }
  function fatal(msg) { clear(root).appendChild(h("div", { class: "wrap signin" }, h("div", { class: "card" }, h("h1", { text: "Can't open the dashboard" }), h("p", { text: msg })))); }
  async function signOut() { await sb.auth.signOut(); location.replace(M.base ? M.base + "/" : "/login/"); }

  async function loadUnread() {
    var r = await sb.from("messages").select("client_id").eq("sender", "client").is("read_at", null).limit(1000);
    unread = {}; (r.data || []).forEach(function (m) { unread[m.client_id] = (unread[m.client_id] || 0) + 1; });
  }
  function totalUnread() { return Object.keys(unread).reduce(function (n, k) { return n + unread[k]; }, 0); }
  function updateBadges() {
    var b = document.getElementById("inbox-btn"); if (b) b.textContent = view === "msgs" ? "Back to clients" : "Messages" + (totalUnread() ? " (" + totalUnread() + " new)" : "");
    var t = document.querySelector('.tab[data-tab="messages"]'); if (t && cur) t.textContent = "Messages" + (unread[cur.id] ? " (" + unread[cur.id] + ")" : "");
    document.title = (totalUnread() ? "(" + totalUnread() + ") " : "") + "Coach Dashboard · Emerson Rocha Performance";
  }
  async function onClientMessage(m) {
    var c = clients.find(function (x) { return x.id === m.client_id; });
    MSPMessages.notify("New message from " + (c ? c.full_name.split(" ")[0] : "a client"), m.body);
    if (openThread && openThread.clientId === m.client_id) await openThread.refresh();
    await loadUnread(); updateBadges();
    if (view === "msgs" && !openThread) render();
  }
  async function loadApps() { var r = await sb.from("applications").select("*").order("created_at", { ascending: false }).limit(300); apps = r.error ? [] : r.data; }
  async function loadClients() { clients = M.check(await sb.from("clients").select("*").order("full_name")); }
  async function loadClient() {
    var id = cur.id;
    var r = await Promise.all([
      sb.from("workouts").select("*, workout_sets(*)").eq("client_id", id).order("performed_on", { ascending: false }).limit(300),
      sb.from("routines").select("*").eq("client_id", id).order("position"),
      sb.from("nutrition_targets").select("*").eq("client_id", id).maybeSingle(),
      sb.from("nutrition_logs").select("*").eq("client_id", id).order("logged_on", { ascending: false }).limit(60),
      sb.from("goals").select("*").eq("client_id", id).order("updated_at", { ascending: false }),
      sb.from("form_videos").select("*").eq("client_id", id).order("created_at", { ascending: false }),
    ]);
    data = { workouts: M.check(r[0]), routines: M.check(r[1]), targets: M.check(r[2]), logs: M.check(r[3]), goals: M.check(r[4]), videos: M.check(r[5]) };
  }
  async function refresh() { await loadClient(); render(); }

  function render() {
    var picker = h("select", { id: "client-picker", "aria-label": "Client" }, clients.map(function (c) { return h("option", { value: c.id, selected: cur && c.id === cur.id, text: c.full_name + (c.user_id ? "" : " (not signed in yet)") + (c.active ? "" : " · inactive") }); }));
    picker.addEventListener("change", async function () { window.MSPLoader && MSPLoader.show(); cur = clients.find(function (c) { return c.id === picker.value; }); store("msp-coach-client", cur.id); await loadClient(); render(); window.MSPLoader && MSPLoader.hide(420); });
    var head = h("div", { class: "card" },
      h("div", { class: "card-head" }, h("div", null, h("p", { class: "eyebrow", text: "Coach dashboard" }), h("h1", { text: cur ? cur.full_name : "Add your first client" })),
        h("span", { class: "muted mono", text: clients.length + " client" + (clients.length === 1 ? "" : "s") })),
      clients.length ? h("label", { class: "f" }, "Client", picker) : null, addClientForm());
    var newCount = apps.filter(function (x) { return x.status === "new"; }).length;
    head.appendChild(h("div", { class: "actions" },
      h("button", { class: "btn" + (view === "apps" ? "" : " ghost"), type: "button", onclick: function () { window.MSPLoader && MSPLoader.flash(); view = view === "apps" ? "client" : "apps"; render(); } },
        view === "apps" ? "Back to clients" : "Applications" + (newCount ? " (" + newCount + " new)" : "")),
      h("button", { id: "inbox-btn", class: "btn" + (view === "msgs" ? "" : " ghost"), type: "button", onclick: function () { window.MSPLoader && MSPLoader.flash(); view = view === "msgs" ? "client" : "msgs"; render(); } },
        view === "msgs" ? "Back to clients" : "Messages" + (totalUnread() ? " (" + totalUnread() + " new)" : "")),
      h("button", { class: "btn" + (view === "changelog" ? "" : " ghost"), type: "button", onclick: function () { window.MSPLoader && MSPLoader.flash(); view = view === "changelog" ? "client" : "changelog"; render(); } },
        view === "changelog" ? "Back to clients" : "Changelog"),
      MSPMessages.notifyButton()));
    var main = h("main", { class: "wrap" }, head);
    openThread = null;
    if (view === "apps") { main.appendChild(appsView()); clear(root).append(M.topbar("Coach", signOut, email), main); updateBadges(); return; }
    if (view === "changelog") { main.appendChild(changelogView()); clear(root).append(M.topbar("Coach", signOut, email), main); updateBadges(); return; }
    if (view === "msgs") { main.appendChild(inboxView()); clear(root).append(M.topbar("Coach", signOut, email), main); updateBadges(); return; }
    if (cur) {
      main.appendChild(h("div", { class: "tabs", role: "tablist" }, TABS.map(function (t) {
        return h("button", { class: "tab", role: "tab", type: "button", "data-tab": t[0], "aria-selected": String(tab === t[0]), onclick: function () { window.MSPLoader && MSPLoader.flash(); tab = t[0]; store("msp-coach-tab", tab); render(); } }, t[1]);
      })));
      var panel = h("div", { class: "list" }); main.appendChild(panel);
      ({ messages: messagesTab, log: logTab, history: historyTab, routines: routinesTab, nutrition: nutritionTab, goals: goalsTab, form: formTab })[tab](panel);
    }
    clear(root).append(M.topbar("Coach", signOut, email), main);
    updateBadges();
  }

  // The changelog is private: /api/changelog sends it only to the signed-in coach.
  function changelogView() {
    var card = h("section", { class: "card changelog" }, h("p", { class: "muted", text: "Loading the changelog…" }));
    (async function () {
      try {
        var s = (await sb.auth.getSession()).data.session;
        var r = await fetch("/api/changelog", { cache: "no-store", headers: { Authorization: "Bearer " + (s ? s.access_token : "") } });
        if (!r.ok) throw new Error();
        renderMarkdown(card, await r.text());
      } catch (e) { clear(card).appendChild(h("p", { class: "muted", text: "The changelog is only visible to Emerson when signed in." })); }
    })();
    return card;
  }
  function renderMarkdown(out, md) {
    clear(out); var list = null;
    function inline(el, text) {
      text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).forEach(function (part) {
        if (/^\*\*.+\*\*$/.test(part)) el.appendChild(h("b", { text: part.slice(2, -2) }));
        else if (/^`.+`$/.test(part)) el.appendChild(h("code", { text: part.slice(1, -1) }));
        else el.appendChild(document.createTextNode(part));
      });
      return el;
    }
    md.split("\n").forEach(function (line) {
      var m;
      if ((m = line.match(/^(#{1,3}) (.*)/))) { list = null; out.appendChild(inline(h(m[1].length === 1 ? "h1" : m[1].length === 2 ? "h2" : "h3"), m[2])); }
      else if ((m = line.match(/^- (.*)/))) { if (!list) { list = h("ul"); out.appendChild(list); } list.appendChild(inline(h("li"), m[1])); }
      else if (line.trim()) { list = null; out.appendChild(inline(h("p", { class: "muted" }), line)); }
    });
  }

  var APP_STATUS = [["new", "New"], ["deposit_paid", "Deposit paid"], ["booked", "Consult booked"], ["joined", "Joined"], ["declined", "Didn't join"], ["refunded", "Deposit refunded"]];
  function appsView() {
    var card = h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", { text: "Consult applications" }), h("span", { class: "muted mono", text: apps.length + " total" })),
      h("p", { class: "muted", text: "Check deposits in your Stripe dashboard, then update the status here. Refund deposits from Stripe for anyone who doesn't join." }));
    if (!apps.length) card.appendChild(h("div", { class: "empty", text: "No applications yet. They appear here as soon as someone applies on the homepage." }));
    apps.forEach(function (a) {
      var st = h("select", { "aria-label": "Status for " + a.full_name, style: "max-width:200px" }, APP_STATUS.map(function (x) { return h("option", { value: x[0], selected: a.status === x[0], text: x[1] }); }));
      var notes = h("input", { value: a.coach_notes || "", placeholder: "Notes", "aria-label": "Notes for " + a.full_name });
      var isClient = clients.some(function (c) { return c.email === a.email; });
      card.appendChild(h("details", { class: "workout" },
        h("summary", null, h("span", null, h("b", { text: a.full_name }), h("span", { class: "muted", text: " · " + (a.plan || "No plan picked") })),
          h("span", { class: "pill" + (a.status === "new" ? " solid" : ""), text: (APP_STATUS.find(function (x) { return x[0] === a.status; }) || [0, a.status])[1] })),
        h("div", { class: "body" },
          h("p", { class: "mono muted", text: a.email + " · applied " + M.fmtDate(a.created_at) }),
          a.goal ? h("p", { style: "white-space:pre-wrap", text: a.goal }) : null,
          h("p", { class: "muted", text: [(a.focus && a.focus.length ? "Goals: " + a.focus.join(", ") : ""), a.experience, a.timezone, (a.call_times || []).join(", ")].filter(Boolean).join(" · ") }),
          h("div", { class: "actions" }, st, notes,
            h("button", { class: "btn small", type: "button", onclick: async function () { try { M.check(await sb.from("applications").update({ status: st.value, coach_notes: notes.value.trim() || null }).eq("id", a.id)); M.toast("Saved"); await loadApps(); render(); } catch (ex) { M.toast(ex.message); } } }, "Save"),
            isClient ? h("span", { class: "pill", text: "Already a client" }) : h("button", { class: "btn ghost small", type: "button", onclick: async function () {
              try {
                var row = M.check(await sb.from("clients").insert({ full_name: a.full_name, email: a.email }).select().single());
                await sb.from("applications").update({ status: "joined" }).eq("id", a.id);
                await loadClients(); await loadApps(); cur = row; store("msp-coach-client", row.id); view = "client"; await loadClient(); render();
                M.toast(a.full_name + " added as a client");
              } catch (ex) { M.toast(ex.message); }
            } }, "Add as client")))));
    });
    return card;
  }

  function addClientForm() {
    var name = h("input", { id: "new-name", placeholder: "Full name", autocomplete: "off" }), mail = h("input", { id: "new-email", type: "email", placeholder: "client@email.com", autocomplete: "off" });
    var det = h("details", { open: !clients.length }, h("summary", { class: "muted", style: "cursor:pointer;font-weight:600" }, "Add a client"),
      h("form", { class: "list", style: "margin-top:12px", onsubmit: async function (e) {
        e.preventDefault();
        var em = mail.value.trim().toLowerCase();
        if (!name.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return M.toast("Enter a name and a valid email.");
        try {
          var row = M.check(await sb.from("clients").insert({ full_name: name.value.trim(), email: em }).select().single());
          await loadClients(); cur = row; store("msp-coach-client", row.id); await loadClient(); render();
          M.toast(row.full_name + " added. They create their login at emersonrochaperformance.com/login with " + em);
        } catch (ex) { M.toast(/duplicate/.test(ex.message) ? "That email is already a client." : ex.message); }
      } }, h("div", { class: "row" }, h("label", { class: "f" }, "Name", name), h("label", { class: "f" }, "Email", mail)),
        h("p", { class: "muted", text: "They create their login at emersonrochaperformance.com/login with this email (password + authenticator app). You can log sessions for them right away." }),
        h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Add client"))));
    return det;
  }

  // ---------- Log workout (draft kept on this device per client so nothing is lost mid-session)
  function logTab(p) {
    var key = "msp-draft-" + cur.id;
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
    var saveBtn = h("button", { class: "btn", type: "submit" }, "Save to " + cur.full_name.split(" ")[0] + "'s profile");
    p.appendChild(h("form", { class: "card", onsubmit: async function (e) {
      e.preventDefault();
      var sets = []; draft.ex.forEach(function (ex) { if (!ex.name.trim()) return; ex.sets.forEach(function (st) { if (st.reps === "" && st.weight === "") return; sets.push({ exercise: ex.name.trim(), reps: M.num(st.reps), weight: M.num(st.weight), unit: st.unit || "lb", rpe: M.num(st.rpe) }); }); });
      if (!sets.length) return M.toast("Add at least one exercise with a set.");
      if (sets.some(function (s) { return s.rpe != null && (s.rpe < 1 || s.rpe > 10); })) return M.toast("RPE goes from 1 to 10.");
      saveBtn.disabled = true;
      try {
        var w = M.check(await sb.from("workouts").insert({ client_id: cur.id, performed_on: draft.date || M.today(), title: (draft.title || "Session").trim(), notes: draft.notes.trim() || null }).select().single());
        var res = await sb.from("workout_sets").insert(sets.map(function (s, i) { return Object.assign({ workout_id: w.id, position: i }, s); }));
        if (res.error) { await sb.from("workouts").delete().eq("id", w.id); throw new Error(res.error.message); }
        store(key, null); M.toast("Saved. It's in " + cur.full_name.split(" ")[0] + "'s profile now."); tab = "history"; store("msp-coach-tab", tab); await refresh();
      } catch (ex) { M.toast(ex.message); saveBtn.disabled = false; }
    } }, dl, h("div", { class: "card-head" }, h("h2", { text: "Log a session" }), h("span", { class: "muted", text: "Draft saves on this device" })),
      h("div", { class: "row" }, h("label", { class: "f" }, "Date", date), h("label", { class: "f" }, "Session name", title)),
      blocks, h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: function () { draft.ex.push({ name: "", sets: [{ reps: "", weight: "", unit: "lb", rpe: "" }] }); save(); drawBlocks(); } }, "+ Add exercise")),
      h("label", { class: "f" }, "Session notes", notes),
      h("div", { class: "actions" }, saveBtn, h("button", { class: "btn ghost", type: "button", onclick: function () { store(key, null); render(); } }, "Clear draft"))));
  }

  function historyTab(p) {
    var pc = V.progressCard(data.workouts); if (pc) p.appendChild(pc);
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Sessions" }), V.workoutList(data.workouts, { onDelete: async function (w) {
      if (!confirmDelete("Delete the " + M.fmtDate(w.performed_on) + " session?")) return;
      try { M.check(await sb.from("workouts").delete().eq("id", w.id)); M.toast("Session deleted"); await refresh(); } catch (ex) { M.toast(ex.message); }
    } })));
  }
  function confirmDelete(msg) { try { return window.confirm(msg); } catch (e) { return true; } }

  function routinesTab(p) {
    data.routines.concat([{ id: null, name: "", body: "" }]).forEach(function (r, i) {
      var name = h("input", { value: r.name, placeholder: "e.g. Upper A (on your own)", "aria-label": "Routine name" }), body = h("textarea", { placeholder: "Exercise, sets × reps, notes. One per line.", "aria-label": "Routine", style: "min-height:140px" });
      body.value = r.body;
      p.appendChild(h("form", { class: "card", onsubmit: async function (e) {
        e.preventDefault(); if (!name.value.trim()) return M.toast("Give the routine a name.");
        try {
          if (r.id) M.check(await sb.from("routines").update({ name: name.value.trim(), body: body.value, updated_at: new Date().toISOString() }).eq("id", r.id));
          else M.check(await sb.from("routines").insert({ client_id: cur.id, name: name.value.trim(), body: body.value, position: data.routines.length }));
          M.toast("Routine saved"); await refresh();
        } catch (ex) { M.toast(ex.message); }
      } }, h("h2", { text: r.id ? r.name : "New routine" }), h("label", { class: "f" }, "Name", name), h("label", { class: "f" }, "Routine", body),
        h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, r.id ? "Save" : "Add routine"),
          r.id ? h("button", { class: "btn ghost", type: "button", onclick: async function () { if (!confirmDelete("Delete " + r.name + "?")) return; try { M.check(await sb.from("routines").delete().eq("id", r.id)); await refresh(); } catch (ex) { M.toast(ex.message); } } }, "Delete") : null)));
    });
  }

  function nutritionTab(p) {
    var t = data.targets || {};
    var f = { cal: h("input", { type: "number", value: t.calories ?? "", "aria-label": "Calories" }), pro: h("input", { type: "number", value: t.protein_g ?? "", "aria-label": "Protein" }), carb: h("input", { type: "number", value: t.carbs_g ?? "", "aria-label": "Carbs" }), fat: h("input", { type: "number", value: t.fat_g ?? "", "aria-label": "Fat" }), notes: h("textarea", { placeholder: "Guidance: meal timing, foods to lean on, what to avoid" }) };
    f.notes.value = t.notes || "";
    p.appendChild(h("form", { class: "card", onsubmit: async function (e) {
      e.preventDefault();
      try { M.check(await sb.from("nutrition_targets").upsert({ client_id: cur.id, calories: M.num(f.cal.value), protein_g: M.num(f.pro.value), carbs_g: M.num(f.carb.value), fat_g: M.num(f.fat.value), notes: f.notes.value.trim() || null, updated_at: new Date().toISOString() })); M.toast("Targets saved"); await refresh(); }
      catch (ex) { M.toast(ex.message); }
    } }, h("h2", { text: "Daily targets" }), h("div", { class: "row" }, h("label", { class: "f" }, "Calories", f.cal), h("label", { class: "f" }, "Protein (g)", f.pro), h("label", { class: "f" }, "Carbs (g)", f.carb), h("label", { class: "f" }, "Fat (g)", f.fat)),
      h("label", { class: "f" }, "Notes for the client", f.notes), h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Save targets"))));
    var bw = data.logs.filter(function (l) { return l.bodyweight != null; }).map(function (l) { return { date: l.logged_on, value: Number(l.bodyweight), unit: l.bw_unit }; }).reverse();
    if (bw.length) p.appendChild(h("section", { class: "card" }, h("h2", { text: "Bodyweight" }), M.lineChart(bw, { unit: bw[bw.length - 1].unit, label: "Bodyweight over time" })));
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Client check-ins" }), data.logs.length ? h("div", { class: "table-scroll" }, h("table", { class: "sets" },
      h("thead", null, h("tr", null, ["Date", "Calories", "Protein", "Bodyweight", "Notes"].map(function (x) { return h("th", { text: x }); }))),
      h("tbody", null, data.logs.map(function (l) { return h("tr", null, h("td", { text: M.fmtDate(l.logged_on) }), h("td", { class: "mono", text: M.fmtNum(l.calories) }), h("td", { class: "mono", text: l.protein_g == null ? "–" : l.protein_g + "g" }), h("td", { class: "mono", text: l.bodyweight == null ? "–" : M.fmtNum(l.bodyweight) + " " + l.bw_unit }), h("td", { text: l.notes || "" })); })))) : h("p", { class: "muted", text: "No check-ins from this client yet." })));
  }

  function goalsTab(p) {
    var f = { title: h("input", { placeholder: "e.g. Bench 185 lb for 5", "aria-label": "Goal" }), start: h("input", { type: "number", step: "0.1", "aria-label": "Start" }), cur: h("input", { type: "number", step: "0.1", "aria-label": "Current" }), target: h("input", { type: "number", step: "0.1", "aria-label": "Target" }), unit: h("input", { placeholder: "lb, in, %", "aria-label": "Unit" }), due: h("input", { type: "date", "aria-label": "Due" }) };
    p.appendChild(h("form", { class: "card", onsubmit: async function (e) {
      e.preventDefault(); if (!f.title.value.trim()) return M.toast("Name the goal.");
      try { M.check(await sb.from("goals").insert({ client_id: cur.id, title: f.title.value.trim(), start_value: M.num(f.start.value), current_value: M.num(f.cur.value === "" ? f.start.value : f.cur.value), target_value: M.num(f.target.value), unit: f.unit.value.trim() || null, due_on: f.due.value || null })); M.toast("Goal added"); await refresh(); }
      catch (ex) { M.toast(ex.message); }
    } }, h("h2", { text: "Add a goal" }), h("label", { class: "f" }, "Goal", f.title),
      h("div", { class: "row" }, h("label", { class: "f" }, "Start", f.start), h("label", { class: "f" }, "Current", f.cur), h("label", { class: "f" }, "Target", f.target), h("label", { class: "f" }, "Unit", f.unit), h("label", { class: "f" }, "By", f.due)),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Add goal"))));
    var card = h("section", { class: "card" }, h("h2", { text: "Goals" }));
    if (!data.goals.length) card.appendChild(h("p", { class: "muted", text: "No goals yet." }));
    data.goals.forEach(function (g) {
      var pr = V.goalProgress(g), val = h("input", { type: "number", step: "0.1", value: g.current_value ?? "", style: "max-width:110px", "aria-label": "Current value" });
      var st = h("select", { "aria-label": "Status", style: "max-width:140px" }, ["active", "achieved", "paused"].map(function (s) { return h("option", { value: s, selected: g.status === s, text: s }); }));
      card.appendChild(h("div", { class: "goal" }, h("div", { class: "goal-top" }, h("b", { text: g.title }), h("span", { class: "pill" + (g.status === "achieved" ? " solid" : ""), text: g.status })),
        pr == null ? null : h("div", { class: "bar" }, h("i", { style: "width:" + Math.round(pr * 100) + "%" })),
        h("p", { class: "muted mono", text: "Start " + M.fmtNum(g.start_value) + " · now " + M.fmtNum(g.current_value) + " · target " + M.fmtNum(g.target_value) + (g.unit ? " " + g.unit : "") + (g.due_on ? " · by " + M.fmtDate(g.due_on) : "") }),
        h("div", { class: "actions" }, val, st, h("button", { class: "btn small", type: "button", onclick: async function () { try { M.check(await sb.from("goals").update({ current_value: M.num(val.value), status: st.value }).eq("id", g.id)); M.toast("Goal updated"); await refresh(); } catch (ex) { M.toast(ex.message); } } }, "Save"),
          h("button", { class: "btn ghost small", type: "button", onclick: async function () { if (!confirmDelete("Delete this goal?")) return; try { M.check(await sb.from("goals").delete().eq("id", g.id)); await refresh(); } catch (ex) { M.toast(ex.message); } } }, "Delete"))));
    });
    p.appendChild(card);
  }

  function messagesTab(p) {
    var t = MSPMessages.thread(sb, cur.id, "coach", { title: cur.full_name.split(" ")[0] + "'s messages", onChange: async function () { await loadUnread(); updateBadges(); } });
    t.clientId = cur.id; openThread = t; p.appendChild(t.el);
  }

  function inboxView() {
    var card = h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", { text: "Messages" }), h("span", { class: "muted mono", text: totalUnread() + " unread" })));
    var holder = h("div", { class: "list" }); card.appendChild(holder);
    sb.from("messages").select("client_id, body, sender, created_at").order("created_at", { ascending: false }).limit(1000).then(function (r) {
      var last = {}; (r.data || []).forEach(function (m) { if (!last[m.client_id]) last[m.client_id] = m; });
      var ordered = clients.slice().sort(function (a, b) { var x = last[a.id], y = last[b.id]; return (y ? y.created_at : "") > (x ? x.created_at : "") ? 1 : -1; });
      if (!clients.length) holder.appendChild(h("div", { class: "empty", text: "No clients yet." }));
      ordered.forEach(function (c) {
        var m = last[c.id], n = unread[c.id] || 0;
        holder.appendChild(h("button", { class: "inbox-row" + (n ? " unread" : ""), type: "button", onclick: async function () {
          window.MSPLoader && MSPLoader.show(); cur = c; store("msp-coach-client", c.id); view = "client"; tab = "messages"; store("msp-coach-tab", tab); await loadClient(); render(); window.MSPLoader && MSPLoader.hide(420);
        } }, h("span", { class: "inbox-name" }, h("b", { text: c.full_name }), n ? h("span", { class: "pill solid", text: n + " new" }) : null),
          h("span", { class: "muted inbox-last", text: m ? (m.sender === "coach" ? "You: " : "") + m.body : "No messages yet" }),
          h("span", { class: "mono muted inbox-time", text: m ? MSPMessages.fmtTime(m.created_at) : "" })));
      });
    });
    return card;
  }

  function formTab(p) {
    var first = cur.full_name.split(" ")[0];
    p.appendChild(V.videoUploader(sb, cur.id, refresh, { clientName: first, title: "Record " + first + "'s set" }));
    p.appendChild(V.videoSection(sb, data.videos, { coach: true, title: first + "'s form videos", emptyText: "No videos yet. Record a set above, or " + first + " can upload from their portal.", onChange: refresh }));
  }

  start();
})();
