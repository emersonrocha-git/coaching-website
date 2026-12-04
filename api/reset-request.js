// "Forgot password": makes a one-time reset link with Supabase's admin API and emails it
// from noreply@ with Resend. The link points straight at this site (/login/?token_hash=…),
// so it works whatever Site URL the Supabase project has.
// It always answers {ok:true}, so nobody can use it to find out who has an account.
const FROM = process.env.CONFIRM_FROM || "Emerson Rocha Performance <noreply@emersonrochaperformance.com>";
const SITE = (process.env.SITE_URL || "https://emersonrochaperformance.com").replace(/\/$/, "");

// Best-effort limits per running instance: one email per address a minute, 5 per visitor per 15 minutes.
const recent = new Map();
function limited(key, max, ms) {
  const now = Date.now(), list = (recent.get(key) || []).filter((t) => now - t < ms);
  if (list.length >= max) { recent.set(key, list); return true; }
  list.push(now); recent.set(key, list);
  if (recent.size > 5000) recent.clear();
  return false;
}

function resetEmail(link) {
  const text = [
    "Hi,",
    "Someone asked to reset the password for your Emerson Rocha Performance account. If it was you, open this link to choose a new password:",
    link,
    "The link works once and expires in 1 hour. If you didn't ask for this, ignore this email; your password stays the same.",
    "Emerson Rocha Performance · emersonrochaperformance.com",
  ].join("\n\n");
  const p = (t, extra) => `<p style="margin:0 0 16px;${extra || ""}">${t}</p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#0A0A0A;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;color:#ECECEC">
<div style="max-width:520px;margin:0 auto;background:#171717;border:1px solid #2a2a2a;border-radius:14px;padding:28px 24px;font-size:16px;line-height:1.55">
<p style="margin:0 0 20px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#A6A6A6">Emerson Rocha Performance</p>
${p("Hi,")}
${p("Someone asked to reset the password for your account. If it was you, choose a new password here:")}
<p style="margin:0 0 16px"><a href="${link}" style="display:inline-block;background:#ECECEC;color:#0A0A0A;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:999px">Choose a new password</a></p>
${p("The link works once and expires in 1 hour. If you didn't ask for this, ignore this email; your password stays the same.", "color:#A6A6A6;font-size:14px")}
<p style="margin:20px 0 0;font-size:12px;color:#7a7a7a">Emerson Rocha Performance · emersonrochaperformance.com<br>This is an automatic message from a no-reply address, so replies aren't read.</p>
</div></body></html>`;
  return { subject: "Reset your password", html, text };
}

module.exports = async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  const send = (code, body) => { res.statusCode = code; res.end(JSON.stringify(body)); };
  if (req.method !== "POST") return send(405, { error: "Use POST." });
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !service || !process.env.RESEND_API_KEY) return send(503, { error: "Password reset isn't set up yet." });

  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  const email = b && typeof b.email === "string" ? b.email.trim().toLowerCase().slice(0, 200) : "";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(400, { error: "Enter a valid email." });

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "?";
  if (limited("ip:" + ip, 5, 15 * 60e3) || limited("em:" + email, 1, 60e3)) return send(200, { ok: true });

  try {
    const g = await fetch(url + "/auth/v1/admin/generate_link", {
      method: "POST",
      headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "recovery", email }),
    });
    if (!g.ok) { if (g.status !== 404) console.error("generate_link failed", g.status, await g.text().catch(() => "")); return send(200, { ok: true }); }
    const j = await g.json();
    const hashed = j.hashed_token || (j.properties && j.properties.hashed_token);
    if (!hashed) { console.error("generate_link: no hashed_token"); return send(200, { ok: true }); }
    const link = SITE + "/login/?token_hash=" + encodeURIComponent(hashed) + "&type=recovery";
    const mail = resetEmail(link);
    const m = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [email], subject: mail.subject, html: mail.html, text: mail.text }),
    });
    if (!m.ok) console.error("reset email failed", m.status, await m.text().catch(() => ""));
  } catch (e) { console.error("reset request failed", e.message); }
  send(200, { ok: true });
};
module.exports.resetEmail = resetEmail;
