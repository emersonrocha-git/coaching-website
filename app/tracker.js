// PerfectForm.Ai: the AI form tracker. Runs Google's MediaPipe pose model in the browser, so videos are
// analyzed on the client's own device; no video goes to a third party and nothing is used for training.
// analyze() returns keypoints + measurements; compute() recalculates them (after rig corrections);
// mountPlayer() draws the rig on playback and hosts Configure Rig.
import { FilesetResolver, PoseLandmarker } from "/app/vendor/mediapipe/vision_bundle.mjs";

const BASE = "/app/vendor/mediapipe";
const SAMPLE_FPS = 30; // reads every frame of a 30 fps video, so fast reps and end positions aren't missed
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
    "Leg press": L("knee", "close", "sagittal", { lock: null }), "Smith machine squat": L("knee", "close", "sagittal"), "Zercher squat": L("knee", "close", "sagittal"),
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
    "Incline push-up": L("elbow", "close", "sagittal"), "Dip": L("elbow", "close", "sagittal", { target: 90 }), "Landmine press": L("elbow", "close", "sagittal"),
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
// Smart exercise entry: any name works. Library names match exactly; anything else is read for
// keywords (curl, press, squat, row, raise…) to decide which joint to measure. o.joint / o.target override.
const GUESS = [
  [/plank|hollow|wall sit|l-sit|dead hang|isometric|\bhold\b/, L("hip", "close", "sagittal", { hold: true })],
  [/carry|farmer|suitcase|yoke|walk\b/, L("hip", "close", "frontal", { hold: true })],
  [/(leg|hamstring|nordic|glute.?ham).*curl|curl.*(leg|hamstring)/, L("knee", "open", "sagittal", { full: null })],
  [/(leg|knee|quad).*extension|sissy/, L("knee", "close", "sagittal", { full: 100 })],
  [/calf|heel raise|tibialis|shrug|wrist|neck/, null],
  [/curl/, L("elbow", "open", "sagittal", { drift: true })],
  [/pushdown|push-down|kickback|skull|tricep|french press|jm press/, L("elbow", "close", "sagittal", { drift: true })],
  [/(leg|knee|toes).*raise|knee.?up|v-up|crunch|sit-?up|jackknife/, L("hip", "open", "sagittal", { full: null })],
  [/lateral raise|side raise|lat raise|y-raise|upright/, L("shoulder", "close", "frontal")],
  [/front raise|plate raise/, L("shoulder", "close", "sagittal")],
  [/rear delt|reverse fl|face pull/, L("shoulder", "close", "transverse", { full: null })],
  [/fly|flye|pec deck|crossover/, L("shoulder", "open", "transverse", { full: null })],
  [/pullover|straight.?arm/, L("shoulder", "open", "sagittal", { full: null })],
  [/deadlift|rdl|hinge|swing|thrust|bridge|good ?morning|pull.?through|hyperextension|back extension|clean|snatch/, L("hip", "close", "sagittal", { full: 110 })],
  [/squat|leg press|lunge|split|step.?up|pistol|thruster|wall ball|jump|sled|hack/, L("knee", "close", "sagittal")],
  [/row|pull.?up|chin|pulldown|pull.?down|muscle.?up/, L("elbow", "open", "sagittal")],
  [/\bdips?\b/, L("elbow", "close", "sagittal", { target: 90 })],
  [/overhead|shoulder press|military|arnold|push press|jerk|handstand|pike/, L("elbow", "close", "frontal")],
  [/press|push.?up|dip|bench|floor press/, L("elbow", "close", "sagittal")],
];
const UNI_ARM = /concentration|single[- ]?arm|one[- ]?arm|\b1[- ]?arm|unilateral/;
const UNI_LEG = /lunge|split|step.?up|pistol|single[- ]?leg|one[- ]?leg|\b1[- ]?leg|skater|curtsy|cossack|bulgarian|kickstand|staggered|unilateral/;
const JOINT_DEFAULT = { elbow: L("elbow", "close", "sagittal"), shoulder: L("shoulder", "close", "frontal"), hip: L("hip", "close", "sagittal"), knee: L("knee", "close", "sagittal") };
export function resolveExercise(name, o = {}) {
  const n = String(name || "").trim(), lc = n.toLowerCase();
  const key = Object.keys(EXERCISES).find((k) => k.toLowerCase() === lc);
  let cfg = key ? Object.assign({}, EXERCISES[key]) : null, how = key ? "library" : null;
  if (!cfg && lc) for (const [re, c] of GUESS) if (re.test(lc)) { if (c) { cfg = Object.assign({}, c); how = "guessed"; } else how = "unsupported"; break; }
  if (o.joint && JOINT_DEFAULT[o.joint] && (!cfg || cfg.joint !== o.joint)) { cfg = Object.assign({}, JOINT_DEFAULT[o.joint]); how = "manual"; }
  if (cfg && o.target !== undefined && o.target !== null && o.target !== "" && isFinite(+o.target)) cfg.target = Math.max(0, Math.min(180, Math.round(+o.target)));
  if (cfg) {
    delete cfg.group;
    // single-limb work: one arm at a time, or legs in a split stance / on one leg (left and right aren't compared within the set)
    if ((cfg.joint === "elbow" || cfg.joint === "shoulder") && UNI_ARM.test(lc)) cfg.uni = "arm";
    else if ((cfg.joint === "knee" || cfg.joint === "hip") && UNI_LEG.test(lc)) cfg.uni = "leg";
  }
  return { name: key || n, cfg, how };
}
export function describe(cfg) {
  if (!cfg) return "";
  return "Measures the " + JOINT_NAME[cfg.joint].toLowerCase() + (cfg.hold ? " · hold (no reps)" : " · lowering " + (cfg.ecc === "open" ? "straightens" : "bends") + " it") +
    " · " + PLANES[cfg.plane].toLowerCase() + " plane" + (cfg.target != null ? " · target " + cfg.target + "°" : "");
}

export const PERSPECTIVES = { front: "Front", rear: "Rear", left: "Left lateral", right: "Right lateral", oblique: "Oblique / diagonal" };
export const PLANES = { sagittal: "Sagittal", frontal: "Frontal (coronal)", transverse: "Transverse", multiplanar: "Multiplanar" };
// How well a 2D camera view can measure motion in each plane.
const FIT = {
  sagittal: { left: "good", right: "good", oblique: "fair", front: "fair", rear: "poor" },
  frontal: { front: "good", rear: "good", oblique: "fair", left: "poor", right: "poor" },
  transverse: { front: "poor", rear: "poor", left: "poor", right: "poor", oblique: "poor" },
  multiplanar: { front: "fair", rear: "fair", left: "fair", right: "fair", oblique: "fair" },
};
const ADVICE = {
  sagittal: "For the best rig, film facing the camera (front-on) at chest-to-hip height with your whole body in frame. Side-on also works.",
  frontal: "Film facing the camera (front-on) with your whole body in frame.",
  transverse: "Rotation can't be measured reliably from one 2D video. Treat these angles as estimates.",
  multiplanar: "Film facing the camera (front-on), or from a 45° diagonal, with your whole body in frame.",
};
export function fit(plane, persp) { return (FIT[plane] || FIT.sagittal)[persp] || "fair"; }

const JOINT_NAME = { elbow: "Elbow", knee: "Knee", hip: "Hip", shoulder: "Shoulder" };
// MediaPipe landmark indices, [left, right]
const IDX = { ear: [7, 8], sh: [11, 12], el: [13, 14], wr: [15, 16], hip: [23, 24], kn: [25, 26], an: [27, 28] };
export const KEYS = ["ear", "sh", "el", "wr", "hip", "kn", "an"];
const KEY_NAME = { ear: "head", sh: "shoulder", el: "elbow", wr: "wrist", hip: "hip", kn: "knee", an: "ankle" };
const TRIPLE = { elbow: ["sh", "el", "wr"], knee: ["hip", "kn", "an"], hip: ["sh", "hip", "kn"], shoulder: ["hip", "sh", "el"] };
const BONES = [["ear", "sh"], ["sh", "hip"], ["sh", "el"], ["el", "wr"], ["hip", "kn"], ["kn", "an"]];
// Only the body parts an exercise needs are tracked and drawn.
const PARTS = { elbow: ["sh", "el", "wr", "hip"], shoulder: ["hip", "sh", "el", "wr"], hip: ["sh", "hip", "kn", "an"], knee: ["sh", "hip", "kn", "an"] };
const REGIONS = { arms: [11, 12, 13, 14, 15, 16], torso: [11, 12, 23, 24], lower: [23, 24, 25, 26, 27, 28] };
const NEEDS = { elbow: ["arms"], shoulder: ["arms", "torso"], hip: ["torso", "lower"], knee: ["lower", "torso"] };
export const REGION_NAME = { arms: "Arms", torso: "Torso", lower: "Lower body" };
const LOW_VIS = 5; // visibility stored 0-9; below this a joint is treated as hidden

let clock = 0;
// A fresh landmarker per video: in video mode the model follows the person from frame to frame, so
// reusing one across videos can lock onto where the last person was. The model files stay cached.
let filesetPromise = null;
// Recorded videos are read with the heavy model: it holds a straight arm at 170–178° from the front where the
// full model reads ~160°, and it jitters a third as much. The live camera rig uses the faster full model.
const MODEL = BASE + "/pose_landmarker_heavy.task", MODEL_LIVE = BASE + "/pose_landmarker_full.task";
async function getLandmarker(mode = "VIDEO", model, poses = 1, minConf = 0.5) {
  if (!filesetPromise) filesetPromise = FilesetResolver.forVisionTasks(BASE + "/wasm");
  const fileset = await filesetPromise;
  const opts = (delegate) => ({ baseOptions: { modelAssetPath: model || MODEL, delegate }, runningMode: mode, numPoses: poses,
    minPoseDetectionConfidence: minConf, minPosePresenceConfidence: minConf, minTrackingConfidence: 0.5 });
  try { return await PoseLandmarker.createFromOptions(fileset, opts("GPU")); }
  catch (e) { return await PoseLandmarker.createFromOptions(fileset, opts("CPU")); }
}

// ------------------------------------------------------------------ geometry + signal helpers
// Points are stored for BOTH sides: frames[i] holds the 7 keys for the left side, then the 7 for the right.
// Older saved analyses (v5 and earlier) hold one side only (7 points); every function below handles both.
const NK = KEYS.length;
const SIDE = ["left", "right"];
const both = (t) => !!(t.frames && t.frames[0] && t.frames[0].length >= 2 * NK);
function sidesOf(t) { return both(t) ? [0, 1] : [t.side === "right" ? 1 : 0]; }
function offOf(t, sd) { return both(t) ? sd * NK : 0; }

function angle(a, b, c, aspect) {
  const v1 = [(a[0] - b[0]) * aspect, a[1] - b[1]], v2 = [(c[0] - b[0]) * aspect, c[1] - b[1]];
  const d = Math.hypot(...v1) * Math.hypot(...v2) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180 / Math.PI;
}
function angle3(A, B, C) {
  const u = [A[0] - B[0], A[1] - B[1], A[2] - B[2]], v = [C[0] - B[0], C[1] - B[1], C[2] - B[2]], d = Math.hypot(...u) * Math.hypot(...v) || 1;
  return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / d))) * 180 / Math.PI;
}
// 3D joint angle from picture positions (x, y) and model depth (z, already in picture units)
function fused(f, z, tri, off, aspect) {
  const Q = (key, m) => { const p = f[off + KEYS.indexOf(key)]; return [p[0] * aspect, p[1], z[m]]; };
  return angle3(Q(tri[0], 0), Q(tri[1], 1), Q(tri[2], 2));
}
function smooth(arr, w) {
  if (w < 1) return arr.slice();
  return arr.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - w); j <= Math.min(arr.length - 1, i + w); j++) { s += arr[j]; n++; } return s / n; });
}
// Mean distance (°) of an angle series from a 9-frame Savitzky-Golay (quadratic) fit: tracking noise.
// Clean movement under ~2 Hz passes the fit almost untouched, so this barely depends on movement speed.
const SG9 = [-21, 14, 39, 54, 59, 54, 39, 14, -21];
function noiseOf(x, skip) {
  let s = 0, c = 0;
  for (let i = 4; i < x.length - 4; i++) {
    if (skip && (skip(i - 4) || skip(i + 4) || skip(i))) continue;
    let f = 0; for (let k = 0; k < 9; k++) f += SG9[k] * x[i - 4 + k];
    s += Math.abs(x[i] - f / 231); c++;
  }
  return c ? Math.round(s / c * 100) / 100 : 0;
}
const r1 = (n) => Math.round(n * 10) / 10;
const r4 = (n) => Math.round(n * 10000) / 10000;
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const avg = (a) => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
const cv = (a) => { const m = avg(a); return a.length > 1 && m ? Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)) / Math.abs(m) * 100 : 0; };

// Spike removal: each sample is compared with what its neighbours predict (the midpoint of the two next to
// it, and straight-line extrapolations from either side). A sample far beyond the usual prediction error,
// and the worst in its neighbourhood, is dropped and bridged by the smoother. Unlike a moving median, this
// leaves sharp but real turnarounds (the bottom of a fast rep) alone.
function despike(x, k, floor) {
  const n = x.length, y = x.slice(); let removed = 0;
  const mid = (c) => { c.sort((a, b) => a - b); const h = c.length >> 1; return c.length % 2 ? c[h] : (c[h - 1] + c[h]) / 2; };
  for (let pass = 0; pass < 3; pass++) {
    const res = new Array(n).fill(null), v = (j) => (j >= 0 && j < n ? y[j] : null);
    for (let i = 0; i < n; i++) {
      if (y[i] == null) continue; const c = [];
      if (v(i - 1) != null && v(i + 1) != null) c.push((v(i - 1) + v(i + 1)) / 2);
      if (v(i - 1) != null && v(i - 2) != null) c.push(2 * v(i - 1) - v(i - 2));
      if (v(i + 1) != null && v(i + 2) != null) c.push(2 * v(i + 1) - v(i + 2));
      if (c.length >= 2) res[i] = y[i] - mid(c);
    }
    const abs = res.filter((r) => r != null).map(Math.abs); if (abs.length < 5) break;
    const sc = Math.max(floor, 1.4826 * mid(abs)); let hit = 0;
    for (let i = 0; i < n; i++) {
      const r = res[i]; if (r == null || Math.abs(r) <= k * sc) continue;
      let peak = true; for (let j = i - 2; j <= i + 2; j++) if (j !== i && res[j] != null && Math.abs(res[j]) > Math.abs(r)) peak = false;
      if (peak) { y[i] = null; hit++; }
    }
    removed += hit; if (!hit) break;
  }
  y.replaced = removed; return y;
}
// Constant-acceleration Kalman filter + Rauch–Tung–Striebel smoother (zero lag). Measurement noise r is
// estimated from the series itself; w (0-1) down-weights low-visibility samples; null samples are bridged.
export function rtsSmooth(x, fs, w, floor, qf = 8e5) {
  const n = x.length, dt = 1 / fs;
  const d2 = []; for (let i = 1; i < n - 1; i++) if (x[i - 1] != null && x[i] != null && x[i + 1] != null) d2.push(Math.abs(x[i + 1] - 2 * x[i] + x[i - 1]));
  const sig = Math.max(floor, 1.4826 * median(d2) / Math.sqrt(6)), r = sig * sig, q = qf * (30 / fs) * r;
  const Q = [dt ** 5 / 20, dt ** 4 / 8, dt ** 3 / 6, dt ** 4 / 8, dt ** 3 / 3, dt ** 2 / 2, dt ** 3 / 6, dt ** 2 / 2, dt].map((v) => v * q);
  const F = [1, dt, dt * dt / 2, 0, 1, dt, 0, 0, 1];
  const mul = (A, B) => { const C = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return C; };
  const tr = (A) => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
  const mv = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
  const inv = (A) => { const [a, b, c, d, e, f, g, h, k] = A, D = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g) || 1e-12;
    return [(e * k - f * h) / D, (c * h - b * k) / D, (b * f - c * e) / D, (f * g - d * k) / D, (a * k - c * g) / D, (c * d - a * f) / D, (d * h - e * g) / D, (b * g - a * h) / D, (a * e - b * d) / D]; };
  const first = x.find((v) => v != null) ?? 0;
  let xs = [first, 0, 0], P = [r, 0, 0, 0, 1, 0, 0, 0, 10];
  const Xf = [], Pf = [], Xp = [], Pp = [], FT = tr(F);
  for (let i = 0; i < n; i++) {
    const xp = i ? mv(F, xs) : xs, pp = i ? mul(mul(F, P), FT).map((v, k) => v + Q[k]) : P;
    Xp.push(xp); Pp.push(pp);
    if (x[i] == null) { xs = xp; P = pp; }
    else {
      const ri = r / Math.max(0.05, Math.min(1, w ? w[i] : 1)), S = pp[0] + ri, K = [pp[0] / S, pp[3] / S, pp[6] / S], y = x[i] - xp[0];
      xs = [xp[0] + K[0] * y, xp[1] + K[1] * y, xp[2] + K[2] * y];
      P = pp.map((v, k) => v - K[Math.floor(k / 3)] * pp[k % 3]);
    }
    Xf.push(xs); Pf.push(P);
  }
  const out = new Array(n); let xn = Xf[n - 1]; out[n - 1] = xn[0];
  for (let i = n - 2; i >= 0; i--) {
    const C = mul(mul(Pf[i], FT), inv(Pp[i + 1])), dv = [xn[0] - Xp[i + 1][0], xn[1] - Xp[i + 1][1], xn[2] - Xp[i + 1][2]], cd = mv(C, dv);
    xn = [Xf[i][0] + cd[0], Xf[i][1] + cd[1], Xf[i][2] + cd[2]]; out[i] = xn[0];
  }
  return out;
}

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

