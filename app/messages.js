// Messaging between a client and the coach: one thread per client.
// New messages arrive live (Supabase Realtime) with a 20-second check as a backup,
// and show as an in-app toast plus a browser notification when allowed.
(function () {
  "use strict";
  var M = window.MSP, h = M.h, clear = M.clear;

  function fmtTime(ts) {
    var d = new Date(ts), now = new Date();
    var sameDay = d.toDateString() === now.toDateString();
    return sameDay ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
      : d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + ", " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }

  // role: "client" or "coach" (who is looking). Returns { el, refresh }.
  function thread(sb, clientId, role, opts) {
    opts = opts || {};
    var list = h("div", { class: "chat-list", role: "log", "aria-live": "polite" });
    var input = h("textarea", { id: "msg-input-" + clientId, rows: "2", maxlength: "4000", placeholder: role === "coach" ? "Write a reply" : "Message Emerson" });
    var send = h("button", { class: "btn", type: "submit" }, "Send");
    var form = h("form", { class: "chat-form", onsubmit: async function (e) {
      e.preventDefault(); var body = input.value.trim(); if (!body) return;
      send.disabled = true;
      var r = await sb.from("messages").insert({ client_id: clientId, sender: role, body: body });
      send.disabled = false;
      if (r.error) return M.toast("Couldn't send: " + r.error.message);
      input.value = ""; refresh(); opts.onChange && opts.onChange();
    } }, input, send);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    var el = h("section", { class: "card chat" }, h("div", { class: "card-head" }, h("h2", { text: opts.title || "Messages" }), opts.subtitle ? h("span", { class: "muted", text: opts.subtitle }) : null), list, form);

    async function refresh() {
      var r = await sb.from("messages").select("*").eq("client_id", clientId).order("created_at", { ascending: true }).limit(500);
      if (r.error) return;
      var rows = r.data, atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
      clear(list);
      if (!rows.length) list.appendChild(h("p", { class: "muted chat-empty", text: role === "coach" ? "No messages yet. Say hello." : "Questions about your program, a session or how you're feeling? Send Emerson a message." }));
      rows.forEach(function (m) {
        var mine = m.sender === role;
        list.appendChild(h("div", { class: "bubble " + (mine ? "mine" : "theirs") }, h("p", { text: m.body }), h("span", { class: "chat-time", text: fmtTime(m.created_at) + (mine && m.read_at ? " · Read" : "") })));
      });
      if (atBottom || !list.dataset.loaded) list.scrollTop = list.scrollHeight;
      list.dataset.loaded = "1";
      var unread = rows.filter(function (m) { return m.sender !== role && !m.read_at; }).map(function (m) { return m.id; });
      if (unread.length) { await sb.from("messages").update({ read_at: new Date().toISOString() }).in("id", unread); opts.onChange && opts.onChange(); }
    }
    refresh();
    return { el: el, refresh: refresh };
  }

  // Calls onNew(row) for each new message from the other side. Returns a stop function.
  function subscribe(sb, fromSender, onNew, onTick) {
    var seen = {}, since = new Date().toISOString(), ch = null, poll;
    function handle(row) { if (!row || seen[row.id] || row.sender !== fromSender) return; seen[row.id] = 1; onNew(row); }
    try {
      ch = sb.channel("msp-messages").on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, function (p) { handle(p.new); }).subscribe();
    } catch (e) { ch = null; }
    poll = setInterval(async function () {
      var r = await sb.from("messages").select("*").eq("sender", fromSender).gt("created_at", since).order("created_at", { ascending: true }).limit(50);
      if (!r.error && r.data) r.data.forEach(function (row) { handle(row); if (row.created_at > since) since = row.created_at; });
      onTick && onTick();
    }, 20000);
    return function () { clearInterval(poll); if (ch) try { sb.removeChannel(ch); } catch (e) {} };
  }

  function notify(title, body) {
    M.toast(title + ": " + (body.length > 60 ? body.slice(0, 57) + "…" : body));
    try {
      if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") new Notification(title, { body: body, icon: "/logo/profile-dark.png", tag: "msp-message" });
    } catch (e) {}
  }

  function notifyButton() {
    if (!("Notification" in window) || Notification.permission !== "default") return null;
    var b = h("button", { class: "btn ghost small", type: "button", onclick: async function () {
      try { var p = await Notification.requestPermission(); M.toast(p === "granted" ? "Notifications on" : "Notifications are off. You can turn them on in your browser settings."); } catch (e) {}
      b.remove();
    } }, "Turn on notifications");
    return b;
  }

  window.MSPMessages = { thread: thread, subscribe: subscribe, notify: notify, notifyButton: notifyButton, fmtTime: fmtTime };
})();
