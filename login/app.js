// Log in: email + password, then a 6-digit code from an authenticator app (TOTP).
// First visit: create a password, confirm the email once, then scan a QR code.
// The coach lands on /coach/, clients on /client/.
(function () {
  "use strict";
  var M = window.MSP, h = M.h, clear = M.clear;
  var root = document.getElementById("app"), sb;

  function screen(title, intro, body) {
    clear(root).appendChild(h("div", { class: "wrap signin" }, h("div", { class: "card" },
      h("p", { class: "eyebrow", text: "Mr. Shoulders Performance" }), h("h1", { text: title }), intro ? h("p", { class: "muted", text: intro }) : null, body)));
  }
  function err() { return h("p", { class: "error", hidden: true, role: "alert" }); }
  function fail(e, msg) { e.textContent = msg; e.hidden = false; }
  function codeInput(id) { return h("input", { id: id, inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", pattern: "[0-9]*", placeholder: "6-digit code" }); }

  async function route() {
    M.loading(root);
    var s = (await sb.auth.getSession()).data.session;
    if (!s) return signIn();
    var aal = (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data || {};
    if (aal.currentLevel !== "aal2") {
      var f = (await sb.auth.mfa.listFactors()).data || {};
      var totp = (f.totp || []).filter(function (x) { return x.status === "verified"; })[0];
      return totp ? verify(totp.id) : enroll();
    }
    var coach = (await sb.rpc("is_coach")).data;
    location.replace(coach ? "/coach/" : "/client/");
  }

  function signIn(note) {
    var email = h("input", { id: "li-email", type: "email", autocomplete: "email", placeholder: "you@example.com" });
    var pw = h("input", { id: "li-pw", type: "password", autocomplete: "current-password" });
    var e = err(), btn = h("button", { class: "btn", type: "submit" }, "Continue");
    screen("Log in", note || "Enter your email and password. Next you'll enter the code from your authenticator app.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true; btn.disabled = true;
        var r = await sb.auth.signInWithPassword({ email: email.value.trim().toLowerCase(), password: pw.value });
        btn.disabled = false;
        if (r.error) return fail(e, /confirm/i.test(r.error.message) ? "Confirm your email first: open the link we sent you, then log in." : "That email and password don't match.");
        route();
      } }, h("label", { class: "f" }, "Email", email), h("label", { class: "f" }, "Password", pw), e,
        h("div", { class: "actions" }, btn,
          h("button", { class: "btn ghost", type: "button", onclick: function () { signUp(email.value); } }, "Create account"),
          h("button", { class: "btn ghost small", type: "button", onclick: function () { forgot(email.value); } }, "Forgot password"))));
    email.focus();
  }

  function signUp(prefill) {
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
    var r = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Mr. Shoulders " + Date.now() });
    if (r.error) return screen("Can't set up the authenticator", r.error.message, null);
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
    var code = codeInput("mfa-code"), e = err(), btn = h("button", { class: "btn", type: "submit" }, "Log in");
    screen("Enter your code", "Open your authenticator app and enter the 6-digit code for Mr. Shoulders.",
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
        : "That email link didn't work (" + (q.get("error_description") || q.get("error")) + "). Try logging in, or tap Create account again for a new link.";
      return signIn(why);
    }
    if (/access_token=|type=signup/.test(location.hash)) history.replaceState(null, "", "/login/");
    try { await route(); } catch (e) { screen("Can't log in right now", e.message, null); }
  })();
})();
