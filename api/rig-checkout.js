// Starts a RIG membership: $19.99/month after a 7-day free trial (first membership only).
// POST {email} -> {url} of a Stripe Checkout page. The membership turns on automatically
// when Stripe tells api/stripe-webhook.js the checkout finished.
const R = require("./_rig");

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const email = String(R.readBody(req).email || "").trim().toLowerCase();
  if (!R.validEmail(email)) return R.json(res, 400, { error: "Enter a valid email." });

  try {
    const rows = await R.db("GET", "clients?select=plan,active,sub_status,stripe_customer_id&email=eq." + encodeURIComponent(email));
    const c = rows && rows[0];
    if (c && c.plan === "coaching" && c.active) return R.json(res, 409, { error: "RIG is already included in your coaching membership. Log in to use it.", login: true });
    if (c && c.plan === "rig" && ["trialing", "active", "past_due"].includes(c.sub_status)) return R.json(res, 409, { error: "This email already has a RIG membership. Log in to use it.", login: true });
    const returning = !!(c && c.stripe_customer_id); // one free trial per person

    const params = {
      mode: "subscription",
      success_url: R.SITE + "/rig/welcome?session_id={CHECKOUT_SESSION_ID}",
      cancel_url: R.SITE + "/#rig",
      client_reference_id: email,
      allow_promotion_codes: "true",
      payment_method_collection: "always",
      line_items: { 0: process.env.STRIPE_RIG_PRICE_ID
        ? { price: process.env.STRIPE_RIG_PRICE_ID, quantity: 1 }
        : { quantity: 1, price_data: { currency: "usd", unit_amount: R.PRICE_CENTS, recurring: { interval: "month" }, product_data: { name: "RIG Membership", description: "Self-guided fitness tracking by Emerson Rocha Performance. No coaching included." } } } },
      subscription_data: { metadata: { product: "rig" }, description: "RIG Membership" },
      metadata: { product: "rig" },
      custom_text: { submit: { message: returning
        ? "You'll be charged $19.99 now and every month until you cancel. Cancel any time in your account; access lasts until the end of the paid month."
        : "Free for 7 days, then $19.99/month until you cancel. Cancel before the trial ends and you won't be charged. Cancel any time in your account." } },
    };
    if (!returning) params.subscription_data.trial_period_days = R.TRIAL_DAYS;
    if (returning) params.customer = c.stripe_customer_id; else params.customer_email = email;

    const s = await R.stripe("POST", "checkout/sessions", params);
    R.json(res, 200, { url: s.url });
  } catch (e) {
    console.error("rig-checkout", e.message);
    R.json(res, e.code || 500, { error: e.code === 503 ? "Memberships open soon. Check back shortly." : "We couldn't start checkout. Try again in a minute." });
  }
};
