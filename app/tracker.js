// form.ai: the AI form tracker. Runs Google's MediaPipe pose model in the browser, so videos are
// analyzed on the client's own device; no video goes to a third party and nothing is used for training.
// analyze() returns keypoints + measurements; compute() recalculates them (after rig corrections);
// mountPlayer() draws the rig on playback and hosts Configure Rig.
import { FilesetResolver, PoseLandmarker } from "/app/vendor/mediapipe/vision_bundle.mjs";

const BASE = "/app/vendor/mediapipe";
const SAMPLE_FPS = 15;
const MAX_SECONDS = 60;

// Exercise library, grouped by the 7 major movements (The Emerson Formula) and common accessories.
// joint: the angle that drives the rep (elbow, shoulder, hip, knee). ecc: does it "open" or "close" while
// lowering. plane: main plane of motion. hold: isometric/carry (no reps; measures position and stability).
// full: angle that counts as full range at the start of each lift (null = no verdict; default per joint).
const L = (joint, ecc, plane, extra) => Object.assign({ joint, ecc, plane }, extra || {});
const GROUPS = {
  "Squat": {
    "Squat": L("knee", "close", "sagittal"), "Back squat": L("knee", "close", "sagittal"), "Front squat": L("knee", "close", "sagittal"),
    "Goblet squat": L("knee", "close", "sagittal"), "Box squat": L("knee", "close", "sagittal"), "Hack squat": L("knee", "close", "sagittal"),
    "Leg press": L("knee", "close", "sagittal"), "Smith machine squat": L("knee", "close", "sagittal"), "Zercher squat": L("knee", "close", "sagittal"),
    "Overhead squat": L("knee", "close", "sagittal"), "Sumo squat": L("knee", "close", "frontal"), "Pistol squat": L("knee", "close", "sagittal"),
    "Belt squat": L("knee", "close", "sagittal"), "Wall sit": L("knee", "close", "sagittal", { hold: true }),
  },
  "Hip hinge": {
    "Deadlift / hinge": L("hip", "close", "sagittal"), "Conventional deadlift": L("hip", "close", "sagittal"), "Sumo deadlift": L("hip", "close", "sagittal"),
    "Romanian deadlift": L("hip", "close", "sagittal", { full: 110 }), "Stiff-leg deadlift": L("hip", "close", "sagittal", { full: 110 }),
    "Trap bar deadlift": L("hip", "close", "sagittal"), "Single-leg RDL": L("hip", "close", "sagittal", { full: 110 }), "Good morning": L("hip", "close", "sagittal", { full: 110 }),
    "Rack pull": L("hip", "close", "sagittal", { full: null }), "Kettlebell swing": L("hip", "close", "sagittal", { full: 110 }),
    "Hip thrust": L("hip", "close", "sagittal", { full: 110 }), "Glute bridge": L("hip", "close", "sagittal", { full: 130 }),
    "Back extension": L("hip", "close", "sagittal", { full: 110 }), "Cable pull-through": L("hip", "close", "sagittal", { full: 110 }),
  },
  "Horizontal push": {
    "Bench press": L("elbow", "close", "sagittal"), "Incline bench press": L("elbow", "close", "sagittal"), "Decline bench press": L("elbow", "close", "sagittal"),
    "Dumbbell bench press": L("elbow", "close", "sagittal"), "Incline dumbbell press": L("elbow", "close", "sagittal"), "Close-grip bench press": L("elbow", "close", "sagittal"),
    "Floor press": L("elbow", "close", "sagittal", { full: 100 }), "Machine chest press": L("elbow", "close", "sagittal"), "Push-up": L("elbow", "close", "sagittal"),
    "Incline push-up": L("elbow", "close", "sagittal"), "Dip": L("elbow", "close", "sagittal"), "Landmine press": L("elbow", "close", "sagittal"),
    "Dumbbell fly": L("shoulder", "open", "transverse", { full: null }), "Cable fly": L("shoulder", "open", "transverse", { full: null }), "Pec deck": L("shoulder", "open", "transverse", { full: null }),
  },
  "Vertical push": {
    "Overhead press": L("elbow", "close", "frontal"), "Seated dumbbell press": L("elbow", "close", "frontal"), "Arnold press": L("elbow", "close", "multiplanar"),
    "Push press": L("elbow", "close", "frontal"), "Machine shoulder press": L("elbow", "close", "frontal"), "Z press": L("elbow", "close", "frontal"),
    "Pike push-up": L("elbow", "close", "sagittal"), "Handstand push-up": L("elbow", "close", "sagittal"),
  },
  "Horizontal pull": {
    "Row": L("elbow", "open", "sagittal"), "Barbell row": L("elbow", "open", "sagittal"), "Pendlay row": L("elbow", "open", "sagittal"),
    "Dumbbell row": L("elbow", "open", "sagittal"), "Chest-supported row": L("elbow", "open", "sagittal"), "Seated cable row": L("elbow", "open", "sagittal"),
    "T-bar row": L("elbow", "open", "sagittal"), "Inverted row": L("elbow", "open", "sagittal"), "Machine row": L("elbow", "open", "sagittal"),
    "Face pull": L("elbow", "open", "transverse", { full: null }), "Reverse fly": L("shoulder", "close", "transverse", { full: null }),
  },
  "Vertical pull": {
    "Pull-up / pulldown": L("elbow", "open", "frontal"), "Pull-up": L("elbow", "open", "frontal"), "Chin-up": L("elbow", "open", "sagittal"),
    "Lat pulldown": L("elbow", "open", "frontal"), "Close-grip pulldown": L("elbow", "open", "sagittal"), "Assisted pull-up": L("elbow", "open", "frontal"),
    "Straight-arm pulldown": L("shoulder", "open", "sagittal", { full: null }), "Pullover": L("shoulder", "open", "sagittal", { full: null }),
  },
  "Core stability": {
    "Plank": L("hip", "close", "sagittal", { hold: true }), "Side plank": L("hip", "close", "frontal", { hold: true }), "Hollow hold": L("hip", "close", "sagittal", { hold: true }),
    "Dead bug": L("hip", "open", "sagittal", { full: null }), "Hanging leg raise": L("hip", "open", "sagittal", { full: null }), "Hanging knee raise": L("hip", "open", "sagittal", { full: null }),
    "Ab wheel rollout": L("shoulder", "open", "sagittal", { full: null }), "Sit-up": L("hip", "open", "sagittal", { full: null }), "Cable crunch": L("hip", "open", "sagittal", { full: null }),
    "Pallof press": L("elbow", "close", "transverse", { hold: true }), "Russian twist": L("hip", "close", "transverse", { full: null }), "Bird dog": L("hip", "close", "sagittal", { full: null }),
  },
  "Lunge / single leg": {
    "Lunge / split squat": L("knee", "close", "sagittal"), "Forward lunge": L("knee", "close", "sagittal"), "Reverse lunge": L("knee", "close", "sagittal"),
    "Walking lunge": L("knee", "close", "sagittal"), "Bulgarian split squat": L("knee", "close", "sagittal"), "Step-up": L("knee", "close", "sagittal", { full: null }),
    "Lateral lunge": L("knee", "close", "frontal"), "Curtsy lunge": L("knee", "close", "multiplanar"),
  },
  "Legs (isolation)": {
    "Leg extension": L("knee", "close", "sagittal", { full: 100 }), "Lying leg curl": L("knee", "open", "sagittal", { full: 160 }), "Seated leg curl": L("knee", "open", "sagittal", { full: null }),
    "Nordic curl": L("knee", "open", "sagittal", { full: null }),
  },
  "Arms": {
    "Biceps curl": L("elbow", "open", "sagittal", { drift: true }), "Hammer curl": L("elbow", "open", "sagittal", { drift: true }), "Preacher curl": L("elbow", "open", "sagittal", { full: 160 }),
    "Incline dumbbell curl": L("elbow", "open", "sagittal", { drift: true }), "Cable curl": L("elbow", "open", "sagittal", { drift: true }), "Concentration curl": L("elbow", "open", "sagittal", { full: 160 }),
    "EZ-bar curl": L("elbow", "open", "sagittal", { drift: true }), "Spider curl": L("elbow", "open", "sagittal", { full: 160 }),
    "Triceps extension": L("elbow", "close", "sagittal", { drift: true }), "Triceps pushdown": L("elbow", "close", "sagittal", { drift: true, full: 100 }),
    "Overhead triceps extension": L("elbow", "close", "sagittal", { drift: true }), "Skull crusher": L("elbow", "close", "sagittal", { drift: true }),
    "Triceps kickback": L("elbow", "close", "sagittal", { drift: true, full: 100 }),
  },
  "Shoulders": {
    "Lateral raise": L("shoulder", "close", "frontal"), "Cable lateral raise": L("shoulder", "close", "frontal"), "Front raise": L("shoulder", "close", "sagittal"),
    "Upright row": L("shoulder", "close", "frontal", { full: null }), "Y-raise": L("shoulder", "close", "multiplanar", { full: null }),
  },
  "Carries & power": {
    "Farmer's carry": L("hip", "close", "frontal", { hold: true }), "Suitcase carry": L("hip", "close", "frontal", { hold: true }), "Overhead carry": L("elbow", "close", "frontal", { hold: true }),
    "Power clean": L("hip", "close", "sagittal", { full: null }), "Hang clean": L("hip", "close", "sagittal", { full: null }), "Thruster": L("knee", "close", "sagittal"),
    "Wall ball": L("knee", "close", "sagittal"), "Box jump": L("knee", "close", "sagittal", { full: null }), "Jump squat": L("knee", "close", "sagittal", { full: null }),
  },
};
export const EXERCISES = {}, EXERCISE_GROUPS = {};
Object.keys(GROUPS).forEach((g) => { EXERCISE_GROUPS[g] = Object.keys(GROUPS[g]); Object.keys(GROUPS[g]).forEach((n) => { EXERCISES[n] = Object.assign({ group: g }, GROUPS[g][n]); }); });
export const PERSPECTIVES = { front: "Front", rear: "Rear", left: "Left lateral", right: "Right lateral", oblique: "Oblique / diagonal" };
export const PLANES = { sagittal: "Sagittal", frontal: "Frontal (coronal)", transverse: "Transverse", multiplanar: "Multiplanar" };
// How well a 2D camera view can measure motion in each plane.
const FIT = {
  sagittal: { left: "good", right: "good", oblique: "fair", front: "poor", rear: "poor" },
  frontal: { front: "good", rear: "good", oblique: "fair", left: "poor", right: "poor" },
  transverse: { front: "poor", rear: "poor", left: "poor", right: "poor", oblique: "poor" },
  multiplanar: { front: "fair", rear: "fair", left: "fair", right: "fair", oblique: "fair" },
};
const ADVICE = {
  sagittal: "Film from the side (left or right lateral) at hip height.",
  frontal: "Film from directly in front or behind.",
  transverse: "Rotation can't be measured reliably from one 2D video. Treat these angles as estimates.",
  multiplanar: "Film from a 45° diagonal, or record one clip from the side and one from the front.",
};
export function fit(plane, persp) { return (FIT[plane] || FIT.sagittal)[persp] || "fair"; }

