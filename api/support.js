// "Message support": emails the message to the support inbox (SUPPORT_EMAIL, else NOTIFY_EMAIL in Vercel),
// with Reply-To set to the sender, so answering is just hitting Reply. Signed-in members send their token
// and we use the email on their account; anyone else (the public /support page) types their email.
const R = require("./_rig");

const TOPICS = ["Account or login", "Billing", "FormTrackCheck.ai", "Something's broken", "Other"];

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const inbox = (process.env.SUPPORT_EMAIL || process.env.NOTIFY_EMAIL || "").trim();
  if (!R.validEmail(inbox)) return R.json(res, 503, { error: "Support messages aren't switched on yet. Try again later." });
  const b = R.readBody(req);
  if (b.website) return R.json(res, 200, { ok: true }); // hidden field only bots fill in
  const message = String(b.message || "").trim();
  if (message.length < 5) return R.json(res, 400, { error: "Write a short message first." });
  if (message.length > 4000) return R.json(res, 400, { error: "Keep it under 4,000 characters." });
  const topic = TOPICS.indexOf(b.topic) >= 0 ? b.topic : "Other";
  let from = String(b.email || "").trim().toLowerCase(), name = String(b.name || "").trim().slice(0, 120), who = "Visitor";
  try {
    const token = R.bearer(req);
    if (token) {
      // Row-level security returns only the caller's own row.
      const rows = await R.asUser(token, "GET", "clients?select=email,full_name,plan&limit=1");
      const me = rows && rows[0];
      if (me) { from = me.email; name = me.full_name || name; who = me.plan === "rig" ? "FormTrackCheck.ai member" : "Coaching client"; }
    }
    if (!R.validEmail(from)) return R.json(res, 400, { error: "Enter your email so we can reply." });
    const lines = [
      "<b>" + R.esc(topic) + "</b> · " + R.esc(who),
      "From " + R.esc(name || from) + " &lt;" + R.esc(from) + "&gt;",
      R.esc(message).replace(/\n/g, "<br>"),
      ["Reply to this email to answer them.", "color:#A6A6A6;font-size:14px"],
    ];
    const ok = await R.email(inbox, "Support: " + topic + " · " + (name || from), R.emailShell(lines),
      topic + " · " + who + "\nFrom " + (name || from) + " <" + from + ">\n\n" + message, from);
    if (!ok) throw new Error("email not sent");
    R.json(res, 200, { ok: true });
  } catch (e) {
    console.error("support", e.message);
    R.json(res, 500, { error: "We couldn't send that. Try again in a minute." });
  }
};
