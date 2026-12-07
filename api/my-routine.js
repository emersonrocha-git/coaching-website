// "Build your own" routines for members. POST with the member's token:
//   {action: "save", id?, name, body}  -> {routine}   (new routine, or one of their own to change)
//   {action: "delete", id}             -> {ok}
// Members can only read routines in the database (coach-made and FormTrackCheck.ai programs), so their own
// routines are saved here with the server key, marked src "self", and only those can be changed or deleted.
const R = require("./_rig");
const TAG = "#routine v1\n"; // same format as app/routines.js
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESTS = [60, 90, 120, 150, 180, 240];
const MAX_OWN = 20;
const str = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);

function isSelf(body) {
  const b = String(body || "");
  if (b.indexOf(TAG) !== 0) return false;
  try { return JSON.parse(b.slice(TAG.length)).src === "self"; } catch (e) { return false; }
}
// rebuild the body from what's allowed, so nothing else can be smuggled in
function cleanBody(body) {
  const b = String(body || "");
  if (b.indexOf(TAG) !== 0 || b.length > 20000) return null;
  let o; try { o = JSON.parse(b.slice(TAG.length)); } catch (e) { return null; }
  if (!o || !Array.isArray(o.items)) return null;
  const items = o.items.slice(0, 15).map((x) => ({
    name: str(x && x.name, 80), sets: Math.max(1, Math.min(12, Math.round(Number(x && x.sets) || 3))), reps: str(x && x.reps, 20),
    load: str(x && x.load, 20), rest: RESTS.includes(Number(x && x.rest)) ? Number(x.rest) : 90, note: str(x && x.note, 120),
  })).filter((x) => x.name);
  if (!items.length) return null;
  return TAG + JSON.stringify({ items, notes: str(o.notes, 1000), src: "self" });
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const token = R.bearer(req);
  if (!token) return R.json(res, 401, { error: "Sign in again." });
  const b = R.readBody(req);
  try {
    const cid = await R.asUser(token, "POST", "rpc/my_client_id", {});
    if (typeof cid !== "string" || !UUID.test(cid)) return R.json(res, 403, { error: "Sign in to your membership to save routines." });
    const id = b.id ? String(b.id) : "";
    if (id && !UUID.test(id)) return R.json(res, 400, { error: "Unknown routine." });
    let row = null;
    if (id) {
      row = ((await R.db("GET", "routines?select=id,body&id=eq." + id + "&client_id=eq." + cid)) || [])[0];
      if (!row || !isSelf(row.body)) return R.json(res, 403, { error: "You can only change routines you built." });
    }
    if (b.action === "delete") {
      if (!row) return R.json(res, 400, { error: "Unknown routine." });
      await R.db("DELETE", "routines?id=eq." + id + "&client_id=eq." + cid);
      return R.json(res, 200, { ok: true });
    }
    if (b.action !== "save") return R.json(res, 400, { error: "Unknown action." });
    const name = str(b.name, 60), body = cleanBody(b.body);
    if (!name) return R.json(res, 400, { error: "Give the routine a name." });
    if (!body) return R.json(res, 400, { error: "Add at least one exercise." });
    if (row) {
      const out = await R.db("PATCH", "routines?id=eq." + id + "&client_id=eq." + cid, { name, body, updated_at: new Date().toISOString() });
      return R.json(res, 200, { routine: out && out[0] });
    }
    const all = (await R.db("GET", "routines?select=body,position&client_id=eq." + cid)) || [];
    if (all.filter((r) => isSelf(r.body)).length >= MAX_OWN) return R.json(res, 429, { error: "You have " + MAX_OWN + " routines. Delete one to add another." });
    const pos = all.reduce((m, r) => Math.max(m, Number(r.position) || 0), 0) + 1;
    const out = await R.db("POST", "routines", { client_id: cid, name, body, position: pos });
    R.json(res, 200, { routine: out && out[0] });
  } catch (e) {
    console.error("my-routine", e.message);
    R.json(res, e.code === 503 ? 503 : 500, { error: "Couldn't save. Try again in a minute." });
  }
};
module.exports.cleanBody = cleanBody;
module.exports.isSelf = isSelf;