const JOINT_NAME = { elbow: "Elbow", knee: "Knee", hip: "Hip", shoulder: "Shoulder" };
// MediaPipe landmark indices, [left, right]
const IDX = { ear: [7, 8], sh: [11, 12], el: [13, 14], wr: [15, 16], hip: [23, 24], kn: [25, 26], an: [27, 28] };
export const KEYS = ["ear", "sh", "el", "wr", "hip", "kn", "an"];
const KEY_NAME = { ear: "head", sh: "shoulder", el: "elbow", wr: "wrist", hip: "hip", kn: "knee", an: "ankle" };
const TRIPLE = { elbow: ["sh", "el", "wr"], knee: ["hip", "kn", "an"], hip: ["sh", "hip", "kn"], shoulder: ["hip", "sh", "el"] };
const BONES = [["ear", "sh"], ["sh", "hip"], ["sh", "el"], ["el", "wr"], ["hip", "kn"], ["kn", "an"]];
const LOW_VIS = 5; // visibility stored 0-9; below this a joint is treated as hidden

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
const r4 = (n) => Math.round(n * 10000) / 10000;
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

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
  onProgress && onProgress(0, "Loading form.ai");
  const lm = await getLandmarker();

  const raw = [];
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
  if (found < raw.length * 0.5) throw new Error("form.ai couldn't find you in most of the video. Film with your whole body in frame.");

  // side nearest the camera (smaller z) for the joints that matter
  const tri = TRIPLE[cfg.joint];
  let zl = 0, zr = 0;
  raw.forEach((p) => { if (!p) return; tri.forEach((k) => { zl += p[IDX[k][0]].z; zr += p[IDX[k][1]].z; }); });
  const side = zl <= zr ? 0 : 1;

  // camera perspective: shoulder width relative to torso length tells front/rear from side-on
  const ratios = [], noseVis = [];
  raw.forEach((p) => { if (!p) return;
    const sw = Math.abs(p[11].x - p[12].x) * aspect;
    const torso = Math.hypot(((p[11].x + p[12].x) - (p[23].x + p[24].x)) / 2 * aspect, ((p[11].y + p[12].y) - (p[23].y + p[24].y)) / 2) || 1;
    ratios.push(sw / torso); noseVis.push(p[0].visibility || 0); });
  const ratio = median(ratios);
  const perspective = ratio < 0.3 ? (side ? "right" : "left") : ratio > 0.6 ? (median(noseVis) > 0.5 ? "front" : "rear") : "oblique";

  // per-frame points (normalized x,y) and visibility (0-9); gaps filled from neighbours
  let pts = raw.map((p) => p ? KEYS.map((k) => { const q = p[IDX[k][side]]; return [q.x, q.y]; }) : null);
  const vis = raw.map((p) => p ? KEYS.map((k) => Math.round(Math.max(0, Math.min(1, p[IDX[k][side]].visibility || 0)) * 9)) : KEYS.map(() => 0));
  for (let i = 0; i < pts.length; i++) if (!pts[i]) {
    let a = i - 1; while (a >= 0 && !pts[a]) a--;
    let b = i + 1; while (b < pts.length && !pts[b]) b++;
    pts[i] = a < 0 ? pts[b] : b >= pts.length ? pts[a] : pts[a].map((q, j) => [(q[0] + pts[b][j][0]) / 2, (q[1] + pts[b][j][1]) / 2]);
  }
  // weighted 5-frame smoothing (1-2-3-2-1) to remove jitter without lagging the movement
  const W = [1, 2, 3, 2, 1];
  pts = pts.map((_, i) => KEYS.map((__, j) => [0, 1].map((d) => { let s = 0, n = 0; for (let o = -2; o <= 2; o++) { const k = i + o; if (k < 0 || k >= pts.length) continue; s += pts[k][j][d] * W[o + 2]; n += W[o + 2]; } return r4(s / n); })));

  return compute({
    v: 2, exercise, joint: cfg.joint, fps: SAMPLE_FPS, side: side ? "right" : "left", duration: r1(duration), aspect: Math.round(aspect * 1000) / 1000,
    perspective, perspective_auto: perspective, plane: cfg.plane, found: Math.round(found / raw.length * 100), frames: pts, vis,
  });
}

