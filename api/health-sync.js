// Apple Health sync through an iPhone Shortcut. A website can't read Apple Health; a Shortcut on the member's
// iPhone can, and it posts each day's totals here.
//   POST {action: "key"}   with the signed-in member's token -> { key }: their private sync key, for the Shortcut
//   POST {date, steps, sleep_hours, resting_hr, active_kcal}  with "Authorization: Bearer <sync key>"
//                          -> saves that day in health_days (source "apple"), merging with what's there
// The key only lets someone add health numbers to that one member's profile: it can't read anything.
// It's derived from the member's id and the server's secret, so nothing new is stored in the database.
const crypto = require("crypto");
const R = require("./_rig");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function mac(cid) {
  return crypto.createHmac("sha256", "health-sync:" + (process.env.SUPABASE_SERVICE_ROLE_KEY || "")).update(cid).digest("base64url").slice(0, 32);
}
const makeKey = (cid) => cid + "." + mac(cid);
function readKey(k) {
  const [cid, sig] = String(k || "").trim().split(".");
  if (!UUID.test(cid || "") || !sig) return null;
  const want = Buffer.from(mac(cid)), got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got) ? cid : null;
}
const paid = (c) => c && c.active !== false && (c.plan === "coaching" || ["trialing", "active", "past_due"].includes(c.sub_status));

// Shortcuts sends numbers as text, sometimes with thousands separators, units or a decimal comma.
function num(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  let s = String(v).replace(/[^\d.,]/g, "");
  if (!s) return null;
  if (s.includes(",") && !s.includes(".") && !/,\d{3}$/.test(s)) s = s.replace(",", "."); // 7,5 -> 7.5
  else s = s.replace(/,/g, "");                                                            // 8,432 -> 8432
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}
function dayOf(v) {
  const s = String(v || "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return m[1] + "-" + m[2] + "-" + m[3];
  const d = s ? new Date(s) : null;
  return d && !isNaN(d) ? d.toISOString().slice(0, 10) : null;
}
const inRange = (n, lo, hi) => n !== null && n >= lo && n <= hi;

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.SUPABASE_URL) return R.json(res, 503, { error: "Not available right now." });
  const b = R.readBody(req), token = R.bearer(req);
  try {
    if (b.action === "key") {
      if (!token) return R.json(res, 401, { error: "Log in first." });
      // row-level security only returns the member's own row, and only after their authenticator code
      const rows = await R.asUser(token, "GET", "clients?select=id,plan,sub_status,active&limit=1");
      const c = Array.isArray(rows) ? rows[0] : null;
      if (!c || !UUID.test(c.id)) return R.json(res, 401, { error: "Log in again first." });
      if (!paid(c)) return R.json(res, 403, { error: "Apple Health sync is part of your membership." });
      return R.json(res, 200, { key: makeKey(c.id) });
    }

    const cid = readKey(token || b.key);
    if (!cid) return R.json(res, 401, { error: "That sync key isn't right. Copy it again from Health in your profile." });
    const c = (await R.db("GET", "clients?select=id,plan,sub_status,active&id=eq." + cid + "&limit=1"))[0];
    if (!paid(c)) return R.json(res, 403, { error: "Your membership isn't active, so nothing was saved." });

    const day = dayOf(b.date || b.day) || new Date().toISOString().slice(0, 10);
    const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
    const t = Date.parse(day + "T00:00:00Z");
    if (!(t <= today + 864e5 && t >= today - 60 * 864e5)) return R.json(res, 400, { error: "That date is outside the last 60 days." });

    let sleep = num(b.sleep_hours ?? b.sleep);
    if (sleep !== null && sleep > 24) sleep = sleep <= 1440 ? sleep / 60 : sleep / 3600; // minutes or seconds -> hours
    const row = { client_id: cid, day, source: "apple" };
    const steps = num(b.steps), hr = num(b.resting_hr ?? b.heart_rate), kcal = num(b.active_kcal ?? b.active_energy);
    if (inRange(steps, 0, 200000)) row.steps = Math.round(steps);
    if (inRange(sleep, 0, 24) && sleep > 0) row.sleep_hours = Math.round(sleep * 100) / 100;
    if (inRange(hr, 20, 250)) row.resting_hr = Math.round(hr);
    if (inRange(kcal, 0, 20000)) row.active_kcal = Math.round(kcal);
    const saved = ["steps", "sleep_hours", "resting_hr", "active_kcal"].filter((k) => k in row);
    if (!saved.length) return R.json(res, 400, { error: "No health numbers came through. Check the Shortcut has Health access." });

    // only the numbers sent are changed; anything already saved for that day stays
    await R.db("POST", "health_days?on_conflict=client_id,day", row, { Prefer: "resolution=merge-duplicates,return=minimal" });
    R.json(res, 200, { ok: true, day, saved });
  } catch (e) {
    console.error("health-sync", e.message);
    R.json(res, e.status === 404 ? 503 : 500, { error: e.status === 404 ? "Health isn't set up on the server yet." : "That didn't save. Try again in a minute." });
  }
};
