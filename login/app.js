// Log in: email + password, then a 6-digit code from an authenticator app (TOTP).
// First visit: create a password, confirm the email once, then scan a QR code.
// The coach lands on /coach/, clients on /client/.
(function () {
  "use strict";
  var M = window.MSP, h = M.h, clear = M.clear;
  var root = document.getElementById("app"), sb;

  // Each step slides out and the next one glides in, keeping the card in place.
  var stepN = 0;
  function screen(title, intro, body) {
    var card = h("div", { class: "card" },
      h("p", { class: "eyebrow", text: "Emerson Rocha Performance" }), h("h1", { text: title }), intro ? h("p", { class: "muted", text: intro }) : null, body);
    var dots = h("div", { class: "step-dots", "aria-hidden": "true" }, [0, 1, 2].map(function (i) { return h("i", { class: i === stepN ? "on" : "" }); }));
    var next = h("div", { class: "wrap signin enter" }, card, dots, M.installButton("install-login"));
    var prev = root.querySelector(".signin");
    var reduce = false; try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
    if (prev && !reduce) {
      prev.classList.add("leave");
      setTimeout(function () { clear(root).appendChild(next); requestAnimationFrame(function () { next.classList.remove("enter"); }); var f = next.querySelector("input"); if (f) f.focus({ preventScroll: true }); }, 220);
    } else {
      clear(root).appendChild(next); requestAnimationFrame(function () { requestAnimationFrame(function () { next.classList.remove("enter"); }); });
    }
  }
  function err() { return h("p", { class: "error", hidden: true, role: "alert" }); }
  function fail(e, msg) { e.textContent = msg; e.hidden = false; var c = e.closest(".card"); if (c) { c.classList.remove("shake"); void c.offsetWidth; c.classList.add("shake"); } }
  function codeInput(id) { return h("input", { id: id, inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", pattern: "[0-9]*", placeholder: "6-digit code" }); }

  async function route() {
    var cur = root.querySelector(".signin"); if (cur) { cur.classList.add("busy"); stepN = 2; } else M.loading(root);
    var s = (await sb.auth.getSession()).data.session;
    if (!s) return signIn();
    var aal = (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data || {};
    if (aal.currentLevel !== "aal2") {
      var f = (await sb.auth.mfa.listFactors()).data || {};
      var totp = (f.totp || []).filter(function (x) { return x.status === "verified"; })[0];
      return totp ? verify(totp.id) : enroll();
    }
    var coach = (await sb.rpc("is_coach")).data;
    location.replace(M.base + (coach ? "/coach/" : "/client/"));
  }

  var GOOGLE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9z"/></svg>';
  async function google(btn) {
    btn.disabled = true;
    var r = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + "/login/", queryParams: { prompt: "select_account" } } });
    if (r.error) { btn.disabled = false; signIn(/not enabled|provider/i.test(r.error.message) ? "Google sign-in isn't switched on yet. Use email and password for now." : r.error.message); }
  }

  // Only offer Google when the Supabase project actually has it switched on.
  var googleOn = null;
  async function checkGoogle() {
    if (googleOn !== null) return googleOn;
    if (M.base) return (googleOn = false); // demo has no Google
    try {
      var cfg = window.MSP_CONFIG || await (await fetch("/api/config", { cache: "no-store" })).json();
      var r = await fetch(cfg.url.replace(/\/$/, "") + "/auth/v1/settings", { headers: { apikey: cfg.anonKey } });
      var j = await r.json(); googleOn = !!(j.external && j.external.google);
    } catch (e) { googleOn = false; }
    return googleOn;
  }

  function signIn(note) {
    stepN = 0;
    var email = h("input", { id: "li-email", type: "email", autocomplete: "email", placeholder: "you@example.com" });
    var pw = h("input", { id: "li-pw", type: "password", autocomplete: "current-password" });
    var e = err(), btn = h("button", { class: "btn", type: "submit" }, "Continue");
    var gbtn = h("button", { class: "btn ghost google-btn", type: "button", hidden: true, onclick: function () { google(gbtn); } }, h("span", { html: GOOGLE }), "Continue with Google");
    var orLine = h("p", { class: "or", text: "or", hidden: true });
    checkGoogle().then(function (on) { gbtn.hidden = !on; orLine.hidden = !on; });
    screen("Log in", note || "Log in, then enter the code from your authenticator app.",
      h("div", { class: "list" }, gbtn, orLine,
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true; btn.disabled = true;
        var r = await sb.auth.signInWithPassword({ email: email.value.trim().toLowerCase(), password: pw.value });
        btn.disabled = false;
        if (r.error) return fail(e, /confirm/i.test(r.error.message) ? "Confirm your email first: open the link we sent you, then log in." : "That email and password don't match.");
        route();
      } }, h("label", { class: "f" }, "Email", email), h("label", { class: "f" }, "Password", pw), e,
        h("div", { class: "actions" }, btn,
          h("button", { class: "btn ghost", type: "button", onclick: function () { signUp(email.value); } }, "Create account"),
          h("button", { class: "btn ghost small", type: "button", onclick: function () { forgot(email.value); } }, "Forgot password")))));
  }

  function signUp(prefill) {
    stepN = 0;
    var email = h("input", { id: "su-email", type: "email", autocomplete: "email", value: prefill || "" });
    var pw = h("input", { id: "su-pw", type: "password", autocomplete: "new-password", minlength: "10" });
    var e = err(), btn = h("button", { class: "btn", type: "submit" }, "Create account");
    screen("Create your account", "Use the email you gave Emerson. Choose a password of at least 10 characters.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true;
        if (pw.value.length < 10) return fail(e, "Use at least 10 characters.");
        btn.disabled = true;
        var r = await sb.auth.signUp({ email: email.value.trim().toLowerCase(), password: pw.value, options: { emailRedirectTo: location.origin + "/login/" } });
        btn.disabled = false;
        if (r.error) return fail(e, /rate limit|too many/i.test(r.error.message) ? "Too many emails were sent in the last hour. Try again later." : r.error.message);
        if (r.data.session) return route();
        if (r.data.user && r.data.user.identities && r.data.user.identities.length === 0) return fail(e, "That email already has an account. Go back and log in, or use Forgot password.");
        screen("Check your email", "We sent a confirmation link to " + email.value.trim() + ". Open it on this device, then you'll set up your authenticator app. It can take a minute; check spam too.", h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: function () { signIn(); } }, "Back to log in")));
      } }, h("label", { class: "f" }, "Email", email), h("label", { class: "f" }, "Password", pw), e,
        h("div", { class: "actions" }, btn, h("button", { class: "btn ghost", type: "button", onclick: function () { signIn(); } }, "I have an account"))));
  }

  function forgot(prefill) {
    var email = h("input", { id: "fp-email", type: "email", autocomplete: "email", value: prefill || "" });
    var e = err();
    screen("Reset your password", "We'll email you a link to choose a new password.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault();
        var r = await sb.auth.resetPasswordForEmail(email.value.trim().toLowerCase(), { redirectTo: location.origin + "/login/" });
        if (r.error) return fail(e, r.error.message);
        signIn("If that email has an account, a reset link is on its way.");
      } }, h("label", { class: "f" }, "Email", email), e, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Send link"), h("button", { class: "btn ghost", type: "button", onclick: function () { signIn(); } }, "Back"))));
  }

  function newPassword() {
    var pw = h("input", { id: "np-pw", type: "password", autocomplete: "new-password" }), e = err();
    screen("Choose a new password", "At least 10 characters.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); if (pw.value.length < 10) return fail(e, "Use at least 10 characters.");
        var r = await sb.auth.updateUser({ password: pw.value });
        if (r.error) return fail(e, /aal2|AAL2|assurance/i.test(r.error.message) ? "Enter your authenticator code first, then change the password." : r.error.message);
        route();
      } }, h("label", { class: "f" }, "New password", pw), e, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Save password"))));
  }

  async function enroll() {
    stepN = 1;
    var r = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Emerson Rocha Performance " + Date.now() });
    if (r.error) return screen("Can't set up the authenticator", "Supabase said: \"" + r.error.message + "\". In Supabase, check that Authentication → Multi-Factor → TOTP is enabled.", null);
    var f = r.data, code = codeInput("mfa-new"), e = err();
    var secret = h("code", { class: "mono", style: "word-break:break-all", text: f.totp.secret });
    screen("Set up your authenticator app", "Scan this QR code with Google Authenticator, Authy, 1Password or similar, then enter the 6-digit code it shows.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true;
        var v = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.value.trim() });
        if (v.error) return fail(e, "That code didn't match. Wait for a new one and try again.");
        route();
      } }, h("img", { src: f.totp.qr_code, alt: "QR code for your authenticator app", width: "200", height: "200", style: "background:#fff;padding:10px;border-radius:8px;justify-self:start" }),
        h("p", { class: "muted", style: "font-size:.875rem" }, "Can't scan? Enter this key in the app: ", secret),
        h("label", { class: "f" }, "Code from the app", code), e, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Verify"))));
    code.focus();
  }

  function verify(factorId) {
    stepN = 1;
    var code = codeInput("mfa-code"), e = err(), btn = h("button", { class: "btn", type: "submit" }, "Log in");
    screen("Enter your code", "Open your authenticator app and enter the 6-digit code for Emerson Rocha Performance.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true; btn.disabled = true;
        var v = await sb.auth.mfa.challengeAndVerify({ factorId: factorId, code: code.value.trim() });
        btn.disabled = false;
        if (v.error) return fail(e, "That code didn't match. Wait for a new one and try again.");
        route();
      } }, h("label", { class: "f" }, "Authenticator code", code), e,
        h("div", { class: "actions" }, btn, h("button", { class: "btn ghost", type: "button", onclick: async function () { await sb.auth.signOut(); signIn(); } }, "Use a different account")),
        h("p", { class: "muted", style: "font-size:.8125rem", text: "Lost your phone? Ask Emerson to reset your authenticator." })));
    code.focus();
  }

  (async function () {
    try { sb = await M.connect(); } catch (e) { return screen("Can't log in right now", e.message, null); }
    sb.auth.onAuthStateChange(function (event) { if (event === "PASSWORD_RECOVERY") newPassword(); });
    if (/type=recovery/.test(location.hash)) return; // the PASSWORD_RECOVERY event shows the new-password form
    // A confirmation or reset link that failed comes back with an error in the address.
    var q = new URLSearchParams(location.hash.slice(1) + "&" + location.search.slice(1));
    if (q.get("error_description") || q.get("error")) {
      history.replaceState(null, "", "/login/");
      var why = q.get("error_code") === "otp_expired" || /expired|invalid/i.test(q.get("error_description") || "")
        ? "That email link has expired or was already used. Log in below; if your email isn't confirmed yet, tap Create account again to get a new link."
        : "Sign-in didn't work. Google or Supabase said: \"" + (q.get("error_description") || q.get("error")).replace(/\+/g, " ") + "\"" + (q.get("error_code") ? " (" + q.get("error_code") + ")" : "") + ". Send this message to Emerson's web team, or use email and password for now.";
      return signIn(why);
    }
    if (/access_token=|type=signup/.test(location.hash)) history.replaceState(null, "", "/login/");
    try { await route(); } catch (e) { screen("Can't log in right now", "Error: " + (e && e.message ? e.message : String(e)), null); }
  })();
})();
