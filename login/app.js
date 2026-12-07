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
      h("p", { class: "eyebrow", text: "Emerson Rocha Performance" }), h("h1", { text: title }), intro ? h("p", { class: "muted", style: "white-space:pre-line", text: intro }) : null, body);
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
    // Someone who came here from buying FormTrackCheck.ai never ends up in the coach portal, even on a device where
    // the coach is signed in: sign the coach out on this device and ask for the member's own login.
    if (coach && memberMode()) {
      try { await sb.auth.signOut({ scope: "local" }); } catch (e) {}
      return signIn("That's the coach's account. Log in, or tap Create account, with the email you paid with.", boughtEmail());
    }
    try { sessionStorage.removeItem("erp-member"); } catch (e) {}
    location.replace(M.base + (coach ? "/coach/" : "/client/"));
  }

  // Set when this tab came from the purchase (welcome page, welcome email or checkout): see route().
  function memberMode() { try { return sessionStorage.getItem("erp-member") === "1"; } catch (e) { return false; } }
  function boughtEmail() { try { return (localStorage.getItem("erp-buy-email") || "").trim().toLowerCase(); } catch (e) { return ""; } }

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

  function signIn(note, prefill) {
    stepN = 0;
    var email = h("input", { id: "li-email", type: "email", autocomplete: "email", placeholder: "you@example.com", value: prefill || "" });
    var pw = h("input", { id: "li-pw", type: "password", autocomplete: "current-password" });
    var e = err(), btn = h("button", { class: "btn", type: "submit" }, "Continue");
    var gbtn = h("button", { class: "btn ghost google-btn", type: "button", hidden: true, onclick: function () { google(gbtn); } }, h("span", { html: GOOGLE }), "Continue with Google");
    var orLine = h("p", { class: "or", text: "or", hidden: true });
    checkGoogle().then(function (on) { gbtn.hidden = !on; orLine.hidden = !on; });
    screen("Log in", note || "Enter your email and password.",
      h("div", { class: "list" }, gbtn, orLine,
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true; btn.disabled = true;
        var r = await sb.auth.signInWithPassword({ email: email.value.trim().toLowerCase(), password: pw.value });
        btn.disabled = false;
        if (r.error) return fail(e, /confirm/i.test(r.error.message) ? "Open the link we emailed you first, then log in." : "Wrong email or password.");
        route();
      } }, h("label", { class: "f" }, "Email", email),
        // the reset link sits on the Password label's line, out of the buttons' way
        h("div", { class: "f" }, h("div", { class: "f-row" }, h("label", { for: "li-pw", text: "Password" }),
          h("button", { class: "link", type: "button", onclick: function () { forgot(email.value); } }, "Forgot password?")), pw), e,
        h("div", { class: "actions stack" }, btn,
          h("button", { class: "btn ghost", type: "button", onclick: function () { signUp(email.value); } }, "Create account")))));
  }

  function signUp(prefill) {
    stepN = 0;
    var email = h("input", { id: "su-email", type: "email", autocomplete: "email", value: prefill || "" });
    var pw = h("input", { id: "su-pw", type: "password", autocomplete: "new-password", minlength: "10" });
    var e = err(), btn = h("button", { class: "btn", type: "submit" }, "Create account");
    // Straight after buying, this is the first thing they see: a short welcome, then the sign-up form.
    var welcome = memberMode() && prefill;
    screen(welcome ? "You're in. Create your login" : "Create your account",
      (welcome ? "Your FormTrackCheck.ai membership is active and a confirmation is on its way to your email. Create your login with the email you paid with." : memberMode() ? "Use the email you paid with." : "Use the email you gave Emerson.") + " Password: 10 characters or more.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true;
        if (pw.value.length < 10) return fail(e, "Use at least 10 characters.");
        btn.disabled = true;
        var r = await sb.auth.signUp({ email: email.value.trim().toLowerCase(), password: pw.value, options: { emailRedirectTo: location.origin + "/login/" } });
        btn.disabled = false;
        if (r.error) return fail(e, /rate limit|too many/i.test(r.error.message) ? "Too many emails were sent in the last hour. Try again later." : r.error.message);
        if (r.data.session) return route();
        if (r.data.user && r.data.user.identities && r.data.user.identities.length === 0) return fail(e, "You already have an account. Log in, or tap Forgot password.");
        screen("Check your email", "We sent a confirmation link to " + email.value.trim() + ". Open it on this device, then you'll set up your authenticator app. It can take a minute; check spam too.", h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: function () { signIn(); } }, "Back to log in")));
      } }, h("label", { class: "f" }, "Email", email), h("label", { class: "f" }, "Password", pw), e,
        h("div", { class: "actions" }, btn, h("button", { class: "btn ghost", type: "button", onclick: function () { signIn(null, memberMode() ? email.value.trim() : ""); } }, "I already have an account"))));
  }

  function forgot(prefill) {
    var email = h("input", { id: "fp-email", type: "email", autocomplete: "email", value: prefill || "" });
    var e = err(), btn = h("button", { class: "btn", type: "submit" }, "Send link");
    screen("Reset your password", "We'll email you a link to set a new password.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true;
        var addr = email.value.trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) return fail(e, "Enter your email.");
        btn.disabled = true;
        try {
          if (M.base) { // demo: no real emails
            var d = await sb.auth.resetPasswordForEmail(addr, { redirectTo: location.origin + "/login/" });
            if (d.error) throw new Error(d.error.message);
          } else {
            var r = await fetch("/api/reset-request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: addr }) });
            if (!r.ok) { var j = {}; try { j = await r.json(); } catch (x) {} throw new Error(j.error || "Error " + r.status); }
          }
        } catch (x) { btn.disabled = false; return fail(e, "We couldn't send the link. Check your connection and try again. (" + x.message + ")"); }
        screen("Check your email", "If " + addr + " has an account, a link to choose a new password is on its way. It can take a minute; check spam too. The link works once and expires in 1 hour.",
          h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: function () { signIn(); } }, "Back to log in")));
      } }, h("label", { class: "f" }, "Email", email), e, h("div", { class: "actions" }, btn, h("button", { class: "btn ghost", type: "button", onclick: function () { signIn(); } }, "Back"))));
  }

  // Opened from the reset email: check the one-time link, ask for the authenticator code
  // if the account has one (Supabase needs it to change a password), then the new password.
  var recovering = false;
  async function recover(tokenHash) {
    recovering = true; M.loading(root);
    history.replaceState(null, "", "/login/");
    var v = await sb.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });
    if (v.error) { recovering = false; return signIn("This link has expired. Tap Forgot password to get a new one."); }
    var aal = (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data || {};
    if (aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      var f = (await sb.auth.mfa.listFactors()).data || {};
      var totp = (f.totp || []).filter(function (x) { return x.status === "verified"; })[0];
      if (totp) return verify(totp.id, newPassword, "1. Enter the 6-digit code from your authenticator app.\n2. Choose a new password.");
    }
    newPassword();
  }

  function newPassword() {
    stepN = 2;
    var pw = h("input", { id: "np-pw", type: "password", autocomplete: "new-password", minlength: "10" });
    var pw2 = h("input", { id: "np-pw2", type: "password", autocomplete: "new-password", minlength: "10" });
    var e = err(), btn = h("button", { class: "btn", type: "submit" }, "Save password");
    screen("Choose a new password", "10 characters or more.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true;
        if (pw.value.length < 10) return fail(e, "Use at least 10 characters.");
        if (pw.value !== pw2.value) return fail(e, "The two passwords don't match.");
        btn.disabled = true;
        var r = await sb.auth.updateUser({ password: pw.value });
        btn.disabled = false;
        if (r.error) {
          var m = r.error.message || "";
          if (/aal2|assurance/i.test(m)) return fail(e, "Open the reset link again and enter your authenticator code first.");
          if (/same|different from the old/i.test(m)) return fail(e, "Choose a password you haven't used here before.");
          if (/session|jwt|expired/i.test(m)) return signIn("This link has expired. Tap Forgot password to get a new one.");
          return fail(e, m);
        }
        recovering = false;
        M.toast && M.toast("Password changed");
        route();
      } }, h("label", { class: "f" }, "New password", pw), h("label", { class: "f" }, "Type it again", pw2), e, h("div", { class: "actions" }, btn)));
  }

  async function enroll() {
    stepN = 1;
    // clear out set-ups that were started but never finished, so they don't pile up
    try { var old = (await sb.auth.mfa.listFactors()).data || {}; for (var i = 0; i < (old.all || []).length; i++) { var o = old.all[i]; if (o.status !== "verified") await sb.auth.mfa.unenroll({ factorId: o.id }); } } catch (x) {}
    var r = await sb.auth.mfa.enroll({ factorType: "totp", issuer: APP_NAME, friendlyName: APP_NAME + " " + Date.now() });
    if (r.error) return screen("Can't set up the authenticator", "Supabase said: \"" + r.error.message + "\". In Supabase, check that Authentication → Multi-Factor → TOTP is enabled.", null);
    var f = r.data, code = codeInput("mfa-new"), e = err();
    var secret = h("code", { class: "mono", style: "word-break:break-all", text: f.totp.secret });
    screen("Set up your authenticator app", "1. Scan this code with an authenticator app (like Google Authenticator).\n2. Enter the 6-digit code it shows.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true;
        var v = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.value.trim() });
        if (v.error) return fail(e, "Wrong code. Wait for a new one and try again.");
        route();
      } }, h("img", { src: qrFor(f.totp), alt: "QR code for your authenticator app", width: "200", height: "200", style: "background:#fff;padding:10px;border-radius:8px;justify-self:start" }),
        h("p", { class: "muted", style: "font-size:.875rem" }, "Can't scan? Enter this key in the app: ", secret),
        h("label", { class: "f" }, "Code from the app", code), e, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, "Verify"))));
    code.focus();
  }

  // The authenticator app shows the account as "Emerson Rocha Performance" (Supabase's own QR code adds the email).
  // Same secret and settings, only the name changes. Without the QR library, fall back to Supabase's code.
  var APP_NAME = "Emerson Rocha Performance";
  function qrFor(totp) {
    try {
      var uri = String(totp.uri || ""), qs = uri.split("?")[1];
      if (!qs || !window.qrcode) return totp.qr_code;
      var p = new URLSearchParams(qs); p.set("issuer", APP_NAME);
      var named = "otpauth://totp/" + encodeURIComponent(APP_NAME) + "?" + p.toString().replace(/\+/g, "%20");
      var q = window.qrcode(0, "M"); q.addData(named); q.make();
      return q.createDataURL(6, 2);
    } catch (x) { return totp.qr_code; }
  }

  // "Deleted your authenticator app?": we email a link (api/mfa-reset.js); opening it lets them scan a new QR code.
  async function lostApp(btn) {
    btn.disabled = true;
    try {
      if (M.base) throw new Error("In the demo nothing is emailed. On the real site you'd get a link to set up your authenticator again.");
      var s = (await sb.auth.getSession()).data.session;
      var r = await fetch("/api/mfa-reset", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (s && s.access_token) }, body: JSON.stringify({ action: "send" }) });
      var j = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(j.error || "Error " + r.status);
      var who = s && s.user && s.user.email;
      screen("Check your email", "We sent a link to " + (who || "your email") + ". Open it within 30 minutes, then log in and scan the new QR code with your authenticator app. Check spam too.",
        h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: async function () { await sb.auth.signOut({ scope: "local" }); signIn(); } }, "Back to log in")));
    } catch (x) { btn.disabled = false; M.toast ? M.toast(x.message) : alert(x.message); }
  }

  function verify(factorId, then, intro) {
    stepN = 1;
    var code = codeInput("mfa-code"), e = err(), btn = h("button", { class: "btn", type: "submit" }, then ? "Continue" : "Log in");
    screen("Enter your code", intro || "Enter the 6-digit code from your authenticator app.",
      h("form", { class: "list", onsubmit: async function (ev) {
        ev.preventDefault(); e.hidden = true; btn.disabled = true;
        var v = await sb.auth.mfa.challengeAndVerify({ factorId: factorId, code: code.value.trim() });
        btn.disabled = false;
        if (v.error) return fail(e, "Wrong code. Wait for a new one and try again.");
        then ? then() : route();
      } }, h("label", { class: "f" }, "Authenticator code", code), e,
        h("div", { class: "actions" }, btn, h("button", { class: "btn ghost", type: "button", onclick: async function () { await sb.auth.signOut(); signIn(); } }, "Use a different account")),
        then ? h("p", { class: "muted", style: "font-size:.8125rem", text: "Lost your phone? Contact support to reset your authenticator." })
          : h("p", { class: "muted", style: "font-size:.8125rem" }, "Deleted the app or lost your phone? ",
            h("button", { class: "linkish", type: "button", onclick: function (ev) { lostApp(ev.currentTarget); } }, "Set up your authenticator again"))));
    code.focus();
  }

  (async function () {
    try { sb = await M.connect(); } catch (e) { return screen("Can't log in right now", e.message, null); }
    sb.auth.onAuthStateChange(function (event) { if (event === "PASSWORD_RECOVERY" && !recovering) newPassword(); });
    var link = new URLSearchParams(location.search);
    if (link.get("token_hash") && link.get("type") === "recovery") return recover(link.get("token_hash"));
    // From the "Set up your authenticator again" email: remove the old one, then log in and scan a new QR code.
    if (link.get("mfa_reset")) {
      history.replaceState(null, "", "/login/"); M.loading(root);
      var rr = await fetch("/api/mfa-reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "confirm", token: link.get("mfa_reset") }) }).catch(function () { return null; });
      var rj = rr ? await rr.json().catch(function () { return {}; }) : {};
      if (!rr || !rr.ok) return signIn(rj.error || "That didn't work. Check your connection and open the link again.");
      try { await sb.auth.signOut({ scope: "local" }); } catch (x) {}
      return signIn("Your old authenticator is removed. Log in, then scan the new QR code with your authenticator app.");
    }
    if (/type=recovery/.test(location.hash)) return; // the PASSWORD_RECOVERY event shows the new-password form
    // A confirmation or reset link that failed comes back with an error in the address.
    var q = new URLSearchParams(location.hash.slice(1) + "&" + location.search.slice(1));
    if (q.get("error_description") || q.get("error")) {
      history.replaceState(null, "", "/login/");
      var why = q.get("error_code") === "otp_expired" || /expired|invalid/i.test(q.get("error_description") || "")
        ? "This link has expired. Log in below, or tap Create account to get a new link."
        : "Sign-in didn't work. Google or Supabase said: \"" + (q.get("error_description") || q.get("error")).replace(/\+/g, " ") + "\"" + (q.get("error_code") ? " (" + q.get("error_code") + ")" : "") + ". Send this message to Emerson's web team, or use email and password for now.";
      return signIn(why);
    }
    if (/access_token=|type=signup/.test(location.hash)) history.replaceState(null, "", "/login/");
    // From the welcome page after buying: go straight to "Create your account" for the email that paid. If this
    // browser is signed in to a different account (an existing member, or the coach), sign that one out here first,
    // so the new member isn't dropped into someone else's account. Same email: carry on into the account.
    if (q.get("signup") || q.get("member")) { try { sessionStorage.setItem("erp-member", "1"); } catch (e) {} }
    if (q.get("member")) history.replaceState(null, "", "/login/");
    if (q.get("signup")) {
      history.replaceState(null, "", "/login/");
      var bought = (q.get("email") || boughtEmail()).trim().toLowerCase();
      var cur = (await sb.auth.getSession()).data.session;
      var curEmail = cur && cur.user && String(cur.user.email || "").toLowerCase();
      if (!cur || (bought && curEmail !== bought) || !bought) {
        if (cur) { try { await sb.auth.signOut({ scope: "local" }); } catch (e) {} }
        return signUp(bought);
      }
    }
    try { await route(); } catch (e) { screen("Can't log in right now", "Error: " + (e && e.message ? e.message : String(e)), null); }
  })();
})();