// Whole-body front/back flip: the model sometimes labels every left/right pair the other way round for a
// stretch of frames. A two-state Viterbi pass (labels as given / all swapped) picks the labelling that is
// continuous from frame to frame and agrees with the way the person faces for most of the clip.
const PAIRS = [[7, 8], [11, 12], [13, 14], [15, 16], [23, 24], [25, 26], [27, 28]];
function fixFlips(samples, aspect) {
  const idx = samples.map((f, i) => (f ? i : -1)).filter((i) => i >= 0);
  if (idx.length < 2) return 0;
  const S = (f) => Math.max(1e-3, Math.hypot(((f.p[11].x + f.p[12].x) - (f.p[23].x + f.p[24].x)) / 2 * aspect, ((f.p[11].y + f.p[12].y) - (f.p[23].y + f.p[24].y)) / 2));
  const d = (f) => ((f.p[11].x - f.p[12].x) + (f.p[23].x - f.p[24].x)) / 2 * aspect / S(f);
  let vote = 0; idx.forEach((i) => { const v = d(samples[i]); if (Math.abs(v) > 0.25) vote += Math.sign(v) * Math.min(1, Math.abs(v)); });
  const o = Math.sign(vote) || 1, sideView = idx.filter((i) => Math.abs(d(samples[i])) > 0.25).length < idx.length * 0.5;
  // which way each frame faces, from the nose's depth against the middle of the shoulders (this doesn't depend on
  // the left/right labels): someone can really turn around, so each stretch is checked against the way it actually
  // faces. The shoulders, not the ears, because with the head pitched down (a push-up filmed head-on, a bent-over
  // row) the nose sits behind the ears while still in front of the shoulders.
  // Without 3D data, or while it's unclear, the clip's majority is used.
  const nz = idx.map((i) => { const w = samples[i].w; return w ? w[0][2] - (w[11][2] + w[12][2]) / 2 : null; });
  const face = nz.map((_, q) => { const win = []; for (let r = Math.max(0, q - 15); r <= Math.min(nz.length - 1, q + 15); r++) if (nz[r] != null) win.push(nz[r]); if (!win.length) return o; const m = median(win); return m < -0.03 ? 1 : m > 0.03 ? -1 : o; });
  const P = (f, s, k, sd) => f.p[PAIRS[k][sd ^ s]];
  const trans = (fa, sa, fb, sb) => { const sc = S(fb); let c = 0; for (let k = 0; k < PAIRS.length; k++) for (const sd of [0, 1]) { const a = P(fa, sa, k, sd), b = P(fb, sb, k, sd); c += (((a.x - b.x) * aspect) ** 2 + (a.y - b.y) ** 2) / (sc * sc); } return c / (2 * PAIRS.length); };
  const emit = (q, s) => sideView ? 0 : 4 * Math.max(0, -face[q] * (s ? -1 : 1) * d(samples[idx[q]]));
  const lambda = 0.3; let D = [emit(0, 0), emit(0, 1) + lambda]; const back = [];
  for (let q = 1; q < idx.length; q++) {
    const fa = samples[idx[q - 1]], fb = samples[idx[q]], nd = [0, 0], bk = [0, 0];
    for (const sb of [0, 1]) { let best = Infinity; for (const sa of [0, 1]) { const c = D[sa] + trans(fa, sa, fb, sb) + (sa !== sb ? lambda : 0); if (c < best) { best = c; bk[sb] = sa; } } nd[sb] = best + emit(q, sb); }
    D = nd; back.push(bk);
  }
  const st = new Array(idx.length); st[idx.length - 1] = D[0] <= D[1] ? 0 : 1;
  for (let q = idx.length - 1; q > 0; q--) st[q - 1] = back[q - 1][st[q]];
  if (sideView && st.filter(Boolean).length > st.length / 2) for (let q = 0; q < st.length; q++) st[q] = 1 - st[q];
  let n = 0;
  idx.forEach((i, q) => { if (!st[q]) return; n++; const f = samples[i]; PAIRS.forEach(([l, r]) => { [f.p[l], f.p[r]] = [f.p[r], f.p[l]]; if (f.w) [f.w[l], f.w[r]] = [f.w[r], f.w[l]]; }); });
  return n;
}
// Single-limb swaps (one arm or leg traded for a few frames): undo when the swapped labels fit the
// previous frame much better than the given ones.
const SWAP_GROUPS = [["el", "wr"], ["kn", "an"]];
function fixLimbSwaps(samples, aspect, scale) {
  let prev = null, swaps = 0;
  samples.forEach((s) => {
    if (!s) return;
    if (prev) SWAP_GROUPS.forEach((g) => {
      let keep = 0, swap = 0;
      g.forEach((k) => {
        const [l, r] = IDX[k], d = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
        keep += d(s.p[l], prev.p[l]) + d(s.p[r], prev.p[r]); swap += d(s.p[l], prev.p[r]) + d(s.p[r], prev.p[l]);
      });
      if (swap < keep * 0.5 && keep > 0.35 * scale * g.length) {
        swaps++;
        g.forEach((k) => { const [l, r] = IDX[k]; [s.p[l], s.p[r]] = [s.p[r], s.p[l]]; if (s.w) [s.w[l], s.w[r]] = [s.w[r], s.w[l]]; });
      }
    });
    prev = s;
  });
  return swaps;
}

// ------------------------------------------------------------------ analysis
// Reads every frame of the video (sampled at 30 fps, mid-frame so each sample is a distinct frame).
// pad > 1 draws the frame smaller inside a larger canvas: close-ups (body filling the frame, legs cut
// off) are found far more reliably with some margin around the person.
const box = (p) => { let a = 1, b = 1, c = 0, d = 0; p.forEach((q) => { if ((q.visibility || 0) < 0.3) return; a = Math.min(a, q.x); b = Math.min(b, q.y); c = Math.max(c, q.x); d = Math.max(d, q.y); }); return [a, b, Math.max(a, c), Math.max(b, d)]; };
// A pose with the hips well above the shoulders is a misread (seen on close-ups with the head cut off), not a person.
// Upside-down exercises (handstand and pike push-ups) put the hips above the shoulders on purpose: skip the check there.
const sane = (p, inv) => !!p && (inv || (p[23].y + p[24].y) / 2 > (p[11].y + p[12].y) / 2 - 0.15);
const inverted = (cfg, name) => !!(cfg && cfg.inverted) || /handstand|pike/i.test(name || "");
const area = (A) => (A[2] - A[0]) * (A[3] - A[1]);
const iou = (A, B) => { const w = Math.max(0, Math.min(A[2], B[2]) - Math.max(A[0], B[0])), h = Math.max(0, Math.min(A[3], B[3]) - Math.max(A[1], B[1])), I = w * h; return I / (area(A) + area(B) - I || 1); };
async function readFrames(video, lm, duration, fps, pad, onProgress, probe, inv) {
  const W = video.videoWidth, H = video.videoHeight, scale = Math.min(1, 1280 / (Math.max(W, H) * pad));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale * pad); canvas.height = Math.round(H * scale * pad);
  const fw = W * scale, fh = H * scale, ox = (canvas.width - fw) / 2, oy = (canvas.height - fh) / 2;
  const cx = canvas.getContext("2d", { willReadFrequently: true });
  const total = Math.floor(duration * fps), samples = new Array(total + 1).fill(null), times = new Array(total + 1).fill(null), dup = new Array(total + 1).fill(false);
  const clockBase = clock + 1000; let lastPx = null, hits = 0, tried = 0, dups = 0, prevBox = null, spent = 0;
  const tiny = document.createElement("canvas"); tiny.width = 32; tiny.height = 18; const tc = tiny.getContext("2d", { willReadFrequently: true });
  for (let i = 0; i <= total; i++) {
    await seek(video, Math.min((i + 0.5) / fps, duration - 0.005));
    // A repeated frame (source slower than 30 fps) is skipped and bridged by the smoother. Compared on a
    // tiny copy of the picture, since the browser doesn't reliably report which frame a seek landed on.
    const at = (i + 0.5) / fps;
    times[i] = at;
    tc.drawImage(video, 0, 0, 32, 18);
    const px = tc.getImageData(0, 0, 32, 18).data;
    if (lastPx) { let d = 0; for (let q = 0; q < px.length; q += 4) d += Math.abs(px[q] - lastPx[q]) + Math.abs(px[q + 1] - lastPx[q + 1]); if (d / (px.length / 4) < 0.05) { dups++; dup[i] = true; continue; } }
    lastPx = px;
    if (pad > 1) { cx.fillStyle = "#000"; cx.fillRect(0, 0, canvas.width, canvas.height); }
    cx.drawImage(video, ox, oy, fw, fh);
    // the model needs ever-increasing timestamps across every video analyzed in this session
    const t0 = performance.now();
    const r = lm.detectForVideo(canvas, (clock = Math.max(clock + 1, clockBase + Math.round(at * 1000) + 1)));
    tried++; if (tried > 1) spent += performance.now() - t0; // the first call includes warm-up
    // the detailed model is too slow on this device: stop early so the caller can switch to the faster one
    if (probe && tried === 13 && spent / 12 > probe) return { slow: true };
    // follow the same person: with two people found, keep the one that overlaps the previous box most
    let k = 0; const poses = r.landmarks || [], boxes = poses.map(box);
    if (poses.length > 1) k = prevBox ? boxes.reduce((bi, B, j) => iou(B, prevBox) > iou(boxes[bi], prevBox) ? j : bi, 0) : boxes.reduce((bi, B, j) => area(B) > area(boxes[bi]) ? j : bi, 0);
    const p = sane(poses[k], inv) ? poses[k] : null;
    if (p) prevBox = boxes[k];
    if (p) {
      hits++;
      const map = (q) => ({ x: (q.x * canvas.width - ox) / fw, y: (q.y * canvas.height - oy) / fh, v: q.visibility || 0 });
      const wl = r.worldLandmarks && r.worldLandmarks[k];
      samples[i] = { p: p.map(map), w: wl ? wl.map((q) => [q.x, q.y, q.z]) : null };
    }
    if (i % 3 === 0) onProgress && onProgress(i / total, (pad > 1 ? "Reading again with more margin · frame " : "Reading your body · frame ") + i + " of " + total);
  }
  return { samples, times, hits, tried, dups, dup };
}

export async function analyze(file, exercise, onProgress, opts = {}) {
  const cfg = opts.cfg || resolveExercise(exercise).cfg || EXERCISES["Biceps curl"];
  const inv = inverted(cfg, exercise);
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = url;
  try {
    await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error("This video format can't be read in this browser. Try an MP4.")); });
    const duration = Math.min(await fixDuration(video, opts.duration), MAX_SECONDS);
    if (!duration) throw new Error("The video has no length.");
    const aspect = video.videoWidth / video.videoHeight, fps = SAMPLE_FPS;
    onProgress && onProgress(0, "Loading PerfectForm.Ai");
    // the detailed (heavy) model is steadier and reads a straight arm more accurately; on a device where it
    // takes over 150 ms a frame, the full model is used instead so analysis doesn't take minutes
    let model = opts.model || MODEL, lm;
    try { lm = await getLandmarker("VIDEO", model, 2); }
    catch (e) { if (opts.model) throw e; model = MODEL_LIVE; lm = await getLandmarker("VIDEO", model, 2); } // model file unavailable
    let read = await readFrames(video, lm, duration, fps, 1, onProgress, (opts.model || model === MODEL_LIVE) ? 0 : 150, inv);
    try { lm.close(); } catch (e) {}
    if (read.slow) {
      model = MODEL_LIVE; lm = await getLandmarker("VIDEO", model, 2);
      read = await readFrames(video, lm, duration, fps, 1, onProgress, 0, inv); try { lm.close(); } catch (e) {}
    }
    // close-ups: if the body was missed on many frames, read the video again with margin around it
    if (read.hits < read.tried * 0.85) {
      lm = await getLandmarker("VIDEO", model, 2);
      const again = await readFrames(video, lm, duration, fps, 1.5, (p, l) => onProgress && onProgress(p, l), 0, inv);
      try { lm.close(); } catch (e) {}
      if (again.hits > read.hits) { read = again; read.padded = true; }
    }
    if (read.hits < read.tried * 0.5) throw new Error("PerfectForm.Ai couldn't find you in most of the video. Step back until your head and feet are in view, then film again.");
    onProgress && onProgress(1, "Cleaning up the tracking");
    const res = buildTracking(read.samples, read.times, { aspect, duration, fps, cfg, exercise, width: video.videoWidth, height: video.videoHeight, smooth: opts.smooth, padded: !!read.padded, model, dups: read.dups, dup: read.dup });
    if (opts.debug) { res._samples = read.samples; res._times = read.times; }
    return res;
  } finally { URL.revokeObjectURL(url); }
}

// Turns raw per-frame detections into the stored tracking: flip and swap repair, spike removal,
// visibility-weighted Kalman/RTS smoothing in 2D and 3D, gap marking, then measurements per side.
export function buildTracking(samples, times, o) {
  const { aspect, duration, fps, cfg } = o, n = samples.length, LONG_GAP = 10;
  const raw = samples.filter(Boolean);
  // body scale: median torso length (shoulder midpoint to hip midpoint), in image-height units
  const torsoOf = (s) => Math.hypot(((s.p[11].x + s.p[12].x) - (s.p[23].x + s.p[24].x)) / 2 * aspect, ((s.p[11].y + s.p[12].y) - (s.p[23].y + s.p[24].y)) / 2);
  const torso = median(raw.map(torsoOf)) || 0.25;
  const flips = fixFlips(samples, aspect), swaps = fixLimbSwaps(samples, aspect, torso);
  const view = cameraView(samples.map((s) => s && { p: s.p, w: s.w && s.w.map(([x, y, z]) => ({ x, y, z })) }), aspect);
  const regions = {};
  Object.keys(REGIONS).forEach((g) => { let c = 0; raw.forEach((f) => { if (REGIONS[g].reduce((s, j) => s + f.p[j].v, 0) / REGIONS[g].length >= 0.5) c++; }); regions[g] = Math.round(c / Math.max(1, raw.length) * 100); });

  // real frame times; gaps (repeated frames, missed detections) get times interpolated between neighbours
  const ts = []; for (let i = 0; i < n; i++) ts.push(times[i] != null ? times[i] : (i ? ts[i - 1] + 1 / fps : 0));
  for (let i = 1; i < n; i++) if (ts[i] <= ts[i - 1]) ts[i] = ts[i - 1] + 0.001;
  // long stretches with no body are left untracked rather than invented
  // (repeated frames from a source slower than 30 fps aren't missing: the body was there, just not a new picture)
  // a repeated frame (from a source slower than 30 fps) shows the same picture as the frame before it, so it
  // counts as missing exactly when that frame was
  const miss = []; for (let i = 0; i < n; i++) miss[i] = o.dup && o.dup[i] && i ? miss[i - 1] : !samples[i];
  const missing = (i) => miss[i];
  const gaps = []; for (let i = 0; i < n;) { if (!missing(i)) { i++; continue; } let j = i; while (j < n && missing(j)) j++; if (j - i > LONG_GAP) gaps.push([i, j - 1]); i = j; }
  const inGap = (i) => gaps.some(([a, b]) => i >= a && i <= b);

  const frames = samples.map(() => new Array(2 * NK)), vis = samples.map(() => new Array(2 * NK).fill(0));
  let spikes = 0;
  const px = 1 / 1280; // ~1 px at the analysis resolution, in normalized units
  const clean = (series, wts, floor) => {
    if (o.smooth === false) { const f = series.slice(); let last = f.find((v) => v != null) ?? 0; for (let i = 0; i < n; i++) { if (f[i] == null) f[i] = last; last = f[i]; } return f; }
    const h = despike(series, 5, floor); spikes += h.replaced; return rtsSmooth(h, fps, wts, floor * 0.5);
  };
  [0, 1].forEach((sd) => KEYS.forEach((k, j) => {
    const li = IDX[k][sd], slot = sd * NK + j;
    const wts = samples.map((s) => s ? Math.min(1, 4 * s.p[li].v * s.p[li].v) : 0);
    const gx = clean(samples.map((s) => s ? s.p[li].x : null), wts, px / aspect), gy = clean(samples.map((s) => s ? s.p[li].y : null), wts, px);
    const vraw = samples.map((s) => s ? s.p[li].v : null);
    for (let i = 0; i < n; i++) {
      frames[i][slot] = [r4(gx[i]), r4(gy[i])];
      // visibility (0-9) from nearby real samples, steadied with a 5-frame median so the drawing doesn't flicker
      const win = []; for (let q = Math.max(0, i - 2); q <= Math.min(n - 1, i + 2); q++) if (vraw[q] != null) win.push(vraw[q]);
      vis[i][slot] = inGap(i) || !win.length ? 0 : Math.round(Math.max(0, Math.min(1, median(win))) * 9);
    }
  }));
  // inside a long gap the smoother has nothing to follow and drifts, so the nearest real pose is held instead
  // (the rig is hidden there and the measurements skip those frames)
  gaps.forEach(([a, b]) => { for (let i = a; i <= b; i++) { const s = a > 0 && (b + 1 >= n || i - (a - 1) <= b + 1 - i) ? a - 1 : b + 1; if (s >= 0 && s < n) frames[i] = frames[s].map((p) => p.slice()); } });
  // 3D body model (metres), smoothed the same way, for the joints the angle uses plus the torso
  const tri = TRIPLE[cfg.joint], need = new Set([11, 12, 23, 24]); [0, 1].forEach((sd) => KEYS.forEach((k) => k !== "ear" && need.add(IDX[k][sd])));
  const W3 = {};
  if (raw.some((s) => s.w)) need.forEach((j) => {
    const wts = samples.map((s) => s ? Math.min(1, 4 * s.p[j].v * s.p[j].v) : 0);
    W3[j] = [0, 1, 2].map((c) => clean(samples.map((s) => s && s.w ? s.w[j][c] : null), wts, 0.003));
  });
  // 3D joint angle per side: positions across the picture come from the (precise) smoothed image points;
  // depth toward/away from the camera comes from the 3D body model, scaled to image units by the torso
  // length. Pure 3D model angles under-read a straight arm seen from the front; this fused angle doesn't.
  let a3d = null, dz = null, depthOf = null;
  if (W3[11]) {
    const mid = (i, a, b, c) => (W3[a][c][i] + W3[b][c][i]) / 2;
    const si = KEYS.indexOf("sh"), hi = KEYS.indexOf("hip");
    // picture units per metre: torso length plus shoulder width in the picture, over the same two lengths of
    // the 3D model projected onto the picture plane. Using both keeps the scale right when the torso leans
    // toward the camera (rows, push-ups) or turns; a 1 s running median steadies it.
    const kRaw = frames.map((f, i) => {
      if (inGap(i)) return null;
      const tImg = Math.hypot(((f[si][0] + f[NK + si][0]) - (f[hi][0] + f[NK + hi][0])) / 2 * aspect, ((f[si][1] + f[NK + si][1]) - (f[hi][1] + f[NK + hi][1])) / 2);
      const sImg = Math.hypot((f[si][0] - f[NK + si][0]) * aspect, f[si][1] - f[NK + si][1]);
      const tW = Math.hypot(mid(i, 11, 12, 0) - mid(i, 23, 24, 0), mid(i, 11, 12, 1) - mid(i, 23, 24, 1));
      const sW = Math.hypot(W3[11][0][i] - W3[12][0][i], W3[11][1][i] - W3[12][1][i]);
      return tW + sW > 0.15 ? (tImg + sImg) / (tW + sW) : null;
    });
    const kAll = median(kRaw.filter((x) => x != null)) || null;
    const kAt = kRaw.map((_, i) => { const w = []; for (let q = Math.max(0, i - 15); q <= Math.min(n - 1, i + 15); q++) if (kRaw[q] != null) w.push(kRaw[q]); return w.length ? median(w) : kAll; });
    // depth (picture units) of the three joints that make the angle, per frame and side. Stored so the 3D angle
    // can be rebuilt from the rig as drawn, including after hand corrections in Configure Rig.
    if (kAll) dz = [0, 1].map((sd) => frames.map((f, i) => inGap(i) ? null : tri.map((key) => r4(W3[IDX[key][sd]][2][i] * kAt[i]))));
    if (dz) a3d = [0, 1].map((sd) => frames.map((f, i) => dz[sd][i] ? Math.round(fused(f, dz[sd][i], tri, sd * NK, aspect)) : null));
    if (kAll) depthOf = (i, sd, key) => W3[IDX[key][sd]][2][i] * kAt[i];
  }
  // How much every joint moved (range and rough rep count, per side), so a video that doesn't match the chosen
  // exercise can be spotted: e.g. "Squat" picked but only the elbows moved.
  const motion = {};
  Object.keys(TRIPLE).forEach((J) => {
    const T = TRIPLE[J];
    motion[J] = [0, 1].map((sd) => {
      const off = sd * NK, a = [];
      frames.forEach((f, i) => {
        if (inGap(i) || T.some((k) => vis[i][off + KEYS.indexOf(k)] < LOW_VIS)) return;
        a.push(depthOf ? fused(f, T.map((k) => depthOf(i, sd, k)), T, off, aspect) : angle(f[off + KEYS.indexOf(T[0])], f[off + KEYS.indexOf(T[1])], f[off + KEYS.indexOf(T[2])], aspect));
      });
      if (a.length < Math.max(15, 0.3 * n)) return null;
      const q = a.slice().sort((x, y) => x - y), rom = q[Math.floor(0.95 * (q.length - 1))] - q[Math.floor(0.05 * (q.length - 1))];
      // turning points with the same hysteresis as the rep counter; two per rep
      const H = Math.max(20, 0.35 * rom); let dir = 0, ext = a[0], turns = 0, hi = a[0], lo = a[0];
      a.forEach((v) => {
        if (!dir) { hi = Math.max(hi, v); lo = Math.min(lo, v); if (hi - v >= H) { dir = -1; ext = v; } else if (v - lo >= H) { dir = 1; ext = v; } return; }
        if (dir > 0 ? v > ext : v < ext) ext = v; else if (Math.abs(v - ext) >= H) { turns++; dir = -dir; ext = v; }
      });
      return [Math.round(rom), Math.floor((turns + 1) / 2), Math.round(a.length / n * 100)];
    });
  });

  const t = {
    v: 6, exercise: o.exercise, cfg, joint: cfg.joint, fps, ts: ts.map((x) => Math.round(x * 1000)), width: o.width, height: o.height, duration: r1(duration), aspect: Math.round(aspect * 1000) / 1000,
    perspective: view.perspective, perspective_auto: view.perspective, yaw: view.yaw, view_label: view.label, turning: view.turning, regions,
    plane: cfg.plane, found: Math.round(raw.length / Math.max(1, n - (o.dups || 0)) * 100), frames, vis, a3d, dz, gaps, motion,
    cleanup: { flips, swaps, spikes, gaps: gaps.length, repeated: o.dups || 0, padded: !!o.padded, model: String(o.model || "").split("/").pop().replace(".task", ""), pipeline: "rts-1" },
  };
  return compute(t);
}

