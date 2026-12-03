// AI form tracker. Runs Google's MediaPipe pose model in the browser, so videos are
// analyzed on the client's own device before upload; no video goes to a third party.
// analyze() returns keypoints + measurements; mountPlayer() draws the rig on playback
// and slows the lowering (eccentric) phase.
import { FilesetResolver, PoseLandmarker } from "/app/vendor/mediapipe/vision_bundle.mjs";

const BASE = "/app/vendor/mediapipe";
const SAMPLE_FPS = 15;
const MAX_SECONDS = 60;

// joint: which angle drives the rep. ecc: does that angle "open" (increase) or "close" while lowering.
export const EXERCISES = {
  "Biceps curl": { joint: "elbow", ecc: "open", drift: true },
  "Hammer curl": { joint: "elbow", ecc: "open", drift: true },
  "Triceps extension": { joint: "elbow", ecc: "close", drift: true },
  "Bench press": { joint: "elbow", ecc: "close" },
  "Push-up": { joint: "elbow", ecc: "close" },
  "Overhead press": { joint: "elbow", ecc: "close" },
  "Row": { joint: "elbow", ecc: "open" },
  "Pull-up / pulldown": { joint: "elbow", ecc: "open" },
  "Lateral raise": { joint: "shoulder", ecc: "close" },
  "Squat": { joint: "knee", ecc: "close" },
  "Lunge / split squat": { joint: "knee", ecc: "close" },
  "Deadlift / hinge": { joint: "hip", ecc: "close" },
};
const JOINT_NAME = { elbow: "Elbow", knee: "Knee", hip: "Hip", shoulder: "Shoulder" };
// MediaPipe landmark indices, [left, right]
const IDX = { ear: [7, 8], sh: [11, 12], el: [13, 14], wr: [15, 16], hip: [23, 24], kn: [25, 26], an: [27, 28] };
const KEYS = ["ear", "sh", "el", "wr", "hip", "kn", "an"];
const TRIPLE = { elbow: ["sh", "el", "wr"], knee: ["hip", "kn", "an"], hip: ["sh", "hip", "kn"], shoulder: ["hip", "sh", "el"] };
const BONES = [["ear", "sh"], ["sh", "hip"], ["sh", "el"], ["el", "wr"], ["hip", "kn"], ["kn", "an"]];

let landmarkerPromise = null;
async function getLandmarker() {
  if (!landmarkerPromise) landmarkerPromise = (async () => {
    const fileset = await FilesetResolver.forVisionTasks(BASE + "/wasm");
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: BASE + "/pose_landmarker_full.task", delegate },
      runningMode: "VIDEO", numPoses: 1, minPoseDetectionConfidence: 0.4, minTrackingConfidence: 0.4 });
    try { return await PoseLandmarker.createFromOptions(fileset, opts("GPU")); }
    catch (e) { return await PoseLandmarker.createFromOptions(fileset, opts("CPU")); }
  })();
  return landmarkerPromise;
}

function angle(a, b, c, aspect) {
  const v1 = [(a[0] - b[0]) * aspect, a[1] - b[1]], v2 = [(c[0] - b[0]) * aspect, c[1] - b[1]];
  const d = Math.hypot(...v1) * Math.hypot(...v2) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180 / Math.PI;
}
function smooth(arr, w) {
  return arr.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - w); j <= Math.min(arr.length - 1, i + w); j++) { s += arr[j]; n++; } return s / n; });
}
const r1 = (n) => Math.round(n * 10) / 10;

function seek(video, t) {
  return new Promise((res) => { const done = () => { video.removeEventListener("seeked", done); res(); }; video.addEventListener("seeked", done); video.currentTime = t; });
}

// Recordings made in the browser (WebM) often report an unknown length until the end is
// read once; seeking far past the end makes the browser work it out.
async function fixDuration(video, hint) {
  if (isFinite(video.duration) && video.duration > 0) return video.duration;
  await new Promise((res) => { const done = () => { video.removeEventListener("durationchange", chk); res(); };
    const chk = () => { if (isFinite(video.duration)) done(); }; video.addEventListener("durationchange", chk); video.currentTime = 1e101; setTimeout(done, 4000); });
  return isFinite(video.duration) && video.duration > 0 ? video.duration : (hint || 0);
}

