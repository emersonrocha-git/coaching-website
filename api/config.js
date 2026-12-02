// Gives the browser the public Supabase settings. Both values are safe to expose:
// the anon key only works within the row-level security rules in supabase/schema.sql.
module.exports = (req, res) => {
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("Content-Type", "application/json");
  const url = process.env.SUPABASE_URL || "";
  const anonKey = process.env.SUPABASE_ANON_KEY || "";
  if (!url || !anonKey) {
    res.statusCode = 503;
    res.end(JSON.stringify({ error: "Supabase is not set up yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel." }));
    return;
  }
  // Stripe Payment Link for the $50 consult deposit (optional until you create it).
  const depositLink = process.env.DEPOSIT_PAYMENT_LINK || "";
  res.end(JSON.stringify({ url, anonKey, depositLink }));
};
