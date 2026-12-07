// In-app checkout: Stripe's Embedded Checkout in a window on our own page, so buyers never leave the site.
// ERPCheckout.start("/api/rig-checkout", { email }) asks the server for a checkout session. With a Stripe
// publishable key in Vercel (STRIPE_PUBLISHABLE_KEY, read through /api/config) it opens in the page;
// without one it falls back to Stripe's own checkout page, as before.
// Errors throw, with the server's reply on err.data (e.g. data.login when the email already has a membership).
(function () {
  var cfgP = null, jsP = null, open = null;
  function cfg() {
    if (!cfgP) cfgP = fetch("/api/config", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; });
    return cfgP;
  }
  function stripeJs() {
    if (window.Stripe) return Promise.resolve();
    if (!jsP) jsP = new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = "https://js.stripe.com/v3/"; s.onload = res;
      s.onerror = function () { jsP = null; rej(new Error("Secure checkout didn't load. Check your connection and try again.")); };
      document.head.appendChild(s);
    });
    return jsP;
  }
  function style() {
    if (document.getElementById("erp-co-style")) return;
    var st = document.createElement("style"); st.id = "erp-co-style";
    st.textContent = ".erp-co{position:fixed;inset:0;z-index:1000;background:rgb(0 0 0 / .72);display:grid;place-items:start center;overflow-y:auto;padding:max(16px,env(safe-area-inset-top)) 12px 24px;-webkit-overflow-scrolling:touch}" +
      ".erp-co-box{position:relative;width:100%;max-width:560px;background:#fff;color:#111;border-radius:14px;padding:44px 0 8px;margin:auto 0;min-height:200px}" +
      ".erp-co-x{position:absolute;top:8px;right:8px;width:36px;height:36px;border:0;border-radius:999px;background:#f1f1f1;color:#111;font:600 20px/1 system-ui,sans-serif;cursor:pointer}" +
      ".erp-co-t{position:absolute;top:14px;left:18px;font:600 12px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.08em;text-transform:uppercase;color:#555}" +
      "html.erp-co-on,html.erp-co-on body{overflow:hidden}";
    document.head.appendChild(st);
  }
  function close() {
    if (!open) return;
    try { open.co.destroy(); } catch (e) {}
    open.el.remove(); document.documentElement.classList.remove("erp-co-on");
    document.removeEventListener("keydown", open.key);
    var back = open.back; open = null; if (back && back.focus) back.focus();
  }
  async function start(endpoint, body) {
    var c = await cfg(), pk = c && c.stripeKey;
    // the welcome page and sign-up use this to open "Create your account" for the email that paid
    try { if (body && body.email) localStorage.setItem("erp-buy-email", String(body.email).trim().toLowerCase()); } catch (e) {}
    var r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({}, body, { embedded: !!pk })) });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) throw Object.assign(new Error(j.error || "We couldn't start checkout. Try again in a minute."), { data: j });
    if (j.clientSecret && pk) {
      await stripeJs();
      close(); style();
      var el = document.createElement("div"); el.className = "erp-co"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Secure checkout");
      var box = document.createElement("div"); box.className = "erp-co-box";
      var t = document.createElement("span"); t.className = "erp-co-t"; t.textContent = "Secure checkout · Stripe";
      var x = document.createElement("button"); x.type = "button"; x.className = "erp-co-x"; x.setAttribute("aria-label", "Close checkout"); x.textContent = "×"; x.onclick = close;
      var mount = document.createElement("div");
      box.append(t, x, mount); el.appendChild(box);
      el.addEventListener("click", function (e) { if (e.target === el) close(); });
      var key = function (e) { if (e.key === "Escape") close(); };
      document.addEventListener("keydown", key);
      document.body.appendChild(el); document.documentElement.classList.add("erp-co-on");
      var secret = j.clientSecret;
      // Card payments finish in the window: go to the welcome (or "deposit paid") page ourselves. Payment methods
      // that leave for their own site come back through Stripe's return_url instead.
      var done = j.done;
      var co = await window.Stripe(pk).initEmbeddedCheckout({ fetchClientSecret: function () { return Promise.resolve(secret); },
        onComplete: function () { close(); if (done) location.assign(done); } });
      open = { el: el, co: co, key: key, back: document.activeElement };
      co.mount(mount); x.focus();
      return { embedded: true };
    }
    if (j.url) { location.assign(j.url); return { redirect: true }; }
    throw new Error("We couldn't start checkout. Try again in a minute.");
  }
  window.ERPCheckout = { start: start, close: close };
})();