// ------------------------------------------------------------------ live rig (camera preview)
// Real-time One Euro filter: steady when you're still, responsive when you move. The live rig feeds it
// positions in torso lengths, so it behaves the same close to the camera and far from it.
function euro(minCutoff = 0.5, beta = 10, dCutoff = 1) {
  let x = null, dx = 0, lt = 0;
  const a = (c, dt) => { const r = 2 * Math.PI * c * dt; return r / (r + 1); };
  return (v, t, b = beta) => {
    if (x == null) { x = v; lt = t; return v; }
    const dt = Math.max(1e-3, t - lt); lt = t;
    const d = (v - x) / dt; dx += a(dCutoff, dt) * (d - dx);
    x += a(minCutoff + b * Math.abs(dx), dt) * (v - x); return x;
  };
}
// Live rig on the camera preview while recording. Both sides, only the joints the exercise uses,
// live angles and arcs (green once the target / full range is reached). Detection runs on each new
// camera frame; drawing runs at the display rate from the filtered points. Returns stop().
export async function liveRig(video, canvas, cfg, o = {}) {
  cfg = cfg || EXERCISES["Biceps curl"];
  const lm = await getLandmarker("VIDEO", MODEL_LIVE), ctx = canvas.getContext("2d"), parts = PARTS[cfg.joint] || KEYS, tri = TRIPLE[cfg.joint];
  const bones = BONES.filter(([p, q]) => parts.includes(p) && parts.includes(q));
  const lim = cfg.target != null ? cfg.target : ("full" in cfg ? cfg.full : FULL[cfg.ecc][cfg.joint]), open = cfg.ecc === "open";
  const F = {}, VS = {}; [0, 1].forEach((sd) => parts.forEach((k) => { F[sd + k + "x"] = euro(); F[sd + k + "y"] = euro(); }));
  let stopped = false, raf = 0, seen = 0, state = null, last = -1, torso = 0, rate = 30, lastT = 0;
  // Close-ups (a laptop at a desk) are read with a black margin around the picture, as recorded videos are.
  // The margin switches only after a run of misses, so tracking doesn't jump between the two.
  const pc = document.createElement("canvas"), pg = pc.getContext("2d");
  let pad = 1, miss = 0, guide = null, lastOff = null, same = 0;
  const tell = (t) => { if (t !== guide) { guide = t; o.onGuide && o.onGuide(t); } };
  const inv = inverted(cfg, o.exercise);
  const STEP_BACK = cfg.joint === "knee" || cfg.joint === "hip" ? "Step back until your head and feet are in view" : "Step back until your head and hips are in view";
  // Live rep counter, per side. The angle has to reverse by a set amount (25°, or a third of the recent range)
  // at each end, so wobble isn't counted. A rep is a lift from the bottom back to the top. At each end the
  // position is checked: full extension or depth at the bottom, lockout at the top of presses and squats.
  const lk = lockOf(cfg), RC = [0, 1].map(() => ({ dir: 0, ext: 0, hi: -1e9, lo: 1e9, hist: [], reps: 0, bottom: false, bv: null })), FL = [null, null];
  const say = (sd, text, grade, now) => { FL[sd] = { text, grade, until: now + 1.6 }; };
  function turn(sd, type, v, now) {
    const c = RC[sd], a = Math.round(v), bottom = open ? type === "max" : type === "min";
    if (bottom) {
      c.bottom = true; c.bv = a; if (lim == null) return;
      const short = Math.max(0, open ? lim - a : a - lim), word = open ? "extension" : "depth";
      say(sd, short === 0 ? `✓ Good ${word} · ${a}°` : short <= NEAR ? `≈ Almost full ${word} · ${a}°` : open ? `✕ Straighten fully · ${a}°` : `✕ Go deeper · ${a}°`, short === 0 ? "ok" : short <= NEAR ? "near" : "bad", now);
    } else if (c.bottom) {
      c.bottom = false; c.reps++;
      if (lk != null) say(sd, a >= lk ? `✓ Locked out · ${a}°` : `✕ Lock out at the top · ${a}°`, a >= lk ? "ok" : "bad", now);
    }
  }
  function countStep(sd, a, now) {
    const c = RC[sd]; c.hist.push([now, a]); while (c.hist.length && now - c.hist[0][0] > 8) c.hist.shift();
    let mn = 1e9, mx = -1e9; c.hist.forEach(([, v]) => { if (v < mn) mn = v; if (v > mx) mx = v; });
    const H = Math.max(25, 0.35 * (mx - mn));
    if (!c.dir) {
      c.hi = Math.max(c.hi, a); c.lo = Math.min(c.lo, a);
      if (c.hi - a >= H) { turn(sd, "max", c.hi, now); c.dir = -1; c.ext = a; } else if (a - c.lo >= H) { turn(sd, "min", c.lo, now); c.dir = 1; c.ext = a; }
      return;
    }
    if (c.dir > 0 ? a > c.ext : a < c.ext) c.ext = a;
    else if (Math.abs(a - c.ext) >= H) { turn(sd, c.dir > 0 ? "max" : "min", c.ext, now); c.dir = -c.dir; c.ext = a; }
    // The last rep of a set never turns back down, so it would never reach the turn above. After a bottom, a rep
    // also counts once the angle has come most of the way back (at least the reversal amount and 60% of the
    // recent range) and stayed still there for 0.35 s. c.bottom is cleared, so the turn at the start of the
    // next rep doesn't count it again.
    if (c.bottom && c.bv != null && (open ? c.bv - a : a - c.bv) >= Math.max(H, 0.6 * (mx - mn))) {
      let lo = 1e9, hi = -1e9, long = false;
      for (let j = c.hist.length - 1; j >= 0; j--) { const [t, v] = c.hist[j]; if (now - t > 0.35) { long = true; break; } if (v < lo) lo = v; if (v > hi) hi = v; }
      if (long && hi - lo <= Math.max(4, 0.06 * (mx - mn))) turn(sd, open ? "min" : "max", open ? Math.min(c.ext, a) : Math.max(c.ext, a), now);
    }
  }
  function detect() {
    if (stopped) return;
    if (video.readyState >= 2 && video.videoWidth && video.currentTime !== last) {
      last = video.currentTime;
      const W = video.videoWidth, H = video.videoHeight, k = Math.min(1, 960 / Math.max(W, H)), fw = W * k, fh = H * k;
      if (pc.width !== Math.round(fw * pad) || pc.height !== Math.round(fh * pad)) { pc.width = Math.round(fw * pad); pc.height = Math.round(fh * pad); }
      const ox = (pc.width - fw) / 2, oy = (pc.height - fh) / 2;
      pg.fillStyle = "#000"; pg.fillRect(0, 0, pc.width, pc.height); pg.drawImage(video, ox, oy, fw, fh);
      let r = null; try { r = lm.detectForVideo(pc, (clock = Math.max(clock + 1, Math.round(performance.now())))); } catch (e) {}
      let p = r && r.landmarks && r.landmarks[0];
      p = sane(p, inv) ? p.map((q) => ({ x: (q.x * pc.width - ox) / fw, y: (q.y * pc.height - oy) / fh, visibility: q.visibility })) : null;
      if (!p) { if (++miss >= 10) { pad = pad === 1 ? 1.5 : 1; miss = 0; } } else miss = 0;
      // one line of guidance: nobody found, the head out of view, or neither side shows every joint this
      // exercise needs (side-on, the far side is hidden, so one fully seen side is enough)
      // the head counts as seen when the nose or either ear is; the message changes only after 8 frames in a row
      const inView = (q) => (q.visibility || 0) >= 0.5 && q.y > 0.01 && q.y < 0.99;
      const off = !p || ![0, 7, 8].some((j) => inView(p[j])) || ![0, 1].some((sd) => parts.every((key) => inView(p[IDX[key][sd]])));
      if (off === lastOff) { if (++same >= 8) tell(off ? STEP_BACK : ""); } else { lastOff = off; same = 1; }
      const now = performance.now() / 1000, aspect = W / H;
      if (p) {
        if (lastT) rate += 0.1 * (1 / Math.max(1e-3, now - lastT) - rate); lastT = now;
        // body scale (torso length, slowly updated) so the filter works in body units, not pixels
        const tl = Math.hypot(((p[11].x + p[12].x) - (p[23].x + p[24].x)) / 2 * aspect, ((p[11].y + p[12].y) - (p[23].y + p[24].y)) / 2);
        torso = torso ? torso + 0.05 * (tl - torso) : tl; const u = Math.max(0.05, torso);
        seen = performance.now(); const s = { P: [{}, {}], V: [{}, {}], a: [0, 0] };
        [0, 1].forEach((sd) => {
          parts.forEach((k) => {
            const q = p[IDX[k][sd]], fx = F[sd + k + "x"], fy = F[sd + k + "y"];
            // slow detection (older phones) needs a faster-reacting filter to keep up with the body
            const b = rate < 20 ? 20 : 10;
            s.P[sd][k] = [fx(q.x * aspect / u, now, b) * u / aspect, fy(q.y / u, now, b) * u];
            // visibility smoothed so the bones don't flicker between solid and dashed
            const key = sd + k; VS[key] = VS[key] == null ? (q.visibility || 0) : VS[key] + 0.1 * ((q.visibility || 0) - VS[key]); s.V[sd][k] = VS[key];
          });
          s.a[sd] = angle(s.P[sd][tri[0]], s.P[sd][tri[1]], s.P[sd][tri[2]], aspect);
          // only count reps while this side's joints are clearly seen
          if (!cfg.hold && tri.every((k) => (p[IDX[k][sd]].visibility || 0) >= 0.5)) countStep(sd, s.a[sd], now);
        });
        state = s;
      }
    }
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(detect); else setTimeout(detect, 30);
  }
  const DIM = {}, HIDE = [false, false]; let MAIN = 0;
  function draw() {
    if (stopped) return;
    raf = requestAnimationFrame(draw);
    const d = window.devicePixelRatio || 1, cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (canvas.width !== Math.round(cw * d) || canvas.height !== Math.round(ch * d)) { canvas.width = Math.round(cw * d); canvas.height = Math.round(ch * d); }
    ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, cw, ch);
    // keep the last rig on screen through a brief detection miss instead of flickering
    if (!state || performance.now() - seen > 600) return;
    const vw = video.videoWidth, vh = video.videoHeight, sc = Math.min(cw / vw, ch / vh), ox = (cw - vw * sc) / 2, oy = (ch - vh * sc) / 2;
    const mirror = o.mirror != null ? o.mirror : /^matrix\(-1,/.test(getComputedStyle(video).transform);
    const X = (q) => [mirror ? cw - (ox + q[0] * vw * sc) : ox + q[0] * vw * sc, oy + q[1] * vh * sc];
    ctx.lineCap = "round";
    const clear = (sd) => tri.reduce((t, k) => t + state.V[sd][k], 0) / tri.length;
    if (clear(1 - MAIN) > clear(MAIN) + 0.15) MAIN = 1 - MAIN;
    [MAIN].forEach((sd) => {
      const P = {}, V = state.V[sd], dim = {}; parts.forEach((k) => { P[k] = X(state.P[sd][k]); const key = sd + k; DIM[key] = DIM[key] ? V[k] < 0.6 : V[k] < 0.4; dim[k] = DIM[key]; });
      HIDE[sd] = HIDE[sd] ? !tri.every((k) => V[k] >= 0.35) : tri.some((k) => V[k] < 0.15); if (HIDE[sd]) return;
      const a = Math.round(state.a[sd]), hit = lim != null && (open ? a >= lim - 5 : a <= lim + 5);
      bones.forEach(([x, y]) => { ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(...P[x]); ctx.lineTo(...P[y]); ctx.stroke();
        ctx.setLineDash(dim[x] || dim[y] ? [6, 6] : []); ctx.strokeStyle = sd ? "#fff" : "#DCE9FF"; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(...P[x]); ctx.lineTo(...P[y]); ctx.stroke(); ctx.setLineDash([]); });
      const vx = P[tri[1]], a1 = Math.atan2(P[tri[0]][1] - vx[1], P[tri[0]][0] - vx[0]), a2 = Math.atan2(P[tri[2]][1] - vx[1], P[tri[2]][0] - vx[0]);
      let dd = a2 - a1; while (dd > Math.PI) dd -= 2 * Math.PI; while (dd < -Math.PI) dd += 2 * Math.PI;
      ctx.fillStyle = hit ? "rgba(31,163,74,.5)" : "rgba(245,165,36,.4)"; ctx.strokeStyle = hit ? "#1FA34A" : "#F5A524"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(...vx); ctx.arc(vx[0], vx[1], 24, a1, a1 + dd, dd < 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      parts.forEach((k) => { ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(...P[k], 7, 0, 7); ctx.fill();
        if (dim[k]) { ctx.strokeStyle = "#E12626"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(...P[k], 5, 0, 7); ctx.stroke(); } else { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(...P[k], 4, 0, 7); ctx.fill(); } });
      ctx.font = "600 14px ui-monospace, Menlo, monospace"; const txt = a + "°" + (hit && lim != null ? " ✓" : ""), tw = ctx.measureText(txt).width;
      const lx = sd === (mirror ? 0 : 1) ? vx[0] - tw - 30 : vx[0] + 14;
      ctx.fillStyle = hit ? "rgba(31,163,74,.9)" : "rgba(0,0,0,.75)"; ctx.fillRect(lx, vx[1] - 13, tw + 14, 26);
      ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(txt, lx + 7, vx[1]);
    });
    // rep count and the latest end-of-rep check, top left
    const shown = HIDE[MAIN] ? [] : [MAIN];
    if (cfg.hold || !shown.length) return;
    const tag = () => "";
    ctx.textBaseline = "middle"; ctx.font = "600 15px ui-monospace, Menlo, monospace";
    const head = "REPS " + shown.map((sd) => tag(sd) + RC[sd].reps).join("  "), hw = ctx.measureText(head).width;
    ctx.fillStyle = "rgba(0,0,0,.75)"; ctx.fillRect(10, 10, hw + 16, 28); ctx.fillStyle = "#fff"; ctx.fillText(head, 18, 24);
    let y = 44; const nowS = performance.now() / 1000; ctx.font = "600 13px ui-monospace, Menlo, monospace";
    shown.forEach((sd) => {
      const f = FL[sd]; if (!f || nowS > f.until) return;
      const tx = tag(sd) + f.text, w = ctx.measureText(tx).width;
      ctx.fillStyle = f.grade === "ok" ? "rgba(31,163,74,.92)" : f.grade === "near" ? "rgba(196,124,12,.92)" : "rgba(225,38,38,.9)";
      ctx.fillRect(10, y, w + 16, 26); ctx.fillStyle = "#fff"; ctx.fillText(tx, 18, y + 13); y += 32;
    });
  }
  detect(); draw();
  const stop = function stop() { stopped = true; cancelAnimationFrame(raf); try { ctx.clearRect(0, 0, canvas.width, canvas.height); } catch (e) {} try { lm.close(); } catch (e) {} };
  stop.reps = () => RC.map((c) => c.reps); // completed reps per side so far [left, right]; only the clearer side is shown
  return stop;
}

// Single-image detection at full resolution, used by Configure Rig's "Auto-align this frame".
export async function detectImage(source, inv) {
  const lm = await getLandmarker("IMAGE", MODEL_LIVE, 1, 0.3);
  try {
    // a close-up is read again with a black margin around it, as recorded videos are
    const W = source.width, H = source.height;
    for (const pad of [1, 1.5]) {
      const c = document.createElement("canvas"); c.width = Math.round(W * pad); c.height = Math.round(H * pad);
      const g = c.getContext("2d"), ox = (c.width - W) / 2, oy = (c.height - H) / 2; g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height); g.drawImage(source, ox, oy);
      const r = lm.detect(c), p = r.landmarks && r.landmarks[0];
      if (sane(p, inv)) return p.map((q) => ({ ...q, x: (q.x * c.width - ox) / W, y: (q.y * c.height - oy) / H }));
    }
    return null;
  } finally { try { lm.close(); } catch (e) {} }
}

