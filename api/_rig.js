// Shared helpers for the RIG membership functions (files starting with _ are not public routes).
const crypto = require("crypto");

const SITE = (process.env.SITE_URL || "https://emersonrochaperformance.com").replace(/\/$/, "");
const FROM = process.env.CONFIRM_FROM || "Emerson Rocha Performance <noreply@emersonrochaperformance.com>";
// RIG is $19.99/month, billed from the day they join. There is no free trial.
const PRICE_CENTS = 1999;
// Christmas sale: anyone who joins before midnight Eastern on New Year's (05:00 UTC, Jan 1 2027)
// pays $15.99/month for as long as they stay. Their Stripe subscription keeps that price after the sale.
const SALE_END = Date.UTC(2027, 0, 1, 5, 0, 0), SALE_CENTS = 1599;
const priceNow = () => (Date.now() < SALE_END ? SALE_CENTS : PRICE_CENTS);
const usd = (c) => "$" + (c / 100).toFixed(2);
// Stripe statuses that keep a RIG membership open. "trialing" only appears on old test data.
const LIVE = ["trialing", "active", "past_due"];

function json(res, code, body) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}
function readBody(req) {
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = null; } }
  return b && typeof b === "object" ? b : {};
}
const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e.length <= 200;

// ---- Stripe (plain HTTPS, form-encoded)
function form(obj, prefix, out) {
  out = out || [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") form(v, key, out);
    else out.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(v)));
  }
  return out.join("&");
}
async function stripe(method, path, params) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw Object.assign(new Error("Stripe isn't connected yet."), { code: 503 });
  const r = await fetch("https://api.stripe.com/v1/" + path + (method === "GET" && params ? "?" + form(params) : ""), {
    method,
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "GET" ? undefined : form(params || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || "Stripe error " + r.status), { code: 502 });
  return j;
}
// Checks the Stripe-Signature header against the raw request body.
function verifyStripe(raw, header, secret, now) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v]));
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs((now || Date.now() / 1000) - t) > 300) return false;
  const expected = crypto.createHmac("sha256", secret).update(t + "." + raw).digest("hex");
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

// ---- Supabase with the service key (server only)
function sbUrl() { return (process.env.SUPABASE_URL || "").replace(/\/$/, ""); }
async function db(method, path, body, extraHeaders) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!sbUrl() || !key) throw Object.assign(new Error("The database isn't connected."), { code: 503 });
  const r = await fetch(sbUrl() + "/rest/v1/" + path, {
    method,
    headers: Object.assign({ apikey: key, Authorization: "Bearer " + key, "Content-Type": "application/json", Prefer: "return=representation" }, extraHeaders || {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error("Database error " + r.status + ": " + text.slice(0, 200)), { code: 502, status: r.status });
  return text ? JSON.parse(text) : null;
}
// Runs a database call as the signed-in person (their token), so row-level security applies.
async function asUser(token, method, path, body) {
  const r = await fetch(sbUrl() + "/rest/v1/" + path, {
    method,
    headers: { apikey: process.env.SUPABASE_ANON_KEY || "", Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) return null;
  return r.json().catch(() => null);
}
function bearer(req) { const m = /^Bearer (.+)$/.exec(req.headers.authorization || ""); return m ? m[1] : ""; }

async function email(to, subject, html, text, replyTo) {
  if (!process.env.RESEND_API_KEY) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign({ from: FROM, to: [to], subject, html, text }, replyTo ? { reply_to: replyTo } : {})),
    });
    if (!r.ok) console.error("email failed", r.status, await r.text().catch(() => ""));
    return r.ok;
  } catch (e) { console.error("email failed", e.message); return false; }
}
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
function emailShell(paragraphs, button) {
  const p = (t, extra) => `<p style="margin:0 0 16px;${extra || ""}">${t}</p>`;
  return `<!doctype html><html><body style="margin:0;background:#0A0A0A;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;color:#ECECEC">
<div style="max-width:520px;margin:0 auto;background:#171717;border:1px solid #2a2a2a;border-radius:14px;padding:28px 24px;font-size:16px;line-height:1.55">
<p style="margin:0 0 20px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#A6A6A6">Emerson Rocha Performance · FormTrackCheck.ai</p>
${paragraphs.map((x) => (Array.isArray(x) ? p(x[0], x[1]) : p(x))).join("\n")}
${button ? `<p style="margin:0 0 16px"><a href="${esc(button[1])}" style="display:inline-block;background:#ECECEC;color:#0A0A0A;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:999px">${esc(button[0])}</a></p>` : ""}
<p style="margin:20px 0 0;font-size:12px;color:#7a7a7a">Emerson Rocha Performance · emersonrochaperformance.com<br>This is an automatic message from a no-reply address, so replies aren't read.</p>
</div></body></html>`;
}

module.exports = { SITE, PRICE_CENTS, SALE_END, SALE_CENTS, priceNow, usd, LIVE, json, readBody, validEmail, stripe, verifyStripe, db, asUser, bearer, email, esc, emailShell, form };
