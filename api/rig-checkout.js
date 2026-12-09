// Starts a RIG membership: $19.99/month ($15.99 for anyone joining in the Christmas sale, see _rig.js), billed from the day they join until they cancel.
// No free trial (the free taste is one FormTrackCheck.ai analysis at /rig/try, see api/rig-demo.js).
// POST {email, embedded} -> {clientSecret} for Stripe's Embedded Checkout in our own page (embedded: true),
// or {url} of a Stripe Checkout page. The membership turns on automatically
// when Stripe tells api/stripe-webhook.js the checkout finished.
const R = require("./_rig");

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const email = String(R.readBody(req).email || "").trim().toLowerCase();
  if (!R.validEmail(email)) return R.json(res, 400, { error: "Enter a valid email." });

  try {
    const rows = await R.db("GET", "clients?select=plan,active,sub_status,stripe_customer_id&email=eq." + encodeURIComponent(email));
    const c = rows && rows[0];
    if (c && c.plan === "coaching" && c.active) return R.json(res, 409, { error: "FormTrackCheck.ai is already included in your coaching membership. Log in to use it.", login: true });
    if (c && c.plan === "rig" && R.LIVE.includes(c.sub_status)) return R.json(res, 409, { error: "This email already has a FormTrackCheck.ai membership. Log in to use it.", login: true });

    const cents = R.priceNow(), sale = cents !== R.PRICE_CENTS;
    const params = {
      mode: "subscription",
      success_url: R.SITE + "/login/?signup=1",
      cancel_url: R.SITE + "/#rig",
      client_reference_id: email,
      allow_promotion_codes: "true",
      payment_method_collection: "always",
      // During the sale the price is set here, so a saved STRIPE_RIG_PRICE_ID ($19.99) is skipped.
      line_items: { 0: process.env.STRIPE_RIG_PRICE_ID && !sale
        ? { price: process.env.STRIPE_RIG_PRICE_ID, quantity: 1 }
        : { quantity: 1, price_data: { currency: "usd", unit_amount: cents, recurring: { interval: "month" }, product_data: { name: "FormTrackCheck.ai Membership", description: "Self-guided fitness tracking by Emerson Rocha Performance. No coaching included." } } } },
      subscription_data: { metadata: { product: "rig" }, description: "FormTrackCheck.ai Membership" },
      metadata: { product: "rig" },
      custom_text: { submit: { message: "You'll be charged " + R.usd(cents) + " today and every month until you cancel." + (sale ? " Christmas sale: that price stays for as long as you're a member." : "") + " Cancel any time in your account; access lasts until the end of the paid month." } },
    };
    // Someone who was a member before keeps their Stripe customer (saved card, invoices).
    if (c && c.stripe_customer_id) params.customer = c.stripe_customer_id; else params.customer_email = email;

    if (R.readBody(req).embedded === true) {
      params.ui_mode = "embedded_page";
      params.redirect_on_completion = "if_required";
      params.return_url = params.success_url;
      delete params.success_url; delete params.cancel_url;
    }
    const s = await R.stripe("POST", "checkout/sessions", params);
    R.json(res, 200, s.client_secret && params.ui_mode ? { clientSecret: s.client_secret, done: "/login/?signup=1" } : { url: s.url });
  } catch (e) {
    console.error("rig-checkout", e.message);
    R.json(res, e.code || 500, { error: e.code === 503 ? "Memberships open soon. Check back shortly." : "We couldn't start checkout. Try again in a minute." });
  }
};
