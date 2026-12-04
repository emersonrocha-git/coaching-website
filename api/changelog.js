// The changelog, for the coach only. Checks the signed-in user with Supabase
// (password + authenticator step, and listed as coach) before sending it.
const fs = require("fs");
const path = require("path");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const send = (code, body) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(body)); };
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_ANON_KEY || "";
  const auth = req.headers.authorization || "";
  if (!url || !key) return send(503, { error: "Not set up." });
  if (!/^Bearer .+/.test(auth)) return send(401, { error: "Sign in as the coach to see the changelog." });
  try {
    // is_coach() is true only for a coach whose session passed the authenticator step.
    const r = await fetch(url + "/rest/v1/rpc/is_coach", { method: "POST", headers: { apikey: key, Authorization: auth, "Content-Type": "application/json" }, body: "{}" });
    if (!r.ok || (await r.json()) !== true) return send(403, { error: "Only the coach can see the changelog." });
    const md = fs.readFileSync(path.join(process.cwd(), "CHANGELOG.md"), "utf8");
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.end(md);
  } catch (e) {
    send(500, { error: "The changelog couldn't load." });
  }
};
