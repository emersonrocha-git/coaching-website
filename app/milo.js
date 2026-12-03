// Ask Milo: a chat panel that opens from a floating button in the client portal and coach dashboard.
// Answers stream in from /api/milo. In the demo (/demo) Milo replies with a sample answer instead.
(function () {
  "use strict";
  var M = window.MSP, h = M.h;
  var history = [], busy = false, getClientId = function () { return null; }, sbRef = null;

  var DEMO_REPLY = "In the live app I'd answer this using your own workouts, goals and nutrition targets. For example: your squat went from 155 to 185 lb over the last month, so you're on track for 225. Keep the 3-second lower, and check with Emerson before adding weight. (This is a sample answer: Milo replies for real once you're logged in.)";

  var log = h("div", { class: "milo-log", role: "log", "aria-live": "polite" });
  var input = h("textarea", { id: "milo-input", rows: "1", maxlength: "2000", placeholder: "Ask Milo anything" });
  var sendBtn = h("button", { class: "btn", type: "submit", "aria-label": "Send" }, "Ask");
  var form = h("form", { class: "milo-form", onsubmit: function (e) { e.preventDefault(); ask(input.value); } }, input, sendBtn);
  var suggestions = h("div", { class: "milo-suggest" }, ["How am I progressing?", "What should I eat before training?", "How do I record a set?"].map(function (q) {
    return h("button", { class: "tab", type: "button", onclick: function () { ask(q); } }, q);
  }));
  var panel = h("section", { class: "milo-panel", role: "dialog", "aria-label": "Ask Milo", hidden: true },
    h("header", { class: "milo-head" },
      h("div", null, h("b", { text: "Milo" }), h("span", { class: "muted", text: "AI assistant · Emerson Rocha Performance" })),
      h("button", { class: "icon-btn", type: "button", "aria-label": "Close Milo", onclick: function () { toggle(false); } }, "×")),
    log, suggestions, form,
    h("p", { class: "milo-fine", text: "Milo is AI and can make mistakes. Not medical advice. For anything about pain, injury or your program changes, message Emerson." }));
  var fab = h("button", { class: "milo-fab", type: "button", "aria-label": "Ask Milo", onclick: function () { toggle(); } },
    h("span", { class: "milo-dot", "aria-hidden": "true" }), "Ask Milo");

  function bubble(role, text) {
    var b = h("div", { class: "bubble " + (role === "user" ? "mine" : "theirs") }, h("p", { text: text }));
    log.appendChild(b); log.scrollTop = log.scrollHeight; return b.firstChild;
  }
  function toggle(open) {
    var show = open == null ? panel.hidden : open;
    panel.hidden = !show; fab.classList.toggle("open", show);
    if (show) { if (!log.childNodes.length) bubble("assistant", "Hi, I'm Milo, Emerson's AI assistant. Ask me about your training, nutrition basics or how to use the app."); input.focus(); }
  }
  input.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });

  async function ask(q) {
    q = (q || "").trim(); if (!q || busy) return;
    busy = true; sendBtn.disabled = true; input.value = ""; suggestions.hidden = true;
    history.push({ role: "user", content: q }); bubble("user", q);
    var out = bubble("assistant", ""); out.parentNode.classList.add("typing");
    var text = "";
    try {
      if (M.base) { // demo: sample answer, typed out
        for (var i = 0; i < DEMO_REPLY.length; i += 3) { text = DEMO_REPLY.slice(0, i + 3); out.textContent = text; log.scrollTop = log.scrollHeight; await new Promise(function (r) { setTimeout(r, 12); }); }
      } else {
        var s = (await sbRef.auth.getSession()).data.session;
        var r = await fetch("/api/milo", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (s ? s.access_token : "") },
          body: JSON.stringify({ messages: history, client_id: getClientId() }) });
        if (!r.ok) { var j = await r.json().catch(function () { return {}; }); throw new Error(j.error || "Milo couldn't answer just now."); }
        var reader = r.body.getReader(), dec = new TextDecoder();
        for (;;) { var c = await reader.read(); if (c.done) break; text += dec.decode(c.value, { stream: true }); out.textContent = text; log.scrollTop = log.scrollHeight; }
      }
      history.push({ role: "assistant", content: text || "…" });
    } catch (ex) {
      out.textContent = ex.message || "Milo couldn't answer just now."; history.pop();
    }
    out.parentNode.classList.remove("typing"); busy = false; sendBtn.disabled = false; input.focus();
  }

  // mount(sb, { clientId: () => id }) once the page has signed in
  window.MSPMilo = { mount: function (sb, opts) {
    sbRef = sb; if (opts && opts.clientId) getClientId = opts.clientId;
    if (!fab.parentNode) { document.body.appendChild(panel); document.body.appendChild(fab); }
  } };
})();
