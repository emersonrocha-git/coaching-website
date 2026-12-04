// One-time database update for RIG. Runs only the fixed supabase/rig.sql
// (safe to run again). Hidden by private mode and removed once done.
const { Client } = require("pg");
const SQL = require("./_setup-sql.js");

module.exports = async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  const raw = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL || "";
  if (!raw) { res.statusCode = 503; return res.end(JSON.stringify({ error: "No database connection configured." })); }
  const url = new URL(raw); url.searchParams.delete("sslmode"); url.searchParams.delete("supa");
  const db = new Client({ connectionString: url.toString(), ssl: { rejectUnauthorized: false } });
  try {
    await db.connect();
    if (req.method === "POST") {
      await db.query("begin");
      try { await db.query(SQL); await db.query("commit"); }
      catch (e) { await db.query("rollback").catch(() => {}); throw e; }
    }
    const t = await db.query("select table_name from information_schema.tables where table_schema = 'public' order by 1");
    const c = await db.query("select count(*)::int as n from information_schema.tables where table_schema='public' and table_name='coaches'");
    let coaches = null;
    if (c.rows[0].n) coaches = (await db.query("select count(*)::int as n from public.coaches")).rows[0].n;
    const cols = await db.query("select table_name || '.' || column_name as c from information_schema.columns where table_schema='public' and ((table_name='clients' and column_name in ('plan','sub_status','stripe_customer_id','trial_ends_at')) or (table_name in ('workouts','goals') and column_name='created_by')) order by 1");
    const fns = await db.query("select proname from pg_proc where proname in ('my_coaching_client_id','my_plan') order by 1");
    res.end(JSON.stringify({ ran: req.method === "POST", host: url.hostname, tables: t.rows.map((r) => r.table_name), coaches, rig_columns: cols.rows.map((r) => r.c), rig_functions: fns.rows.map((r) => r.proname) }));
  } catch (e) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: e.message, where: e.where || null, position: e.position || null }));
  } finally { db.end().catch(() => {}); }
};