// Camera angle from the 3D body model: the direction of the shoulder and hip lines in body space
// gives the body's rotation relative to the camera (0° = facing it, ±90° = side-on, 180° = back to it).
function cameraView(raw, aspect) {
  let cs = 0, sn = 0; const per = [], nose = [];
  // facing direction: the nose sits nearer the camera than the ears when facing it, further when facing away
  raw.forEach((f) => {
    if (!f || !f.w) return; const w = f.w;
    const ang = (a, b) => Math.atan2(w[a].z - w[b].z, w[a].x - w[b].x); // left minus right
    const vs = [ang(11, 12), ang(23, 24)], x = Math.cos(vs[0]) + Math.cos(vs[1]), y = Math.sin(vs[0]) + Math.sin(vs[1]);
    const yaw = Math.atan2(y, x); per.push(yaw); cs += Math.cos(yaw); sn += Math.sin(yaw); nose.push(w[0].z - (w[7].z + w[8].z) / 2);
  });
  if (!per.length) return { perspective: "oblique", yaw: null, label: "Unknown", turning: false };
  let yaw = Math.atan2(sn, cs) * 180 / Math.PI;
  const R = Math.hypot(cs, sn) / per.length, spread = Math.sqrt(-2 * Math.log(Math.max(1e-6, R))) * 180 / Math.PI;
  // Front and back can look alike to the model; settle it with the nose depth. Mirroring front-to-back
  // keeps which side of the body is nearer the camera.
  const facingAway = median(nose) > 0.02, facingCam = median(nose) < -0.02;
  if ((facingAway && Math.abs(yaw) < 90) || (facingCam && Math.abs(yaw) > 90)) yaw = yaw >= 0 ? 180 - yaw : -180 - yaw;
  const name = (y) => { const a = Math.abs(y), lr = y < 0 ? "left" : "right", p = a <= 25 ? "front" : a >= 155 ? "rear" : a >= 65 && a <= 115 ? lr : "oblique";
    return { p, a, label: p === "oblique" ? (a < 90 ? "Front-" : "Rear-") + lr + " diagonal" : PERSPECTIVES[p] }; };
  const v = name(yaw);
  // Turning during the clip: the per-frame angle spreads widely AND the view at the start differs from the view
  // at the end (a body pointing at the camera, as in a push-up, gives a noisy angle without any real turn).
  let label = v.label + " · " + Math.round(v.a) + "° from facing the camera", turning = false;
  if (spread > 45 && per.length >= 20) {
    const seg = (A, N) => { let c = 0, s = 0; A.forEach((x) => { c += Math.cos(x); s += Math.sin(x); }); let y = Math.atan2(s, c) * 180 / Math.PI; const nm = median(N);
      if ((nm > 0.02 && Math.abs(y) < 90) || (nm < -0.02 && Math.abs(y) > 90)) y = y >= 0 ? 180 - y : -180 - y; return name(y).label; };
    const q = Math.max(5, Math.floor(per.length / 4)), from = seg(per.slice(0, q), nose.slice(0, q)), to = seg(per.slice(-q), nose.slice(-q));
    if (from !== to) { turning = true; label = `Turns during the clip · ${from} to ${to}`; }
  }
  return { perspective: v.p, yaw: Math.round(yaw), label, turning };
}

// ------------------------------------------------------------------ measurements
// Full range check at the start of each lift. Elbow pulls (curls, rows): the arm must be fully straight (>= 170°, allowing for tracking error).
// Presses and squats: depth at the bottom (elbow <= 90°, knee <= 90°, hip <= 100°).
const FULL = { open: { elbow: 170, shoulder: 165 }, close: { elbow: 90, knee: 90, hip: 100, shoulder: 30 } };

// One side: angle series, reps, tempo, end positions, confidence.
function measureSide(t, cfg, sd) {
  const fps = t.fps, aspect = t.aspect, tri = TRIPLE[cfg.joint], off = offOf(t, sd), pts = t.frames;
  const P = (i, k) => pts[i][off + KEYS.indexOf(k)];
  const plane = t.plane || cfg.plane, persp = t.perspective || "left", fitness = fit(plane, persp);
  // hand corrections that touch this side's angle joints (other joints, or the other side, don't count)
  const bits = tri.reduce((b, k) => b | (1 << (off + KEYS.indexOf(k))), 0);
  const edited = !!t.manual && Object.values(t.manual).some((m) => m & bits);
  // joints in a fast rep reach ~700°/s; well beyond ~1100°/s between frames means the rig lost the joint
  const countJumps = (a) => { let n = 0; for (let i = 1; i < a.length; i++) if (Math.abs(a[i] - a[i - 1]) > 1100 / fps) n++; return n; };
  const ang2d = pts.map((_, i) => angle(P(i, tri[0]), P(i, tri[1]), P(i, tri[2]), aspect));
  // 3D side angles: new format stores one series per side; older analyses one series for the tracked side
  // with stored depths the 3D angle is rebuilt from the current rig, so it follows hand corrections
  const dzs = t.dz && t.dz[sd] && t.dz[sd].length === pts.length ? t.dz[sd] : null;
  let a3 = dzs ? pts.map((f, i) => dzs[i] ? fused(f, dzs[i], tri, off, aspect) : null)
    : t.a3d ? (Array.isArray(t.a3d[0]) || t.a3d[0] === null ? t.a3d[sd] : (sidesOf(t).length === 1 ? t.a3d : null)) : null;
  if (a3 && a3.some((v) => v == null)) { a3 = a3.slice(); let k = a3.findIndex((v) => v != null); if (k < 0) a3 = null; else { for (let i = 0; i < a3.length; i++) { if (a3[i] == null) a3[i] = a3[k]; else k = i; } } }
  const gaps = t.gaps || [], inGap = (i) => gaps.some(([a, b]) => i >= a && i <= b);
  // Side-on to the movement, the 2D image angle is the most accurate. When the camera isn't, use the
  // 3D body-model angle instead (an estimate). Hand-corrected rigs always use the corrected 2D points.
  const has3d = !!(a3 && a3.length === pts.length && fitness !== "good" && (!edited || dzs));
  const j2 = countJumps(ang2d), j3 = has3d ? countJumps(a3) : Infinity;
  // off side-on, the flat image angle folds the forearm onto the upper arm (a 40° curl top reads ~12°), so the
  // 3D angle is preferred unless it is clearly less steady
  const use3d = has3d && j3 <= j2 + 2;
  const rawAng = use3d ? a3.slice() : ang2d, jumps = use3d ? j3 : j2;
  const jumpy = jumps > Math.max(1, rawAng.length * 0.04);
  const ang = (t.v || 0) >= 6 && !edited ? rawAng.slice() : smooth(rawAng, Math.max(1, Math.round(fps / 15) * 2));
  const lean = smooth(pts.map((_, i) => Math.atan2((P(i, "sh")[0] - P(i, "hip")[0]) * aspect, P(i, "hip")[1] - P(i, "sh")[1]) * 180 / Math.PI), 4);
  const upper = smooth(pts.map((_, i) => Math.atan2((P(i, "el")[0] - P(i, "sh")[0]) * aspect, P(i, "el")[1] - P(i, "sh")[1]) * 180 / Math.PI), 4);

  // turning points with hysteresis scaled to the set's own range, so wobble isn't counted as reps
  const sorted = ang.slice().sort((x, y) => x - y), span = sorted[Math.floor(sorted.length * 0.95)] - sorted[Math.floor(sorted.length * 0.05)];
  const HYS = Math.max(20, 0.35 * span);
  // Zig-zag turning points: the direction is only set once the angle has moved HYS from the most extreme
  // value seen so far, so small wobble at the start of a set can't send the counter the wrong way.
  const ext = []; let dir = 0, lastI = -1, hiI = -1, loI = -1;
  for (let i = 0; i < ang.length; i++) {
    if (inGap(i)) continue;
    if (dir === 0) {
      if (hiI < 0 || ang[i] > ang[hiI]) hiI = i; if (loI < 0 || ang[i] < ang[loI]) loI = i;
      if (ang[hiI] - ang[i] >= HYS) { ext.push({ i: hiI, type: "max" }); dir = -1; lastI = i; }
      else if (ang[i] - ang[loI] >= HYS) { ext.push({ i: loI, type: "min" }); dir = 1; lastI = i; }
      continue;
    }
    if (dir > 0 && ang[i] > ang[lastI]) { lastI = i; continue; }
    if (dir < 0 && ang[i] < ang[lastI]) { lastI = i; continue; }
    if (Math.abs(ang[i] - ang[lastI]) >= HYS) { ext.push({ i: lastI, type: dir > 0 ? "max" : "min" }); dir = -dir; lastI = i; }
  }
  if (dir !== 0) ext.push({ i: lastI, type: dir > 0 ? "max" : "min" });
  const tOf = (i) => t.ts && t.ts.length === pts.length ? t.ts[i] / 1000 : i / fps;
  const ecc = [], con = [], eI = [], cI = [];
  const vel = (j) => (ang[Math.min(ang.length - 1, j + 2)] - ang[Math.max(0, j - 2)]) / (Math.min(ang.length - 1, j + 2) - Math.max(0, j - 2) || 1); // °/frame
  // How far the limb has travelled, for finding where a phase really starts and ends. Most lifts move the body
  // along the limb (hip toward the ankle in a squat, shoulder toward the hands in a push-up or pull-up), so travel
  // is the distance between the two outer joints, sin(angle / 2): the last degrees of straightening a leg barely
  // move the body. Curls and triceps work swing the hand on an arc around the joint, so there it is the angle.
  const travel = cfg.drift ? (x) => x / 180 : (x) => Math.sin(x * Math.PI / 360), creep = cfg.drift ? 0.015 : 0.02;
  for (let k = 0; k + 1 < ext.length; k++) {
    const a = ext[k], b = ext[k + 1], d = ang[b.i] - ang[a.i];
    // a half-rep needs real range and takes real time; anything shorter is tracking wobble
    if (Math.abs(d) < HYS || tOf(b.i) - tOf(a.i) < 0.15) continue;
    // departure and arrival. Walking out from the fastest moment of the phase, only a near-stop (speed under 8% of
    // the peak and under 10°/s) within 10% of the phase's range from an end stops the walk, so a wobble, a sticking
    // point or a tracking gap partway through doesn't cut the phase short.
    let pk = a.i, vp = 0; for (let j = a.i; j <= b.i; j++) { const v = Math.abs(vel(j)); if (v > vp) { vp = v; pk = j; } }
    const thr = Math.max(10 / fps, 0.08 * vp), nearEnd = 0.1 * Math.abs(d);
    let s0 = pk; while (s0 > a.i && !(Math.abs(vel(s0)) <= thr && Math.abs(ang[s0] - ang[a.i]) <= nearEnd)) s0--;
    let s1 = pk; while (s1 < b.i && !(Math.abs(vel(s1)) <= thr && Math.abs(ang[s1] - ang[b.i]) <= nearEnd)) s1++;
    // Then the slow creep at each end where the joint rests is left out: the phase starts once the limb has
    // travelled 2% of the way (1.5% on curls) from where it rested, and ends once it is that close to where it
    // stops, so a hold, or a slow settle into the bottom or the top, isn't counted as lowering or lifting.
    const tol = creep * Math.abs(travel(ang[b.i]) - travel(ang[a.i]));
    if (Math.abs(vel(s0)) <= thr) { const c0 = travel(ang[s0]); while (s0 < s1 - 1 && Math.abs(travel(ang[s0 + 1]) - c0) <= tol) s0++; }
    if (Math.abs(vel(s1)) <= thr) { const c1 = travel(ang[s1]); while (s1 > s0 + 1 && Math.abs(travel(ang[s1 - 1]) - c1) <= tol) s1--; }
    const opening = a.type === "min", isEcc = (opening && cfg.ecc === "open") || (!opening && cfg.ecc === "close");
    (isEcc ? ecc : con).push([r1(tOf(s0)), r1(tOf(s1))]); (isEcc ? eI : cI).push([a.i, b.i, s0, s1]);
  }
  // one record per rep (each lifting phase with the lowering phase next to it), kept for left/right comparison
  const open = cfg.ecc === "open";
  // The angle at a turning point: the mean of the 5 frames around it, so a single noisy frame at the extreme
  // doesn't decide a rep's depth or lockout. Per-rep values and the set's averages both use it, so they agree.
  const at = (i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 2); j <= Math.min(ang.length - 1, i + 2); j++) if (!inGap(j)) { s += ang[j]; c++; } return c ? s / c : ang[i]; };
  // A turning point on the first or last tracked frame while the joint is still moving is only where the clip
  // starts or ends mid-movement, not a real top or bottom, so it isn't averaged into the set's end positions.
  let first = 0, last = ang.length - 1; while (first < last && inGap(first)) first++; while (last > first && inGap(last)) last--;
  const edge = (e) => (e.i <= first + 1 || e.i >= last - 1) && Math.abs(vel(e.i)) > 30 / fps;
  // per rep: range and end positions from the chosen angle, plus the same from the flat 2D angle when the
  // chosen one is the 3D estimate (left/right differences are only called when both agree)
  const near = (A, i, f) => { let v = A[i]; for (let j = Math.max(0, i - 3); j <= Math.min(A.length - 1, i + 3); j++) v = f(v, A[j]); return v; };
  const cycles = cI.map(([a, b, s0, s1]) => {
    const e = eI.find((x) => x[1] === a || x[0] === b), lo = Math.min(at(a), at(b)), hi = Math.max(at(a), at(b));
    const c = { t0: r1(tOf(s0)), t1: r1(tOf(s1)), rom: Math.round(hi - lo), end: Math.round(open ? hi : lo), peak: Math.round(open ? lo : hi), con_s: r1(tOf(s1) - tOf(s0)), ecc_s: e ? r1(tOf(e[3]) - tOf(e[2])) : null };
    // lifting speed (°/s over the lift) and exact arrival time at the top, for the strength estimate
    c.vc = Math.round((hi - lo) / Math.max(0.1, tOf(s1) - tOf(s0))); c.ta = Math.round(tOf(s1) * 100) / 100; c.cs = Math.round((tOf(s1) - tOf(s0)) * 100) / 100;
    if (use3d) {
      const [ia, ib] = at(a) > at(b) ? [a, b] : [b, a], h2 = near(ang2d, ia, Math.max), l2 = near(ang2d, ib, Math.min);
      c.rom2 = Math.round(h2 - l2); c.end2 = Math.round(open ? h2 : l2);
    }
    return c;
  });
  const real = ext.filter((e) => !edge(e)), ends = real.length ? real : ext;
  const maxes = ends.filter((e) => e.type === "max").map((e) => at(e.i));
  const mins = ends.filter((e) => e.type === "min").map((e) => at(e.i));
  // With full reps, the set's two end positions are the averages of each lift's two ends (the numbers the
  // per-rep lines and the left/right table use), so every range shown for a side agrees. Without full reps
  // the turning points are averaged.
  const lifts = cI.map(([a, b]) => [Math.min(at(a), at(b)), Math.max(at(a), at(b))]);
  const dur = (segs) => avg(segs.map((s) => s[1] - s[0]));
  const range = (a) => { const s = a.slice().sort((x, y) => x - y), q = (f) => s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))]; return [q(0.1), q(0.9)]; };

  // confidence: how visible the measured joints were, how often a body was found, and whether the camera suits the plane
  const ti = tri.map((k) => off + KEYS.indexOf(k));
  let vs = 0, vn = 0; const hidden = {};
  let nIn = 0;
  (t.vis || []).forEach((f, i) => { if (inGap(i)) return; nIn++; ti.forEach((j) => { vs += f[j]; vn++; if (f[j] < LOW_VIS) hidden[KEYS[j - off]] = (hidden[KEYS[j - off]] || 0) + 1; }); });
  const visibility = vn ? Math.round(vs / vn / 9 * 100) : 80;
  const score = 0.5 * visibility / 100 + 0.3 * (t.found ?? 100) / 100 + 0.2 * ({ good: 1, fair: 0.6, poor: 0.2 }[fitness]);
  let confidence = fitness === "poor" ? "low" : score >= 0.78 ? "high" : score >= 0.6 ? "medium" : "low";
  if (jumpy) confidence = confidence === "high" ? "medium" : "low";
  const nFrames = nIn || 1;
  const hiddenJoints = Object.keys(hidden).filter((k) => hidden[k] > nFrames * 0.2).map((k) => KEY_NAME[k]);

  const metrics = {
    reps: con.length || ecc.length,
    eccentric_s: dur(ecc) != null ? r1(dur(ecc)) : null,
    concentric_s: dur(con) != null ? r1(dur(con)) : null,
    tut_s: ecc.length + con.length ? r1([...ecc, ...con].reduce((s, x) => s + x[1] - x[0], 0)) : null,
    angle_min: Math.round(lifts.length ? avg(lifts.map((x) => x[0])) : mins.length ? avg(mins) : Math.min(...ang)),
    angle_max: Math.round(lifts.length ? avg(lifts.map((x) => x[1])) : maxes.length ? avg(maxes) : Math.max(...ang)),
    lean: range(lean).map(Math.round),
    drift: cfg.drift ? Math.round(range(upper)[1] - range(upper)[0]) : null,
    visibility, confidence, fit: fitness, hidden: hiddenJoints, jumps, jumpy, source: use3d ? "3d" : "2d",
    // steadiness: mean frame-to-frame change in the angle's slope (°/frame²); real movement is smooth
    jerk: r1(ang.length > 2 ? ang.slice(2).reduce((s, v, i) => s + Math.abs(v - 2 * ang[i + 1] + ang[i]), 0) / (ang.length - 2) : 0),
    // tracking noise (°): how far the angle strays from a smooth local curve. Unlike jerk it doesn't grow with
    // the speed of clean movement, so fast sets aren't mistaken for shaky tracking.
    noise: noiseOf(ang, inGap),
  };
  metrics.rom = metrics.angle_max - metrics.angle_min;
  // an angle that wobbles well away from a smooth curve (clean tracking is about 0.05-0.3°) lowers confidence
  if (metrics.noise > 1) metrics.confidence = metrics.confidence === "high" ? "medium" : "low";
  if (cfg.target != null) metrics.target = cfg.target;
  const reps = cfg.hold ? [] : repVerdicts(cfg, at, con, ecc, cI);
  const judged = reps.filter((r) => r.label);
  if (judged.length) metrics.full_reps = { full: judged.filter((r) => r.full).length, near: judged.filter((r) => r.near).length, total: judged.length };
  const locks = reps.filter((r) => r.lock != null);
  if (locks.length) metrics.lockout = { ok: locks.filter((r) => r.locked).length, total: locks.length, at: locks[0].lock_at };
  // lifting speed: average joint speed while lifting (°/s), and how much it dropped from the fastest early rep
  // to the last reps (speed loss, %), the usual sign of fatigue in velocity-based training
  // (lifts shorter than 0.2 s are tracking glitches, not reps; speed loss needs 4+ reps of a similar range)
  const good = cycles.filter((c) => c.vc > 0 && c.con_s >= 0.2), vcs = good.map((c) => c.vc);
  if (vcs.length) metrics.speed = Math.round(avg(vcs));
  if (vcs.length >= 4 && cv(good.map((c) => c.rom)) < 25) { const best = Math.max(vcs[0], vcs[1]), last = avg(vcs.slice(-2)); metrics.speed_loss = Math.max(0, Math.round((best - last) / best * 100)); }
  return { side: SIDE[sd], ang, lean, ecc, con, reps, cycles, metrics, fitness, use3d, jumpy, hidden: hiddenJoints };
}