// (Re)calculates angles, reps, tempo, confidence and observations from t.frames. Used after
// analysis and after Configure Rig corrections, so measurements always match the rig shown.
export function compute(t) {
  const cfg = EXERCISES[t.exercise] || EXERCISES["Biceps curl"], fps = t.fps, aspect = t.aspect;
  const tri = TRIPLE[cfg.joint], pts = t.frames, P = (i, k) => pts[i][KEYS.indexOf(k)];
  const plane = t.plane || cfg.plane, persp = t.perspective || "left", fitness = fit(plane, persp);

  const rawAng = pts.map((_, i) => angle(P(i, tri[0]), P(i, tri[1]), P(i, tri[2]), aspect));
  // a joint angle can't change ~700°/s between frames; frequent jumps mean the rig lost the joint
  let jumps = 0; for (let i = 1; i < rawAng.length; i++) if (Math.abs(rawAng[i] - rawAng[i - 1]) > 45 * 15 / fps) jumps++;
  const jumpy = jumps > Math.max(1, rawAng.length * 0.04);
  const ang = smooth(rawAng, 2);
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
    const seg = [r1(a.i / fps), r1(b.i / fps)];
    ((opening && cfg.ecc === "open") || (!opening && cfg.ecc === "close") ? ecc : con).push(seg);
  }
  const maxes = ext.filter((e) => e.type === "max").map((e) => ang[e.i]);
  const mins = ext.filter((e) => e.type === "min").map((e) => ang[e.i]);
  const avg = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  const dur = (segs) => avg(segs.map((s) => s[1] - s[0]));
  const range = (a) => { const s = a.slice().sort((x, y) => x - y), q = (f) => s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))]; return [q(0.1), q(0.9)]; };

  // confidence: how visible the measured joints were, how often a body was found, and whether the camera suits the plane
  const ti = tri.map((k) => KEYS.indexOf(k));
  let vs = 0, vn = 0; const hidden = {};
  (t.vis || []).forEach((f) => ti.forEach((j) => { vs += f[j]; vn++; if (f[j] < LOW_VIS) hidden[KEYS[j]] = (hidden[KEYS[j]] || 0) + 1; }));
  const visibility = vn ? Math.round(vs / vn / 9 * 100) : 80;
  const score = 0.5 * visibility / 100 + 0.3 * (t.found ?? 100) / 100 + 0.2 * ({ good: 1, fair: 0.6, poor: 0.2 }[fitness]);
  let confidence = fitness === "poor" ? "low" : score >= 0.78 ? "high" : score >= 0.6 ? "medium" : "low";
  if (jumpy) confidence = confidence === "high" ? "medium" : "low";
  const nFrames = (t.vis || []).length || 1;
  const hiddenJoints = Object.keys(hidden).filter((k) => hidden[k] > nFrames * 0.2).map((k) => KEY_NAME[k]);

  const sets = (con || []).length + (ecc || []).length;
  const metrics = {
    reps: ecc.length,
    eccentric_s: dur(ecc) != null ? r1(dur(ecc)) : null,
    concentric_s: dur(con) != null ? r1(dur(con)) : null,
    tut_s: sets ? r1([...ecc, ...con].reduce((s, x) => s + x[1] - x[0], 0)) : null,
    angle_min: mins.length ? Math.round(avg(mins)) : Math.round(Math.min(...ang)),
    angle_max: maxes.length ? Math.round(avg(maxes)) : Math.round(Math.max(...ang)),
    lean: range(lean).map(Math.round),
    drift: cfg.drift ? Math.round(range(upper)[1] - range(upper)[0]) : null,
    visibility, confidence, fit: fitness, hidden: hiddenJoints,
  };
  metrics.rom = metrics.angle_max - metrics.angle_min;

  metrics.jumps = jumps; metrics.jumpy = jumpy;
  if (cfg.hold) return holdResult(t, cfg, ang, lean, metrics, fitness, plane, persp, hiddenJoints, jumpy);
  const reps = repVerdicts(cfg, ang, con, fps);
  const J = JOINT_NAME[cfg.joint], F = [], est = fitness === "poor" ? " (estimate)" : "";
  F.push(`${metrics.reps} rep${metrics.reps === 1 ? "" : "s"} detected.`);
  if (metrics.eccentric_s != null) F.push(`Lowering phase averages ${metrics.eccentric_s} s. ` + (metrics.eccentric_s < 1.5 ? "That's quick; 2–3 seconds keeps tension on the muscle." : "Good control."));
  if (metrics.concentric_s != null) F.push(`Lifting phase averages ${metrics.concentric_s} s.`);
  if (metrics.tut_s != null) F.push(`Estimated time under tension: ${metrics.tut_s} s.`);
  F.push(`${J} angle moves between ${metrics.angle_min}° and ${metrics.angle_max}° (range of motion ${metrics.rom}°)${est}.` +
    (fitness !== "poor" && cfg.joint === "elbow" && cfg.ecc === "open" && metrics.angle_max < 170 ? " The arm doesn't fully straighten at the bottom." : "") +
    (fitness !== "poor" && cfg.joint === "knee" && metrics.angle_min > 100 ? " Depth stops above parallel." : ""));
  if (fitness !== "poor" && !jumpy) reps.forEach((r, i) => { if (r.label) F.push(`Rep ${i + 1}: ${r.full ? "full" : "near-full"} ${r.label.toLowerCase()} (${r.angle}°).`); });
  if (confidence !== "low" && metrics.lean[1] - metrics.lean[0] > 10) F.push(`Torso angle changes ${metrics.lean[1] - metrics.lean[0]}° during the set, which usually means momentum is helping.`);
  if (confidence !== "low" && metrics.drift != null && metrics.drift > 15) F.push(`Upper arm drifts about ${metrics.drift}° during the set. Keep the elbows pinned.`);
  if (jumpy) F.push(`The ${J.toLowerCase()} point jumped between frames ${jumps} times, so form.ai probably lost the joint at moments. Check the rig with Configure Rig or film again with the joint in clear view.`);
  if (hiddenJoints.length) F.push(`Hard to see: ${hiddenJoints.join(", ")}. Measurements involving ${hiddenJoints.length > 1 ? "these joints" : "this joint"} are less reliable.`);
  if (fitness === "poor") F.push(`This camera angle (${PERSPECTIVES[persp]}) can't measure ${PLANES[plane].toLowerCase()}-plane movement reliably. ${ADVICE[plane]}`);
  else if (fitness === "fair") F.push(`Camera angle is usable but not ideal. ${ADVICE[plane]}`);

  return Object.assign(t, { plane, angles: ang.map(Math.round), eccentric: ecc, concentric: con, reps, metrics, findings: F });
}