export async function analyze(file, exercise, onProgress, opts = {}) {
  const cfg = EXERCISES[exercise] || EXERCISES["Biceps curl"];
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = url;
  await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error("This video format can't be read in this browser. Try an MP4.")); });
  const duration = Math.min(await fixDuration(video, opts.duration), MAX_SECONDS);
  if (!duration) throw new Error("The video has no length.");
  const aspect = video.videoWidth / video.videoHeight;
  onProgress && onProgress(0, "Loading the tracker");
  const lm = await getLandmarker();

  const raw = []; let vis = 0, visN = 0;
  const total = Math.floor(duration * SAMPLE_FPS);
  // Copy each decoded frame to a canvas first: passing a just-seeked <video> can hand the model a stale or blank frame.
  const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
  const cx = canvas.getContext("2d", { willReadFrequently: true });
  for (let i = 0; i <= total; i++) {
    const t = i / SAMPLE_FPS;
    await seek(video, Math.min(t, duration - 0.01));
    if (video.requestVideoFrameCallback) await new Promise((res) => { let done = false; video.requestVideoFrameCallback(() => { done = true; res(); }); setTimeout(() => { if (!done) res(); }, 120); });
    cx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const r = lm.detectForVideo(canvas, Math.round(t * 1000) + 1);
    raw.push(r.landmarks && r.landmarks[0] ? r.landmarks[0] : null);
    if (i % 3 === 0) onProgress && onProgress(i / total, "Tracking frame " + i + " of " + total);
  }
  URL.revokeObjectURL(url);
  const found = raw.filter(Boolean).length;
  if (found < raw.length * 0.5) throw new Error("The tracker couldn't find you in most of the video. Film from the side with your whole body in frame.");

  // pick the side nearest the camera (smaller z) for the joints that matter
  const tri = TRIPLE[cfg.joint];
  let zl = 0, zr = 0;
  raw.forEach((p) => { if (!p) return; tri.forEach((k) => { zl += p[IDX[k][0]].z; zr += p[IDX[k][1]].z; }); });
  const side = zl <= zr ? 0 : 1;

  // per-frame points (normalized x,y), gaps filled from neighbours, lightly smoothed
  let pts = raw.map((p) => p ? KEYS.map((k) => { const q = p[IDX[k][side]]; vis += q.visibility || 0; visN++; return [q.x, q.y]; }) : null);
  for (let i = 0; i < pts.length; i++) if (!pts[i]) {
    let a = i - 1; while (a >= 0 && !pts[a]) a--;
    let b = i + 1; while (b < pts.length && !pts[b]) b++;
    pts[i] = a < 0 ? pts[b] : b >= pts.length ? pts[a] : pts[a].map((q, j) => [(q[0] + pts[b][j][0]) / 2, (q[1] + pts[b][j][1]) / 2]);
  }
  pts = pts.map((_, i) => KEYS.map((__, j) => [0, 1].map((d) => { let s = 0, n = 0; for (let k = Math.max(0, i - 1); k <= Math.min(pts.length - 1, i + 1); k++) { s += pts[k][j][d]; n++; } return s / n; })));
  const P = (i, k) => pts[i][KEYS.indexOf(k)];

  const ang = smooth(pts.map((_, i) => angle(P(i, tri[0]), P(i, tri[1]), P(i, tri[2]), aspect)), 2);
  const lean = smooth(pts.map((_, i) => Math.atan2((P(i, "sh")[0] - P(i, "hip")[0]) * aspect, P(i, "hip")[1] - P(i, "sh")[1]) * 180 / Math.PI), 4);
  const upper = smooth(pts.map((_, i) => Math.atan2((P(i, "el")[0] - P(i, "sh")[0]) * aspect, P(i, "el")[1] - P(i, "sh")[1]) * 180 / Math.PI), 4);

  // turning points with 25 degree hysteresis
  const ext = []; let dir = 0, lastI = 0;
  for (let i = 1; i < ang.length; i++) {
    if (dir >= 0 && ang[i] > ang[lastI]) { lastI = i; dir = 1; continue; }
    if (dir <= 0 && ang[i] < ang[lastI]) { lastI = i; dir = -1; continue; }
    if (Math.abs(ang[i] - ang[lastI]) >= 25) { ext.push({ i: lastI, type: dir > 0 ? "max" : "min" }); dir = -dir; lastI = i; }
  }
  ext.push({ i: lastI, type: dir > 0 ? "max" : "min" });
  const ecc = [], con = [];
  for (let k = 0; k + 1 < ext.length; k++) {
    const a = ext[k], b = ext[k + 1];
    if (Math.abs(ang[b.i] - ang[a.i]) < 25) continue;
    const opening = a.type === "min";
    const seg = [r1(a.i / SAMPLE_FPS), r1(b.i / SAMPLE_FPS)];
    ((opening && cfg.ecc === "open") || (!opening && cfg.ecc === "close") ? ecc : con).push(seg);
  }
  const maxes = ext.filter((e) => e.type === "max").map((e) => ang[e.i]);
  const mins = ext.filter((e) => e.type === "min").map((e) => ang[e.i]);
  const avg = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  const dur = (segs) => avg(segs.map((s) => s[1] - s[0]));
  // robust range: 10th to 90th percentile, so a few bad frames can't create a big swing
  const range = (a) => { const s = a.slice().sort((x, y) => x - y), q = (f) => s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))]; return [q(0.1), q(0.9)]; };

  const metrics = {
    reps: ecc.length,
    eccentric_s: dur(ecc) != null ? r1(dur(ecc)) : null,
    concentric_s: dur(con) != null ? r1(dur(con)) : null,
    angle_min: mins.length ? Math.round(avg(mins)) : Math.round(Math.min(...ang)),
    angle_max: maxes.length ? Math.round(avg(maxes)) : Math.round(Math.max(...ang)),
    lean: range(lean).map(Math.round),
    drift: cfg.drift ? Math.round(range(upper)[1] - range(upper)[0]) : null,
    visibility: Math.round(vis / Math.max(1, visN) * 100),
  };

  const reps = repVerdicts(cfg, ang, con, SAMPLE_FPS);
  const J = JOINT_NAME[cfg.joint], F = [];
  F.push(`${metrics.reps} rep${metrics.reps === 1 ? "" : "s"} detected.`);
  if (metrics.eccentric_s != null) F.push(`Lowering phase averages ${metrics.eccentric_s} s. ` + (metrics.eccentric_s < 1.5 ? "That's quick; 2–3 seconds keeps tension on the muscle." : "Good control."));
  if (metrics.concentric_s != null) F.push(`Lifting phase averages ${metrics.concentric_s} s.`);
  F.push(`${J} angle moves between ${metrics.angle_min}° and ${metrics.angle_max}°.` +
    (cfg.joint === "elbow" && cfg.ecc === "open" && metrics.angle_max < 170 ? " The arm doesn't fully straighten at the bottom." : "") +
    (cfg.joint === "knee" && metrics.angle_min > 100 ? " Depth stops above parallel." : ""));
  const confident = metrics.visibility >= 70;
  reps.forEach((r, i) => { if (r.label) F.push(`Rep ${i + 1}: ${r.full ? "full" : "near-full"} ${r.label.toLowerCase()} (${r.angle}°).`); });
  if (confident && metrics.lean[1] - metrics.lean[0] > 10) F.push(`Torso angle changes ${metrics.lean[1] - metrics.lean[0]}° during the set, which usually means momentum is helping.`);
  if (confident && metrics.drift != null && metrics.drift > 15) F.push(`Upper arm drifts about ${metrics.drift}° during the set. Keep the elbows pinned.`);
  if (metrics.visibility < 60) F.push("Tracking confidence is low. Film from the side with your whole body in frame.");

  return {
    v: 1, exercise, joint: cfg.joint, fps: SAMPLE_FPS, side: side ? "right" : "left", duration: r1(duration), aspect: Math.round(aspect * 1000) / 1000,
    frames: pts.map((f) => f.map((q) => [Math.round(q[0] * 10000) / 10000, Math.round(q[1] * 10000) / 10000])),
    angles: ang.map(Math.round), eccentric: ecc, concentric: con, reps, metrics, findings: F,
  };
}

