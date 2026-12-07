// Coach dashboard: manage clients and log everything that shows up in their workflow.
(function () {
  "use strict";
  var M = window.MSP, V = window.MSPViews, h = M.h, clear = M.clear;
  var root = document.getElementById("app");
  var sb, email, clients = [], cur = null, data = {}, tab = "log", apps = [], leads = [], leadsMissing = false, view = "client", unread = {}, openThread = null;
  var LIVE = ["trialing", "active", "past_due"];
  var TABS = [["messages", "Messages"], ["log", "Log workout"], ["history", "History"], ["routines", "Routines"], ["nutrition", "Nutrition"], ["health", "Health"], ["goals", "Goals"], ["form", "FormTrackCheck.ai"], ["details", "Details"]];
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
    await loadClients(); await loadApps(); await loadLeads(); await loadUnread();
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
    var b = document.getElementById("inbox-btn"); if (b) setTile(b, totalUnread());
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
  // free analysis leads need supabase/rig-demo.sql; until it's run the list says so and nothing else changes
  async function loadLeads() { var r = await sb.from("rig_demos").select("*").order("created_at", { ascending: false }).limit(500); leads = r.error ? [] : r.data || []; leadsMissing = !!r.error; }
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
      sb.from("client_profiles").select("*").eq("client_id", id).maybeSingle(),
      sb.from("health_days").select("*").eq("client_id", id).order("day", { ascending: false }).limit(400),
    ]);
    data = { workouts: M.check(r[0]), routines: M.check(r[1]), targets: M.check(r[2]), logs: M.check(r[3]), goals: M.check(r[4]), videos: M.check(r[5]),
      // client details need supabase/profile.sql; until it's run the rest of the dashboard works as before
      profile: r[6].error ? null : r[6].data, profileMissing: !!r[6].error,
      // health data needs supabase/health.sql; until it's run the Health tab says so
      health: r[7].error ? [] : r[7].data || [], healthMissing: !!r[7].error };
  }
  async function refresh() { await loadClient(); render(); }

  // One of the coach's inboxes on the top card: what it is, how many, and what the number counts ("new", "this
  // week"). It opens that list; the open one shows pressed, and a second tap goes back to the clients.
  // spoken: the fuller name a screen reader says, where the label on the tile is short.
  var CHEV = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  function tile(id, key, label, n, sub, open, spoken) {
    var b = h("button", { id: id, class: "inbox-tile", type: "button", "data-name": spoken || label, "data-sub": sub, "aria-pressed": String(view === key), onclick: open },
      h("span", { text: label }), h("b"), h("small", { text: sub }));
    return setTile(b, n);
  }
  function setTile(b, n) {
    b.querySelector("b").textContent = String(n); b.classList.toggle("zero", !n);
    b.setAttribute("aria-label", b.getAttribute("data-name") + ": " + n + " " + b.getAttribute("data-sub"));
    return b;
  }
  // What the client list says after a name, shown for the client that is open
  function flags() {
    if (!cur) return null;
    var f = []; if (!cur.user_id) f.push("Not signed in yet"); if (!cur.active) f.push("Inactive");
    return f.length ? h("p", { class: "client-flags" }, f.map(function (t) { return h("span", { class: "pill", text: t }); })) : null;
  }

  function render() {
    function opt(c) { return h("option", { value: c.id, selected: cur && c.id === cur.id, text: c.full_name + (c.plan === "rig" && LIVE.indexOf(c.sub_status) < 0 ? " (ended)" : "") + (c.user_id ? "" : " (not signed in yet)") + (c.active ? "" : " · inactive") }); }
    var coaching = clients.filter(function (c) { return c.plan !== "rig"; }), rigs = clients.filter(function (c) { return c.plan === "rig"; });
    // coaching clients first; RIG members ($19.99, AI only) in their own group so they don't bury them
    var picker = h("select", { id: "client-picker", "aria-label": "Switch client" }, rigs.length ? [h("optgroup", { label: "Coaching" }, coaching.map(opt)), h("optgroup", { label: "FormTrackCheck.ai members" }, rigs.map(opt))] : coaching.map(opt));
    picker.addEventListener("change", async function () { window.MSPLoader && MSPLoader.show(); cur = clients.find(function (c) { return c.id === picker.value; }); store("msp-coach-client", cur.id); await loadClient(); render(); window.MSPLoader && MSPLoader.hide(420); });
    // Top card. First the coach's three inboxes, each a count that opens its list. Then the open client: how many
    // there are, Switch and Add, the name and their details, directly above that client's tabs. With a list open the
    // client part steps aside and "Back to clients" brings it back.
    function go(v, before) { return async function () { window.MSPLoader && MSPLoader.flash(); if (before && view !== v) await before(); view = view === v ? "client" : v; render(); }; }
    var newCount = apps.filter(function (x) { return x.status === "new"; }).length;
    var weekLeads = leads.filter(function (l) { return Date.now() - new Date(l.created_at).getTime() < 7 * 864e5; }).length;
    var atClients = view === "client", add = atClients ? addClientForm() : null;
    var notif = MSPMessages.notifyButton(); if (notif) notif.classList.add("dash-notify"); // offered once, under the counts
    var head = h("div", { class: "card dash" },
      h("div", { class: "dash-row" }, h("p", { class: "eyebrow", text: "Coach dashboard" }),
        atClients ? h("button", { class: "btn ghost small", type: "button", onclick: go("changelog") }, "Changelog")
          : h("button", { class: "btn small", type: "button", onclick: go(view) }, "Back to clients")),
      h("div", { class: "inbox" },
        tile(null, "apps", "Applications", newCount, "new", go("apps")),
        tile("leads-btn", "leads", "Leads", weekLeads, "this week", go("leads", loadLeads), "Free analysis leads"),
        tile("inbox-btn", "msgs", "Messages", totalUnread(), "new", go("msgs"))),
      notif,
      atClients ? h("div", { class: "dash-client" },
        h("div", { class: "dash-row" }, h("p", { class: "eyebrow", text: clients.length ? clients.length + " client" + (clients.length === 1 ? "" : "s") : "Clients" }),
          clients.length ? h("div", { class: "dash-tools" },
            clients.length > 1 ? h("label", { class: "btn ghost small client-switch" }, "Switch", h("span", { class: "chev", "aria-hidden": "true", html: CHEV }), picker) : null,
            add.btn) : null),
        h("h1", { text: cur ? cur.full_name : "Add your first client" }),
        flags(), detailsLine(), cur && cur.plan === "rig" ? rigCard() : null, add.form) : null);
    var main = h("main", { class: "wrap" }, head);
    openThread = null;
    if (view === "apps") { main.appendChild(appsView()); clear(root).append(M.topbar("Coach", signOut, email), main); updateBadges(); return; }
    if (view === "leads") { main.appendChild(leadsView()); clear(root).append(M.topbar("Coach", signOut, email), main); updateBadges(); return; }
    if (view === "changelog") { main.appendChild(changelogView()); clear(root).append(M.topbar("Coach", signOut, email), main); updateBadges(); return; }
    if (view === "msgs") { main.appendChild(inboxView()); clear(root).append(M.topbar("Coach", signOut, email), main); updateBadges(); return; }
    if (cur) {
      if (cur.plan === "rig" && tab === "messages") tab = "history";
      main.appendChild(h("div", { class: "tabs", role: "tablist" }, TABS.filter(function (t) { return !(cur.plan === "rig" && t[0] === "messages") && !(t[0] === "health" && !window.MSPHealth); }).map(function (t) {
        return h("button", { class: "tab", role: "tab", type: "button", "data-tab": t[0], "aria-selected": String(tab === t[0]), onclick: function () { window.MSPLoader && MSPLoader.flash(); tab = t[0]; store("msp-coach-tab", tab); render(); } }, t[0] === "form" && toReview() ? t[1] + " (" + toReview() + ")" : t[1]);
      })));
      var panel = h("div", { class: "list" }); main.appendChild(panel);
      (({ messages: messagesTab, log: logTab, history: historyTab, routines: routinesTab, nutrition: nutritionTab, health: healthTab, goals: goalsTab, form: formTab, details: detailsTab })[tab] || logTab)(panel);
    }
    clear(root).append(M.topbar("Coach", signOut, email), main);
    showTab(main.querySelector(".tabs"));
    updateBadges();
  }

  // The tab strip is built again on every draw, which puts it back at its start: on a phone, bring the open tab
  // back into view.
  function showTab(bar) { var s = bar && bar.querySelector('[aria-selected="true"]'); if (s) bar.scrollLeft += s.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.clientWidth - s.offsetWidth) / 2; }

  // A self-guided RIG member ($19.99/month). Moving them to coaching cancels that subscription
  // (coaching includes RIG) and keeps everything they've logged.
  // There's no free trial (billed from the day they join). Stripe can still report "trialing" on old
  // test memberships: those show as active, with the first payment date.
  function rigCard() {
    var st = { trialing: "active", active: "active", past_due: "payment due", canceled: "ended", unpaid: "unpaid" }[cur.sub_status] || cur.sub_status || "pending";
    var first = cur.sub_status === "trialing" && cur.trial_ends_at ? cur.trial_ends_at : null, end = first || cur.period_ends_at;
    var when = end ? (cur.cancel_at_period_end ? "ends " : first ? "first payment " : "renews ") + M.fmtDate(end.slice(0, 10)) : "";
    var btn = h("button", { class: "btn small", type: "button", onclick: async function () {
      if (!confirmDelete("Move " + cur.full_name + " to personalized coaching? Their $19.99 FormTrackCheck.ai subscription is cancelled now (coaching includes FormTrackCheck.ai). Set up their coaching billing as usual.")) return;
      btn.disabled = true;
      try {
        if (M.base) throw new Error("Not available in the demo.");
        var tok = (await sb.auth.getSession()).data.session.access_token;
        var r = await fetch("/api/member-upgrade", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ client_id: cur.id }) });
        var j = await r.json().catch(function () { return {}; });
        if (!r.ok) throw new Error(j.error || "Error " + r.status);
        M.toast(cur.full_name.split(" ")[0] + " is now a coaching client" + (j.canceled ? "; FormTrackCheck.ai billing cancelled." : "."));
        await loadClients(); cur = clients.find(function (c) { return c.id === cur.id; }) || cur; render();
      } catch (ex) { btn.disabled = false; M.toast(ex.message); }
    } }, "Move to coaching");
    return h("div", { class: "trial-note" }, h("span", { class: "plan-tag", text: "FormTrackCheck.ai" }), " Self-guided member · $19.99/mo · " + st + (when ? " · " + when : "") + ". Logs their own training; can't message you. ", btn);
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

  var APP_STATUS = [["new", "New"], ["deposit_paid", "Deposit paid"], ["booked", "Consult booked"], ["joined", "Joined"], ["declined", "Declined"], ["refunded", "Deposit refunded"]];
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
            a.status === "declined" || isClient ? null : h("button", { class: "btn ghost small", type: "button", onclick: async function (ev) {
              if (!confirm("Decline " + a.full_name + "? They'll get an email saying you can't take them on right now" + (a.status === "deposit_paid" || a.status === "booked" ? ", and that their $50 deposit will be refunded. Refund it in Stripe." : "."))) return;
              var b = ev.currentTarget; b.disabled = true;
              try {
                if (M.base) { M.check(await sb.from("applications").update({ status: "declined" }).eq("id", a.id)); M.toast("Declined. In the demo no email is sent."); await loadApps(); render(); return; }
                var tok = (await sb.auth.getSession()).data.session.access_token;
                var r = await fetch("/api/app-decline", { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id }) });
                var j = await r.json().catch(function () { return {}; });
                if (!r.ok) throw new Error(j.error || "Error " + r.status);
                M.toast(j.emailed ? a.full_name + " declined and emailed" : a.full_name + " declined. The email didn't send.");
                await loadApps(); render();
              } catch (ex) { b.disabled = false; M.toast(ex.message); }
            } }, "Decline"),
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

  // ---------- Free analysis leads: emails entered at /rig/try for one free FormTrackCheck.ai analysis (rig_demos).
  // The video never leaves their device, so all that's saved is the email, the dates and the exercise.
  function memberStatus(em) {
    em = String(em || "").toLowerCase();
    var c = clients.find(function (x) { return String(x.email || "").toLowerCase() === em; });
    if (!c) return null;
    if (c.plan === "rig") return LIVE.indexOf(c.sub_status) >= 0 ? ["FormTrackCheck.ai member", true] : ["FormTrackCheck.ai, ended", false];
    return c.active ? ["Coaching client", true] : ["Coaching, inactive", false];
  }
  function leadsView() {
    var joined = leads.filter(function (l) { var m = memberStatus(l.email); return m && m[1]; }).length;
    var card = h("section", { class: "card" }, h("div", { class: "card-head" }, h("h2", { text: "Free analysis leads" }),
        h("span", { class: "muted mono", text: leads.length + " total · " + joined + " joined" })),
      h("p", { class: "muted", text: "People who entered their email on the free analysis page (/rig/try) to run FormTrackCheck.ai once. The video stays on their device, so only the email, the dates and the exercise are saved. The page tells them the email is kept so it stays one free analysis per email." }));
    if (leadsMissing) { card.appendChild(h("p", { class: "trial-note", role: "status", text: "Free analysis leads need supabase/rig-demo.sql. Run it once in the Supabase SQL editor and they show up here." })); return card; }
    if (!leads.length) { card.appendChild(h("div", { class: "empty", text: "No free analyses yet. They show up here as soon as someone enters their email on the free analysis page." })); return card; }
    // one row per lead: email, then requested / used (+ exercise); membership on the right
    card.appendChild(h("div", null, leads.map(function (l) {
      var m = memberStatus(l.email);
      var when = "Requested " + M.fmtDate(l.created_at) + " · " + (l.used_at ? "Used " + M.fmtDate(l.used_at) + (l.exercise ? " · " + l.exercise : "") : "Not used yet");
      return h("div", { class: "kv lead" },
        h("div", { style: "min-width:0" }, h("div", { class: "mono", style: "overflow-wrap:anywhere", text: l.email }), h("div", { class: "muted", style: "font-size:.875rem", text: when })),
        m ? h("span", { class: "pill" + (m[1] ? " solid" : ""), style: "white-space:nowrap;align-self:center", text: m[0] }) : h("span", { class: "muted", style: "white-space:nowrap;align-self:center", text: "Not joined" }));
    })));
    return card;
  }

  // The button that opens the add-a-client form, and the form. Open from the start while there are no clients.
  function addClientForm() {
    var name = h("input", { id: "new-name", placeholder: "Full name", autocomplete: "off" }), mail = h("input", { id: "new-email", type: "email", placeholder: "client@email.com", autocomplete: "off" });
    var form = h("form", { class: "list add-client", hidden: clients.length > 0, onsubmit: async function (e) {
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
        h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Add client")));
    var btn = h("button", { class: "btn ghost small", type: "button", "aria-expanded": "false", onclick: function () {
      form.hidden = !form.hidden; btn.setAttribute("aria-expanded", String(!form.hidden)); if (!form.hidden) name.focus();
    } }, "Add a client");
    return { btn: btn, form: form };
  }

  // ---------- Log workout (shared form in app/views.js)
  function logTab(p) {
    var first = cur.full_name.split(" ")[0];
    p.appendChild(V.sessionForm({ key: "msp-draft-" + cur.id, workouts: data.workouts, saveLabel: "Save to " + first + "'s profile", onCleared: render,
      onSave: async function (row, sets) {
        await V.saveSession(sb, Object.assign({ client_id: cur.id }, row), sets);
        store("msp-draft-" + cur.id, null); M.toast("Saved. It's in " + first + "'s profile now."); tab = "history"; store("msp-coach-tab", tab); await refresh();
      } }));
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
    // FormTrackCheck.ai writes a program for this client from a few questions; it's saved as your routines below
    if (window.MSPProgram) {
      var first = cur.full_name.split(" ")[0];
      var pg = MSPProgram.section(sb, { clientId: cur.id, routines: [], workouts: data.workouts, profile: data.profile || {}, intro: false, forName: first, onBuilt: refresh });
      p.appendChild(h("section", { class: "card rt-choose" },
        h("p", { class: "eyebrow", text: "FormTrackCheck.ai" }),
        h("h2", { text: "Build with AI" }),
        h("p", { class: "muted", text: "Answer a few questions about " + first + ". FormTrackCheck.ai writes the program and saves it below as your routines to adjust." }),
        h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: function () { pg.start(); } }, "Build with AI"))));
      p.appendChild(pg);
    }
    data.routines.concat([{ id: null, name: "", body: "" }]).forEach(function (r) {
      var ai = r.id ? MSPRoutines.aiMeta(r.body) : null;
      p.appendChild(MSPRoutines.editor({ routine: r, workouts: data.workouts,
        note: ai ? "Built by FormTrackCheck.ai from " + cur.full_name.split(" ")[0] + "'s answers" + (MSPRoutines.aiSummary(ai.q) ? ": " + MSPRoutines.aiSummary(ai.q) : "") + (ai.q && ai.q.notes ? ". In their words: \u201c" + ai.q.notes + "\u201d" : "") + ". Save a change and it becomes your routine." : "",
        onSave: async function (name, body) {
          if (r.id) M.check(await sb.from("routines").update({ name: name, body: body, updated_at: new Date().toISOString() }).eq("id", r.id));
          else M.check(await sb.from("routines").insert({ client_id: cur.id, name: name, body: body, position: data.routines.length }));
          M.toast("Routine saved"); await refresh();
        },
        onDelete: r.id ? async function () { if (!confirmDelete("Delete " + r.name + "?")) return; try { M.check(await sb.from("routines").delete().eq("id", r.id)); await refresh(); } catch (ex) { M.toast(ex.message); } } : null,
        // fills in Log workout with this routine's exercises and planned loads
        onLog: function (name, parsed) { if (MSPRoutines.startDraft("msp-draft-" + cur.id, name, parsed)) { tab = "log"; store("msp-coach-tab", tab); render(); M.toast("Routine loaded. Adjust the numbers to what was done."); } } }));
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
    // weigh-ins can be in lb or kg (check-ins and client details): chart them all in the latest one's unit
    var bwLogs = data.logs.filter(function (l) { return l.bodyweight != null; }), bwU = bwLogs.length ? bwLogs[0].bw_unit || "lb" : "lb";
    var bw = bwLogs.map(function (l) { var v = Number(l.bodyweight), u = l.bw_unit || "lb"; return { date: l.logged_on, value: u === bwU ? v : bwU === "kg" ? v * 0.45359237 : v / 0.45359237, unit: bwU }; }).reverse();
    if (bw.length) p.appendChild(h("section", { class: "card" }, h("h2", { text: "Bodyweight" }), M.lineChart(bw, { unit: bwU, label: "Bodyweight over time" })));
    p.appendChild(h("section", { class: "card" }, h("h2", { text: "Client check-ins" }), data.logs.length ? h("div", { class: "table-scroll" }, h("table", { class: "sets" },
      h("thead", null, h("tr", null, ["Date", "Calories", "Protein", "Bodyweight", "Notes"].map(function (x) { return h("th", { text: x }); }))),
      h("tbody", null, data.logs.map(function (l) { return h("tr", null, h("td", { text: M.fmtDate(l.logged_on) }), h("td", { class: "mono", text: M.fmtNum(l.calories) }), h("td", { class: "mono", text: l.protein_g == null ? "–" : l.protein_g + "g" }), h("td", { class: "mono", text: l.bodyweight == null ? "–" : M.fmtNum(l.bodyweight) + " " + l.bw_unit }), h("td", { text: l.notes || "" })); })))) : h("p", { class: "muted", text: "No check-ins from this client yet." })));
  }

  // What the client typed in or imported from Apple Health: steps, sleep, resting heart rate, active calories (read-only).
  // health.js is missing only from an old cached page in the first visit after a release.
  function healthTab(p) {
    if (!window.MSPHealth) return logTab(p);
    p.appendChild(MSPHealth.coach({ days: data.health, name: cur.full_name.split(" ")[0], missing: data.healthMissing }));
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

  // Videos waiting for a review (coaching clients only: RIG members get FormTrackCheck.ai, no coach review).
  // A client can turn the review off for a video (tracking.coach_review === false); those aren't counted.
  function toReview() { return cur && cur.plan !== "rig" ? (data.videos || []).filter(function (v) { return v.status !== "reviewed" && !(v.tracking && v.tracking.coach_review === false); }).length : 0; }
  // Form videos: the ones to review first, then the rest; recording a set for the client is folded away below.
  function formTab(p) {
    var first = cur.full_name.split(" ")[0];
    var u = MSPProfile.units(data.profile, data.logs);
    var vids = (data.videos || []).slice().sort(function (a, b) { return (a.status === "reviewed") - (b.status === "reviewed"); });
    p.appendChild(V.videoSection(sb, vids, { coach: true, who: first + "'s", clientName: first, review: cur.plan !== "rig", title: first + "'s videos" + (toReview() ? " · " + toReview() + " to review" : ""), emptyText: "No videos yet. " + first + " can upload from their portal, or you can upload one below.", onChange: refresh, units: u, profile: data.profile }));
    p.appendChild(h("details", { class: "card fold" }, h("summary", { text: "Upload a set for " + first }),
      V.videoUploader(sb, cur.id, refresh, { clientName: first, title: "Upload " + first + "'s set", units: u })));
    V.gloss(p);
  }

  // ---------- Client details: height, weight, BMI (with its caveat), dominant side, experience, injuries
  function detailsTab(p) {
    var first = cur.full_name.split(" ")[0];
    p.appendChild(MSPProfile.card(sb, cur.id, { profile: data.profile, logs: data.logs, coach: true, name: first, missing: data.profileMissing,
      note: cur.plan === "rig" ? "Entered by you or " + first : "Visible to you and " + first, onSaved: refresh }));
  }
  // one line under the client's name: height, weight, age, dominant side, experience, injuries noted
  function detailsLine() {
    if (!cur || !data.logs) return null;
    var line = MSPProfile.summary(data.profile, data.logs);
    return h("p", { class: "muted pf-summary" }, line ? line.split(" · ").reduce(function (a, t) { return a.concat(h("span", { text: t + " ·" }), " "); }, []) : "No client details yet. ", h("button", { class: "linkish", type: "button", onclick: function () { tab = "details"; store("msp-coach-tab", tab); view = "client"; render(); } }, line ? "Details" : "Add them"));
  }

  start();
})();
