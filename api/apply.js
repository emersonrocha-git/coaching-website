// Saves a consult application, then emails the applicant an automatic confirmation
// from noreply@ (sent with Resend once RESEND_API_KEY is set in Vercel).
const FROM = process.env.CONFIRM_FROM || "Emerson Rocha Performance <noreply@emersonrochaperformance.com>";

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
function depositLinkFor(email) {
  const link = [process.env.DEPOSIT_PAYMENT_LINK, process.env.DEPOSITPAYMENTLINK, process.env.Deposit].map((v) => (v || "").trim()).find((v) => /^https:\/\//.test(v)) || "";
  return link ? link + (link.includes("?") ? "&" : "?") + "prefilled_email=" + encodeURIComponent(email) : "";
}

function confirmationEmail(first, deposit) {
  const lines = [
    `Hi ${first},`,
    "Thanks for applying to Emerson Rocha Performance. Your application is in.",
    "I'll personally reach out to confirm your consult time, usually within 24 hours.",
    deposit ? "To hold your consult, pay the $50 deposit here: " + deposit : "I'll also send you the link for the $50 deposit that holds your consult.",
    "The deposit comes off your first month if you join, and is refunded in full if you attend and don't. Missed calls without 24 hours' notice aren't refunded.",
    "Emerson Rocha\nEmerson Rocha Performance · emersonrochaperformance.com",
    "This is an automatic message from a no-reply address, so replies aren't read.",
  ];
  const p = (t, extra) => `<p style="margin:0 0 16px;${extra || ""}">${t}</p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#0A0A0A;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;color:#ECECEC">
<div style="max-width:520px;margin:0 auto;background:#171717;border:1px solid #2a2a2a;border-radius:14px;padding:28px 24px;font-size:16px;line-height:1.55">
<p style="margin:0 0 20px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#A6A6A6">Emerson Rocha Performance</p>
${p("Hi " + esc(first) + ",")}
${p("Thanks for applying. <b>Your application is in.</b>")}
${p("I'll personally reach out to confirm your consult time, usually within 24 hours.")}
${deposit ? p(`To hold your consult, pay the $50 deposit:`) + `<p style="margin:0 0 16px"><a href="${esc(deposit)}" style="display:inline-block;background:#ECECEC;color:#0A0A0A;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:999px">Pay $50 deposit</a></p>` : p("I'll also send you the link for the $50 deposit that holds your consult.")}
${p("The deposit comes off your first month if you join, and is refunded in full if you attend and don't. Missed calls without 24 hours' notice aren't refunded.", "color:#A6A6A6;font-size:14px")}
${p("Emerson Rocha<br><span style=\"color:#A6A6A6\">Emerson Rocha Performance · emersonrochaperformance.com</span>")}
<p style="margin:20px 0 0;font-size:12px;color:#7a7a7a">This is an automatic message from a no-reply address, so replies aren't read.</p>
</div></body></html>`;
  return { subject: "Your application is in", html, text: lines.join("\n\n") };
}

module.exports = async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  const send = (code, body) => { res.statusCode = code; res.end(JSON.stringify(body)); };
  if (req.method !== "POST") return send(405, { error: "Use POST." });
  const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_ANON_KEY || "";
  if (!url || !key) return send(503, { error: "Applications aren't set up yet." });

  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== "object") return send(400, { error: "Missing application." });
  const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const arr = (v, n) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, n).map((x) => x.slice(0, 60)) : []);
  const row = {
    full_name: str(b.full_name, 120), email: str(b.email, 200).toLowerCase(), focus: arr(b.focus, 10), goal: str(b.goal, 4000),
    experience: str(b.experience, 100), plan: str(b.plan, 100), timezone: str(b.timezone, 100), call_times: arr(b.call_times, 5), website: str(b.website, 200),
  };
  if (!row.full_name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) return send(400, { error: "Add your name and a valid email." });

  // Save with the public key, so the database's own rules (incl. the spam trap) still apply.
  const r = await fetch(url + "/rest/v1/applications", {
    method: "POST",
    headers: Object.assign({ apikey: key, "Content-Type": "application/json", Prefer: "return=minimal" }, key.split(".").length === 3 ? { Authorization: "Bearer " + key } : {}),
    body: JSON.stringify(row),
  });
  if (!r.ok) {
    let m = ""; try { m = (await r.json()).message || ""; } catch (e) {}
    return send(r.status === 401 || r.status === 403 ? 400 : 502, { error: "Error " + r.status + (m ? ": " + m : "") });
  }

  // Confirmation email. A failure here never loses the application.
  let emailed = false;
  if (process.env.RESEND_API_KEY) {
    try {
      const mail = confirmationEmail(row.full_name.split(/\s+/)[0], depositLinkFor(row.email));
      const m = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ from: FROM, to: [row.email], subject: mail.subject, html: mail.html, text: mail.text }),
      });
      emailed = m.ok;
      if (!m.ok) console.error("confirmation email failed", m.status, await m.text().catch(() => ""));
    } catch (e) { console.error("confirmation email failed", e.message); }
  }
  // Tell the coach. NOTIFY_EMAIL in Vercel: one address, or several separated by commas. Bots that filled the spam trap are skipped.
  const notify = (process.env.NOTIFY_EMAIL || "").split(",").map((x) => x.trim()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  if (process.env.RESEND_API_KEY && notify.length && !row.website) {
    try {
      const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
      // Christmas sale (index.html): applications before midnight Eastern on New Year's get 25% off the first month
      const sale = Date.now() < Date.UTC(2027, 0, 1, 5, 0, 0) ? "Christmas sale: 25% off the first month" : "";
      const lines = [["Name", row.full_name], ["Email", row.email], ["Plan", row.plan], ["Offer", sale], ["Focus", row.focus.join(", ")], ["Experience", row.experience],
        ["Time zone", row.timezone], ["Call times", row.call_times.join(", ")], ["Goal", row.goal]].filter((l) => l[1]);
      const m = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ from: FROM, to: notify, reply_to: row.email, subject: "New consult request: " + row.full_name,
          text: lines.map((l) => l[0] + ": " + l[1]).join("\n"),
          html: lines.map((l) => "<p><b>" + l[0] + ":</b> " + esc(l[1]).replace(/\n/g, "<br>") + "</p>").join("") }),
      });
      if (!m.ok) console.error("coach notification failed", m.status, await m.text().catch(() => ""));
    } catch (e) { console.error("coach notification failed", e.message); }
  }
  send(200, { ok: true, emailed });
};
module.exports.confirmationEmail = confirmationEmail;