// (Re)calculates angles, reps, tempo, confidence, left/right comparison and observations from t.frames.
// Used after analysis and after Configure Rig corrections, so measurements always match the rig shown.
export function compute(t) {
  const cfg = t.cfg || EXERCISES[t.exercise] || EXERCISES["Biceps curl"];
  const plane = t.plane || cfg.plane, persp = t.perspective || "left", fitness = fit(plane, persp);
  const S = {}; sidesOf(t).forEach((sd) => { S[SIDE[sd]] = measureSide(t, cfg, sd); });
  const imb = both(t) ? imbalance(t, cfg, S.left, S.right) : { status: "one-side", joint: JOINT_NAME[cfg.joint].toLowerCase(), reason: "This analysis tracked one side only. Re-track the video to compare left and right." };
  // the main side: the one that worked on a one-sided set; otherwise the better-seen, steadier one, never the
  // side the left/right check found hidden or unsteady, and never a side that barely moved next to one that did
  const q = (s) => s.metrics.visibility - 40 * (s.metrics.noise || 0) - (s.jumpy ? 30 : 0);
  let main = Object.keys(S)[0];
  if (S.left && S.right) {
    if (imb.status === "unilateral") main = imb.moving;
    else {
      main = Math.abs(q(S.left) - q(S.right)) > 3 ? (q(S.right) > q(S.left) ? "right" : "left") : (S.right.metrics.rom > S.left.metrics.rom ? "right" : "left");
      if (imb.bad) main = imb.bad === "left" ? "right" : "left";
      const o = main === "left" ? "right" : "left";
      if (stillS(S[main], S[o]) && movedS(S[o])) main = o;
      // single-leg sets: the front (working) leg, not the rear leg, unless the front leg was the badly seen one
      if (imb.lead && S[imb.lead] && imb.bad !== imb.lead) main = imb.lead;
    }
  }
  if (t.side_locked && S[t.side]) main = t.side;
  const M = S[main], metrics = Object.assign({}, M.metrics);
  // Body pointing at the camera (a push-up or plank filmed head-on): the torso looks short next to the
  // shoulders, joint angles are rough 3D estimates, and torso lean can't be read at all.
  const pointing = foreshortened(t);
  if (pointing) { metrics.confidence = "low"; metrics.pointing = true; }
  const missing = (NEEDS[cfg.joint] || []).filter((g) => t.regions && t.regions[g] < 60);
  metrics.missing = missing.map((g) => REGION_NAME[g]);
  t.side = main;
  t.sides = {}; Object.keys(S).forEach((k) => { t.sides[k] = { angles: S[k].ang.map(Math.round), eccentric: S[k].ecc, concentric: S[k].con, reps: S[k].reps, cycles: S[k].cycles, metrics: S[k].metrics }; });
  t.imbalance = imb;
  if (cfg.hold) return holdResult(t, cfg, S, M, metrics, fitness, plane, persp);

  const J = JOINT_NAME[cfg.joint], F = [], est = fitness === "poor" ? " (estimate)" : "", jl = J.toLowerCase();
  const sideLine = (s) => `${s.side === "left" ? "Left" : "Right"} ${jl}: ${s.metrics.reps} rep${s.metrics.reps === 1 ? "" : "s"}, ${s.metrics.angle_min}°–${s.metrics.angle_max}° (range ${s.metrics.rom}°)` +
    (s.metrics.eccentric_s != null ? `, lowering ${s.metrics.eccentric_s} s` : "") + (s.metrics.concentric_s != null ? `, lifting ${s.metrics.concentric_s} s` : "") + est + ".";
  // left vs right is no longer reported: the findings describe the main side only
  const shownSides = [main];
  if (shownSides.length === 2) { F.push(`Both sides tracked.`); shownSides.forEach((k) => F.push(sideLine(S[k]))); }
  else {
    F.push(`${metrics.reps} rep${metrics.reps === 1 ? "" : "s"} detected on the ${main} side.`);
    if (metrics.eccentric_s != null) F.push(`Lowering phase averages ${metrics.eccentric_s} s. ` + (metrics.eccentric_s < 1.5 ? "That's quick; 2–3 seconds keeps tension on the muscle." : "Good control."));
    if (metrics.concentric_s != null) F.push(`Lifting phase averages ${metrics.concentric_s} s.`);
    F.push(`${J} angle moves between ${metrics.angle_min}° and ${metrics.angle_max}° (range of motion ${metrics.rom}°)${est}.`);
  }
  if (metrics.tut_s != null) F.push(`Estimated time under tension: ${metrics.tut_s} s.`);
  const quick = shownSides.length === 2 ? shownSides.filter((k) => S[k].metrics.eccentric_s != null && S[k].metrics.eccentric_s < 1.5) : [];
  if (quick.length) F.push(`The lowering phase is quick${quick.length < 2 ? " on the " + quick[0] + " side" : ""}; 2–3 seconds keeps tension on the muscle.`);
  if (fitness !== "poor" && cfg.joint === "elbow" && cfg.ecc === "open" && shownSides.some((k) => S[k].metrics.angle_max < 170 && S[k].metrics.reps)) F.push(`The arm doesn't fully straighten at the bottom${shownSides.length === 2 ? " (" + shownSides.filter((k) => S[k].metrics.angle_max < 170 && S[k].metrics.reps).join(" and ") + ")" : ""}.`);
  if (fitness !== "poor" && cfg.joint === "knee" && metrics.angle_min > 100) F.push("Depth stops above parallel.");
  // with the body pointing at the camera the joint speeds are too rough for a strength estimate
  if (pointing && imb.strength) imb.strength = null;
  const reliable = (s) => fitness !== "poor" && !s.jumpy && !pointing;
  // rep verdicts: one line per side when both are shown (sides may move together or take turns)
  if (shownSides.length === 2) {
    const lim = "full" in cfg ? cfg.full : (FULL[cfg.ecc] || {})[cfg.joint];
    shownSides.forEach((k) => {
      const s = S[k], rs = s.reps.filter((r) => r.label), name = k === "left" ? "Left" : "Right";
      if (!rs.length || !reliable(s)) return;
      const ok = rs.filter((r) => r.full).length, list = rs.map((r) => r.angle + "°").join(", ");
      const near = rs.filter((r) => r.near).length, part = rs.length - ok - near;
      const rest = [near ? `${near} almost full` : "", part ? `${part} partial` : ""].filter(Boolean).join(", ");
      if (rs[0].target != null) F.push(`${name}: ${ok} of ${rs.length} rep${rs.length > 1 ? "s" : ""} reached the ${rs[0].target}° target (${list}).`);
      else F.push(`${name} ${rs[0].label.toLowerCase()} per rep: ${list}. ${ok} of ${rs.length} reached full ${rs[0].label.toLowerCase()}${lim != null ? ` (${cfg.ecc === "open" ? lim + "° or more" : lim + "° or less"})` : ""}${rest ? `; ${rest}` : ""}.`);
      const lk = rs.filter((r) => r.lock != null);
      if (lk.length) F.push(`${name} lockout per rep: ${lk.map((r) => r.lock + "°").join(", ")}. ${lk.filter((r) => r.locked).length} of ${lk.length} locked out at the top (${lk[0].lock_at}° or more).`);
    });
  } else if (reliable(M)) M.reps.forEach((r, i) => { const x = repText(r, i); if (x) F.push(x); });
  if (cfg.target != null && (fitness === "poor" || M.jumpy)) F.push(`Target angle ${cfg.target}°: not judged on this video, because the tracking isn't reliable enough.`);
  if (M.use3d) F.push("Angles are measured from the 3D body model because the camera isn't side-on to the movement (estimate).");
  if (t.view_label) F.push(`Camera angle: ${t.view_label}${t.turning && !/^Turns/.test(t.view_label) ? " (you turn during the clip)" : ""}.`);
  if (missing.length) F.push(`Out of view for much of the video: ${metrics.missing.join(", ").toLowerCase()}. Keep ${missing.length > 1 ? "them" : "it"} in frame for this exercise.`);
  if (pointing) F.push("Your body points toward the camera, so joint angles are rough estimates and per-rep verdicts aren't given. For push-ups, planks and other floor exercises, film side-on.");
  // torso swing only means momentum where the torso should stay still: curls and triceps work, and raises
  // (lateral, front, Y, rear-delt). Never squats, hinges, lunges, rows (an upright row included), push-ups or presses.
  const swing = !!cfg.drift || (cfg.joint === "shoulder" && cfg.ecc === "close" && !/\brow\b/i.test(t.exercise || ""));
  if (swing && metrics.confidence === "high" && metrics.lean[1] - metrics.lean[0] > 10) F.push(`Torso angle changes ${metrics.lean[1] - metrics.lean[0]}° during the set, which usually means momentum is helping.`);
  if (metrics.confidence === "high" && metrics.drift != null && metrics.drift > 15) F.push(`Upper arm drifts about ${metrics.drift}° during the set. Keep the elbows pinned.`);
  if (M.jumpy) F.push(`The ${jl} point jumped between frames ${M.metrics.jumps} times, so PerfectForm.Ai probably lost the joint at moments. Check the rig with Configure Rig or film again with the joint in clear view.`);
  if (M.hidden.length) F.push(`Hard to see: ${M.hidden.join(", ")}. Measurements involving ${M.hidden.length > 1 ? "these joints" : "this joint"} are less reliable.`);
  if (fitness === "poor") F.push(`This camera angle (${PERSPECTIVES[persp]}) can't measure ${PLANES[plane].toLowerCase()}-plane movement reliably. ${ADVICE[plane]}`);
  else if (persp === "front" && !pointing) F.push("Front-on view: the recommended camera angle for the rig.");
  else if (fitness === "fair") F.push(`Camera angle is usable but not ideal. ${ADVICE[plane]}`);

  // is this the exercise that was filmed? (said first, because every other number depends on it)
  const mm = matchCheck(t, cfg, S, M); metrics.match = mm ? mm.kind : "ok"; t.match = mm || null;
  if (mm) F.unshift(mm.text);
  return Object.assign(t, { plane, angles: M.ang.map(Math.round), eccentric: M.ecc, concentric: M.con, reps: M.reps, metrics, findings: F });
}

// The chosen joint barely moved or did no full reps: say why, and point to another joint that clearly did reps
// (the wrong exercise picked, or the camera missed the set). Holds are skipped.
const DOES = { elbow: "a curl, press, row or pull-up", knee: "a squat or lunge", hip: "a hinge such as a deadlift, swing or hip thrust", shoulder: "a raise or fly" };
function matchCheck(t, cfg, S, M) {
  if (cfg.hold) return null;
  const sides = Object.values(S), rom = Math.max(...sides.map((s) => s.metrics.rom)), reps = Math.max(...sides.map((s) => s.metrics.reps));
  if (rom >= 35 && reps >= 1) return null;
  const J = JOINT_NAME[cfg.joint].toLowerCase();
  let best = null;
  Object.keys(t.motion || {}).forEach((K) => { if (K === cfg.joint) return; (t.motion[K] || []).forEach((m) => { if (m && m[2] >= 50 && m[0] >= 50 && m[1] >= 2 && (!best || m[0] > best.rom)) best = { joint: K, rom: m[0], reps: m[1] }; }); });
  if (best) {
    const K = JOINT_NAME[best.joint].toLowerCase();
    return { kind: "mismatch", joint: cfg.joint, rom, other: best, text: `Check the exercise: the ${J} barely moved (range ${rom}°), but the ${K}s moved through about ${best.rom}° for about ${best.reps} rep${best.reps === 1 ? "" : "s"}, which looks like ${DOES[best.joint]}. Pick the exercise you filmed so reps and range are measured on the right joint.` };
  }
  const vis = M.metrics.visibility;
  const why = vis < 50 ? `the ${J} was hidden for much of the video (seen ${vis}% of the time). Keep the whole body in frame.`
    : rom < 35 ? `the ${J} moved through only ${rom}°, and no other joint moved through full reps either. Check that the video shows the set itself.`
    : `the ${J} moved (range ${rom}°) but never went down and back up through a complete rep. Each rep needs a lowering and a lifting phase.`;
  return { kind: "no-reps", joint: cfg.joint, rom, text: `No reps found: ${why}` };
}

// Torso length (shoulder midpoint to hip midpoint) against shoulder width, median over the clip. Upright and
// facing the camera it is about 1.2-1.4; side-on it is large; with the body pointing at the camera it drops
// well below 1. Needs both sides stored.
function foreshortened(t) {
  if (!both(t)) return false;
  const persp = t.perspective || "front"; if (persp !== "front" && persp !== "rear") return false;
  const si = KEYS.indexOf("sh"), hi = KEYS.indexOf("hip"), a = t.aspect || 1, r = [];
  t.frames.forEach((f) => {
    const sw = Math.hypot((f[si][0] - f[NK + si][0]) * a, f[si][1] - f[NK + si][1]);
    const tl = Math.hypot(((f[si][0] + f[NK + si][0]) - (f[hi][0] + f[NK + hi][0])) / 2 * a, ((f[si][1] + f[NK + si][1]) - (f[hi][1] + f[NK + hi][1])) / 2);
    if (sw > 1e-3) r.push(tl / sw);
  });
  return r.length > 10 && median(r) < 0.75;
}

