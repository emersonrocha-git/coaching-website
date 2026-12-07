// The free FormTrackCheck.ai analysis at /rig/try: one per email, unlocked by entering an email first.
// The analysis runs on the visitor's own device (MediaPipe in the browser) and the video is
// never uploaded, so "one per email" is a soft limit: it stops casual repeats, nothing more.
//
//   POST {email}                      -> {token}, or {used:true} if this email already had its try,
//                                        or 409 {error, login:true} if the email is already a member
//   POST {token}                      -> {ok:true, email} while unused, {used:true} once used, 400 if invalid
//   POST {token, done:true, exercise} -> {ok:true}; 409 {used:true} if already used; 400 if invalid
// The page sends "done" only after an analysis succeeds, so a failed upload doesn't use up the free try.
// Emails are kept in public.rig_demos (supabase/rig-demo.sql), lower-cased and trimmed.
const crypto = require("crypto");
const R = require("./_rig");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const b64u = (v) => Buffer.from(v).toString("base64url");

// Signing key: RIG_DEMO_SECRET if set, else derived from the Supabase service key. Never from nothing.
function key() {
  const own = process.env.RIG_DEMO_SECRET;
  if (own && own.trim()) return own;
  const svc = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!svc || !svc.trim()) throw Object.assign(new Error("The database isn't connected."), { code: 503 });
  return crypto.createHash("sha256").update("rig-demo|" + svc).digest();
}
function sig(id, email) { return b64u(crypto.createHmac("sha256", key()).update("rig-demo:" + id + ":" + email).digest()); }
function sign(id, email) { return b64u(id) + "." + sig(id, email); }

// The rig_demos row a token belongs to, or null if the token is forged, tampered with or unknown.
async function rowFor(token) {
  if (typeof token !== "string" || token.length > 200) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const id = Buffer.from(parts[0], "base64url").toString("utf8");
  if (!UUID.test(id) || b64u(id) !== parts[0]) return null;
  key(); // no key: answer "not connected" rather than "invalid"
  const row = (await R.db("GET", "rig_demos?select=id,email,used_at&id=eq." + id))[0];
  if (!row || row.id !== id) return null;
  const want = Buffer.from(sig(id, row.email)), got = Buffer.from(parts[1]);
  return got.length === want.length && crypto.timingSafeEqual(got, want) ? row : null;
}

async function isMember(email) {
  const rows = await R.db("GET", "clients?select=plan,active,sub_status&email=eq." + encodeURIComponent(email));
  return (rows || []).some((c) => (c.plan === "coaching" && c.active) || (c.plan === "rig" && R.LIVE.includes(c.sub_status)));
}

// Best-effort limit per running instance on the email step: 10 per visitor per 10 minutes.
const recent = new Map();
function limited(k, max, ms) {
  const now = Date.now(), list = (recent.get(k) || []).filter((t) => now - t < ms);
  if (list.length >= max) { recent.set(k, list); return true; }
  list.push(now); recent.set(k, list);
  if (recent.size > 5000) recent.clear();
  return false;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const b = R.readBody(req);
  try {
    if (b.token !== undefined && b.token !== null && b.token !== "") {
      const row = await rowFor(b.token);
      if (!row) return R.json(res, 400, { error: "This free analysis link isn't valid. Enter your email to start again." });
      if (!b.done) return R.json(res, 200, row.used_at ? { used: true } : { ok: true, email: row.email });
      if (row.used_at) return R.json(res, 409, { used: true });
      const ex = typeof b.exercise === "string" ? b.exercise.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120) : "";
      // Only an unused row changes, so two tabs finishing at once still count as one try.
      const done = await R.db("PATCH", "rig_demos?id=eq." + row.id + "&used_at=is.null", { used_at: new Date().toISOString(), exercise: ex || null });
      return done && done.length ? R.json(res, 200, { ok: true }) : R.json(res, 409, { used: true });
    }

    const email = String(b.email || "").trim().toLowerCase();
    if (!R.validEmail(email)) return R.json(res, 400, { error: "Enter a valid email." });
    const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "?";
    if (limited("ip:" + ip, 10, 10 * 60e3)) return R.json(res, 429, { error: "Too many tries from here. Wait a few minutes and try again." });
    key();
    if (await isMember(email)) return R.json(res, 409, { error: "You're already a member. Log in to use FormTrackCheck.ai.", login: true });
    const find = async () => (await R.db("GET", "rig_demos?select=id,email,used_at&email=eq." + encodeURIComponent(email)))[0];
    let row = await find();
    if (!row) {
      const made = await R.db("POST", "rig_demos?on_conflict=email", { email }, { Prefer: "return=representation,resolution=ignore-duplicates" });
      row = (made && made[0]) || (await find()); // someone else added it a moment ago
    }
    if (!row) throw new Error("rig_demos row missing after insert");
    R.json(res, 200, row.used_at ? { used: true } : { token: sign(row.id, row.email) });
  } catch (e) {
    console.error("rig-demo", e.message);
    // 503: no database settings. 404: supabase/rig-demo.sql hasn't been run yet.
    if (e.code === 503 || e.status === 404) return R.json(res, 503, { error: "The free analysis isn't available yet. Check back soon." });
    R.json(res, 502, { error: "Something went wrong on our side. Try again in a minute." });
  }
};
module.exports.sign = sign;
module.exports.rowFor = rowFor;
