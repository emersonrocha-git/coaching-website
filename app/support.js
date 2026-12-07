// Support: a short form that emails the support inbox (api/support.js), plus the support email address when one is set.
// Used in the portal's Account tab (signed in: the reply goes to the account's email) and on /support (anyone).
(function () {
  "use strict";
  var M = window.MSP, h = M.h;
  var TOPICS = ["Account or login", "Billing", "FormTrackCheck.ai", "Something's broken", "Other"];
  var cfgP = null;
  function supportEmail() {
    if (!cfgP) cfgP = fetch("/api/config").then(function (r) { return r.json(); }).then(function (c) { return (c && c.supportEmail) || ""; }).catch(function () { return ""; });
    return cfgP;
  }

  // opts: { sb } when signed in; without it the form asks for name and email.
  function card(opts) {
    opts = opts || {};
    var signedIn = !!opts.sb;
    var topic = h("select", { id: "sp-topic" }, TOPICS.map(function (t) { return h("option", { value: t, text: t }); }));
    var msg = h("textarea", { id: "sp-msg", rows: "5", maxlength: "4000", placeholder: "What can we help with?" });
    var name = signedIn ? null : h("input", { id: "sp-name", autocomplete: "name" });
    var email = signedIn ? null : h("input", { id: "sp-email", type: "email", autocomplete: "email", placeholder: "you@example.com" });
    var trap = h("input", { name: "website", tabindex: "-1", autocomplete: "off", "aria-hidden": "true", style: "position:absolute;left:-9999px;width:1px;height:1px;opacity:0" });
    var e = h("p", { class: "error", hidden: true, role: "alert" });
    var btn = h("button", { class: "btn", type: "submit" }, "Send message");
    var mailLine = h("p", { class: "muted", hidden: true });
    supportEmail().then(function (addr) {
      if (!addr) return;
      mailLine.hidden = false;
      mailLine.append("Or email ", h("a", { href: "mailto:" + addr, text: addr }), ".");
    });
    var form = h("form", { class: "list", onsubmit: async function (ev) {
      ev.preventDefault(); e.hidden = true;
      var body = { topic: topic.value, message: msg.value.trim(), website: trap.value };
      if (body.message.length < 5) { e.textContent = "Write a short message first."; e.hidden = false; return; }
      if (!signedIn) {
        body.name = name.value.trim(); body.email = email.value.trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) { e.textContent = "Enter your email so we can reply."; e.hidden = false; return; }
      }
      btn.disabled = true;
      try {
        if (M.base) { await new Promise(function (r) { setTimeout(r, 400); }); } // demo: nothing is sent
        else {
          var headers = { "Content-Type": "application/json" };
          if (signedIn) { var s = (await opts.sb.auth.getSession()).data.session; if (s) headers.Authorization = "Bearer " + s.access_token; }
          var r = await fetch("/api/support", { method: "POST", headers: headers, body: JSON.stringify(body) });
          var j = await r.json().catch(function () { return {}; });
          if (!r.ok) throw new Error(j.error || "Error " + r.status);
        }
        form.replaceWith(h("p", { role: "status", text: "Sent. We'll reply by email" + (opts.email ? " to " + opts.email : "") + "." }));
      } catch (x) { btn.disabled = false; e.textContent = x.message || "We couldn't send that. Try again in a minute."; e.hidden = false; }
    } },
      name ? h("label", { class: "f" }, "Name", name) : null,
      email ? h("label", { class: "f" }, "Email", email) : null,
      h("label", { class: "f" }, "Topic", topic), h("label", { class: "f" }, "Message", msg), trap, e,
      h("div", { class: "actions" }, btn));
    return h("section", { class: "card", id: "support" }, h("p", { class: "eyebrow", text: "Support" }), h("h2", { text: "Message support" }),
      h("p", { class: "muted", text: "Questions about your account, billing or FormTrackCheck.ai. We reply by email." }), form, mailLine);
  }

  window.MSPSupport = { card: card };
})();