// Left vs right ("side-to-side balance"). Compares the two sides rep by rep. A difference is only called when
// both sides were clearly in view, there are at least 3 reps per side, the gap is bigger than a threshold AND
// bigger than the normal rep-to-rep variation, and the same side is lower on at least 3 of 4 rep pairs.
// Thresholds are widened 1.5x when the camera is off front-on. These are movement measurements from video;
// they say nothing about muscle strength.
const BALANCE_NOTE = "PerfectForm.Ai compares how your two sides moved on video. Which side looks stronger is estimated from lifting speed, assuming both sides moved the same weight; it isn't a force or strength test and isn't a medical assessment. If something hurts, talk to a qualified professional.";
function imbalance(t, cfg, L, R) {
  const J = JOINT_NAME[cfg.joint].toLowerCase(), persp = t.perspective || "front", open = cfg.ecc === "open";
  const out = { joint: J, status: "ok", left: pick(L), right: pick(R), note: BALANCE_NOTE, flags: [] };
  function pick(s) { const m = s.metrics; return { reps: m.reps, rom: m.rom, min: m.angle_min, max: m.angle_max, end: open ? m.angle_max : m.angle_min, ecc_s: m.eccentric_s, con_s: m.concentric_s, visibility: m.visibility, jumpy: m.jumpy, noise: m.noise, speed: m.speed, speed_loss: m.speed_loss }; }
  out.end_label = open ? "Extension (bottom)" : "Depth (bottom)";
  // how far off front-on the camera is: the detected angle, or the view the user picked if they changed it
  const auto = !t.perspective_auto || persp === t.perspective_auto;
  const off = auto ? (t.yaw == null ? 0 : Math.min(Math.abs(t.yaw), 180 - Math.abs(t.yaw))) : persp === "oblique" ? 30 : 0;
  const no = (reason, bad) => { out.status = "not-comparable"; out.reason = reason; if (bad) out.bad = bad; return out; };
  const other = (x) => (x === "left" ? "right" : "left");
  // Single-leg sets (lunges, split squats, step-ups): out.lead is the leg that leads, i.e. the front, working
  // leg ("left" or "right"; null when it can't be told, or the legs take turns). The front hip bends through
  // each rep while the rear hip stays open, so the leg whose hip moved clearly more (20° more, and 1.5 times as
  // much) leads. When the hips can't tell (front-on, the bend is toward the camera), the leg whose knee moved
  // through clearly more range (15% more) leads. Set before any early return, so side-on clips have it too.
  const uniLeg = (cfg.uni || ((resolveExercise(t.exercise || "").cfg || {}).uni)) === "leg";
  out.lead = null;
  if (uniLeg) {
    const hp = (t.motion && t.motion.hip) || [], h = [0, 1].map((i) => (hp[i] ? hp[i][0] : null));
    const kn = cfg.joint === "knee" ? [L.metrics.rom, R.metrics.rom] : [0, 1].map((i) => (t.motion && t.motion.knee && t.motion.knee[i] ? t.motion.knee[i][0] : null));
    const more = (a, b, d, f) => a != null && b != null && a - b >= d && a >= f * b;
    out.lead = more(h[0], h[1], 20, 1.5) ? "left" : more(h[1], h[0], 20, 1.5) ? "right" : more(kn[0], kn[1], 1, 1.15) ? "left" : more(kn[1], kn[0], 1, 1.15) ? "right" : null;
  }
  if (persp === "left" || persp === "right") return no("From this side-on view the far side of the body is mostly hidden, so left and right aren't compared. Film front-on to see both sides.");
  if (t.turning && auto) return no("You turn during the clip, so each side is nearer the camera for part of it and left and right aren't compared. Film facing the camera the whole set to compare sides.");
  if (off > 40) return no(`The camera is ${Math.round(off)}° off front-on, which makes one side look shorter than the other, so left and right aren't compared. Film facing the camera (or directly from behind) to compare sides.`);
  const vL = L.metrics.visibility, vR = R.metrics.visibility;
  if (Math.min(vL, vR) < 55 || Math.min(vL, vR) < 0.6 * Math.max(vL, vR)) { const h = vL < vR ? "left" : "right"; return no(`The ${h} ${J} is hidden for much of the video, so left and right aren't compared. Film front-on with both sides in view.`, h); }
  // steadiness: tracking noise in degrees (distance from a smooth curve; about 0.05-0.3 on clean video). A side
  // much noisier than the other is usually turned away or partly hidden, and its numbers can't be trusted.
  const nL = L.metrics.noise || 0, nR = R.metrics.noise || 0, noisier = L.jumpy && !R.jumpy ? "left" : R.jumpy && !L.jumpy ? "right" : Math.min(nL, nR) > 1 ? null : nL > nR ? "left" : nR > nL ? "right" : null;
  const shaky = L.jumpy || R.jumpy || Math.max(nL, nR) > 1 || (Math.max(nL, nR) > 0.6 && Math.max(nL, nR) > 2 * Math.min(nL, nR));
  const unsteady = () => no(`Tracking was unsteady on ${noisier ? "the " + noisier + " side" : "both sides"}, so left and right aren't compared on this video. Film front-on with both sides in clear view.`, noisier);

  // holds: no reps, so the average position of each side is reported and no difference is called
  if (cfg.hold) {
    if (shaky) return unsteady();
    const held = (s) => { const g = t.gaps || [], a = s.ang.filter((_, i) => !g.some(([x, y]) => i >= x && i <= y)), q = a.slice().sort((x, y) => x - y), pq = (f) => q[Math.round(f * (q.length - 1))]; return { avg: Math.round(avg(a)), spread: Math.round(pq(0.9) - pq(0.1)) }; };
    const hl = held(L), hr = held(R);
    Object.assign(out.left, hl); Object.assign(out.right, hr); out.hold = true; out.end_gap = Math.abs(hl.avg - hr.avg);
    out.summary = `Left ${J} averages ${hl.avg}°, right ${hr.avg}° during the hold. A hold has no reps to check consistency against, so no left/right difference is called.`;
    return out;
  }

  // one-sided sets: one arm works while the other rests (concentration curl, single-arm work), or a single-leg
  // exercise where the free leg barely moves. In split-stance work (lunges, split squats) both legs bend but do
  // different jobs, so they can't be compared within one set.
  const uni = cfg.uni || ((resolveExercise(t.exercise || "").cfg || {}).uni);
  const limb = cfg.joint === "knee" || cfg.joint === "hip" ? "leg" : "arm";
  const one = movedS(L) && stillS(R, L) ? "left" : movedS(R) && stillS(L, R) ? "right" : null;
  const unilateral = (m) => { out.status = "unilateral"; out.moving = m; if (uniLeg) out.lead = m; out.summary = `Only the ${m} ${limb} worked in this set, so it's measured on its own. Film the other ${limb} too: each single-${limb} set is kept in the left vs right history.`; return out; };
  if (one) return unilateral(one);
  // a single-arm exercise: one arm worked while the other did clearly less (less than 60% of the range, fewer
  // reps). When both arms did full reps (each arm filmed in turn in one clip), both are measured and compared.
  const big = L.metrics.rom >= R.metrics.rom ? L : R, small = big === L ? R : L;
  if (uni === "arm" && movedS(big) && small.metrics.rom < 0.6 * big.metrics.rom && small.metrics.reps < big.metrics.reps) return unilateral(big === L ? "left" : "right");
  // split stance with a good view: each leg is measured; out.split marks the set for the left vs right history by leading leg
  if (uni === "leg") { out.split = true; return no("In lunges, split squats and other single-leg work the two legs do different jobs, so left and right aren't compared within one set. Film a set leading with each leg to compare them."); }
  if (shaky) return unsteady();
  if (!movedS(L) && !movedS(R)) return no("Not enough movement on either side to compare left and right.");

  // do the sides move together (squat, barbell curl) or take turns (alternating curls, walking lunges)?
  const a = L.ang, b = R.ang, n = Math.min(a.length, b.length), ma = avg(a.slice(0, n)), mb = avg(b.slice(0, n));
  let best = 0, bestC = -Infinity, c0 = 0; const maxLag = Math.round(t.fps * 0.5);
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    let s = 0, sa = 0, sb = 0;
    for (let i = Math.max(0, -lag); i < Math.min(n, n - lag); i++) { const x = a[i] - ma, y = b[i + lag] - mb; s += x * y; sa += x * x; sb += y * y; }
    const c = s / (Math.sqrt(sa * sb) || 1); if (lag === 0) c0 = c; if (c > bestC) { bestC = c; best = lag; }
  }
  out.alternating = c0 < 0;
  // on a lift both sides do together, very different rep counts mean one side's tracking failed, not a difference
  if (!out.alternating && Math.abs(out.left.reps - out.right.reps) >= 2) return no(`The two sides tracked differently (${out.left.reps} vs ${out.right.reps} reps on a lift both sides do together), so left and right aren't compared on this video. Film front-on with both sides clearly in view.`);

  // rep pairs: in order when the sides take turns; when they move together, each rep is paired with the
  // other side's rep it overlaps most in time
  const CL = L.cycles || [], CR = R.cycles || [], pairs = [];
  if (out.alternating) for (let i = 0; i < Math.min(CL.length, CR.length); i++) pairs.push([CL[i], CR[i]]);
  else {
    const cand = [], uL = new Set(), uR = new Set();
    CL.forEach((p, i) => CR.forEach((q, j) => { const ov = Math.min(p.t1, q.t1) - Math.max(p.t0, q.t0); if (ov > 0) cand.push([ov, i, j]); }));
    cand.sort((x, y) => y[0] - x[0]).forEach(([, i, j]) => { if (uL.has(i) || uR.has(j)) return; uL.add(i); uR.add(j); pairs.push([CL[i], CR[j]]); });
    pairs.sort((x, y) => x[0].t0 - y[0].t0);
  }
  out.pairs = pairs.length;
  // the table shows the paired reps' averages, so its numbers, the gap and the sentences all agree
  if (pairs.length) [["left", 0], ["right", 1]].forEach(([k, i]) => {
    const pm = (key, f) => { const v = pairs.map((p) => p[i][key]).filter((x) => x != null); return v.length ? f(avg(v)) : null; };
    Object.assign(out[k], { rom: pm("rom", Math.round), end: pm("end", Math.round), ecc_s: pm("ecc_s", r1), con_s: pm("con_s", r1), speed: pm("vc", Math.round) });
  });
  const pct = (x, y) => x == null || y == null || Math.max(x, y) <= 0 ? null : Math.round(Math.abs(x - y) / Math.max(x, y) * 100);
  out.si = { rom: pct(out.left.rom, out.right.rom), ecc: pct(out.left.ecc_s, out.right.ecc_s), con: pct(out.left.con_s, out.right.con_s) };
  out.end_gap = out.left.end != null && out.right.end != null ? Math.abs(out.left.end - out.right.end) : null;
  out.lower = out.left.rom < out.right.rom ? "left" : out.right.rom < out.left.rom ? "right" : null;
  out.flagged = { rom: false, end: false, ecc: false, con: false, reps: false };
  out.lag_ms = !out.alternating && bestC >= 0.8 ? Math.round(best / t.fps * 1000) : null;
  if (pairs.length < 3) {
    out.summary = `Both sides measured. PerfectForm.Ai needs at least 3 matched reps on each side before it calls a left/right difference${pairs.length ? ` (this set has ${pairs.length})` : ""}.`;
    return out;
  }
  // per metric: mean gap, the side that is lower, how consistent that is, and the rep-to-rep noise
  const k = off > 20 ? 1.5 : 1, F = [], sd = (v) => { const m = avg(v); return v.length > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)) : 0; };
  const stat = (key) => {
    const P = pairs.filter(([p, q]) => p[key] != null && q[key] != null); if (P.length < 3) return null;
    const lv = P.map(([p]) => p[key]), rv = P.map(([, q]) => q[key]), mL = avg(lv), mR = avg(rv), low = mL < mR ? "left" : "right";
    const same = P.filter(([p, q]) => (low === "left" ? p[key] < q[key] : q[key] < p[key])).length;
    return { mL, mR, low, same, n: P.length, pct: Math.abs(mL - mR) / Math.max(mL, mR, 1e-9) * 100, gap: Math.abs(mL - mR), cv: Math.sqrt((cv(lv) ** 2 + cv(rv) ** 2) / 2), sd: Math.sqrt((sd(lv) ** 2 + sd(rv) ** 2) / 2) };
  };
  const steady = (s) => s.same / s.n >= 0.75;
  const ofN = (s) => `${s.same} of ${s.n} rep pairs`;
  // On a lift both sides do together the two sides can't move at very different speeds; a big, steady tempo
  // gap means the reps were matched wrongly or one side was misread, so nothing is compared.
  if (!out.alternating && ["ecc_s", "con_s"].some((key) => { const s = stat(key); return s && s.pct >= 35 && s.gap >= 0.4 && steady(s); }))
    return no("On a lift both sides do together, the two sides' reps didn't line up in time, so one side was probably misread. Left and right aren't compared on this video.");
  // When the angles are 3D estimates (camera facing you), depth errors can exaggerate a gap, so the flat
  // 2D angle must show the same difference on the same side too, and the smaller of the two is reported.
  const romOk = (s) => s && s.pct >= 10 * k && s.pct >= 2 * s.cv && steady(s);
  const endOk = (s) => s && s.gap >= 8 * k && s.gap >= 2 * s.sd && steady(s);
  const rom = stat("rom"), rom2 = stat("rom2"), end = stat("end"), end2 = stat("end2");
  const romPass = romOk(rom) && (!rom2 || (romOk(rom2) && rom2.low === rom.low));
  const endPass = endOk(end) && (!end2 || (endOk(end2) && end2.low === end.low));
  out.methods = rom2 ? "2d+3d" : "single";
  // range shown as "smaller–larger" when the two methods differ
  const span2 = (a, b, f) => { const x = [a, b].filter((v) => v != null).map((v) => Math.round(f(v))); if (!x.length) return null; const lo = Math.min(...x), hi = Math.max(...x); return { lo, txt: lo === hi ? String(lo) : lo + "–" + hi }; };
  const romR = rom && span2(rom.pct, rom2 && rom2.low === rom.low ? rom2.pct : null, (v) => v);
  if (romR) { out.si.rom = romR.lo; out.si.rom_text = romR.txt + "%"; }
  if (romPass) {
    out.flagged.rom = true; out.lower = rom.low;
    F.push(`Range of motion: the ${rom.low} ${J} moved through ${romR.txt}% less than the ${other(rom.low)} (${Math.round(rom.low === "left" ? rom.mL : rom.mR)}° vs ${Math.round(rom.low === "left" ? rom.mR : rom.mL)}°, ${ofN(rom)}).`);
  }
  const endR = end && span2(end.gap, end2 && end2.low === end.low ? end2.gap : null, (v) => v);
  if (endR) { out.end_gap = endR.lo; out.end_gap_text = endR.txt + "°"; }
  if (endPass) {
    // open lifts: less extension = the lower angle; closing lifts: less depth = the higher angle
    const short = open ? end.low : other(end.low), sv = Math.round(short === "left" ? end.mL : end.mR), ov = Math.round(short === "left" ? end.mR : end.mL);
    out.flagged.end = true; out.end_short = short;
    F.push(`${open ? "Extension" : "Depth"}: the ${short} ${J} ${open ? "straightened" : "bent"} to ${sv}°, the ${other(short)} to ${ov}° (${endR.txt}° gap, ${ofN(end)}).`);
  }
  // tempo is only compared when the sides take turns (on a lift done together it is tied to the other side)
  if (out.alternating) [["ecc", "ecc_s", "Lowering"], ["con", "con_s", "Lifting"]].forEach(([f, key, name]) => {
    const s = stat(key);
    if (s && s.pct >= 20 * k && s.gap >= 0.25 && s.pct >= 2 * s.cv && steady(s)) {
      out.flagged[f] = true; out.si[f] = Math.round(s.pct);
      const fast = s.low;
      F.push(`${name} speed: the ${fast} side was quicker (${r1(fast === "left" ? s.mL : s.mR)} s vs ${r1(fast === "left" ? s.mR : s.mL)} s per rep, ${ofN(s)}).`);
    }
  });
  if (out.lag_ms != null && Math.abs(out.lag_ms) >= 200) F.push(`Timing: the ${out.lag_ms > 0 ? "right" : "left"} side trails the ${out.lag_ms > 0 ? "left" : "right"} by about ${r1(Math.abs(out.lag_ms) / 1000)} s.`);
  out.flags = F;
  out.strength = strength(out, pairs, L, R, stat, steady, k, romPass ? rom.low : null);
  const lr = `left ${out.left.rom}° vs right ${out.right.rom}°`;
  // a steady gap that isn't called: under the threshold on the chosen angle. When the flat 2D angle shows the
  // threshold or more, the sentence says so instead of calling the whole range "under" it. A value just under
  // the threshold is shown with one decimal, so it never reads as the threshold itself.
  const gapTxt = () => {
    const lim = 10 * k, f = (v) => (v < lim && Math.round(v) >= lim ? v.toFixed(1) : String(Math.round(v)));
    const v = [rom.pct, rom2 && rom2.low === rom.low ? rom2.pct : null].filter((x) => x != null).sort((x, y) => x - y);
    const txt = f(v[0]) === f(v[v.length - 1]) ? f(v[0]) : f(v[0]) + "–" + f(v[v.length - 1]);
    return v[v.length - 1] < lim ? `a ${txt}% gap, under the ${lim}% PerfectForm.Ai needs before calling one`
      : `a ${txt}% gap, but PerfectForm.Ai only calls one when both angle estimates show at least ${lim}%, and only the flat camera view does`;
  };
  out.summary = F.length ? `Left vs right: ${F.length} consistent difference${F.length > 1 ? "s" : ""} across ${pairs.length} rep pairs (estimates from video).`
    : romOk(rom) && !romPass ? `No left/right difference called across ${pairs.length} rep pairs.`
    : rom && rom.pct >= 4 && rom.pct >= 2 * rom.cv ? `No left/right difference called across ${pairs.length} rep pairs. Range of motion ${lr}: ${steady(rom) ? gapTxt() : `a ${romR.txt}% average gap, but the lower side changed from rep to rep`}.`
    // a gap of 4% or more is never called even: it is reported, with why it isn't called a difference
    : rom && rom.pct >= 4 ? `No left/right difference called across ${pairs.length} rep pairs. Range of motion ${lr}: the ${rom.low} side moved less on ${ofN(rom)}, but the reps varied too much from one to the next to call a difference.`
    : `Left and right moved evenly across ${pairs.length} rep pairs: range of motion ${lr}, within normal rep-to-rep variation.`;
  return out;
}
// Strength estimate. With the same weight on both sides, the stronger side tends to lift it faster, to slow
// down less as the set goes on, and, on a lift both sides do together, not to trail the other side. Each sign
// only counts when it holds on at least 3 of every 4 rep pairs. It's a hint from speed, never a force reading.
function strength(out, pairs, L, R, stat, steady, k, lowRom) {
  const other = (x) => (x === "left" ? "right" : "left"), signs = [];
  // Lifting time is compared rep pair by rep pair (so a set that slows down on both sides doesn't hide a steady
  // gap). Time, not angle speed, so a range misread on one side can't make it look slower. A side that is
  // quicker only because it moved through less range doesn't count.
  const cs = (c) => c.cs ?? c.con_s, VP = pairs.filter(([p, q]) => cs(p) >= 0.2 && cs(q) >= 0.2), d = VP.map(([p, q]) => (cs(q) - cs(p)) / Math.max(cs(p), cs(q)));
  if (out.alternating && VP.length >= 3) {
    const md = avg(d), sdd = Math.sqrt(d.reduce((a, x) => a + (x - md) ** 2, 0) / (d.length - 1)), same = d.filter((x) => Math.sign(x) === Math.sign(md)).length;
    const quick = md > 0 ? "left" : "right";
    if (Math.abs(md) * 100 >= 12 * k && Math.abs(md) >= 2 * sdd / Math.sqrt(d.length) && same / d.length >= 0.75 && lowRom !== quick)
      signs.push({ side: quick, text: `lifted each rep about ${Math.round(Math.abs(md) * 100)}% quicker (${same} of ${d.length} rep pairs)` });
  }
  // speed loss only counts when the side that slowed down less wasn't the slower side to begin with
  const vl = (s) => s.metrics.speed_loss, mt = (i) => avg(VP.map((p) => cs(p[i])));
  const lessV = vl(L) != null && vl(R) != null ? (vl(L) < vl(R) ? "left" : "right") : null;
  if (out.alternating && lessV && Math.abs(vl(L) - vl(R)) >= 15 && VP.length >= 3 && mt(lessV === "left" ? 0 : 1) <= 1.1 * mt(lessV === "left" ? 1 : 0)) {
    const less = lessV, [a, b] = less === "left" ? [vl(L), vl(R)] : [vl(R), vl(L)];
    signs.push({ side: less, text: `slowed down less as the set went on (${a}% vs ${b}% speed loss from the first reps to the last)` });
  }
  if (!out.alternating) {
    const P = pairs.filter(([p, q]) => p.ta != null && q.ta != null), d = P.map(([p, q]) => q.ta - p.ta), m = avg(d) || 0;
    const same = d.filter((x) => Math.sign(x) === Math.sign(m) && Math.abs(x) >= 0.05).length;
    if (P.length >= 3 && Math.abs(m) >= 0.1 && same / P.length >= 0.75) {
      const lead = m > 0 ? "left" : "right";
      signs.push({ side: lead, text: `reached the top about ${r1(Math.abs(m))} s before the ${other(lead)} (${same} of ${P.length} reps)` });
    }
  }
  const sides = [...new Set(signs.map((x) => x.side))];
  if (!signs.length) return { side: null, confidence: null, signs, text: out.alternating
    ? `Strength estimate: no consistent difference in lifting speed or slow-down between the sides on this set, so neither looks stronger.`
    : `Strength estimate: both sides reached the top together on every rep, with no sign of one side trailing.` };
  if (sides.length > 1) return { side: null, confidence: null, signs, text: `Strength estimate: mixed signs (${signs.map((x) => `the ${x.side} side ${x.text}`).join("; ")}), so neither side is called stronger.` };
  const side = sides[0], confidence = signs.length >= 2 ? "moderate" : "low";
  const extra = lowRom === other(side) ? ` The ${other(side)} side also moved through less range, which often goes with the weaker side.` : "";
  return { side, confidence, signs, text: `Strength estimate (${confidence} confidence): the ${side} side looks stronger on this set. It ${signs.map((x) => x.text).join(", and ")}.${extra} This assumes both sides moved the same weight: video shows speed, not force.` };
}
// moved: real reps with real range. still: no reps, or far less range than the other side (a resting arm
// that sways a little next to the working one).
const movedS = (s) => s.metrics.rom >= 40 && s.metrics.reps >= 1;
const stillS = (s, o) => s.metrics.reps === 0 || s.metrics.rom < Math.max(25, 0.35 * o.metrics.rom);

