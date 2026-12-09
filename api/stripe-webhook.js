// Stripe -> this site. Turns RIG memberships on, keeps their status current, and turns them off.
// In Stripe: Developers -> Webhooks -> endpoint https://emersonrochaperformance.com/api/stripe-webhook
// with events checkout.session.completed and customer.subscription.created/updated/deleted.
const R = require("./_rig");

function rawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
const iso = (sec) => (sec ? new Date(sec * 1000).toISOString() : null);

// What the database keeps from a Stripe subscription.
function fields(sub) {
  const item = sub.items && sub.items.data && sub.items.data[0];
  return {
    stripe_subscription_id: sub.id,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer && sub.customer.id,
    sub_status: sub.status,
    trial_ends_at: iso(sub.trial_end), // legacy: new memberships have no trial, so this stays empty
    period_ends_at: iso(sub.current_period_end || (item && item.current_period_end)),
    cancel_at_period_end: !!(sub.cancel_at_period_end || sub.cancel_at),
  };
}

// Members are billed from the day they join: no trial wording here.
function welcome(first, cents) {
  const login = R.SITE + "/login/?signup=1";
  const lines = [
    "Hi " + R.esc(first) + ",",
    "Welcome to <b>FormTrackCheck.ai</b>. Your membership is active.",
    "Create your login with this email address, then set up your authenticator app. That's it: you can log workouts, track goals and habits, and use the AI form tracker straight away.",
    "FormTrackCheck.ai is " + R.usd(cents || R.PRICE_CENTS) + "/month" + (cents && cents < R.PRICE_CENTS ? " (Christmas sale price, yours for as long as you stay)" : "") + ". Your first month was charged today, and it renews on the same date each month until you cancel.",
    ["Manage or cancel any time from your account (Account → Manage membership). If you cancel, you keep access until the end of the month you've paid for.", "color:#A6A6A6;font-size:14px"],
    ["Need help? Message support at " + R.SITE.replace(/^https?:\/\//, "") + "/support, or from your account (Account → Message support).", "color:#A6A6A6;font-size:14px"],
    ["FormTrackCheck.ai is self-guided: it doesn't include coaching, personalized programming or consultations. Want Emerson in your corner? Apply for personalized coaching on the website; FormTrackCheck.ai comes included.", "color:#A6A6A6;font-size:14px"],
  ];
  return {
    subject: "Welcome to FormTrackCheck.ai",
    html: R.emailShell(lines, ["Create your login", login]),
    text: lines.map((l) => (Array.isArray(l) ? l[0] : l).replace(/<[^>]+>/g, "")).join("\n\n") + "\n\nCreate your login: " + login,
  };
}

async function activate(session) {
  if (session.mode !== "subscription" || !session.subscription) return;
  const sub = await R.stripe("GET", "subscriptions/" + session.subscription);
  if ((sub.metadata || {}).product !== "rig") return;
  const email = String((session.customer_details && session.customer_details.email) || session.customer_email || session.client_reference_id || "").toLowerCase();
  if (!R.validEmail(email)) throw new Error("checkout without an email");
  const name = String((session.customer_details && session.customer_details.name) || "").trim() || email.split("@")[0];
  const f = fields(sub);

  const existing = (await R.db("GET", "clients?select=id,plan,full_name&email=eq." + encodeURIComponent(email)))[0];
  if (existing && existing.plan === "coaching") {
    // Already a coaching client (RIG is included): keep coaching, just record Stripe.
    await R.db("PATCH", "clients?id=eq." + existing.id, f);
    return;
  }
  if (existing) await R.db("PATCH", "clients?id=eq." + existing.id, Object.assign({ active: true, plan: "rig" }, f));
  else await R.db("POST", "clients", Object.assign({ email, full_name: name.slice(0, 120), plan: "rig", active: true }, f));
  const item = sub.items && sub.items.data && sub.items.data[0];
  const mail = welcome((existing && existing.full_name || name).split(/\s+/)[0], item && item.price && item.price.unit_amount);
  await R.email(email, mail.subject, mail.html, mail.text);
}

async function sync(sub) {
  if ((sub.metadata || {}).product !== "rig") return;
  // Only touches the row this subscription belongs to; a coaching client keeps coaching access.
  await R.db("PATCH", "clients?stripe_subscription_id=eq." + encodeURIComponent(sub.id), fields(sub));
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const raw = await rawBody(req);
  if (!R.verifyStripe(raw, req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET)) return R.json(res, 400, { error: "Bad signature." });
  let ev; try { ev = JSON.parse(raw); } catch (e) { return R.json(res, 400, { error: "Bad JSON." }); }
  try {
    const o = ev.data && ev.data.object;
    if (ev.type === "checkout.session.completed") await activate(o);
    else if (/^customer\.subscription\.(created|updated|deleted|paused|resumed)$/.test(ev.type)) await sync(o);
    R.json(res, 200, { received: true });
  } catch (e) {
    console.error("stripe-webhook", ev.type, e.message);
    R.json(res, 500, { error: "Try again." }); // Stripe retries
  }
};
module.exports.welcome = welcome;
module.exports.fields = fields;
