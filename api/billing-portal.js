// "Manage membership": opens Stripe's billing page (change card, see invoices, cancel)
// for the signed-in RIG member. The member's own token proves who they are.
const R = require("./_rig");

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const token = R.bearer(req);
  if (!token) return R.json(res, 401, { error: "Log in first." });
  try {
    // Row-level security returns only the caller's own row, and only after the authenticator step.
    const rows = await R.asUser(token, "GET", "clients?select=stripe_customer_id&limit=1");
    const customer = rows && rows[0] && rows[0].stripe_customer_id;
    if (!customer) return R.json(res, 404, { error: "There's no membership billing on this account." });
    const s = await R.stripe("POST", "billing_portal/sessions", { customer, return_url: R.SITE + "/client/" });
    R.json(res, 200, { url: s.url });
  } catch (e) {
    console.error("billing-portal", e.message);
    R.json(res, e.code || 500, { error: "We couldn't open billing. Try again in a minute." });
  }
};
