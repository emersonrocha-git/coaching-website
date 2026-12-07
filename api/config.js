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
  // Accepts the variable under a few names, in case it was saved without underscores.
  const depositLink = [process.env.DEPOSIT_PAYMENT_LINK, process.env.DEPOSITPAYMENTLINK, process.env.Deposit]
    .map((v) => (v || "").trim()).find((v) => /^https:\/\//.test(v)) || "";
  // Stripe's publishable key (pk_...) is public by design: it opens checkout in our own page (app/checkout.js).
  const stripeKey = /^pk_/.test((process.env.STRIPE_PUBLISHABLE_KEY || "").trim()) ? process.env.STRIPE_PUBLISHABLE_KEY.trim() : "";
  // the $50 deposit can be paid in the page once Stripe is connected (api/deposit-checkout.js)
  const depositInApp = !!(stripeKey && process.env.STRIPE_SECRET_KEY);
  // support address shown on the site (SUPPORT_EMAIL in Vercel); messages sent from the site go to it too (api/support.js)
  const supportEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((process.env.SUPPORT_EMAIL || "").trim()) ? process.env.SUPPORT_EMAIL.trim() : "";
  // iCloud link to the "Emerson Rocha Health" Shortcut that syncs Apple Health (HEALTH_SHORTCUT_URL in Vercel; api/health-sync.js)
  const healthShortcut = /^https:\/\/www\.icloud\.com\/shortcuts\/[A-Za-z0-9]+$/.test((process.env.HEALTH_SHORTCUT_URL || "").trim()) ? process.env.HEALTH_SHORTCUT_URL.trim() : "";
  res.end(JSON.stringify({ url, anonKey, depositLink, stripeKey, depositInApp, supportEmail, healthShortcut }));
};
