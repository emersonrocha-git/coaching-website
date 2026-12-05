// Coach only: moves a RIG member onto personalized coaching. Cancels their $19.99/month RIG
// subscription right away (coaching includes RIG) and keeps all their data.
// No proration: the unused part of the month they've paid isn't refunded automatically.
// Refund it from Stripe, or take it off their first coaching month, if you want to.
// POST {client_id} with the coach's token.
const R = require("./_rig");

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const token = R.bearer(req);
  if (!token || (await R.asUser(token, "POST", "rpc/is_coach", {})) !== true) return R.json(res, 403, { error: "Only Emerson can do this." });
  const id = String(R.readBody(req).client_id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return R.json(res, 400, { error: "Missing client." });
  try {
    const c = (await R.db("GET", "clients?select=id,plan,sub_status,stripe_subscription_id&id=eq." + id))[0];
    if (!c) return R.json(res, 404, { error: "Client not found." });
    let canceled = false;
    if (c.stripe_subscription_id && !["canceled", "incomplete_expired"].includes(c.sub_status)) {
      const sub = await R.stripe("DELETE", "subscriptions/" + c.stripe_subscription_id, { prorate: "false" });
      canceled = sub.status === "canceled";
    }
    await R.db("PATCH", "clients?id=eq." + id, Object.assign({ plan: "coaching", active: true }, canceled ? { sub_status: "canceled", cancel_at_period_end: false } : {}));
    R.json(res, 200, { ok: true, canceled });
  } catch (e) {
    console.error("member-upgrade", e.message);
    R.json(res, e.code || 500, { error: e.message });
  }
};