// Holds and carries: no reps. Reports how long the position is held and how steady the joint and torso stay.
function holdResult(t, cfg, S, M, metrics, fitness, plane, persp) {
  const J = JOINT_NAME[cfg.joint], ang = M.ang, s = ang.slice().sort((a, b) => a - b), q = (f) => Math.round(s[Math.round(f * (s.length - 1))]);
  const av = Math.round(ang.reduce((a, b) => a + b, 0) / ang.length), spread = q(0.9) - q(0.1), leanSpread = metrics.lean[1] - metrics.lean[0];
  Object.assign(metrics, { reps: 0, eccentric_s: null, concentric_s: null, tut_s: t.duration, hold: true, angle_avg: av, angle_spread: spread });
  const F = [`Held for about ${t.duration} s.`, `${J} angle averages ${av}° and stays within ${spread}° (10th–90th percentile)${fitness === "poor" ? " (estimate)" : ""}.`];
  F.push(spread <= 8 ? "Very steady position." : spread <= 15 ? "Mostly steady, with some movement." : "The position shifts noticeably during the hold.");
  if (metrics.confidence !== "low" && leanSpread > 8) F.push(`Torso angle changes ${leanSpread}° during the hold.`);
  if (M.jumpy) F.push(`The ${J.toLowerCase()} point jumped between frames, so PerfectForm.Ai probably lost the joint at moments.`);
  if (M.hidden.length) F.push(`Hard to see: ${M.hidden.join(", ")}.`);
  if (fitness === "poor") F.push(`This camera angle (${PERSPECTIVES[persp]}) can't measure ${PLANES[plane].toLowerCase()}-plane position reliably. ${ADVICE[plane]}`);
  return Object.assign(t, { plane, angles: ang.map(Math.round), eccentric: [], concentric: [], reps: [], metrics, findings: F });
}

// With a target angle (e.g. 90° on a dip), a rep passes when the end position is within 5° of it or beyond.
// The verdict shows on screen from the bottom of the lowering phase until the end of the lift.
// Lockout: the top of each lift on presses, squats, hinges and triceps work, where the arm or leg finishes
// straight. Tracking reads a straight limb at about 165-178°, so 160° or more counts.
const LOCK = { elbow: 160, knee: 160, hip: 160 };
const NEAR = 10; // within 10° of the standard counts as near-full
function lockOf(cfg) {
  if (cfg.ecc === "open" || cfg.hold) return null;
  if ("lock" in cfg) return cfg.lock;
  return "full" in cfg && cfg.full === null ? null : LOCK[cfg.joint] ?? null;
}
// at(i): the angle at turning point i (see measureSide)
function repVerdicts(cfg, at, con, ecc, cI) {
  const open = cfg.ecc === "open", lk = lockOf(cfg);
  return (con || []).map(([a, b], k) => {
    // the end position is the turning point the lift starts from (the bottom of a curl, the depth of a squat)
    const angle = Math.round(at(cI[k][0]));
    const before = (ecc || []).filter((e) => e[1] <= a + 0.05 && e[1] >= a - 2).pop(), start = before ? Math.max(before[0], before[1] - 0.4) : a;
    const r = { start, end: b, angle };
    // closing lifts finish at the top: was the arm or leg straight there?
    if (lk != null) { const top = Math.round(at(cI[k][1])); Object.assign(r, { lock: top, lock_at: lk, locked: top >= lk }); }
    const label = open ? "Extension" : "Depth";
    if (cfg.target != null) return Object.assign(r, { target: cfg.target, full: open ? angle >= cfg.target - 5 : angle <= cfg.target + 5, short: Math.max(0, open ? cfg.target - angle : angle - cfg.target), label });
    const lim = "full" in cfg ? cfg.full : FULL[cfg.ecc][cfg.joint];
    if (lim == null) return Object.assign(r, { full: null, label: "" });
    const short = Math.max(0, open ? lim - angle : angle - lim);
    return Object.assign(r, { lim, full: short === 0, near: short > 0 && short <= NEAR, short, label });
  });
}
const grade = (r) => r.full ? "good" : r.near ? "almost full" : "partial";
function lockText(r) { return r.lock == null ? "" : r.locked ? ` Locked out at the top (${r.lock}°).` : ` Didn't lock out at the top (${r.lock}°; ${r.lock_at}° or more counts).`; }
function repText(r, i) {
  if (r.target != null) return (r.full ? `Rep ${i + 1}: reached the ${r.target}° target (${r.angle}°).` : `Rep ${i + 1}: stopped at ${r.angle}°, ${Math.abs(r.angle - r.target)}° short of the ${r.target}° target.`) + lockText(r);
  if (!r.label) return r.lock != null ? `Rep ${i + 1}:${lockText(r)}` : "";
  return `Rep ${i + 1}: ${grade(r)} ${r.label.toLowerCase()} (${r.angle}°${r.full ? "" : `, ${r.short}° short of ${r.lim}°`}).` + lockText(r);
}
// top: false while the lift hasn't reached the top yet, so the lockout part isn't shown before it happens
export function verdictText(r, top = true) {
  const lk = r.lock == null || !top ? "" : r.locked ? " · lockout ✓" : ` · no lockout (${r.lock}°)`;
  if (r.target != null) return (r.full ? `✓ ${r.target}° reached · ${r.angle}°` : `✕ ${r.angle}° · target ${r.target}°`) + lk;
  if (!r.label) return r.lock == null ? "" : (r.locked ? "✓ Locked out · " : "✕ No lockout · ") + r.lock + "°";
  return (r.full ? "✓ Good " : r.near ? "≈ Almost full " : "✕ Partial ") + r.label.toLowerCase() + " · " + r.angle + "°" + (r.full ? "" : ` (${r.short}° short)`) + lk;
}
// Why the rig checks the end of every rep (shown next to the per-rep verdicts)
export const FULL_RANGE_NOTE = "Why full extension matters: finishing each rep with the arm or leg straight, and reaching full depth on squats and presses, trains the muscle through its whole working range. Strength is built mostly in the range you train, so cutting reps short leaves the end range weaker. Training at long muscle lengths is linked to as much or more muscle growth than shorter partial reps, and it keeps the joint used to its full range. Full extension means straight and controlled, not snapping into the joint.";

// The simple result a member sees first: exercise, rep count, a verdict per rep (Good / Almost / Partial) and
// the ONE thing to fix. Reads only saved fields, so older analyses and Configure Rig corrections work too.
// The tip follows a fixed order: filming problems first (nothing else can be trusted without them), then range
// of motion, then control and tempo, then praise.
export function simpleSummary(t) {
  if (!t || t.failed) return null;
  const cfg = t.cfg || EXERCISES[t.exercise] || {}, m = t.metrics || {}, open = cfg.ecc === "open";
  const J = (JOINT_NAME[cfg.joint] || "joint").toLowerCase(), limb = cfg.joint === "knee" || cfg.joint === "hip" ? "leg" : "arm";
  const reliable = m.fit !== "poor" && !m.jumpy && !m.pointing;
  const gradeOf = (r) => {
    if (r.target != null) return r.full ? "Good" : r.short <= NEAR ? "Almost" : "Partial";
    if (r.label) return r.full ? (r.locked === false ? "Almost" : "Good") : r.near ? "Almost" : "Partial";
    if (r.lock != null) return r.locked ? "Good" : "Almost";
    return null;
  };
  const list = Array.isArray(t.reps) ? t.reps : [];
  const reps = !reliable || cfg.hold ? [] : list.map((r, i) => ({ n: i + 1, grade: gradeOf(r) })).filter((x) => x.grade);
  const count = list.length || Number(m.reps) || 0;
  const out = { exercise: t.exercise || "", hold: !!cfg.hold, count, duration: t.duration, reps, tip: "" };
  const tip = (x, kind = "fix") => { out.tip = x; out.kind = kind; return out; };
  if (t.match && t.match.text) return tip(t.match.text, "note");
  if (m.missing && m.missing.length) return tip(`Film with your ${m.missing.join(" and ").toLowerCase()} in frame for the whole set.`);
  if (m.pointing) return tip("Film side-on for this exercise so the rig can measure it.");
  if (m.fit === "poor") return tip(ADVICE[t.plane || cfg.plane] || "Film from a different angle with your whole body in frame.");
  if (m.jumpy) return tip(`Film again with your ${J} in clear view so the rig can follow it.`);
  const leanD = Array.isArray(m.lean) ? m.lean[1] - m.lean[0] : 0;
  if (cfg.hold) {
    if (m.angle_spread > 15) return tip("Hold the position stiller.");
    if (m.confidence !== "low" && leanD > 8) return tip("Keep your torso still during the hold.");
    return tip("Solid hold. Try holding it a little longer next time.", "praise");
  }
  if (!count) return tip("No reps were found. Film the whole set with your whole body in view.");
  const part = reps.some((r) => r.grade === "Partial"), almost = reps.some((r) => r.grade === "Almost");
  const range = cfg.target != null ? `Reach ${cfg.target}° on every rep.` : open ? `Straighten your ${limb} fully at the bottom of every rep.` : "Go deeper on every rep.";
  if (part) return tip(range);
  const swing = !!cfg.drift || (cfg.joint === "shoulder" && cfg.ecc === "close" && !/\brow\b/i.test(t.exercise || ""));
  if (swing && m.confidence === "high" && leanD > 10) return tip("Keep your torso still. Don't swing the weight up.");
  if (m.confidence === "high" && m.drift != null && m.drift > 15) return tip("Keep your elbows pinned to your sides.");
  if (list.some((r) => r.locked === false)) return tip(`Finish each rep with your ${limb} straight at the top.`);
  if (m.eccentric_s != null && m.eccentric_s < 1.5) return tip("Slow down on the way down: take 2–3 seconds.");
  if (almost) return tip("Almost there. " + range);
  return tip("Great set. Keep the same range and tempo next time.", "praise");
}

// The simple result card: headline, one chip per rep, the tip, and a closed "See details" holding the rest.
export function simpleView(t, details, opts = {}) {
  const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const s = simpleSummary(t), box = mk("div", "pf-simple");
  if (s) {
    box.append(mk("p", "pf-simple-head", (s.exercise ? s.exercise + " · " : "") + (s.hold ? `held ${s.duration} s` : `${s.count} rep${s.count === 1 ? "" : "s"}`)));
    if (s.reps.length) {
      const row = mk("ol", "pf-reps");
      s.reps.forEach((r) => row.append(mk("li", "pf-rep " + r.grade.toLowerCase(), "Rep " + r.n + " " + (r.grade === "Good" ? "✓ " : r.grade === "Almost" ? "≈ " : "✕ ") + r.grade)));
      box.append(row);
    }
    if (s.tip) { const p = mk("p", "pf-tip"); if (s.kind === "fix") p.append(mk("b", null, "Fix this next: ")); p.append(s.tip); box.append(p); }
  }
  const d = mk("details", "pf-details"); if (opts.open) d.open = true;
  d.append(mk("summary", null, "See details"), ...(details || []).filter(Boolean));
  box.append(d);
  return box;
}

