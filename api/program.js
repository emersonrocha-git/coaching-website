// FormTrackCheck.ai program builder. POST {answers: {goal, days, minutes, equipment, notes}} with the member's token.
// Claude writes a program from the answers plus the member's profile (experience, age, injuries), built on the
// 7 major movements. It's checked (api/_program.js), then saved as the member's routines, one per training day,
// replacing the last program it built. Coaching clients' programs show up in Emerson's Routines tab to adjust.
// The coach can build one for a client too (POST {answers, clientId} with the coach's token): it's saved as his
// routines for that client, so it's his to adjust and a member's own rebuild never replaces it.
// Uses ANTHROPIC_API_KEY when set in Vercel, otherwise Vercel AI Gateway (OIDC, no key). Up to 3 programs per member per 24 hours; with
// supabase/program.sql run, failed attempts count too (6 in 24 hours) and parallel requests can't slip past.
const R = require("./_rig");
const P = require("./_program");

const MODEL = "claude-opus-5-5", GATEWAY_MODEL = "anthropic/claude-opus-5.5";
const MAX_TRIES = 6; // build attempts in 24 hours, failed ones included (supabase/program.sql)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// one build at a time per member on this instance (take_program_build is the real lock)
const busy = new Map();
const LIMIT = {
  built: "You've built " + P.PER_DAY + " programs in the last 24 hours. Try again tomorrow.",
  tries: "Too many tries in the last 24 hours. Try again tomorrow.",
};

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const token = R.bearer(req);
  if (!token) return R.json(res, 401, { error: "Sign in again to build a program." });
  const b = R.readBody(req);
  let answers;
  try { answers = P.cleanAnswers(b.answers); } catch (e) { return R.json(res, 400, { error: e.public }); }
  let id = null, mine = false, build = null, coach = false;
  try {
    // Asked as the member: my_client_id() is their client id only while the membership is live (active, and for
    // $19.99 members a trialing, active or past-due subscription) and they've passed the authenticator step.
    coach = (await R.asUser(token, "POST", "rpc/is_coach", {})) === true;
    if (coach) {
      const want = String(b.clientId || "");
      if (!UUID.test(want)) return R.json(res, 400, { error: "Open a client first." });
      if (!(await R.db("GET", "clients?select=id&id=eq." + want + "&limit=1"))[0]) return R.json(res, 404, { error: "That client wasn't found." });
      id = want;
    } else {
      const cid = await R.asUser(token, "POST", "rpc/my_client_id", {});
      if (typeof cid !== "string" || !UUID.test(cid)) return R.json(res, 403, { error: "Sign in to your membership to build a program." });
      id = cid;
    }
    // the coach was checked above, so his reads go with the server key
    const read = (path) => (coach ? R.db("GET", path) : R.asUser(token, "GET", path));
    if (busy.has(id) && Date.now() - busy.get(id) < 300000) return R.json(res, 429, { error: coach ? "A program for this client is already being built." : "Your program is already being built." });
    busy.set(id, Date.now()); mine = true;
    // An Anthropic key in Vercel (ANTHROPIC_API_KEY) goes straight to Claude. Without one, the call goes through
    // Vercel's AI Gateway, signed in with this deployment's own OIDC token (no key to keep), billed to the Vercel team.
    const key = process.env.ANTHROPIC_API_KEY || "";
    const oidc = key ? "" : String(req.headers["x-vercel-oidc-token"] || process.env.VERCEL_OIDC_TOKEN || "");
    if (!key && !oidc) return R.json(res, 503, { error: "The program builder isn't switched on yet." });
    const profile = ((await read("client_profiles?select=birth_date,sex,experience,injuries&client_id=eq." + id).catch(() => [])) || [])[0] || {};
    const routines = await read("routines?select=id,body,position&client_id=eq." + id);
    if (!Array.isArray(routines)) throw P.fail(502, "Couldn't build the program. Try again in a minute.");
    const now = Date.now(), at = new Date(now).toISOString();
    const hist = P.recent(routines.filter((r) => P.meta(r.body)), now);
    if (!coach && hist.length >= P.PER_DAY) return R.json(res, 429, { error: LIMIT.built });
    // count this attempt before Claude is asked (until supabase/program.sql is run, only saved programs count)
    try { build = await R.db("POST", "rpc/take_program_build", { p_client: id, p_max_ok: P.PER_DAY, p_max_tries: MAX_TRIES }); }
    catch (e) { if (e.status !== 404) throw e; build = null; console.warn("program: run supabase/program.sql so failed builds count toward the daily limit"); }
    if (build && !build.id) return R.json(res, 429, { error: LIMIT[build.reason] || LIMIT.tries });
    let program;
    try { program = await P.generate(answers, profile, { key, oidc, model: key ? MODEL : GATEWAY_MODEL, today: at.slice(0, 10) }); }
    catch (e) {
      // Claude was busy and wrote nothing, so the attempt isn't billed: give it back
      if (e.code === 503 && build && build.id) await R.db("DELETE", "program_builds?id=eq." + build.id, null, { Prefer: "return=minimal" }).catch(() => {});
      throw e;
    }
    // after the routines Emerson wrote; the new program goes in before the old one is removed
    const start = routines.filter((r) => coach || !P.meta(r.body)).reduce((m, r) => Math.max(m, Number(r.position) || 0), -1) + 1;
    let rows = P.toRoutines(program, answers, { clientId: id, at, start, hist: hist.concat([at]) });
    // the coach's build is his: plain routines, not marked as built by FormTrackCheck.ai
    if (coach) rows = rows.map((r, i) => Object.assign(r, { body: P.TAG + JSON.stringify({ items: program.days[i].items, notes: i === 0 ? program.notes : "" }) }));
    const saved = await R.db("POST", "routines", rows);
    if (build && build.id) await R.db("PATCH", "program_builds?id=eq." + build.id, { ok: true }, { Prefer: "return=minimal" }).catch((e) => console.error("program: mark ok", e.message));
    // Remove the programs it built before this one. Read again now: a routine Emerson saved while this one was
    // being written is his now (no longer marked as built by FormTrackCheck.ai) and stays, and so does a newer build.
    if (coach) return R.json(res, 200, { ok: true, days: Array.isArray(saved) ? saved.length : program.days.length });
    const mineNow = new Set((Array.isArray(saved) ? saved : []).map((r) => r.id));
    const old = (await R.db("GET", "routines?select=id,body&client_id=eq." + id)).filter((r) => {
      const m = P.meta(r.body);
      return m && UUID.test(r.id) && !mineNow.has(r.id) && !(Date.parse(m.at) >= now);
    });
    if (old.length) await R.db("DELETE", "routines?client_id=eq." + id + "&id=in.(" + old.map((r) => r.id).join(",") + ")&body=like." + encodeURIComponent('*"src":"ai"*'), null, { Prefer: "return=minimal" });
    R.json(res, 200, { ok: true, days: Array.isArray(saved) ? saved.length : program.days.length });
  } catch (e) {
    console.error("program", e.message);
    R.json(res, e.public ? e.code : 500, { error: e.public || "Couldn't build the program. Try again in a minute." });
  } finally { if (mine) busy.delete(id); }
};
