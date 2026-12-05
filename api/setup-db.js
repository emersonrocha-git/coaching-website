// One-time database setup. Runs only the fixed supabase/setup-all-in-one.sql
// (safe to run again: it creates what's missing). Removed once setup is done.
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
    res.end(JSON.stringify({ ran: req.method === "POST", host: url.hostname, tables: t.rows.map((r) => r.table_name), coaches }));
  } catch (e) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: e.message, where: e.where || null, position: e.position || null }));
  } finally { db.end().catch(() => {}); }
};
