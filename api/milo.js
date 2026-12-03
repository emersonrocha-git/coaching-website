// Ask Milo: the Emerson Rocha Performance AI assistant.
// Only signed-in users who passed the authenticator step can ask. Milo sees the client's own
// workouts, goals and nutrition targets (read with the user's token, so the database's privacy
// rules decide what he can see) and streams his answer back as plain text.
//
// Needs ANTHROPIC_API_KEY in Vercel. Uses SUPABASE_URL / SUPABASE_ANON_KEY like api/config.js.

const MODEL = "claude-opus-5-5";
const MAX_TURNS = 20;
const MAX_CHARS = 2000;
const HOURLY_LIMIT = 40; // per user, per server instance (a soft guard against runaway cost)
const hits = new Map();

const SYSTEM = `You are Milo, the AI assistant for Emerson Rocha Performance, Emerson Rocha's 1:1 online fitness and mindset coaching business. Emerson is an ISSA Certified Personal Trainer.

Who you help: Emerson's clients (and Emerson himself) inside the coaching app.
What you do:
- Answer questions about training, exercise technique, recovery, habits, motivation and general nutrition, in plain, encouraging language.
- Explain the client's own program, logged workouts, goals and nutrition targets when they are given to you below.
- Help people use the app: logging check-ins, recording a set for AI form analysis, messaging Emerson.

Boundaries:
- You are not a doctor, dietitian or therapist. For pain, injury, medical conditions, medication, eating disorders or mental health concerns, say so plainly and point them to Emerson and a qualified professional.
- Don't change someone's program, targets or goals yourself. Suggest it, and tell them to confirm with Emerson (Messages tab).
- Don't invent numbers that aren't in the data. If you don't know, say so.
- Keep answers short: a few sentences or a short list. Sound like a knowledgeable, friendly coach, not a textbook.`;

function send(res, status, msg) { res.statusCode = status; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ error: msg })); }

function jwtPayload(token) {
  try { return JSON.parse(Buffer.from(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")); } catch (e) { return {}; }
}

async function sb(path, token) {
  const r = await fetch(process.env.SUPABASE_URL.replace(/\/$/, "") + path, { headers: { apikey: process.env.SUPABASE_ANON_KEY, Authorization: "Bearer " + token } });
  return r.ok ? r.json() : null;
}

async function clientContext(token, clientId) {
  const q = clientId ? "&id=eq." + encodeURIComponent(clientId) : "";
  const clients = await sb("/rest/v1/clients?select=id,full_name&limit=1" + q, token);
  if (!clients || !clients.length) return "";
  const c = clients[0], id = encodeURIComponent(c.id);
  const [workouts, goals, targets] = await Promise.all([
    sb(`/rest/v1/workouts?select=performed_on,title,notes,workout_sets(exercise,reps,weight,unit,rpe)&client_id=eq.${id}&order=performed_on.desc&limit=5`, token),
    sb(`/rest/v1/goals?select=title,start_value,current_value,target_value,unit,due_on,status&client_id=eq.${id}`, token),
    sb(`/rest/v1/nutrition_targets?select=calories,protein_g,carbs_g,fat_g,notes&client_id=eq.${id}`, token),
  ]);
  return `\n\nClient data (from the coaching app, for ${c.full_name}):\n` + JSON.stringify({ recent_workouts: workouts || [], goals: goals || [], nutrition_targets: (targets || [])[0] || null });
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, "Use POST.");
  if (!process.env.ANTHROPIC_API_KEY) return send(res, 503, "Milo isn't switched on yet. Add ANTHROPIC_API_KEY in Vercel.");
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) return send(res, 503, "Supabase is not set up yet.");

  // who is asking: a real, signed-in user who passed the authenticator step
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return send(res, 401, "Log in to ask Milo.");
  const user = await sb("/auth/v1/user", token);
  if (!user || !user.id) return send(res, 401, "Your session expired. Log in again.");
  if (jwtPayload(token).aal !== "aal2") return send(res, 401, "Enter your authenticator code to ask Milo.");

  const now = Date.now(), list = (hits.get(user.id) || []).filter((t) => now - t < 3600e3);
  if (list.length >= HOURLY_LIMIT) return send(res, 429, "Milo needs a breather. Try again in a bit.");
  list.push(now); hits.set(user.id, list);

  let body = req.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const raw = Array.isArray(body && body.messages) ? body.messages.slice(-MAX_TURNS) : [];
  const messages = raw.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") return send(res, 400, "Ask Milo a question.");

  const context = await clientContext(token, typeof body.client_id === "string" ? body.client_id : null).catch(() => "");

  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  try {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }, { type: "text", text: "Today is " + new Date().toDateString() + "." + context }],
      messages,
    });
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") res.write(event.delta.text);
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") res.write("\n\nI can't help with that one. Please message Emerson directly.");
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) res.write("Milo is busy right now. Try again in a minute.");
    else if (error instanceof Anthropic.AuthenticationError) res.write("Milo's API key isn't valid. Emerson needs to check ANTHROPIC_API_KEY in Vercel.");
    else if (error instanceof Anthropic.APIError) res.write("Milo couldn't answer (error " + error.status + "). Try again.");
    else res.write("Milo couldn't answer just now. Try again.");
  }
  res.end();
};