// Holds and carries: no reps. Reports how long the position is held and how steady the joint and torso stay.
function holdResult(t, cfg, ang, lean, metrics, fitness, plane, persp, hidden, jumpy) {
  const J = JOINT_NAME[cfg.joint], s = ang.slice().sort((a, b) => a - b), q = (f) => Math.round(s[Math.round(f * (s.length - 1))]);
  const avg = Math.round(ang.reduce((a, b) => a + b, 0) / ang.length), spread = q(0.9) - q(0.1), leanSpread = metrics.lean[1] - metrics.lean[0];
  Object.assign(metrics, { reps: 0, eccentric_s: null, concentric_s: null, tut_s: t.duration, hold: true, angle_avg: avg, angle_spread: spread });
  const F = [`Held for about ${t.duration} s.`, `${J} angle averages ${avg}° and stays within ${spread}° (10th–90th percentile)${fitness === "poor" ? " (estimate)" : ""}.`];
  F.push(spread <= 8 ? "Very steady position." : spread <= 15 ? "Mostly steady, with some movement." : "The position shifts noticeably during the hold.");
  if (metrics.confidence !== "low" && leanSpread > 8) F.push(`Torso angle changes ${leanSpread}° during the hold.`);
  if (jumpy) F.push(`The ${J.toLowerCase()} point jumped between frames, so form.ai probably lost the joint at moments.`);
  if (hidden.length) F.push(`Hard to see: ${hidden.join(", ")}.`);
  if (fitness === "poor") F.push(`This camera angle (${PERSPECTIVES[persp]}) can't measure ${PLANES[plane].toLowerCase()}-plane position reliably. ${ADVICE[plane]}`);
  return Object.assign(t, { plane, angles: ang.map(Math.round), eccentric: [], concentric: [], reps: [], metrics, findings: F });
}

