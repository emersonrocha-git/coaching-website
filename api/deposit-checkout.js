// The $50 consult deposit, paid in our own page (Stripe Embedded Checkout, see app/checkout.js).
// POST {email, embedded} -> {clientSecret}, or {url} of a Stripe Checkout page without embedded.
// It's a one-time payment: api/stripe-webhook.js only acts on subscriptions, so it leaves this alone,
// and Stripe's dashboard lists it under Payments with the email and "Consult deposit".
const R = require("./_rig");
const DEPOSIT_CENTS = 5000;

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const b = R.readBody(req), email = String(b.email || "").trim().toLowerCase();
  if (!R.validEmail(email)) return R.json(res, 400, { error: "Enter a valid email." });
  try {
    const done = R.SITE + "/?deposit=paid#apply";
    const params = {
      mode: "payment",
      customer_email: email,
      client_reference_id: email,
      line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: DEPOSIT_CENTS, product_data: { name: "Consult deposit", description: "Holds your 20-minute video consult with Emerson Rocha Performance. Comes off your first month if you join." } } } },
      payment_intent_data: { description: "Consult deposit", metadata: { product: "deposit" } },
      metadata: { product: "deposit" },
      custom_text: { submit: { message: "$50 today. It comes off your first month if you join, and is refunded in full if you attend and don't. Missed calls without 24 hours' notice aren't refunded." } },
    };
    if (b.embedded === true) { params.ui_mode = "embedded_page"; params.redirect_on_completion = "if_required"; params.return_url = done; }
    else { params.success_url = done; params.cancel_url = R.SITE + "/#apply"; }
    const s = await R.stripe("POST", "checkout/sessions", params);
    R.json(res, 200, params.ui_mode ? { clientSecret: s.client_secret, done: "/?deposit=paid#apply" } : { url: s.url });
  } catch (e) {
    console.error("deposit-checkout", e.message);
    R.json(res, e.code || 500, { error: e.code === 503 ? "Online payment opens soon. We'll email you a link for the deposit." : "We couldn't start checkout. Try again in a minute." });
  }
};