// Full range check at the start of each lift. Elbow pulls (curls, rows): the arm must be fully straight (>= 170°, allowing for tracking error).
// Presses and squats: depth at the bottom (elbow <= 90°, knee <= 90°, hip <= 100°).
const FULL = { open: { elbow: 170, shoulder: 165 }, close: { elbow: 90, knee: 90, hip: 100, shoulder: 30 } };
function repVerdicts(cfg, ang, con, fps) {
  return (con || []).map(([a, b]) => {
    const i = Math.round(a * fps), win = ang.slice(Math.max(0, i - 3), i + 4);
    const open = cfg.ecc === "open", angle = Math.round(open ? Math.max(...win) : Math.min(...win)), lim = FULL[cfg.ecc][cfg.joint];
    if (lim == null) return { start: a, end: b, angle, full: null, label: "" };
    const full = open ? angle >= lim : angle <= lim;
    return { start: a, end: b, angle, full, label: open ? "Extension" : "Depth" };
  });
}

// Player with rig overlay. Slows playback to `slow` during lowering phases when enabled.
export function mountPlayer(container, src, tracking, opts = {}) {
  const slow = opts.slow ?? 0.3;
  const wrap = document.createElement("div"); wrap.className = "player";
  const video = document.createElement("video");
  Object.assign(video, { src, muted: true, playsInline: true, loop: true, controls: true, preload: "metadata" });
  video.setAttribute("playsinline", "");
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const phase = document.createElement("span"), deg = document.createElement("span");
  hud.append(phase, deg); wrap.append(video, canvas, hud); container.append(wrap);
  const ctx = canvas.getContext("2d");
  let slowOn = opts.slowNegatives !== false;
  const inEcc = (t) => tracking && tracking.eccentric.some(([a, b]) => t >= a && t <= b);
  const cfg = EXERCISES[tracking && tracking.exercise] || EXERCISES["Biceps curl"];
  const reps = tracking && tracking.frames ? (tracking.reps || repVerdicts(cfg, tracking.angles, tracking.concentric, tracking.fps)) : [];
  const repAt = (t) => reps.find((r) => t >= r.start && t <= r.end);
  const CHAIN = { elbow: [["hip", "sh"], ["sh", "el"], ["el", "wr"]], shoulder: [["hip", "sh"], ["sh", "el"], ["el", "wr"]], knee: [["sh", "hip"], ["hip", "kn"], ["kn", "an"]], hip: [["sh", "hip"], ["hip", "kn"], ["kn", "an"]] };
  const RED = "#E12626", GREEN = "#1FA34A";
  const banner = document.createElement("div"); banner.className = "rig-verdict"; banner.hidden = true; wrap.append(banner);

  function size() { const r = video.getBoundingClientRect(), d = window.devicePixelRatio || 1; canvas.width = Math.max(1, Math.round(r.width * d)); canvas.height = Math.max(1, Math.round(r.height * d)); }
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!tracking || !tracking.frames.length) { phase.textContent = "No tracking"; deg.hidden = true; return; }
    const t = video.currentTime, fi = Math.min(tracking.frames.length - 1, t * tracking.fps), i0 = Math.floor(fi), i1 = Math.min(tracking.frames.length - 1, i0 + 1), f = fi - i0;
    const W = canvas.width, H = canvas.height, s = W / 420;
    const P = {}; KEYS.forEach((k, j) => { const a = tracking.frames[i0][j], b = tracking.frames[i1][j]; P[k] = [(a[0] + (b[0] - a[0]) * f) * W, (a[1] + (b[1] - a[1]) * f) * H]; });
    ctx.lineCap = "round";
    BONES.forEach(([a, b]) => { ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = 8 * s; ctx.beginPath(); ctx.moveTo(...P[a]); ctx.lineTo(...P[b]); ctx.stroke(); });
    const rep = repAt(t), lifting = !!rep;
    const chain = (CHAIN[tracking.joint] || []).map((x) => x.join("-"));
    BONES.forEach(([a, b]) => { const hot = lifting && chain.includes(a + "-" + b) || lifting && chain.includes(b + "-" + a); ctx.strokeStyle = hot ? (rep && rep.full ? GREEN : RED) : "#fff"; ctx.lineWidth = (hot ? 4.5 : 3.5) * s; ctx.beginPath(); ctx.moveTo(...P[a]); ctx.lineTo(...P[b]); ctx.stroke(); });
    if (rep && rep.label) {
      banner.hidden = false; banner.classList.toggle("ok", !!rep.full);
      banner.textContent = (rep.full ? "✓ Full " : "✕ Near-full ") + rep.label.toLowerCase() + " · " + rep.angle + "°";
    } else banner.hidden = true;
    KEYS.forEach((k) => { ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(...P[k], 7 * s, 0, 7); ctx.fill(); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(...P[k], 4 * s, 0, 7); ctx.fill(); });
    const a = tracking.angles[Math.round(fi)] ?? 0, v = P[TRIPLE[tracking.joint][1]];
    ctx.font = `600 ${Math.round(15 * s)}px ui-monospace, Menlo, monospace`; const txt = a + "°", tw = ctx.measureText(txt).width;
    ctx.fillStyle = "rgba(0,0,0,.75)"; ctx.fillRect(v[0] + 12 * s, v[1] - 12 * s, tw + 12 * s, 24 * s);
    ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(txt, v[0] + 18 * s, v[1]);
    const ecc = inEcc(t);
    phase.textContent = ecc ? (slowOn ? `Lowering · ${slow}×` : "Lowering") : "Lifting";
    deg.hidden = false; deg.textContent = `${JOINT_NAME[tracking.joint]} ${a}°`;
    const want = ecc && slowOn ? slow : 1; if (video.playbackRate !== want) video.playbackRate = want;
  }
  function loop() { draw(); if (!video.paused) (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(loop) : requestAnimationFrame(loop)); }
  video.addEventListener("play", loop); video.addEventListener("seeked", draw);
  video.addEventListener("loadeddata", () => { size(); draw(); });
  window.addEventListener("resize", () => { size(); draw(); });
  return { video, setSlow(on) { slowOn = on; draw(); } };
}