// Full range check at the start of each lift. Elbow pulls (curls, rows): the arm must be fully straight (>= 170°, allowing for tracking error).
// Presses and squats: depth at the bottom (elbow <= 90°, knee <= 90°, hip <= 100°).
const FULL = { open: { elbow: 170, shoulder: 165 }, close: { elbow: 90, knee: 90, hip: 100, shoulder: 30 } };
function repVerdicts(cfg, ang, con, fps) {
  return (con || []).map(([a, b]) => {
    const i = Math.round(a * fps), win = ang.slice(Math.max(0, i - 3), i + 4);
    const open = cfg.ecc === "open", angle = Math.round(open ? Math.max(...win) : Math.min(...win)), lim = "full" in cfg ? cfg.full : FULL[cfg.ecc][cfg.joint];
    if (lim == null) return { start: a, end: b, angle, full: null, label: "" };
    const full = open ? angle >= lim : angle <= lim;
    return { start: a, end: b, angle, full, label: open ? "Extension" : "Depth" };
  });
}

// Player with rig overlay, rig toggle and Configure Rig. opts.onSave(tracking) persists corrections.
export function mountPlayer(container, src, tracking, opts = {}) {
  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props || {}); kids.forEach((k) => k != null && n.append(k)); return n; };
  const slow = opts.slow ?? 0.3;
  if (tracking && tracking.frames && !(tracking.metrics && tracking.metrics.confidence)) compute(tracking);
  const wrap = el("div", { className: "player" });
  const video = el("video", { src, muted: true, playsInline: true, loop: true, controls: true, preload: "auto" });
  video.setAttribute("playsinline", "");
  const canvas = el("canvas");
  const hud = el("div", { className: "hud" });
  const phase = el("span"), deg = el("span");
  hud.append(phase, deg); wrap.append(video, canvas, hud);
  const banner = el("div", { className: "rig-verdict", hidden: true }); wrap.append(banner);
  const conf = el("div", { className: "rig-conf" }); wrap.append(conf);
  container.append(wrap);
  const ctx = canvas.getContext("2d");
  let slowOn = opts.slowNegatives !== false, show = true, editing = false;
  const RED = "#E12626", GREEN = "#1FA34A", AMBER = "#F5A524";
  const CHAIN = { elbow: [["hip", "sh"], ["sh", "el"], ["el", "wr"]], shoulder: [["hip", "sh"], ["sh", "el"], ["el", "wr"]], knee: [["sh", "hip"], ["hip", "kn"], ["kn", "an"]], hip: [["sh", "hip"], ["hip", "kn"], ["kn", "an"]] };
  const has = () => tracking && tracking.frames && tracking.frames.length;
  const inEcc = (t) => has() && tracking.eccentric.some(([a, b]) => t >= a && t <= b);
  const repAt = (t) => (tracking.reps || []).find((r) => t >= r.start && t <= r.end);
  const fiAt = (t) => Math.min(tracking.frames.length - 1, Math.max(0, t * tracking.fps));
  const isManual = (i, j) => tracking.manual && (tracking.manual[i] || 0) & (1 << j);
  function setConf() {
    if (!has()) { conf.hidden = true; return; }
    const m = tracking.metrics; conf.hidden = false;
    conf.className = "rig-conf " + m.confidence;
    conf.textContent = "Confidence " + m.confidence + " · " + PERSPECTIVES[tracking.perspective || "left"];
  }

  function size() { const r = video.getBoundingClientRect(), d = window.devicePixelRatio || 1; canvas.width = Math.max(1, Math.round(r.width * d)); canvas.height = Math.max(1, Math.round(r.height * d)); }
  function points(fi) {
    const i0 = Math.floor(fi), i1 = Math.min(tracking.frames.length - 1, i0 + 1), f = fi - i0, W = canvas.width, H = canvas.height, P = {};
    KEYS.forEach((k, j) => { const a = tracking.frames[i0][j], b = tracking.frames[i1][j]; P[k] = [(a[0] + (b[0] - a[0]) * f) * W, (a[1] + (b[1] - a[1]) * f) * H]; });
    return P;
  }
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!has()) { phase.textContent = tracking === null ? "No tracking" : "Tracking"; deg.hidden = true; banner.hidden = true; return; }
    const t = video.currentTime, fi = editing ? cur : fiAt(t), i = Math.round(fi);
    const s = canvas.width / 420, P = points(fi);
    const vis = tracking.vis && tracking.vis[i];
    const rep = editing ? null : repAt(t), lifting = !!rep;
    const a = tracking.angles[i] ?? 0;
    deg.hidden = false; deg.textContent = `${JOINT_NAME[tracking.joint]} ${a}°`;
    const ecc = !editing && inEcc(t);
    phase.textContent = editing ? "Configure rig · frame " + (i + 1) + "/" + tracking.frames.length : tracking.metrics.hold ? "Hold" : ecc ? (slowOn ? `Lowering · ${slow}×` : "Lowering") : "Lifting";
    if (!editing) { const want = ecc && slowOn ? slow : 1; if (video.playbackRate !== want) video.playbackRate = want; }
    if (rep && rep.label && show && tracking.metrics.fit !== "poor" && !tracking.metrics.jumpy) {
      banner.hidden = false; banner.classList.toggle("ok", !!rep.full);
      banner.textContent = (rep.full ? "✓ Full " : "✕ Near-full ") + rep.label.toLowerCase() + " · " + rep.angle + "°";
    } else banner.hidden = true;
    if (!show && !editing) return;
    ctx.lineCap = "round";
    BONES.forEach(([p, q]) => { ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = 8 * s; ctx.beginPath(); ctx.moveTo(...P[p]); ctx.lineTo(...P[q]); ctx.stroke(); });
    const chain = (CHAIN[tracking.joint] || []).map((x) => x.join("-"));
    BONES.forEach(([p, q]) => {
      const hot = lifting && (chain.includes(p + "-" + q) || chain.includes(q + "-" + p));
      const low = vis && (vis[KEYS.indexOf(p)] < LOW_VIS || vis[KEYS.indexOf(q)] < LOW_VIS);
      ctx.setLineDash(low ? [6 * s, 6 * s] : []);
      ctx.strokeStyle = hot ? (rep && rep.full ? GREEN : RED) : "#fff"; ctx.lineWidth = (hot ? 4.5 : 3.5) * s; ctx.beginPath(); ctx.moveTo(...P[p]); ctx.lineTo(...P[q]); ctx.stroke();
    });
    ctx.setLineDash([]);
    KEYS.forEach((k, j) => {
      const man = isManual(i, j), low = vis && vis[j] < LOW_VIS && !man, r = (editing ? 9 : 7) * s;
      ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(...P[k], r, 0, 7); ctx.fill();
      if (low) { ctx.strokeStyle = RED; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.arc(...P[k], r - 2 * s, 0, 7); ctx.stroke(); }
      else { ctx.fillStyle = man ? AMBER : "#fff"; ctx.beginPath(); ctx.arc(...P[k], r - 3 * s, 0, 7); ctx.fill(); }
      if (editing && sel === j) { ctx.strokeStyle = AMBER; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.arc(...P[k], r + 4 * s, 0, 7); ctx.stroke(); }
    });
    const v = P[TRIPLE[tracking.joint][1]];
    ctx.font = `600 ${Math.round(15 * s)}px ui-monospace, Menlo, monospace`; const txt = a + "°", tw = ctx.measureText(txt).width;
    ctx.fillStyle = "rgba(0,0,0,.75)"; ctx.fillRect(v[0] + 12 * s, v[1] - 12 * s, tw + 12 * s, 24 * s);
    ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(txt, v[0] + 18 * s, v[1]);
  }
  function loop() { draw(); if (!video.paused) (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(loop) : requestAnimationFrame(loop)); }
  video.addEventListener("play", loop); video.addEventListener("seeked", draw); video.addEventListener("timeupdate", () => { if (video.paused) draw(); });
  video.addEventListener("loadeddata", () => { size(); draw(); });
  window.addEventListener("resize", () => { size(); draw(); });

  // ------------------------------------------------------------ toolbar + Configure Rig
  const bar = el("div", { className: "rig-bar" });
  const toggle = el("button", { type: "button", className: "btn ghost small", textContent: "Hide rig" });
  toggle.onclick = () => { show = !show; toggle.textContent = show ? "Hide rig" : "Show rig"; draw(); };
  const legend = el("span", { className: "rig-legend" }, el("i", { className: "auto" }), "AI", el("i", { className: "man" }), "Corrected", el("i", { className: "low" }), "Low confidence");
  bar.append(toggle);
  const cfgBtn = el("button", { type: "button", className: "btn small", textContent: "Configure Rig" });
  if (has()) bar.append(cfgBtn);
  bar.append(legend);
  container.append(bar);
  setConf();

  const panel = el("div", { className: "rig-config", hidden: true });
  container.append(panel);
  let cur = 0, sel = -1, mode = "joint", undo = [], dirty = false;
  const snap = () => JSON.stringify({ f: tracking.frames, m: tracking.manual || {}, p: tracking.perspective, pl: tracking.plane });
  const push = () => { undo.push(snap()); if (undo.length > 40) undo.shift(); dirty = true; };
  const scrub = el("input", { type: "range", min: 0, max: has() ? tracking.frames.length - 1 : 0, step: 1, value: 0, ariaLabel: "Frame" });
  const goTo = (i) => { cur = Math.max(0, Math.min(tracking.frames.length - 1, i)); scrub.value = cur; video.currentTime = Math.min(video.duration || 1e9, cur / tracking.fps); draw(); };
  scrub.oninput = () => goTo(+scrub.value);
  const btn = (text, fn, cls) => { const b = el("button", { type: "button", className: "btn ghost small " + (cls || ""), textContent: text }); b.onclick = fn; return b; };
  const modeJ = btn("Move a joint", () => setMode("joint")), modeR = btn("Move whole rig", () => setMode("rig"));
  function setMode(m) { mode = m; modeJ.classList.toggle("on", m === "joint"); modeR.classList.toggle("on", m === "rig"); }
  const scope = el("select", { ariaLabel: "Apply corrections to" }, el("option", { value: "near", textContent: "This moment (blends into nearby frames)" }), el("option", { value: "all", textContent: "Whole video" }));
  const persp = el("select", { ariaLabel: "Camera perspective" }, ...Object.keys(PERSPECTIVES).map((k) => el("option", { value: k, textContent: PERSPECTIVES[k] })));
  const plane = el("select", { ariaLabel: "Anatomical plane" }, ...Object.keys(PLANES).map((k) => el("option", { value: k, textContent: PLANES[k] })));
  const note = el("p", { className: "muted rig-note" });
  function syncSelects() {
    persp.value = tracking.perspective || "left"; plane.value = tracking.plane || "sagittal";
    const f = fit(plane.value, persp.value);
    note.textContent = (tracking.perspective_auto ? "Detected view: " + PERSPECTIVES[tracking.perspective_auto] + ". " : "") +
      (f === "good" ? "This view suits the selected plane." : f === "fair" ? "Usable view. " + ADVICE[plane.value] : "Unreliable for this plane. " + ADVICE[plane.value]);
  }
  persp.onchange = () => { push(); tracking.perspective = persp.value; recalc(); };
  plane.onchange = () => { push(); tracking.plane = plane.value; recalc(); };
  const field = (label, ctl) => el("label", { className: "f" }, label, ctl);

  // apply a per-joint delta (normalized units) to the current frame, blended into ±0.5 s, or to every frame
  function applyDelta(fn, joints) {
    const n = tracking.frames.length, R = scope.value === "all" ? Infinity : Math.round(tracking.fps * 0.5);
    tracking.manual = tracking.manual || {};
    for (let i = 0; i < n; i++) {
      const dist = Math.abs(i - cur); if (dist > R) continue;
      const w = R === Infinity ? 1 : 1 - dist / (R + 1);
      joints.forEach((j) => {
        const p = tracking.frames[i][j], q = fn(p, j, i);
        tracking.frames[i][j] = [r4(p[0] + (q[0] - p[0]) * w), r4(p[1] + (q[1] - p[1]) * w)];
        if (w >= 0.5) tracking.manual[i] = (tracking.manual[i] || 0) | (1 << j);
      });
    }
  }
  const ALL = KEYS.map((_, j) => j);
  function centroid() { const f = tracking.frames[cur]; return [f.reduce((s, p) => s + p[0], 0) / f.length, f.reduce((s, p) => s + p[1], 0) / f.length]; }
  function scaleBy(k) { push(); const c = centroid(); applyDelta((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k], ALL); recalc(); }
  function rotateBy(deg) {
    push(); const c = centroid(), a = deg * Math.PI / 180, asp = tracking.aspect, cs = Math.cos(a), sn = Math.sin(a);
    applyDelta((p) => { const x = (p[0] - c[0]) * asp, y = p[1] - c[1]; return [c[0] + (x * cs - y * sn) / asp, c[1] + x * sn + y * cs]; }, ALL); recalc();
  }
  function recalc() { compute(tracking); setConf(); syncSelects(); draw(); opts.onChange && opts.onChange(tracking); }

  // dragging on the canvas
  let drag = null;
  const norm = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r]; };
  canvas.addEventListener("pointerdown", (e) => {
    if (!editing) return;
    const [x, y, r] = norm(e), f = tracking.frames[cur];
    let best = -1, bd = 1e9; f.forEach((p, j) => { const d = Math.hypot((p[0] - x) * r.width, (p[1] - y) * r.height); if (d < bd) { bd = d; best = j; } });
    if (mode === "joint" && bd > 40) return;
    push(); sel = mode === "joint" ? best : -1; drag = { x, y, base: JSON.parse(JSON.stringify(tracking.frames)), man: JSON.parse(JSON.stringify(tracking.manual || {})) };
    canvas.setPointerCapture(e.pointerId); e.preventDefault(); draw();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const [x, y] = norm(e), dx = x - drag.x, dy = y - drag.y;
    tracking.frames = JSON.parse(JSON.stringify(drag.base)); tracking.manual = JSON.parse(JSON.stringify(drag.man));
    applyDelta((p) => [p[0] + dx, p[1] + dy], mode === "joint" ? [sel] : ALL); draw();
  });
  const end = () => { if (!drag) return; drag = null; recalc(); };
  canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);

  const saveBtn = btn("Save corrections", async () => {
    if (!opts.onSave) return;
    saveBtn.disabled = true; saveBtn.textContent = "Saving…";
    try { compute(tracking); tracking.corrected_at = new Date().toISOString(); await opts.onSave(tracking); dirty = false; saveBtn.textContent = "Saved ✓"; }
    catch (ex) { saveBtn.textContent = "Save corrections"; alert("Couldn't save: " + ex.message); }
    saveBtn.disabled = false; setTimeout(() => { if (!dirty) saveBtn.textContent = "Save corrections"; }, 1500);
  }, "solid");
  if (!opts.onSave) saveBtn.hidden = true;
  if (!opts.onSave) panel.append(el("p", { className: "muted rig-note", textContent: opts.lockedText || "This assessment is coach-verified, so changes here aren't saved." }));
  panel.append(
    el("div", { className: "rig-row" }, btn("◀", () => goTo(cur - 1)), scrub, btn("▶", () => goTo(cur + 1))),
    el("div", { className: "rig-row" }, modeJ, modeR, btn("Scale −", () => scaleBy(0.97)), btn("Scale +", () => scaleBy(1.03)), btn("Rotate ⟲", () => rotateBy(-3)), btn("Rotate ⟳", () => rotateBy(3))),
    field("Apply corrections to", scope),
    el("div", { className: "grid2 rig-selects" }, field("Camera perspective", persp), field("Anatomical plane", plane)), note,
    el("div", { className: "rig-row" },
      btn("Undo", () => { const s = undo.pop(); if (!s) return; const o = JSON.parse(s); tracking.frames = o.f; tracking.manual = o.m; tracking.perspective = o.p; tracking.plane = o.pl; recalc(); }),
      btn("Reset rig", () => { if (!tracking.auto_frames) return; push(); tracking.frames = JSON.parse(JSON.stringify(tracking.auto_frames)); tracking.manual = {}; tracking.perspective = tracking.perspective_auto || tracking.perspective; tracking.plane = (EXERCISES[tracking.exercise] || {}).plane || tracking.plane; recalc(); }),
      btn("Recalibrate", () => { recalc(); M_toast("Measurements recalculated from the current rig."); }),
      saveBtn, btn("Done", () => setEditing(false))));
  const M_toast = (msg) => (window.MSP && window.MSP.toast ? window.MSP.toast(msg) : null);

  function setEditing(on) {
    editing = on; panel.hidden = !on; cfgBtn.textContent = on ? "Close Configure Rig" : "Configure Rig";
    wrap.classList.toggle("editing", on); canvas.style.pointerEvents = on ? "auto" : "none"; canvas.style.touchAction = on ? "none" : "";
    video.controls = !on;
    if (on) { if (!tracking.auto_frames) tracking.auto_frames = JSON.parse(JSON.stringify(tracking.frames)); video.pause(); setMode("joint"); syncSelects(); goTo(Math.round(fiAt(video.currentTime))); }
    else { sel = -1; draw(); }
  }
  cfgBtn.onclick = () => setEditing(!editing);
  return { video, setSlow(on) { slowOn = on; draw(); }, configure: setEditing, tracking };
}