// Player with rig overlay, rig toggle and Configure Rig. opts.onSave(tracking) persists corrections.
export function mountPlayer(container, src, tracking, opts = {}) {
  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props || {}); kids.forEach((k) => k != null && n.append(k)); return n; };
  const slow = opts.slow ?? 0.5; // half speed: slower turns a 30 fps clip into a slideshow
  if (tracking && tracking.frames && !(tracking.metrics && tracking.metrics.confidence)) compute(tracking);
  const wrap = el("div", { className: "player" });
  const video = el("video", { crossOrigin: "anonymous", src, muted: true, playsInline: true, loop: true, controls: true, preload: "auto" });
  video.setAttribute("playsinline", "");
  const canvas = el("canvas");
  const hud = el("div", { className: "hud" });
  const phase = el("span"), deg = el("span"), count = el("span");
  // second HUD row: completed reps so far (per side when both are shown)
  const hud2 = el("div", { className: "hud hud-reps" }); hud2.style.top = "38px"; hud2.style.justifyContent = "flex-start"; hud2.append(count);
  hud.append(phase, deg); wrap.append(video, canvas, hud, hud2);
  const banner = el("div", { className: "rig-verdict", hidden: true }); wrap.append(banner);
  const conf = el("div", { className: "rig-conf" }); wrap.append(conf);
  container.append(wrap);
  const ctx = canvas.getContext("2d");
  let slowOn = opts.slowNegatives === true, show = true, editing = false;
  const RED = "#E12626", GREEN = "#1FA34A", AMBER = "#F5A524";
  const CHAIN = { elbow: [["hip", "sh"], ["sh", "el"], ["el", "wr"]], shoulder: [["hip", "sh"], ["sh", "el"], ["el", "wr"]], knee: [["sh", "hip"], ["hip", "kn"], ["kn", "an"]], hip: [["sh", "hip"], ["hip", "kn"], ["kn", "an"]] };
  const has = () => tracking && tracking.frames && tracking.frames.length;
  const eccAt = (t) => has() ? tracking.eccentric.find(([a, b]) => t >= a && t <= b) : null, inEcc = (t) => !!eccAt(t);
  const repAt = (t) => (tracking.reps || []).find((r) => t >= r.start && t <= r.end);
  // media time -> fractional frame index, using the real sample times when available
  const fiAt = (t) => {
    const n = tracking.frames.length, ts = tracking.ts;
    if (!ts || ts.length !== n) return Math.min(n - 1, Math.max(0, t * tracking.fps));
    // v6 samples are read mid-frame ((i + 0.5) / fps): show the sample of the frame on screen, no blending
    if ((tracking.v || 0) >= 6) { const ms = t * 1000 + 500 / tracking.fps + 1; let lo = 0, hi = n - 1; if (ms < ts[0]) return 0; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ts[mid] <= ms) lo = mid; else hi = mid - 1; } return lo; }
    const ms = t * 1000; if (ms <= ts[0]) return 0; if (ms >= ts[n - 1]) return n - 1;
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] <= ms) lo = mid; else hi = mid; }
    return lo + (ts[hi] > ts[lo] ? (ms - ts[lo]) / (ts[hi] - ts[lo]) : 0);
  };
  const timeOf = (i) => tracking.ts && tracking.ts.length === tracking.frames.length ? tracking.ts[i] / 1000 + 0.001 : i / tracking.fps;
  let shownT = null; // media time of the frame on screen (from requestVideoFrameCallback while playing)
  const isManual = (i, j) => tracking.manual && (tracking.manual[i] || 0) & (1 << j);
  function setConf() {
    if (!has()) { conf.hidden = true; return; }
    const m = tracking.metrics; conf.hidden = false;
    conf.className = "rig-conf " + m.confidence;
    conf.textContent = "Confidence " + m.confidence + " · " + (tracking.perspective === tracking.perspective_auto && tracking.view_label ? tracking.view_label.split(" · ")[0] : PERSPECTIVES[tracking.perspective || "left"]) + (m.target != null ? " · target " + m.target + "°" : "");
  }

  function size() {
    const r = video.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * d)); canvas.height = Math.max(1, Math.round(r.height * d));
    if (video.videoWidth) wrap.classList.toggle("wide", video.videoWidth > video.videoHeight * 1.05);
  }
  // where the picture sits inside the <video> box (object-fit: contain leaves bars on odd shapes)
  function box(scale) {
    const cw = canvas.width / (scale || 1), ch = canvas.height / (scale || 1), vw = video.videoWidth || cw, vh = video.videoHeight || ch, sc = Math.min(cw / vw, ch / vh);
    return { x: (cw - vw * sc) / 2, y: (ch - vh * sc) / 2, w: vw * sc, h: vh * sc };
  }
  // screen points for every stored slot (7 for one side, 14 for both), interpolated between samples
  function points(fi) {
    const i0 = Math.floor(fi), i1 = Math.min(tracking.frames.length - 1, i0 + 1), f = fi - i0, B = box();
    return tracking.frames[i0].map((a, j) => { const b = tracking.frames[i1][j]; return [B.x + (a[0] + (b[0] - a[0]) * f) * B.w, B.y + (a[1] + (b[1] - a[1]) * f) * B.h]; });
  }
  const slotsOf = () => sidesOf(tracking).map((sd) => ({ sd, off: offOf(tracking, sd), name: SIDE[sd] }));
  // per-side data, falling back to the main side for analyses saved before sides were tracked (or partial ones)
  const sideOf = (name) => (tracking.sides && tracking.sides[name]) || {};
  const sideAngles = (name) => sideOf(name).angles || tracking.angles || [];
  const sideReps = (name) => sideOf(name).reps || tracking.reps;
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!has()) { phase.textContent = tracking === null ? "No tracking" : "Tracking"; deg.hidden = true; banner.hidden = true; hud2.hidden = true; return; }
    const t = !video.paused && shownT != null ? shownT : video.currentTime, fi = editing ? cur : fiAt(t), i = Math.round(fi);
    const s = box().w / 420, P = points(fi), vis = tracking.vis && tracking.vis[i], SL = slotsOf(), two = SL.length === 2;
    const cfg = tracking.cfg || EXERCISES[tracking.exercise] || {}, open = cfg.ecc === "open", tg = tracking.metrics.target;
    const comparable = !two || !tracking.imbalance || tracking.imbalance.status !== "not-comparable";
    const faded = (name) => two && !comparable && name !== tracking.side;
    // outside Configure Rig only the main side is drawn and measured (left vs right is no longer shown)
    const drawn = editing ? SL : [SL.find((x) => x.name === tracking.side) || SL[0]].filter(Boolean);
    const tracked = (x) => !vis || editing || TRIPLE[tracking.joint].some((k) => vis[x.off + KEYS.indexOf(k)] > 0 || isManual(i, x.off + KEYS.indexOf(k)));
    const labeled = drawn.filter((x) => (!faded(x.name) || editing) && tracked(x));
    const angAt = (name) => { const A = sideAngles(name), a0 = A[Math.floor(fi)] ?? 0, a1 = A[Math.min(A.length - 1, Math.floor(fi) + 1)] ?? a0; return Math.round(a0 + (a1 - a0) * (fi - Math.floor(fi))); };
    const label = JOINT_NAME[tracking.joint];
    deg.hidden = false; deg.textContent = !labeled.length ? `${label} —` : labeled.length === 2 ? `${label} L ${angAt("left")}° · R ${angAt("right")}°` : `${label} ${angAt(labeled[0].name)}°`;
    const ecc = !editing && inEcc(t), e = !editing && eccAt(t), slowed = !!(e && slowOn && e[1] - e[0] >= 0.4);
    phase.textContent = editing ? "Configure rig · frame " + (i + 1) + "/" + tracking.frames.length : !labeled.length ? "Not tracked" : tracking.metrics.hold ? "Hold" : ecc ? (slowed ? `Lowering · ${slow}×` : "Lowering") : "Lifting";
    if (!editing) { const want = slowed ? slow : 1; if (video.playbackRate !== want) video.playbackRate = want; }
    // rep counter: lifts completed up to this moment, out of the set's total
    const done = (name) => { const C = sideOf(name).concentric || tracking.concentric || []; return [C.filter((c) => c[1] <= t + 0.03).length, C.length]; };
    const counted = labeled.filter((x) => done(x.name)[1] > 0);
    hud2.hidden = editing || !!tracking.metrics.hold || !counted.length;
    if (!hud2.hidden) count.textContent = counted.length === 2 ? `Reps L ${done("left").join("/")} · R ${done("right").join("/")}` : `Reps ${done(counted[0].name).join("/")}`;
    const reliable = tracking.metrics.fit !== "poor" && !tracking.metrics.jumpy && !tracking.metrics.pointing;
    // a rep with a lockout check stays on screen 0.8 s past the top, and its lockout part only shows once the
    // lift has got there (not while the person is still at the bottom)
    const repNow = (name) => editing ? null : (sideReps(name) || []).find((r) => t >= r.start && t <= r.end + (r.lock != null ? 0.8 : 0));
    const verdicts = labeled.map((x) => ({ x, r: repNow(x.name) })).filter((v) => v.r && v.r.label);
    if (verdicts.length && show && reliable) {
      const top = (r) => t >= r.end - 0.1, all = (f) => verdicts.every((v) => f(v.r) && (!top(v.r) || v.r.locked !== false));
      const ok = all((r) => r.full), near = !ok && all((r) => r.full || r.near);
      banner.hidden = false; banner.classList.toggle("ok", ok);
      // near-full in amber with dark text (full stays green, partial red); below the REPS badge, not over it
      banner.style.background = near ? "#F5A524" : ""; banner.style.color = near ? "#1A1A1A" : "";
      banner.style.top = hud2.hidden ? "" : "66px";
      banner.textContent = verdicts.map((v) => (labeled.length === 2 ? (v.x.name === "left" ? "L " : "R ") : "") + verdictText(v.r, top(v.r))).join("   ");
    } else banner.hidden = true;
    if (!show && !editing) return;
    ctx.lineCap = "round";
    const parts = PARTS[tracking.joint] || KEYS, bones = BONES.filter(([p, q]) => parts.includes(p) && parts.includes(q));
    const chain = (CHAIN[tracking.joint] || []).map((x) => x.join("-")), tri = TRIPLE[tracking.joint];
    drawn.forEach(({ off, name }) => {
      const Q = (k) => P[off + KEYS.indexOf(k)], rep = faded(name) ? null : repNow(name);
      if (vis && !editing && tri.every((k) => vis[off + KEYS.indexOf(k)] === 0 && !isManual(i, off + KEYS.indexOf(k)))) return;
      const fade = faded(name) && !editing; ctx.globalAlpha = fade ? 0.5 : 1;
      bones.forEach(([p, q]) => { ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = 8 * s; ctx.beginPath(); ctx.moveTo(...Q(p)); ctx.lineTo(...Q(q)); ctx.stroke(); });
      bones.forEach(([p, q]) => {
        const hot = !!rep && (chain.includes(p + "-" + q) || chain.includes(q + "-" + p));
        const low = vis && (vis[off + KEYS.indexOf(p)] < LOW_VIS || vis[off + KEYS.indexOf(q)] < LOW_VIS);
        ctx.setLineDash(low ? [6 * s, 6 * s] : []);
        ctx.strokeStyle = hot ? (rep && rep.full ? GREEN : RED) : (name === "left" && drawn.length === 2 ? "#DCE9FF" : "#fff"); ctx.lineWidth = (hot ? 4.5 : 3.5) * s; ctx.beginPath(); ctx.moveTo(...Q(p)); ctx.lineTo(...Q(q)); ctx.stroke();
      });
      ctx.setLineDash([]);
      // angle arc at the measured joint: green once the target / full range is reached in the current rep
      const a = angAt(name), vx = Q(tri[1]), a1 = Math.atan2(Q(tri[0])[1] - vx[1], Q(tri[0])[0] - vx[0]), a2 = Math.atan2(Q(tri[2])[1] - vx[1], Q(tri[2])[0] - vx[0]);
      let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      const hit = tg != null ? (open ? a >= tg - 5 : a <= tg + 5) : rep && rep.full;
      if (!fade) {
        ctx.fillStyle = hit ? "rgba(31,163,74,.45)" : "rgba(245,165,36,.35)"; ctx.strokeStyle = hit ? GREEN : AMBER; ctx.lineWidth = 2 * s;
        ctx.beginPath(); ctx.moveTo(...vx); ctx.arc(vx[0], vx[1], 24 * s, a1, a1 + d, d < 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      KEYS.forEach((k, jj) => {
        if (!parts.includes(k)) return;
        const j = off + jj, man = isManual(i, j), low = vis && vis[j] < LOW_VIS && !man, r = (editing ? 9 : 7) * s;
        ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(...P[j], r, 0, 7); ctx.fill();
        if (low) { ctx.strokeStyle = RED; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.arc(...P[j], r - 2 * s, 0, 7); ctx.stroke(); }
        else { ctx.fillStyle = man ? AMBER : "#fff"; ctx.beginPath(); ctx.arc(...P[j], r - 3 * s, 0, 7); ctx.fill(); }
        if (editing && sel === j) { ctx.strokeStyle = AMBER; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.arc(...P[j], r + 4 * s, 0, 7); ctx.stroke(); }
      });
      if (fade) { ctx.globalAlpha = 1; return; }
      // angle label, placed outward from the body so the two sides don't overlap
      const other = drawn.length === 2 ? P[(off ? 0 : NK) + KEYS.indexOf(tri[1])] : null, outward = other ? (vx[0] >= other[0] ? 1 : -1) : 1;
      ctx.font = `600 ${Math.round(14 * s)}px ui-monospace, Menlo, monospace`; const txt = (labeled.length === 2 ? (name === "left" ? "L " : "R ") : "") + a + "°", tw = ctx.measureText(txt).width;
      const lx = outward > 0 ? vx[0] + 12 * s : vx[0] - 12 * s - tw - 12 * s;
      ctx.fillStyle = hit ? "rgba(31,163,74,.9)" : "rgba(0,0,0,.75)"; ctx.fillRect(lx, vx[1] - 12 * s, tw + 12 * s, 24 * s);
      ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(txt, lx + 6 * s, vx[1]);
    });
  }
  let drawChain = 0; // each 'play' starts a new draw chain and retires the previous one
  function loop(id, now, md) { if (id !== drawChain) return; shownT = md && md.mediaTime != null ? md.mediaTime : null; draw(); if (!video.paused) (video.requestVideoFrameCallback ? video.requestVideoFrameCallback((n, m) => loop(id, n, m)) : requestAnimationFrame(() => loop(id))); }
  video.addEventListener("play", () => loop(++drawChain)); video.addEventListener("pause", () => { shownT = null; draw(); }); video.addEventListener("seeked", draw); video.addEventListener("timeupdate", () => { if (video.paused) draw(); });
  video.addEventListener("loadedmetadata", () => { size(); draw(); }); video.addEventListener("loadeddata", () => { size(); draw(); });
  if (window.ResizeObserver) new ResizeObserver(() => { size(); draw(); }).observe(video); else window.addEventListener("resize", () => { size(); draw(); });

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
  const snap = () => JSON.stringify({ f: tracking.frames, m: tracking.manual || {}, p: tracking.perspective, pl: tracking.plane, c: tracking.cfg });
  const push = () => { undo.push(snap()); if (undo.length > 40) undo.shift(); dirty = true; };
  const scrub = el("input", { type: "range", min: 0, max: has() ? tracking.frames.length - 1 : 0, step: 1, value: 0, ariaLabel: "Frame" });
  const goTo = (i) => { cur = Math.max(0, Math.min(tracking.frames.length - 1, i)); scrub.value = cur; video.currentTime = Math.min(video.duration || 1e9, timeOf(cur)); draw(); };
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
    const tg = (tracking.cfg || EXERCISES[tracking.exercise] || {}).target; target.value = tg == null ? "" : tg;
    const f = fit(plane.value, persp.value);
    note.textContent = (tracking.perspective_auto ? "Detected view: " + PERSPECTIVES[tracking.perspective_auto] + ". " : "") +
      (f === "good" || persp.value === "front" ? "This view suits the rig." : f === "fair" ? "Usable view. " + ADVICE[plane.value] : "Unreliable for this plane. " + ADVICE[plane.value]);
  }
  const target = el("input", { type: "number", min: 0, max: 180, step: 1, placeholder: "None", ariaLabel: "Target angle" });
  target.onchange = () => { push(); const c = Object.assign({}, tracking.cfg || EXERCISES[tracking.exercise] || EXERCISES["Biceps curl"]); if (target.value === "") delete c.target; else c.target = Math.max(0, Math.min(180, Math.round(+target.value))); tracking.cfg = c; recalc(); };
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
  const ALL = () => tracking.frames[0].map((_, j) => j);
  function centroid() { const f = tracking.frames[cur]; return [f.reduce((s, p) => s + p[0], 0) / f.length, f.reduce((s, p) => s + p[1], 0) / f.length]; }
  function scaleBy(k) { push(); const c = centroid(); applyDelta((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k], ALL()); recalc(); }
  function rotateBy(deg) {
    push(); const c = centroid(), a = deg * Math.PI / 180, asp = tracking.aspect, cs = Math.cos(a), sn = Math.sin(a);
    applyDelta((p) => { const x = (p[0] - c[0]) * asp, y = p[1] - c[1]; return [c[0] + (x * cs - y * sn) / asp, c[1] + x * sn + y * cs]; }, ALL()); recalc();
  }
  function recalc() { compute(tracking); setConf(); syncSelects(); draw(); opts.onChange && opts.onChange(tracking); }

  // dragging on the canvas
  let drag = null;
  const norm = (e) => { const r = canvas.getBoundingClientRect(), B = box(canvas.width / r.width); return [(e.clientX - r.left - B.x) / B.w, (e.clientY - r.top - B.y) / B.h, { width: B.w, height: B.h }]; };
  canvas.addEventListener("pointerdown", (e) => {
    if (!editing) return;
    const [x, y, r] = norm(e), f = tracking.frames[cur];
    let best = -1, bd = 1e9; const parts = PARTS[tracking.joint] || KEYS; f.forEach((p, j) => { if (!parts.includes(KEYS[j % NK])) return; const d = Math.hypot((p[0] - x) * r.width, (p[1] - y) * r.height); if (d < bd) { bd = d; best = j; } });
    if (mode === "joint" && bd > 40) return;
    push(); sel = mode === "joint" ? best : -1; drag = { x, y, base: JSON.parse(JSON.stringify(tracking.frames)), man: JSON.parse(JSON.stringify(tracking.manual || {})) };
    canvas.setPointerCapture(e.pointerId); e.preventDefault(); draw();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const [x, y] = norm(e), dx = x - drag.x, dy = y - drag.y;
    tracking.frames = JSON.parse(JSON.stringify(drag.base)); tracking.manual = JSON.parse(JSON.stringify(drag.man));
    applyDelta((p) => [p[0] + dx, p[1] + dy], mode === "joint" ? [sel] : ALL()); draw();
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
    el("div", { className: "grid2 rig-selects" }, field("Camera perspective", persp), field("Anatomical plane", plane)),
    field("Target angle (°) · each rep is checked against it", target), note,
    el("div", { className: "rig-row" },
      btn("Undo", () => {
        const s = undo.pop(); if (!s) return; const o = JSON.parse(s);
        if (o.full) { Object.keys(tracking).forEach((key) => delete tracking[key]); Object.assign(tracking, o.full); scrub.max = tracking.frames.length - 1; goTo(Math.min(cur, tracking.frames.length - 1)); }
        else { tracking.frames = o.f; tracking.manual = o.m; tracking.perspective = o.p; tracking.plane = o.pl; tracking.cfg = o.c; }
        recalc();
      }),
      btn("Reset rig", () => { if (!tracking.auto_frames) return; push(); tracking.frames = JSON.parse(JSON.stringify(tracking.auto_frames)); tracking.manual = {}; tracking.perspective = tracking.perspective_auto || tracking.perspective; tracking.plane = (tracking.cfg || EXERCISES[tracking.exercise] || {}).plane || tracking.plane; recalc(); }),
      btn("Auto-align this frame", autoAlign), btn("Re-track video", retrack),
      btn("Recalibrate", () => { recalc(); M_toast("Measurements recalculated from the current rig."); }),
      saveBtn, btn("Done", () => setEditing(false))));
  // Re-detect the body on the paused frame at full resolution and blend it into nearby frames.
  async function autoAlign() {
    note.textContent = "Reading this frame at full resolution…";
    try {
      const c = document.createElement("canvas"), k = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
      c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k); c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
      const p = await detectImage(c, inverted(tracking.cfg, tracking.exercise)); if (!p) { note.textContent = "PerfectForm.Ai couldn't find a body on this frame. Drag the joints by hand."; return; }
      const f = tracking.frames[cur].map((q) => q.slice()), one = tracking.side === "right" ? 1 : 0, target = f.map((_, j) => { const q = p[IDX[KEYS[j % NK]][f.length > NK ? Math.floor(j / NK) : one]]; return [q.x, q.y]; });
      push(); const saveScope = scope.value; scope.value = "near";
      applyDelta((pt, j, i) => { const dx = target[j][0] - f[j][0], dy = target[j][1] - f[j][1]; return [pt[0] + dx, pt[1] + dy]; }, ALL());
      scope.value = saveScope; Object.keys(tracking.manual || {}).forEach((i) => { if (Math.abs(i - cur) <= tracking.fps / 2) delete tracking.manual[i]; });
      recalc(); note.textContent = "Frame re-detected and blended into the surrounding half second.";
    } catch (ex) { note.textContent = "Auto-align isn't available for this video (" + ex.message + "). Drag the joints by hand."; }
  }
  // Run the whole analysis again on this video (e.g. after changing the exercise settings).
  async function retrack() {
    if (!confirm("Re-track the whole video? Your hand corrections will be replaced (you can undo).")) return;
    try {
      undo.push(JSON.stringify({ full: tracking })); if (undo.length > 40) undo.shift(); dirty = true; note.textContent = "Re-tracking…";
      const blob = await (await fetch(video.currentSrc || video.src)).blob();
      const t = await analyze(new File([blob], "video", { type: blob.type || "video/mp4" }), tracking.exercise, (p) => { note.textContent = "Re-tracking… " + Math.round(p * 100) + "%"; }, { cfg: tracking.cfg });
      Object.keys(tracking).forEach((key) => delete tracking[key]); Object.assign(tracking, t);
      scrub.max = tracking.frames.length - 1; goTo(Math.min(cur, tracking.frames.length - 1)); recalc(); note.textContent = "Re-tracked. Save corrections to keep it.";
    } catch (ex) { note.textContent = "Couldn't re-track: " + ex.message; }
  }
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
