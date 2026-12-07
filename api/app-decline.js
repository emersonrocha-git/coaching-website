// Coach only: declines a consult application and emails the applicant from the no-reply address.
// POST {id} with the coach's token -> {ok, emailed}. The status is saved with the coach's own token,
// so the database's rules decide (only the coach can change applications).
const R = require("./_rig");

function declineEmail(first, paid) {
  const hi = first ? "Hi " + first + "," : "Hi,";
  const lines = [
    hi,
    "Thank you for applying to coaching with Emerson Rocha Performance. After reviewing your application, I'm not able to take you on as a coaching client right now.",
    paid ? "Your $50 deposit will be refunded in full to the card you paid with. Refunds usually show within 5 to 10 business days." : null,
    "You can still train with FormTrackCheck.ai on your own: form checks on your videos, a workout log and a program built from your answers.",
    "I wish you all the best with your training.",
    "Emerson",
  ].filter(Boolean);
  return {
    subject: "Your coaching application",
    html: R.emailShell(lines.map((l) => R.esc(l)), ["See FormTrackCheck.ai", R.SITE + "/#formtrackcheck"]),
    text: lines.join("\n\n") + "\n\nFormTrackCheck.ai: " + R.SITE + "/#formtrackcheck\n\nThis is an automatic message from a no-reply address, so replies aren't read.",
  };
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return R.json(res, 405, { error: "Use POST." });
  const token = R.bearer(req);
  if (!token || (await R.asUser(token, "POST", "rpc/is_coach", {})) !== true) return R.json(res, 403, { error: "Only Emerson can do this." });
  const id = String(R.readBody(req).id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return R.json(res, 400, { error: "Missing application." });
  try {
    const before = await R.asUser(token, "GET", "applications?select=full_name,email,status&id=eq." + id);
    const a = before && before[0];
    if (!a) return R.json(res, 404, { error: "Application not found." });
    if (a.status === "declined") return R.json(res, 409, { error: "Already declined." });
    const upd = await R.asUser(token, "PATCH", "applications?id=eq." + id, { status: "declined" });
    if (upd === null) return R.json(res, 502, { error: "Couldn't save. Try again." });
    const m = declineEmail(String(a.full_name || "").trim().split(/\s+/)[0], a.status === "deposit_paid" || a.status === "booked");
    const emailed = await R.email(a.email, m.subject, m.html, m.text);
    R.json(res, 200, { ok: true, emailed });
  } catch (e) {
    console.error("app-decline", e.message);
    R.json(res, 500, { error: "Something went wrong. Try again." });
  }
};
module.exports.declineEmail = declineEmail;
