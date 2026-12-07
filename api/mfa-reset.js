// "Deleted your authenticator?": set it up again with a new QR code.
// Needs two things, so a stolen password alone isn't enough: the person's password (they're signed in, one step
// short of the 6-digit code) and their email inbox (we email a link that works for 30 minutes).
//   POST {action: "send"}           with the signed-in token -> emails the link
//   POST {action: "confirm", token} from the link            -> removes that authenticator; next login shows a new QR code
const crypto = require("crypto");
const R = require("./_rig");

const TTL = 30 * 60 * 1000;
function key() { return crypto.createHash("sha256").update("mfa-reset:" + (process.env.SUPABASE_SERVICE_ROLE_KEY || "")).digest(); }
const b64 = (s) => Buffer.from(s).toString("base64url");
function sign(body) { return crypto.createHmac("sha256", key()).update(body).digest("base64url"); }
function makeToken(uid, fids) { const body = b64(JSON.stringify({ u: uid, f: fids, e: Date.now() + TTL })); return body + "." + sign(body); }
function readToken(t) {
  const [body, sig] = String(t || "").split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body)), got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try { const d = JSON.parse(Buffer.from(body, "base64url").toString()); return d && d.e > Date.now() ? d : null; } catch (e) { return null; }
}

async function auth(path, opts) {
  const base = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const r = await fetch(base + "/auth/v1/" + path, opts);
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error("auth " + r.status + ": " + text.slice(0, 160)), { status: r.status });
  return text ? JSON.parse(text) : null;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.SUPABASE_URL) return R.json(res, 503, { error: "Not available right now." });
  const b = R.readBody(req);
  try {
    if (b.action === "send") {
      const token = R.bearer(req);
      if (!token) return R.json(res, 401, { error: "Log in first." });
      // who is signed in (password checked), and which authenticators they have
      const user = await auth("user", { headers: { apikey: process.env.SUPABASE_ANON_KEY || "", Authorization: "Bearer " + token } }).catch(() => null);
      if (!user || !user.id || !R.validEmail(String(user.email || ""))) return R.json(res, 401, { error: "Log in again first." });
      // The sign-in must have used the password (or Google), not an emailed link: a password-reset link only proves
      // the inbox, and the inbox is the second thing this checks. (The token was just accepted by Supabase above.)
      let amr = [];
      try { amr = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).amr || []; } catch (e) {}
      if (!amr.some((a) => a && (a.method === "password" || a.method === "oauth"))) return R.json(res, 403, { error: "Log in with your email and password first." });
      const fids = (user.factors || []).filter((f) => f.factor_type === "totp").map((f) => f.id).slice(0, 10);
      if (!fids.length) return R.json(res, 200, { ok: true, none: true });
      const link = R.SITE + "/login/?mfa_reset=" + makeToken(user.id, fids);
      const lines = [
        "Someone (hopefully you) asked to set up the authenticator app again for your Emerson Rocha Performance login.",
        "Tap the button below within 30 minutes. Your old authenticator code stops working, and the next time you log in you'll scan a new QR code.",
        ["Didn't ask for this? Ignore this email: nothing changes. Someone would also need your password, so consider changing it.", "color:#A6A6A6;font-size:14px"],
      ];
      const ok = await R.email(user.email, "Set up your authenticator again", R.emailShell(lines, ["Set up my authenticator again", link]),
        lines.map((l) => (Array.isArray(l) ? l[0] : l)).join("\n\n") + "\n\n" + link);
      if (!ok) throw new Error("email not sent");
      return R.json(res, 200, { ok: true });
    }
    if (b.action === "confirm") {
      const d = readToken(b.token);
      if (!d || typeof d.u !== "string" || !Array.isArray(d.f)) return R.json(res, 400, { error: "This link has expired. Log in and ask for a new one." });
      const admin = { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + process.env.SUPABASE_SERVICE_ROLE_KEY };
      for (const fid of d.f) {
        // only the authenticators that existed when the link was sent, so an old link can't remove a new one
        await auth("admin/users/" + encodeURIComponent(d.u) + "/factors/" + encodeURIComponent(fid), { method: "DELETE", headers: admin })
          .catch((e) => { if (e.status !== 404) throw e; });
      }
      return R.json(res, 200, { ok: true });
    }
    R.json(res, 400, { error: "Bad request." });
  } catch (e) {
    console.error("mfa-reset", e.message);
    R.json(res, 500, { error: "That didn't work. Try again in a minute." });
  }
};
