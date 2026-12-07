// FormTrackCheck.Ai: the AI form tracker. Runs Google's MediaPipe pose model in the browser, so videos are
// analyzed on the client's own device; no video goes to a third party and nothing is used for training.
// analyze() returns keypoints + measurements; compute() recalculates them (after rig corrections);
// mountPlayer() draws the rig on playback and hosts Configure.
import { FilesetResolver, PoseLandmarker } from "/app/vendor/mediapipe/vision_bundle.mjs";

const BASE = "/app/vendor/mediapipe";
const SAMPLE_FPS = 30; // reads every frame of a 30 fps video, so fast reps and end positions aren't missed
const MAX_SECONDS = 60;
// Long clips are read at a lower rate (down to 15 frames a second) so analysis stays quick on a phone:
// at most about 600 frames, which is every frame of a 20-second clip.
const MAX_FRAMES = 600, MIN_FPS = 15;

// The 7 major movements. FormTrackCheck.Ai judges one thing on every rep: did it reach full depth (full extension
// on pulls), read at the one joint that shows it. joint: the angle read. ecc: does the joint "close" (bend) or
// "open" (straighten) while lowering. full: the full-depth standard in degrees (closing movements: at or below
// it; opening movements: at or above it). Side view is the recommended camera view for all 7.
export const MOVES = {
  squat: { name: "Squat", joint: "knee", ecc: "close", full: 90, eg: "Back squat, goblet squat, leg press" },
  hinge: { name: "Hinge", joint: "hip", ecc: "close", full: 100, eg: "Deadlift, RDL, hip thrust" },
  lunge: { name: "Lunge", joint: "knee", ecc: "close", full: 90, uni: "leg", eg: "Lunge, split squat, step-up" },
  hpush: { name: "Horizontal push", joint: "elbow", ecc: "close", full: 90, eg: "Push-up, bench press, dip" },
  vpush: { name: "Vertical push", joint: "elbow", ecc: "close", full: 90, eg: "Overhead press, pike push-up" },
  hpull: { name: "Horizontal pull", joint: "elbow", ecc: "open", full: 170, eg: "Barbell row, cable row, dumbbell row" },
  vpull: { name: "Vertical pull", joint: "elbow", ecc: "open", full: 170, eg: "Pull-up, chin-up, lat pulldown" },
};
export const MOVE_KEYS = Object.keys(MOVES);
// The settings the rig runs on for a movement (plane is kept for older code paths and saved analyses).
export function moveCfg(key, extra) {
  const m = MOVES[key]; if (!m) return null;
  return Object.assign({ move: key, joint: m.joint, ecc: m.ecc, plane: "sagittal", full: m.full }, m.uni ? { uni: m.uni } : {}, extra || {});
}
// Kept for callers that list exercises: the 7 movements by name.
export const EXERCISES = {}, EXERCISE_GROUPS = { "The 7 movements": MOVE_KEYS.map((k) => MOVES[k].name) };
MOVE_KEYS.forEach((k) => { EXERCISES[MOVES[k].name] = moveCfg(k); });
// Any typed exercise name maps to its movement by keyword (first match wins: lunges before squats, leg press
// before presses). A name that matches none (a leg curl, a raise, a plank) is set up from the video instead.
// An arm curl by name: read like a pull (the elbow, straight at the bottom), and called a curl in Configure.
const ARM_CURL = /^(?!.*(leg|hamstring|nordic|wrist)).*\bcurls?\b/;
const isCurl = (name) => ARM_CURL.test(String(name || "").toLowerCase());
const WORDS = [
  [/lunge|split squat|bulgarian|step.?up|pistol|single[- ]?leg squat|skater|curtsy|cossack/, "lunge"],
  [/deadlift|\brdl\b|romanian|hinge|good ?morning|hip thrust|glute bridge|\bbridge\b|swing|pull.?through|back extension|hyperextension|\bclean\b|snatch/, "hinge"],
  [/squat|leg press|hack|thruster|wall ball|sit.?to.?stand|box jump/, "squat"],
  [/pull.?up|chin.?up|\bchins?\b|pull.?down|muscle.?up/, "vpull"],
  [/\brows?\b|rowing/, "hpull"],
  [ARM_CURL, "hpull"],
  [/overhead|shoulder press|military|arnold|push press|jerk|handstand|pike|z.?press|landmine/, "vpush"],
  [/push.?up|press.?up|bench|\bdips?\b|chest press|floor press|\bpress\b/, "hpush"],
];
// Hinges that stop higher by design (hips back, knees soft) use 110° instead of 100°.
const HINGE_HIGH = /rdl|romanian|stiff|good ?morning|swing|thrust|bridge|pull.?through|back extension|hyperextension/;
const UNI_ARM = /concentration|single[- ]?arm|one[- ]?arm|\b1[- ]?arm|unilateral/;
const UNI_LEG = /lunge|split|step.?up|pistol|single[- ]?leg|one[- ]?leg|\b1[- ]?leg|skater|curtsy|cossack|bulgarian|kickstand|staggered|unilateral/;
const L = (joint, ecc, plane, extra) => Object.assign({ joint, ecc, plane }, extra || {});
const JOINT_DEFAULT = { elbow: L("elbow", "close", "sagittal"), shoulder: L("shoulder", "close", "frontal"), hip: L("hip", "close", "sagittal"), knee: L("knee", "close", "sagittal") };
// name -> { name, cfg, how, move }. how: "library" (a movement's own name), "guessed" (keyword), "manual"
// (o.move picked), "auto" (no match: the rig sets itself up from the video, cfg null).
export function resolveExercise(name, o = {}) {
  const n = String(name || "").trim(), lc = n.toLowerCase();
  let key = o.move && MOVES[o.move] ? o.move : MOVE_KEYS.find((k) => MOVES[k].name.toLowerCase() === lc) || null;
  let how = key ? (o.move ? "manual" : "library") : null;
  if (!key && lc) { const w = WORDS.find(([re]) => re.test(lc)); if (w) { key = w[1]; how = "guessed"; } }
  if (!key) return { name: n, cfg: null, how: lc ? "auto" : null, move: null };
  const cfg = moveCfg(key);
  if (key === "hinge" && HINGE_HIGH.test(lc)) cfg.full = 110;
  if (cfg.joint === "elbow" && UNI_ARM.test(lc)) cfg.uni = "arm";
  else if ((cfg.joint === "knee" || cfg.joint === "hip") && UNI_LEG.test(lc)) cfg.uni = "leg";
  return { name: how === "library" || !n ? MOVES[key].name : n, cfg, how, move: key };
}
// Analyses saved before the 7 movements without settings: read as an elbow that straightens (the old default);
// legs bend while lowering.
const legacyCfg = (t) => ({ joint: t.joint || "elbow", ecc: (t.joint || "elbow") === "elbow" ? "open" : "close", plane: t.plane || "sagittal" });
// The settings an analysis runs on: its own, else what its exercise name resolves to (when that reads the same
// joint), else the legacy default.
function cfgFor(t) {
  if (t.cfg) return t.cfg;
  if (EXERCISES[t.exercise]) return EXERCISES[t.exercise];
  const r = resolveExercise(t.exercise).cfg;
  return r && (!t.joint || r.joint === t.joint) ? r : legacyCfg(t);
}
// The full-depth standard in use (a number, or null when nothing is graded).
export function limOf(cfg) { return !cfg ? null : "full" in cfg ? cfg.full : (FULL[cfg.ecc] || {})[cfg.joint] ?? null; }
// "knee at 90° or less", "elbow at 170° or more (arm straight)"
export function stdOf(cfg) {
  const lim = limOf(cfg); if (lim == null) return "not graded";
  const j = (JOINT_NAME[cfg.joint] || "joint").toLowerCase();
  return cfg.ecc === "open" ? `${j} at ${lim}° or more (${cfg.joint === "knee" || cfg.joint === "hip" ? "leg" : "arm"} straight)` : `${j} at ${lim}° or less`;
}
export function describe(cfg) {
  if (!cfg) return "";
  if (cfg.move && MOVES[cfg.move]) return MOVES[cfg.move].name + " · reads the " + JOINT_NAME[cfg.joint].toLowerCase() + " · full depth: " + stdOf(cfg);
  return "Measures the " + JOINT_NAME[cfg.joint].toLowerCase() + (cfg.hold ? " · hold (no reps)" : " · lowering " + (cfg.ecc === "open" ? "straightens" : "bends") + " it") +
    (PLANES[cfg.plane] ? " · " + PLANES[cfg.plane].toLowerCase() + " plane" : "");
}

export const PERSPECTIVES = { front: "Front", rear: "Rear", left: "Left lateral", right: "Right lateral", oblique: "Angled side view" };
export const PLANES = { sagittal: "Sagittal", frontal: "Frontal (coronal)", transverse: "Transverse", multiplanar: "Multiplanar" };
// How well a 2D camera view can measure motion in each plane.
const FIT = {
  sagittal: { left: "good", right: "good", oblique: "fair", front: "fair", rear: "poor" },
  frontal: { front: "good", rear: "good", oblique: "fair", left: "poor", right: "poor" },
  transverse: { front: "poor", rear: "poor", left: "poor", right: "poor", oblique: "poor" },
  multiplanar: { front: "fair", rear: "fair", left: "fair", right: "fair", oblique: "fair" },
};
const ADVICE = {
  sagittal: "For the best tracking, film side-on at chest-to-hip height with your whole body in frame.",
  frontal: "Film facing the camera (front-on) with your whole body in frame.",
  transverse: "Rotation can't be measured reliably from one 2D video. Treat these angles as estimates.",
  multiplanar: "Film facing the camera (front-on), or from a 45° angle, with your whole body in frame.",
};
export function fit(plane, persp) { return (FIT[plane] || FIT.sagittal)[persp] || "fair"; }
// How well each camera view shows depth. Facing the camera or from behind, the joints bend toward the lens.
const VIEWFIT = {}; // FormTrackCheck.Ai reads depth from the side view: side good, diagonal usable, front and back not read
["squat", "hinge", "lunge", "hpush", "vpush", "hpull", "vpull"].forEach((k) => { VIEWFIT[k] = { side: "good", oblique: "fair", front: "poor", rear: "poor" }; });
const viewOf = (persp) => persp === "left" || persp === "right" ? "side" : persp || "side";
export function fitOf(cfg, persp, plane) {
  return cfg && VIEWFIT[cfg.move] ? VIEWFIT[cfg.move][viewOf(persp)] || "fair" : fit(plane || (cfg && cfg.plane), persp);
}
const SIDE_ADVICE = "For the best depth check, film from the side at hip height with your whole body in frame.";
function adviceOf(cfg, plane) {
  if (cfg && cfg.move) return SIDE_ADVICE;
  return ADVICE[plane] || ADVICE.sagittal;
}
// Best camera view: side-on for all 7 movements (older settings: side-on for forward-and-back movement).
export function cameraTarget(cfg) { return cfg && (cfg.move || fit(cfg.plane, "left") === "good") ? "side" : "front"; }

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
// full model reads ~160°, and it jitters a third as much. The faster full model is the fallback on slow devices.
const MODEL = BASE + "/pose_landmarker_heavy.task", MODEL_LIVE = BASE + "/pose_landmarker_full.task";
// Phones and tablets: the heavy model is too slow and too big there (30 MB to download, then found too slow and
// swapped for the full one), so they start with the full model.
const PHONE = typeof navigator !== "undefined" && (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
// Model files are downloaded once per visit (and kept by the service worker), with progress shown while they load.
const modelBytes = {};
// The live site sends these files compressed, without their size, so progress is measured against the real sizes.
const SIZES = { "pose_landmarker_full.task": 9398198, "pose_landmarker_heavy.task": 30664242, "vision_wasm_internal.wasm": 9423986, "vision_wasm_nosimd_internal.wasm": 9294247 };
const sizeOf = (res, url) => +res.headers.get("content-length") || SIZES[String(url).split("/").pop()] || 0;
function loadModel(url, onLoad) {
  if (!modelBytes[url]) modelBytes[url] = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error("FormTrackCheck.Ai couldn't load. Check your connection and try again.");
    const total = sizeOf(res, url);
    if (!res.body || !total) return new Uint8Array(await res.arrayBuffer());
    let out = new Uint8Array(total); const rd = res.body.getReader(); let got = 0;
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      // a file bigger than its listed size (a newer model): the buffer grows, nothing is cut off
      if (got + value.length > out.length) { const n = new Uint8Array(Math.max(got + value.length, Math.ceil(out.length * 1.5))); n.set(out.subarray(0, got)); out = n; }
      out.set(value, got); got += value.length; onLoad && onLoad(Math.min(1, got / total));
    }
    return got === out.length ? out : out.subarray(0, got);
  })().catch((e) => { delete modelBytes[url]; throw e; });
  else if (onLoad) onLoad(1);
  return modelBytes[url];
}
// gives up on a step that never finishes (a phone's graphics driver can hang instead of failing)
const within = (p, ms, msg) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error(msg)), ms); p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); }); });
// The engine file (about 9 MB) is fetched once ahead of the engine with progress shown; the engine then reads it
// from the browser's cache. Without this the first-time download showed no change on screen.
const warmed = {};
function warm(url, onLoad) {
  if (!warmed[url]) warmed[url] = (async () => {
    const res = await fetch(url);
    if (!res.ok || !res.body) return;
    const total = sizeOf(res, url), rd = res.body.getReader(); let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; got += value.length; if (total) onLoad && onLoad(Math.min(1, got / total)); }
  })().catch(() => { delete warmed[url]; }); // the engine fetches it itself if this fails
  else onLoad && onLoad(1);
  return warmed[url];
}
async function getLandmarker(mode = "VIDEO", model, poses = 1, minConf = 0.5, onLoad) {
  if (!filesetPromise) filesetPromise = FilesetResolver.forVisionTasks(BASE + "/wasm").catch((e) => { filesetPromise = null; throw e; });
  // one progress figure for both downloads (engine and model are about the same size on a phone)
  // (a file already loaded this visit reports done at once, which isn't shown: a second video doesn't flash
  // "Loading (first time only) · 50%". Anything reported later is a real download.)
  let fm = 0, fw = 0, setup = true, shown = false;
  const both = () => { if (!setup) shown = true; const t = Math.min(1, (fm + fw) / 2); if (onLoad && (shown || t >= 1)) onLoad(t); };
  const engine = filesetPromise.then((fs) => warm(fs.wasmBinaryPath, (f) => { fw = f; both(); }).then(() => { fw = 1; both(); return fs; }));
  const modelP = loadModel(model || MODEL, (f) => { fm = f; both(); }); setup = false;
  const [fileset, bytes] = await within(Promise.all([engine, modelP]), 180000, "FormTrackCheck.Ai took too long to load. Check your connection and try again.");
  const opts = (delegate) => ({ baseOptions: { modelAssetBuffer: bytes, delegate }, runningMode: mode, numPoses: poses,
    minPoseDetectionConfidence: minConf, minPosePresenceConfidence: minConf, minTrackingConfidence: 0.5 });
  // the graphics chip first; if that fails or hangs, the processor (slower, but works everywhere)
  const gpu = PoseLandmarker.createFromOptions(fileset, opts("GPU"));
  try { return await within(gpu, 20000, "gpu timeout"); }
  catch (e) { gpu.then((lm) => { try { lm.close(); } catch (x) {} }, () => {}); return await within(PoseLandmarker.createFromOptions(fileset, opts("CPU")), 60000, "FormTrackCheck.Ai couldn't start on this device. Close other apps and try again."); }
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

function seek(video, t, ms = 15000) {
  return new Promise((res, rej) => {
    const end = () => { clearTimeout(to); video.removeEventListener("seeked", done); video.removeEventListener("error", bad); };
    const done = () => { end(); res(); };
    const bad = () => { end(); rej(new Error("The video stopped playing partway through, so it couldn't be read. Try exporting it again, or film a new one.")); };
    const to = setTimeout(bad, ms);
    video.addEventListener("seeked", done); video.addEventListener("error", bad); video.currentTime = t;
  });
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
async function readFrames(video, lm, duration, fps, pad, onProgress, probe, inv, crop) {
  const W = video.videoWidth, H = video.videoHeight, scale = Math.min(1, 1280 / (Math.max(W, H) * pad));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale * pad); canvas.height = Math.round(H * scale * pad);
  const fw = W * scale, fh = H * scale, ox = (canvas.width - fw) / 2, oy = (canvas.height - fh) / 2;
  // crop: a part of the picture ({x, y, w, h}, 0-1), read on its own so a person far from the camera fills more of it
  if (crop) { const cs = Math.min(1, 1280 / Math.max(crop.w * W, crop.h * H)); canvas.width = Math.round(crop.w * W * cs); canvas.height = Math.round(crop.h * H * cs); }
  const cx = canvas.getContext("2d", { willReadFrequently: true });
  const total = Math.floor(duration * fps), samples = new Array(total + 1).fill(null), times = new Array(total + 1).fill(null), dup = new Array(total + 1).fill(false);
  const clockBase = clock + 1000; let lastPx = null, hits = 0, tried = 0, dups = 0, prevBox = null, spent = 0, dupRun = 0;
  // poses whose hips are well above the shoulders (pike or handstand push-ups), kept aside in case the whole set is like that
  const upside = new Array(total + 1).fill(null); let upsides = 0;
  // a repeated picture held longer than this (a pause, a frozen start) keeps the last pose instead of being bridged
  const HOLD = Math.max(2, Math.round(fps / 4));
  const copy = (s) => s && { p: s.p.map((q) => ({ ...q })), w: s.w && s.w.map((a) => a.slice()) };
  let lastS = null; // the last frame really read, when it had a body
  const tiny = document.createElement("canvas"); tiny.width = 32; tiny.height = 18; const tc = tiny.getContext("2d", { willReadFrequently: true });
  // The next seek starts as soon as the current frame is copied, so the browser decodes it while the model reads
  // this one (the model runs on the main thread; decoding doesn't). Same frames, read in the same order.
  const tAt = (i) => Math.min((i + 0.5) / fps, duration - 0.005);
  let next = seek(video, tAt(0));
  for (let i = 0; i <= total; i++) {
    await next; next = null;
    // A repeated frame (source slower than 30 fps) is skipped and bridged by the smoother. Compared on a
    // tiny copy of the picture, since the browser doesn't reliably report which frame a seek landed on.
    const at = (i + 0.5) / fps;
    times[i] = at;
    tc.drawImage(video, 0, 0, 32, 18);
    const px = tc.getImageData(0, 0, 32, 18).data;
    if (lastPx) { let d = 0; for (let q = 0; q < px.length; q += 4) d += Math.abs(px[q] - lastPx[q]) + Math.abs(px[q + 1] - lastPx[q + 1]); if (d / (px.length / 4) < 0.05) { dups++; dup[i] = true;
      if (++dupRun > HOLD && lastS) { for (let q = dupRun === HOLD + 1 ? i - HOLD : i; q <= i; q++) samples[q] = copy(lastS); }
      if (i < total) next = seek(video, tAt(i + 1)); continue; } }
    lastPx = px; dupRun = 0;
    if (pad > 1) { cx.fillStyle = "#000"; cx.fillRect(0, 0, canvas.width, canvas.height); }
    if (crop) cx.drawImage(video, crop.x * W, crop.y * H, crop.w * W, crop.h * H, 0, 0, canvas.width, canvas.height);
    else cx.drawImage(video, ox, oy, fw, fh);
    if (i < total) next = seek(video, tAt(i + 1));
    // the model needs ever-increasing timestamps across every video analyzed in this session
    const t0 = performance.now();
    const r = lm.detectForVideo(canvas, (clock = Math.max(clock + 1, clockBase + Math.round(at * 1000) + 1)));
    tried++; if (tried > 1) spent += performance.now() - t0; // the first call includes warm-up
    // the detailed model is too slow on this device: stop early so the caller can switch to the faster one
    if (probe && tried === 13 && spent / 12 > probe) { if (next) await next; return { slow: true }; }
    // follow the same person: with two people found, keep the one that overlaps the previous box most
    let k = 0; const poses = r.landmarks || [], boxes = poses.map(box);
    if (poses.length > 1) k = prevBox ? boxes.reduce((bi, B, j) => iou(B, prevBox) > iou(boxes[bi], prevBox) ? j : bi, 0) : boxes.reduce((bi, B, j) => area(B) > area(boxes[bi]) ? j : bi, 0);
    const p = sane(poses[k], inv) ? poses[k] : null;
    if (poses[k]) prevBox = boxes[k];
    const map = crop ? (q) => ({ x: crop.x + q.x * crop.w, y: crop.y + q.y * crop.h, v: q.visibility || 0 })
      : (q) => ({ x: (q.x * canvas.width - ox) / fw, y: (q.y * canvas.height - oy) / fh, v: q.visibility || 0 });
    const wl = r.worldLandmarks && r.worldLandmarks[k];
    lastS = null;
    if (p) {
      hits++;
      samples[i] = lastS = { p: p.map(map), w: wl ? wl.map((q) => [q.x, q.y, q.z]) : null };
    } else if (poses[k] && poses[k][0].y > (poses[k][23].y + poses[k][24].y) / 2) {
      // upside down for real: the head (nose) is below the hips too, not just a close-up misread
      upsides++; upside[i] = { p: poses[k].map(map), w: wl ? wl.map((q) => [q.x, q.y, q.z]) : null };
    }
    if (i % 3 === 0) onProgress && onProgress(i / total, (pad > 1 || crop ? "Taking a closer look at your video · frame " : "Setting up FormTrackCheck.Ai to your video · frame ") + i + " of " + total);
  }
  return { samples, times, hits, tried, dups, dup, upside, upsides };
}

// An exercise FormTrackCheck.Ai doesn't know (no cfg): the rig sets itself up from the video, measuring the
// joint that moved the most. Reps are counted; depth isn't graded, because there's no standard for it.
export function pickJoint(motion) {
  // biggest range (degrees) of a joint on either side, where it was in view at least half the time and made a rep
  const best = (J) => Math.max(0, ...((motion && motion[J]) || []).filter((m) => m && m[2] >= 50 && m[1] >= 1).map((m) => m[0]));
  const knee = best("knee"), hip = best("hip"), elbow = best("elbow"), shoulder = best("shoulder");
  // legs first: when the hips or knees clearly move it's a squat, lunge or hinge (the arms often move along);
  // the knee if it bends a lot, else the hip (deadlifts, hip thrusts)
  if (hip >= 35 || knee >= 60) return knee >= 45 ? "knee" : "hip";
  // arms: the elbow for presses, curls, rows and pull-ups; the shoulder for raises (the elbow barely moves)
  if (elbow >= 45) return "elbow";
  if (shoulder >= 35) return "shoulder";
  return knee >= 35 ? "knee" : elbow >= 35 ? "elbow" : null;
}
// Which of the 7 movements a set is, from body geometry over the whole set (no exercise name needed).
// t: { frames, vis?, gaps?, aspect } in the stored tracking format. Returns { move, confidence 0-1, why, alt? }.
// move is null when the set doesn't look like one of the 7 (a curl, a raise) or nothing clearly moved.
//  - legs or arms: the joint with the bigger range (knee/hip against elbow)
//  - legs: squat, lunge (feet split front and back) or hinge (the hip moves far more than the knee)
//  - arms: torso angle to the floor, where the arm points when straight (up, down, forward) and what moves in
//    the picture: the hands (shoulders stay put: presses, rows) or the body (hands fixed: push-ups, pull-ups, dips)
export function detectMove(t) {
  const F = (t && t.frames) || [], n = F.length, a = (t && t.aspect) || 1;
  if (n < 10) return { move: null, confidence: 0, why: "too few frames" };
  const two = F[0].length >= 2 * NK, gaps = t.gaps || [], K = (k) => KEYS.indexOf(k);
  const okF = (i) => !gaps.some(([x, y]) => i >= x && i <= y);
  const seen = (i, sd, ks) => !t.vis || ks.every((k) => t.vis[i][(two ? sd * NK : 0) + K(k)] >= LOW_VIS);
  const pt = (i, sd, k) => F[i][(two ? sd * NK : 0) + K(k)];
  const q = (arr, f) => { const s = arr.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(f * (s.length - 1))] : 0; };
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const ramp = (x, lo, hi) => clamp01((x - lo) / (hi - lo));
  const sides = two ? [0, 1] : [0];
  // angle series per joint and side, where the joint was seen; the side with the bigger range is kept
  const series = (J) => sides.map((sd) => {
    const T = TRIPLE[J], idx = [], v = [];
    for (let i = 0; i < n; i++) if (okF(i) && seen(i, sd, T)) { idx.push(i); v.push(angle(pt(i, sd, T[0]), pt(i, sd, T[1]), pt(i, sd, T[2]), a)); }
    return { sd, idx, v, rom: v.length >= Math.max(10, 0.3 * n) ? q(v, 0.95) - q(v, 0.05) : 0 };
  }).reduce((b, s) => (s.rom > b.rom ? s : b));
  const kn = series("knee"), hp = series("hip"), el = series("elbow");
  const mid = (i, k) => two ? [(F[i][K(k)][0] + F[i][NK + K(k)][0]) / 2, (F[i][K(k)][1] + F[i][NK + K(k)][1]) / 2] : pt(i, 0, k);
  const all = []; for (let i = 0; i < n; i++) if (okF(i)) all.push(i);
  const torso = median(all.map((i) => { const s = mid(i, "sh"), h = mid(i, "hip"); return Math.hypot((s[0] - h[0]) * a, s[1] - h[1]); })) || 0.25;
  const legs = Math.max(kn.rom, hp.rom), arms = el.rom, r = Math.round;
  const base = `knee ${r(kn.rom)}°, hip ${r(hp.rom)}°, elbow ${r(arms)}°`;
  if (legs < 35 && arms < 40) return { move: null, confidence: 0, why: "no joint moved clearly (" + base + ")" };

  if (legs >= 35 && legs >= 0.7 * arms) {
    // feet split front and back (side view): horizontal gap between the ankles, in torso lengths
    // (less the gap between the shoulders, so a wide stance filmed from the front doesn't read as a split)
    const gapX = (k) => median(all.map((i) => Math.abs(F[i][K(k)][0] - F[i][NK + K(k)][0]) * a)) / torso;
    const st = two ? Math.max(0, gapX("an") - gapX("sh")) : null;
    // hinge (deadlift, RDL, hip thrust): the hip moves more than the knee, the hips stay high, the torso leans far
    const ratio = kn.rom / Math.max(1, hp.rom);
    // at the bottom (hip most bent): how high the hip sits above the knee, as the thigh's angle above level.
    // A squat sits down to about level; a hinge keeps the hips high. And the torso's angle to the floor there.
    const hb = hp.v.length ? q(hp.v, 0.1) : 0, bot = hp.idx.filter((_, j) => hp.v[j] <= hb);
    const thigh = median(bot.map((i) => { const h = pt(i, hp.sd, "hip"), k = pt(i, hp.sd, "kn"); return Math.asin(Math.max(-1, Math.min(1, (k[1] - h[1]) / (Math.hypot((k[0] - h[0]) * a, k[1] - h[1]) || 1)))) * 180 / Math.PI; }));
    const lean = median(bot.map((i) => { const s = mid(i, "sh"), h = mid(i, "hip"); return Math.atan2(Math.abs(s[1] - h[1]), Math.abs(s[0] - h[0]) * a) * 180 / Math.PI; }));
    const hs = (ramp(thigh, 5, 20) + ramp(45 - lean, 0, 15) + ramp(0.85 - ratio, 0, 0.3)) / 3;
    const legWhy = `${base}; at the bottom the thigh is ${r(thigh)}° above level and the torso ${r(lean)}° to the floor`;
    if (hs >= 0.5) return { move: "hinge", confidence: +(0.4 + 0.55 * hs).toFixed(2), why: legWhy + ": the hips stay high (a hinge)", alt: hs < 0.7 ? "squat" : undefined };
    if (st != null && st >= 0.6) return { move: "lunge", confidence: +(0.55 + 0.4 * ramp(st, 0.6, 1.1)).toFixed(2), why: `${legWhy}; feet split front and back (${st.toFixed(2)} torso lengths): a lunge` };
    // hips fairly high: could be a hinge with bent knees, so it stays a best guess
    const sq = Math.min(hs > 0.3 ? 0.55 : 1, 0.55 + 0.4 * Math.min(ramp(0.5 - hs, 0, 0.35), st == null ? 0.5 : ramp(0.6 - st, 0, 0.3)));
    return { move: "squat", confidence: +sq.toFixed(2), why: `${legWhy}${st != null ? `; feet ${st.toFixed(2)} torso lengths apart` : ""}: a squat`, alt: hs > 0.3 ? "hinge" : st != null && st > 0.4 ? "lunge" : undefined };
  }
  if (arms < 40) return { move: null, confidence: 0, why: "no joint moved clearly (" + base + ")" };

  // arms. The working arm: the side whose elbow moved most.
  const sd = el.sd, ext = q(el.v, 0.8), bent = q(el.v, 0.2), mE = (ext + bent) / 2;
  const extI = el.idx.filter((_, j) => el.v[j] >= ext);
  // torso angle to the floor: 0 lying flat, 90 upright
  const tilt = median(all.map((i) => { const s = mid(i, "sh"), h = mid(i, "hip"); return Math.atan2(Math.abs(s[1] - h[1]), Math.abs(s[0] - h[0]) * a) * 180 / Math.PI; }));
  // where the straight arm points: -1 straight up, +1 straight down, near 0 forward
  const dir = median(extI.map((i) => { const s = pt(i, sd, "sh"), w = pt(i, sd, "wr"); return (w[1] - s[1]) / (Math.hypot((w[0] - s[0]) * a, w[1] - s[1]) || 1); }));
  const way = dir < -0.5 ? "up" : dir > 0.5 ? "down" : "forward";
  // what moves in the picture over the set: hands or shoulders (spread around their median, in torso lengths)
  const spread = (k) => { const P = el.idx.map((i) => pt(i, sd, k)), mx = median(P.map((p) => p[0])), my = median(P.map((p) => p[1]));
    return q(P.map((p) => Math.hypot((p[0] - mx) * a, p[1] - my)), 0.9) / torso; };
  const hand = spread("wr"), shl = spread("sh"), hm = hand / (hand + shl || 1); // 0: hands fixed, body moves; 1: hands move
  const fixed = hm < 0.4, moving = hm > 0.6, c = (x) => +Math.max(0, Math.min(0.95, x)).toFixed(2);
  // did the set start with the arm bent (a press from the rack) or straight (a pull from a hang or a reach)
  const st0 = el.v.slice(0, Math.max(3, Math.round(el.v.length * 0.06))), startBent = median(st0) < mE;
  const why = `${base}; torso ${r(tilt)}° to the floor, straight arm points ${way}, ${fixed ? "hands fixed, body moves" : moving ? "hands move, body still" : "hands and body both move"}`;
  const clear = Math.min(ramp(Math.abs(hm - 0.5), 0.1, 0.35), ramp(Math.abs(dir), 0.5, 0.8) + (way === "forward" ? 1 : 0));
  if (tilt < 35) { // lying or in a plank
    if (fixed) return { move: "hpush", confidence: c(0.6 + 0.35 * Math.min(ramp(0.4 - hm, 0, 0.25), ramp(35 - tilt, 0, 20))), why: why + ": a push-up" };
    if (way === "up") return { move: "hpush", confidence: c(0.6 + 0.35 * clear), why: why + ": a bench press" };
    if (way === "down" && moving) return { move: "hpull", confidence: c(0.55 + 0.35 * clear), why: why + ": a row" };
    return { move: "hpush", confidence: 0.3, why: why + ": unclear", alt: "hpull" };
  }
  if (tilt < 65) { // bent over or reclined
    if (way === "down" && !fixed) return { move: "hpull", confidence: c(0.6 + 0.35 * clear), why: why + ": a bent-over row" };
    if (way === "down" && fixed) return { move: "hpush", confidence: 0.45, why: why + ": a push-up on a raised surface or a dip", alt: "hpull" };
    if (way === "up") return { move: "hpush", confidence: 0.45, why: why + ": an incline press", alt: "vpush" };
    return startBent ? { move: "hpush", confidence: 0.4, why: why + ": a chest press", alt: "hpull" } : { move: "hpull", confidence: 0.4, why: why + ": a row", alt: "hpush" };
  }
  // upright (standing, seated or hanging)
  if (way === "up") {
    if (fixed) return { move: "vpull", confidence: c(0.65 + 0.3 * clear), why: why + ": a pull-up" };
    if (startBent) return { move: "vpush", confidence: c(0.55 + 0.2 * clear), why: why + ": an overhead press (starts with the arms bent)", alt: "vpull" };
    // started with straight arms: a lat pulldown when seated (knees bent), else an overhead press started at the top
    const seated = kn.v.length && median(kn.v) < 130;
    return seated ? { move: "vpull", confidence: 0.5, why: why + ": a pulldown (seated)", alt: "vpush" } : { move: "vpush", confidence: 0.5, why: why + ": an overhead press", alt: "vpull" };
  }
  if (way === "forward") return startBent ? { move: "hpush", confidence: 0.4, why: why + ": a seated chest press or a row", alt: "hpull" } : { move: "hpull", confidence: 0.4, why: why + ": a seated row or a chest press", alt: "hpush" };
  if (fixed) return { move: "hpush", confidence: c(0.5 + 0.3 * clear), why: why + ": a dip", alt: null };
  return { move: null, confidence: 0, why: why + ": not one of the 7 (a curl or an arm raise)" };
}
// Below this confidence the detected movement isn't used: reps are counted and the member picks it in Configure.
const DETECT_MIN = 0.35;
let heavyTooSlow = PHONE;
// A person far from the camera can be too small for the pose model to find in the whole picture. This reads
// quarters of a few frames on their own (overlapping 3 x 3 grid) and returns the part of the picture around
// the person, sized so they fill about 60% of its height, or null when nobody is found or zooming wouldn't help.
async function locate(video, duration) {
  const W = video.videoWidth, H = video.videoHeight, boxes = [];
  const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
  const s = Math.min(1, 1280 / (0.5 * Math.max(W, H))); c.width = Math.round(0.5 * W * s); c.height = Math.round(0.5 * H * s);
  const lm = await getLandmarker("IMAGE", MODEL_LIVE, 1, 0.3);
  try {
    for (const f of [0.2, 0.4, 0.6, 0.8]) {
      await seek(video, Math.min(duration * f, duration - 0.05));
      for (const y of [0, 0.25, 0.5]) for (const x of [0, 0.25, 0.5]) {
        g.drawImage(video, x * W, y * H, 0.5 * W, 0.5 * H, 0, 0, c.width, c.height);
        const p = lm.detect(c).landmarks?.[0];
        if (!p) continue;
        const xs = p.map((q) => x + q.x * 0.5), ys = p.map((q) => y + q.y * 0.5);
        boxes.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      }
    }
  } finally { try { lm.close(); } catch (e) {} }
  if (!boxes.length) return null;
  const x0 = median(boxes.map((b) => b[0])), y0 = median(boxes.map((b) => b[1])), x1 = median(boxes.map((b) => b[2])), y1 = median(boxes.map((b) => b[3]));
  const size = Math.min(1, Math.max(y1 - y0, x1 - x0) / 0.6);
  if (size > 0.85) return null;
  const cl = (v) => Math.max(0, Math.min(1 - size, v));
  return { x: cl((x0 + x1) / 2 - size / 2), y: cl((y0 + y1) / 2 - size / 2), w: size, h: size };
}

// iPhones only load a video's picture once it has started playing, and won't start it on their own in Low Power
// Mode or without a tap. prepare() is called straight from the tap that picked the file, so starting it is allowed;
// the video sits on the page, out of sight, because Safari treats a video that isn't on the page as never meant to play.
function nudge(video) { try { const p = video.play(); if (p && p.then) p.then(() => video.pause(), () => {}); } catch (e) {} }
export function prepare(file) {
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.preload = "auto";
  video.setAttribute("playsinline", ""); video.setAttribute("muted", ""); video.setAttribute("aria-hidden", "true");
  video.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1";
  document.body.appendChild(video);
  // no file yet (it's still downloading): the video is only opened in the tap, and fill() gives it the file later
  if (file) fill(video, file); else { try { video.load(); } catch (e) {} nudge(video); }
  return video;
}
export function fill(video, file) { video.src = URL.createObjectURL(file); nudge(video); }
export function discard(video) { if (!video) return; try { video.pause(); video.remove(); URL.revokeObjectURL(video.src); } catch (e) {} }
// last resort when the phone still won't open the video: a real tap always may
function tapToStart(onTap) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = "Tap to start FormTrackCheck.Ai"; b.className = "pf-tap";
  b.style.cssText = "position:fixed;left:50%;bottom:calc(156px + env(safe-area-inset-bottom, 0px));transform:translateX(-50%);z-index:2147483000;padding:16px 24px;border-radius:999px;border:0;background:linear-gradient(180deg,#F7F7F7,#B9B9B9);color:#0A0A0A;font:600 1rem/1 system-ui,-apple-system,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5);cursor:pointer;white-space:nowrap";
  b.addEventListener("click", () => { onTap(); b.remove(); });
  document.body.appendChild(b);
  return b;
}

export async function analyze(file, exercise, onProgress, opts = {}) {
  const auto = !opts.cfg && !resolveExercise(exercise).cfg;
  let cfg = opts.cfg || resolveExercise(exercise).cfg || moveCfg("squat");
  const inv = inverted(cfg, exercise);
  const video = opts.video || prepare(file);
  // keep the phone screen on while it works: if the screen locks, the browser pauses the analysis
  // (the browser lets go of it whenever the page is hidden, so it's asked for again when the page comes back)
  let wake = null, done = false;
  const awake = () => { try { if (navigator.wakeLock && !done && document.visibilityState === "visible") navigator.wakeLock.request("screen").then((w) => { if (done) w.release().catch(() => {}); else wake = w; }, () => {}); } catch (e) {} };
  awake(); document.addEventListener("visibilitychange", awake);
  try {
    onProgress && onProgress(0, "Opening the video");
    await new Promise((res, rej) => {
      let to = null, kick = null, ask = null, btn = null;
      const stop = () => { clearTimeout(to); clearTimeout(kick); clearTimeout(ask); if (btn) btn.remove(); video.onloadeddata = video.oncanplay = video.onloadedmetadata = video.onerror = null; };
      const slow = () => { stop(); rej(new Error("The video didn't open. Try again, or export it as an MP4.")); };
      const ok = () => { stop(); try { video.pause(); } catch (e) {} res(); };
      to = setTimeout(slow, 30000);
      // still nothing after a few seconds: the phone is waiting for a tap
      ask = setTimeout(() => { clearTimeout(to); to = setTimeout(slow, 120000); onProgress && onProgress(0, "Tap the button above to start"); btn = tapToStart(() => nudge(video)); }, 6000);
      video.onloadeddata = ok; video.oncanplay = ok;
      // iPhones load only the video's header until it plays: a muted play and pause makes Safari load the picture
      video.onloadedmetadata = () => { kick = setTimeout(() => nudge(video), 1500); };
      video.onerror = () => {
        stop();
        // iPhones record in HEVC (H.265) by default, which some browsers can't play even though the file is an MP4
        const hevc = video.error && video.error.code === 4 && (/^video\/(mp4|quicktime)$/i.test(file.type || "") || /\.(mp4|mov|m4v)$/i.test(file.name || ""));
        rej(new Error(hevc ? "This browser can't play this video. It's probably in HEVC, the iPhone default. Open this page in Safari, or set iPhone Settings > Camera > Formats to Most Compatible and film again." : "This video format can't be read in this browser. Try an MP4."));
      };
      // prepare() may have loaded it (or failed) before we got here
      if (video.error) video.onerror(); else if (video.readyState >= 2) ok(); else if (video.readyState >= 1) video.onloadedmetadata();
    });
    const full = await fixDuration(video, opts.duration), duration = Math.min(full, MAX_SECONDS);
    if (!duration) throw new Error("The video has no length.");
    const aspect = video.videoWidth / video.videoHeight, fps = opts.fps || Math.min(SAMPLE_FPS, Math.max(MIN_FPS, Math.floor(MAX_FRAMES / duration)));
    onProgress && onProgress(0, "Setting up FormTrackCheck.Ai to your video");
    // the detailed (heavy) model is steadier and reads a straight arm more accurately; on a device where it
    // takes over 150 ms a frame, the full model is used instead so analysis doesn't take minutes
    // (once found too slow on this device, later videos in the same visit start with the full model)
    let model = opts.model || (heavyTooSlow ? MODEL_LIVE : MODEL), lm;
    // the model is downloaded the first time (about 10 MB on a phone), with progress shown
    const loading = (f) => onProgress && onProgress(f >= 1 ? 0 : f, f >= 1 ? "Starting FormTrackCheck.Ai" : "Loading FormTrackCheck.Ai (first time only) · " + Math.round(f * 100) + "%");
    try { lm = await getLandmarker("VIDEO", model, 2, 0.5, loading); }
    catch (e) { if (opts.model || model === MODEL_LIVE) throw e; model = MODEL_LIVE; lm = await getLandmarker("VIDEO", model, 2, 0.5, loading); } // model file unavailable
    // every pass closes its landmarker, even when reading fails partway (browsers allow only a few at once)
    const pass = async (fn) => { try { return await fn(); } finally { try { lm.close(); } catch (e) {} } };
    let read = await pass(() => readFrames(video, lm, duration, fps, 1, onProgress, (opts.model || model === MODEL_LIVE) ? 0 : 150, inv));
    if (read.slow) {
      heavyTooSlow = true; model = MODEL_LIVE; lm = await getLandmarker("VIDEO", model, 2, 0.5, loading);
      read = await pass(() => readFrames(video, lm, duration, fps, 1, onProgress, 0, inv));
    }
    // a set done upside down (pike or handstand push-ups): when the frames show the hips well above the
    // shoulders (and the head below the hips), those poses are the set, not misreads. Only when they're most of it.
    const upright = (r) => { if (!inv && r.upsides >= 10 && r.upsides > r.hits) { r.upside.forEach((u, i) => { if (u && !r.samples[i]) r.samples[i] = u; }); r.hits += r.upsides; r.inverted = true; } return r; };
    // share of frames with a body, counted from the first to the last frame where one was found, so a walk-in
    // or setup at either end doesn't count against the set (the whole clip when that stretch is under 3 s)
    const found = (r) => {
      const got = (i) => !r.dup[i] && r.samples[i];
      let a = -1, b = -1; r.samples.forEach((x, i) => { if (got(i)) { if (a < 0) a = i; b = i; } });
      if (a < 0) return 0;
      if (b - a < 3 * fps) return r.hits / Math.max(1, r.tried);
      let tried = 0, hit = 0; for (let i = a; i <= b; i++) if (!r.dup[i]) { tried++; if (got(i)) hit++; }
      return hit / Math.max(1, tried);
    };
    // close-ups: if the body was missed on many frames, read the video again with margin around it
    if (found(read) < 0.85) {
      lm = await getLandmarker("VIDEO", model, 2);
      const again = await pass(() => readFrames(video, lm, duration, fps, 1.5, onProgress, 0, inv));
      if (again.hits > read.hits || (!read.hits && again.upsides > read.upsides)) { read = again; read.padded = true; }
    }
    // far from the camera: find the person in parts of the picture, then read just that part
    if (found(read) < 0.5) {
      const crop = await locate(video, duration);
      if (crop) {
        lm = await getLandmarker("VIDEO", model, 2);
        const zoom = await pass(() => readFrames(video, lm, duration, fps, 1, onProgress, 0, inv, crop));
        if (zoom.hits > read.hits || (!read.hits && zoom.upsides > read.upsides)) { read = zoom; read.zoomed = true; }
      }
    }
    read = upright(read);
    if (found(read) < 0.5) throw new Error(read.hits ? "FormTrackCheck.Ai couldn't find you in most of the video. Film from the side, 2–3 m away, with your whole body in view, then try again." : "FormTrackCheck.Ai couldn't find a person in this video. Film from the side, 2–3 m away, with your whole body in view, then try again.");
    const base = { aspect, duration, fps, exercise, width: video.videoWidth, height: video.videoHeight, smooth: opts.smooth, padded: !!read.padded, model, dups: read.dups, dup: read.dup };
    // a clip over 60 s: only the first 60 s are read
    const extra = (res) => { if (full > MAX_SECONDS + 0.5) res.truncated = Math.round(full); if (read.zoomed) res.zoomed = true; if (read.inverted) res.inverted = true; if (opts.debug) { res._samples = read.samples; res._times = read.times; } return res; };
    if (!auto) {
      if (read.inverted) cfg = Object.assign({}, cfg, { inverted: true });
      onProgress && onProgress(1, "Checking form and depth");
      return extra(buildTracking(read.samples, read.times, Object.assign({ cfg }, base)));
    }
    // No movement picked: FormTrackCheck.Ai sets itself up to the video. The tracking doesn't depend on the movement,
    // so it is built once; the movement is read from it (detectMove) and only the measurements are redone.
    onProgress && onProgress(1, "Setting up FormTrackCheck.Ai to your video");
    const res = buildTracking(read.samples, read.times, Object.assign({ cfg }, base)), det = detectMove(res);
    // upside down with the arms doing the work: a pike or handstand push-up, a vertical push
    if (read.inverted) Object.assign(det, { move: "vpush", confidence: Math.max(det.confidence || 0, 0.6), why: "hips above the shoulders for most of the set: a pike or handstand push-up", alt: det.move && det.move !== "vpush" ? det.move : det.alt });
    // a name that says lunge (split squat, step-up) settles squat vs lunge
    if ((det.move === "squat" || det.move === "lunge") && UNI_LEG.test(String(exercise || "").toLowerCase())) det.move = "lunge";
    let mv = det.move && det.confidence >= DETECT_MIN ? det.move : null;
    if (!mv) {
      // not one of the 7, or too unclear: measure the joint that moved most and count reps; the movement is picked in Configure
      const j = pickJoint(res.motion);
      if (!j) throw new Error("FormTrackCheck.Ai couldn't see a clear movement in this video. Film one set with your whole body in view, then try again.");
      cfg = Object.assign({}, JOINT_DEFAULT[j], { full: null, auto: true });
    } else cfg = moveCfg(mv, read.inverted ? { auto: true, inverted: true } : { auto: true });
    res.detect = { move: det.move, confidence: det.confidence, why: det.why, alt: det.alt || null };
    Object.assign(res, { cfg, joint: cfg.joint, plane: cfg.plane });
    if (mv && (!exercise || !resolveExercise(exercise).cfg)) res.exercise = MOVES[mv].name;
    onProgress && onProgress(1, "Checking form and depth");
    compute(res);
    return extra(res);
  } finally { discard(video); done = true; document.removeEventListener("visibilitychange", awake); if (wake) wake.release().catch(() => {}); }
}

// Turns raw per-frame detections into the stored tracking: flip and swap repair, spike removal,
// visibility-weighted Kalman/RTS smoothing in 2D and 3D, gap marking, then measurements per side.
export function buildTracking(samples, times, o) {
  const { aspect, duration, fps, cfg } = o, n = samples.length, LONG_GAP = Math.max(5, Math.round(fps / 3));
  const raw = samples.filter((s, i) => s && !(o.dup && o.dup[i])); // held copies of repeated frames aren't new detections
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
    // can be rebuilt from the rig as drawn, including after hand corrections in Configure.
    // Stored for every joint (in KEYS order; the head isn't used), so the 3D angle works for whichever joint the
    // movement reads, also after the movement is changed in Configure.
    if (kAll) dz = [0, 1].map((sd) => frames.map((f, i) => inGap(i) ? null : KEYS.map((key) => key === "ear" ? 0 : r4(W3[IDX[key][sd]][2][i] * kAt[i]))));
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
    plane: cfg.plane, found: Math.round(raw.length / Math.max(1, n - (o.dups || 0)) * 100), frames, vis, a3d, dz, dz_all: !!dz, gaps, motion,
    cleanup: { flips, swaps, spikes, gaps: gaps.length, repeated: o.dups || 0, padded: !!o.padded, model: String(o.model || "").split("/").pop().replace(".task", ""), pipeline: "rts-1" },
  };
  return compute(t);
}

// Single-image detection at full resolution, used by Configure's "Auto-align this frame".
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
    return { p, a, label: p === "oblique" ? "Angled side view (" + (a < 90 ? "front-" : "rear-") + lr + ")" : PERSPECTIVES[p] }; };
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
  const plane = t.plane || cfg.plane, persp = t.perspective || "left", fitness = fitOf(cfg, persp, plane);
  // hand corrections that touch this side's angle joints (other joints, or the other side, don't count)
  const bits = tri.reduce((b, k) => b | (1 << (off + KEYS.indexOf(k))), 0);
  const edited = !!t.manual && Object.values(t.manual).some((m) => m & bits);
  // joints in a fast rep reach ~700°/s; well beyond ~1100°/s between frames means the rig lost the joint
  const countJumps = (a) => { let n = 0; for (let i = 1; i < a.length; i++) if (Math.abs(a[i] - a[i - 1]) > 1100 / fps) n++; return n; };
  const ang2d = pts.map((_, i) => angle(P(i, tri[0]), P(i, tri[1]), P(i, tri[2]), aspect));
  // 3D side angles: new format stores one series per side; older analyses one series for the tracked side
  // with stored depths the 3D angle is rebuilt from the current rig, so it follows hand corrections
  // depths are stored for every joint (dz_all), or, in older analyses, only for the joint analyzed then (dz_joint)
  const sameJoint = t.dz_all || (t.dz_joint || cfg.joint) === cfg.joint;
  const dzs = sameJoint && t.dz && t.dz[sd] && t.dz[sd].length === pts.length ? t.dz[sd] : null;
  const zOf = (z) => !z ? null : t.dz_all ? tri.map((k) => z[KEYS.indexOf(k)]) : z;
  let a3 = dzs ? pts.map((f, i) => { const z = zOf(dzs[i]); return z ? fused(f, z, tri, off, aspect) : null; })
    : t.a3d && sameJoint ? (Array.isArray(t.a3d[0]) || t.a3d[0] === null ? t.a3d[sd] : (sidesOf(t).length === 1 ? t.a3d : null)) : null;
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
  // the depth a rep reached: the deepest frame within 2 of the turning point (lowest on bending movements,
  // straightest on pulls), so a quick bottom isn't averaged away
  const deepest = (i) => { let v = null; for (let j = Math.max(0, i - 2); j <= Math.min(ang.length - 1, i + 2); j++) if (!inGap(j)) v = v == null ? ang[j] : open ? Math.max(v, ang[j]) : Math.min(v, ang[j]); return v == null ? at(i) : v; };
  // per rep: range and end positions from the chosen angle, plus the same from the flat 2D angle when the
  // chosen one is the 3D estimate (left/right differences are only called when both agree)
  const near = (A, i, f) => { let v = A[i]; for (let j = Math.max(0, i - 3); j <= Math.min(A.length - 1, i + 3); j++) v = f(v, A[j]); return v; };
  const cycles = cI.map(([a, b, s0, s1]) => {
    const e = eI.find((x) => x[1] === a || x[0] === b), lo = Math.min(at(a), at(b)), hi = Math.max(at(a), at(b));
    const c = { t0: r1(tOf(s0)), t1: r1(tOf(s1)), rom: Math.round(hi - lo), end: Math.round(open ? hi : lo), peak: Math.round(open ? lo : hi), con_s: r1(tOf(s1) - tOf(s0)), ecc_s: e ? r1(tOf(e[3]) - tOf(e[2])) : null };
    // lifting speed (°/s over the lift), for the speed and speed-loss numbers
    c.vc = Math.round((hi - lo) / Math.max(0.1, tOf(s1) - tOf(s0)));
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
  const reps = cfg.hold ? [] : repVerdicts(cfg, deepest, con, ecc, cI, (i) => edge({ i }));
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

// (Re)calculates angles, reps, tempo, confidence and observations from t.frames.
// Used after analysis and after Configure corrections, so measurements always match the rig shown.
export function compute(t) {
  if (t.cfg && t.cfg.target != null) { t.cfg = Object.assign({}, t.cfg); delete t.cfg.target; } // custom targets were removed
  // older analyses stored 3D depths only for the joint analyzed then; remember which, before the joint can change
  if ((t.dz || t.a3d) && !t.dz_all && !t.dz_joint) t.dz_joint = t.joint || (t.cfg && t.cfg.joint);
  // settings saved before the 7 movements (no movement): adopt the movement the name resolves to, when it reads
  // the same joint the same way, so Configure and the verdicts agree; a full-depth angle already set is kept
  if (t.cfg && !t.cfg.move && !t.cfg.auto && !t.cfg.hold) {
    const r = resolveExercise(t.exercise).cfg;
    if (r && r.joint === t.cfg.joint && r.ecc === t.cfg.ecc) t.cfg = Object.assign(r, "full" in t.cfg ? { full: t.cfg.full } : {});
  }
  const cfg = cfgFor(t);
  t.joint = cfg.joint; // the movement (and so the joint) can be changed in Configure
  const plane = t.plane || cfg.plane, persp = t.perspective || "left", fitness = fitOf(cfg, persp, plane);
  const S = {}; sidesOf(t).forEach((sd) => { S[SIDE[sd]] = measureSide(t, cfg, sd); });
  const imb = both(t) ? pickSide(t, cfg, S.left, S.right) : {};
  // the main side: the one that worked on a one-sided set; otherwise the better-seen, steadier one, never a
  // side found hidden or unsteady, and never a side that barely moved next to one that did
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
  // side view: the side nearer the camera (the far arm or leg is mostly hidden behind the body and guessed),
  // unless only the far side did the work. Single-leg sets keep the front (working) leg.
  if (S.left && S.right && (persp === "left" || persp === "right") && imb.status !== "unilateral" && !(imb.lead && S[imb.lead])) {
    const nr = nearSide(t, cfg);
    if (nr) { const o = nr === "left" ? "right" : "left"; main = stillS(S[nr], S[o]) && movedS(S[o]) ? o : nr; }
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
  delete t.imbalance; // older analyses saved a left vs right comparison; it is no longer kept
  if (cfg.hold) return holdResult(t, cfg, S, M, metrics, fitness, plane, persp);

  const J = JOINT_NAME[cfg.joint], F = [], est = fitness === "poor" ? " (estimate)" : "", jl = J.toLowerCase();
  const lim = limOf(cfg), mv = cfg.move && MOVES[cfg.move];
  if (cfg.auto) F.push(readAs(t, cfg));
  F.push(`${metrics.reps} rep${metrics.reps === 1 ? "" : "s"} detected on the ${main} side.`);
  F.push(`${J} angle moves between ${metrics.angle_min}° and ${metrics.angle_max}° (range of motion ${metrics.rom}°)${est}.`);
  if (mv && lim != null) F.push(`Full depth for a ${mv.name.toLowerCase()}: ${stdOf(cfg)}.`);
  const reliable = (s) => fitness !== "poor" && !s.jumpy && !pointing;
  // rep verdicts for the main side
  if (reliable(M)) M.reps.forEach((r, i) => { const x = repText(r, i); if (x) F.push(x); });
  if (M.reps.some((r) => r.label) && M.jumpy && fitness !== "poor") F.push("Depth isn't judged on this video, because the tracking isn't reliable enough.");
  if (M.use3d) F.push("Angles are measured from the 3D body model because the camera isn't side-on to the movement (estimate).");
  if (t.view_label) F.push(`Camera angle: ${t.view_label}${t.turning && !/^Turns/.test(t.view_label) ? " (you turn during the clip)" : ""}.`);
  if (missing.length) F.push(`Out of view for much of the video: ${metrics.missing.join(", ").toLowerCase()}. Keep ${missing.length > 1 ? "them" : "it"} in frame for this exercise.`);
  if (pointing) F.push("Your body points toward the camera, so joint angles are rough estimates and per-rep verdicts aren't given. For push-ups, planks and other floor exercises, film side-on.");
  if (M.jumpy) F.push(`The ${jl} point jumped between frames ${M.metrics.jumps} times, so FormTrackCheck.Ai probably lost the joint at moments. Check the tracking with Configure or film again with the joint in clear view.`);
  if (M.hidden.length) F.push(`Hard to see: ${M.hidden.join(", ")}. Measurements involving ${M.hidden.length > 1 ? "these joints" : "this joint"} are less reliable.`);
  if (fitness === "poor") F.push(mv ? `FormTrackCheck.Ai reads depth from the side view only, so the reps in this ${PERSPECTIVES[persp].toLowerCase()} video aren't graded. ${adviceOf(cfg, plane)}`
    : `This camera angle (${PERSPECTIVES[persp]}) can't measure ${(PLANES[plane] || "this").toLowerCase()}-plane movement reliably. ${adviceOf(cfg, plane)}`);
  else if (fitness === "good" && !pointing) F.push("Camera angle: right for this exercise.");
  else if (fitness === "fair") F.push(`Camera angle is usable but not ideal. ${adviceOf(cfg, plane)}`);

  // is this the exercise that was filmed? (said first, because every other number depends on it)
  const mm = matchCheck(t, cfg, S, M); metrics.match = mm ? mm.kind : "ok"; t.match = mm || null;
  if (mm) F.unshift(mm.text);
  return Object.assign(t, { plane, angles: M.ang.map(Math.round), eccentric: M.ecc, concentric: M.con, reps: M.reps, metrics, findings: F });
}

// What FormTrackCheck.Ai read the set as, when it set itself up to the video (no movement picked).
export function readAs(t, cfg) {
  cfg = cfg || (t && t.cfg); if (!cfg || !cfg.auto) return "";
  const mv = cfg.move && MOVES[cfg.move];
  if (!mv) return "Reps counted. FormTrackCheck.Ai couldn't tell which of the 7 movements this is. If it is one of them, pick it in Configure to check depth.";
  const guess = t && t.detect && t.detect.move === cfg.move && t.detect.confidence < 0.6;
  return `${guess ? "Best guess: read as a " : "Read as a "}${mv.name.toLowerCase()}. Change it in Configure if that's wrong.`;
}
// The chosen joint barely moved or did no full reps: say why, and point to another joint that clearly did reps
// (the wrong exercise picked, or the camera missed the set). Holds are skipped.
const DOES = { elbow: "a push or a pull (press, push-up, row or pull-up)", knee: "a squat or lunge", hip: "a hinge such as a deadlift, RDL or hip thrust", shoulder: "a raise or fly" };
function matchCheck(t, cfg, S, M) {
  if (cfg.hold) return null;
  const sides = Object.values(S), rom = Math.max(...sides.map((s) => s.metrics.rom)), reps = Math.max(...sides.map((s) => s.metrics.reps));
  if (rom >= 35 && reps >= 1) return null;
  const J = JOINT_NAME[cfg.joint].toLowerCase();
  let best = null;
  Object.keys(t.motion || {}).forEach((K) => { if (K === cfg.joint) return; (t.motion[K] || []).forEach((m) => { if (m && m[2] >= 50 && m[0] >= 50 && m[1] >= 2 && (!best || m[0] > best.rom)) best = { joint: K, rom: m[0], reps: m[1] }; }); });
  if (best) {
    const K = JOINT_NAME[best.joint].toLowerCase();
    return { kind: "mismatch", joint: cfg.joint, rom, other: best, text: `Check the exercise: the ${J} barely moved (range ${rom}°), but the ${K}s moved through about ${best.rom}° for about ${best.reps} rep${best.reps === 1 ? "" : "s"}, which looks like ${DOES[best.joint]}. Pick the movement you filmed (Configure) so depth is checked on the right joint.` };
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

// Which side to measure when both are stored. Not a comparison: it only finds
//  - moving: the one side that worked on a one-sided set (concentration curl, single-arm work),
//  - lead: the front, working leg on single-leg sets (lunges, split squats, step-ups),
//  - bad: a side hidden or unsteady for much of the video, which is never picked.
function pickSide(t, cfg, L, R) {
  const persp = t.perspective || "front", out = { lead: null };
  // Single-leg sets: the front hip bends through each rep while the rear hip stays open, so the leg whose hip
  // moved clearly more (20° more, and 1.5 times as much) leads. When the hips can't tell (front-on, the bend is
  // toward the camera), the leg whose knee moved through clearly more range (15% more) leads.
  const uniLeg = (cfg.uni || ((resolveExercise(t.exercise || "").cfg || {}).uni)) === "leg";
  if (uniLeg) {
    const hp = (t.motion && t.motion.hip) || [], h = [0, 1].map((i) => (hp[i] ? hp[i][0] : null));
    const kn = cfg.joint === "knee" ? [L.metrics.rom, R.metrics.rom] : [0, 1].map((i) => (t.motion && t.motion.knee && t.motion.knee[i] ? t.motion.knee[i][0] : null));
    const more = (a, b, d, f) => a != null && b != null && a - b >= d && a >= f * b;
    out.lead = more(h[0], h[1], 20, 1.5) ? "left" : more(h[1], h[0], 20, 1.5) ? "right" : more(kn[0], kn[1], 1, 1.15) ? "left" : more(kn[1], kn[0], 1, 1.15) ? "right" : null;
  }
  // side-on, turning, or well off front-on: one side is mostly hidden by the body, so nothing more can be told
  const auto = !t.perspective_auto || persp === t.perspective_auto;
  const off = auto ? (t.yaw == null ? 0 : Math.min(Math.abs(t.yaw), 180 - Math.abs(t.yaw))) : persp === "oblique" ? 30 : 0;
  if (persp === "left" || persp === "right" || (t.turning && auto) || off > 40) return out;
  const vL = L.metrics.visibility, vR = R.metrics.visibility;
  if (Math.min(vL, vR) < 55 || Math.min(vL, vR) < 0.6 * Math.max(vL, vR)) { out.bad = vL < vR ? "left" : "right"; return out; }
  // steadiness: tracking noise in degrees (about 0.05-0.3 on clean video). A side much noisier than the other
  // is usually turned away or partly hidden.
  const nL = L.metrics.noise || 0, nR = R.metrics.noise || 0, noisier = L.jumpy && !R.jumpy ? "left" : R.jumpy && !L.jumpy ? "right" : Math.min(nL, nR) > 1 ? null : nL > nR ? "left" : nR > nL ? "right" : null;
  const shaky = L.jumpy || R.jumpy || Math.max(nL, nR) > 1 || (Math.max(nL, nR) > 0.6 && Math.max(nL, nR) > 2 * Math.min(nL, nR));
  if (cfg.hold) { if (shaky && noisier) out.bad = noisier; return out; }
  // one arm (or leg) works while the other rests
  const uni = cfg.uni || ((resolveExercise(t.exercise || "").cfg || {}).uni);
  const unilateral = (m) => { out.status = "unilateral"; out.moving = m; if (uniLeg) out.lead = m; return out; };
  const one = movedS(L) && stillS(R, L) ? "left" : movedS(R) && stillS(L, R) ? "right" : null;
  if (one) return unilateral(one);
  // a single-arm exercise: one arm worked while the other did clearly less (under 60% of the range, fewer reps)
  const big = L.metrics.rom >= R.metrics.rom ? L : R, small = big === L ? R : L;
  if (uni === "arm" && movedS(big) && small.metrics.rom < 0.6 * big.metrics.rom && small.metrics.reps < big.metrics.reps) return unilateral(big === L ? "left" : "right");
  if (uni !== "leg" && shaky && noisier) out.bad = noisier;
  return out;
}
// Side view: which side faces the camera, from the 3D model's depth of the shoulder, hip and the measured joint
// (median over the clip). Needs depths for every joint (dz_all); null when the two sides can't be told apart.
function nearSide(t, cfg) {
  if (!t.dz_all || !t.dz || !t.dz[0] || !t.dz[1]) return null;
  const ks = ["sh", "hip", TRIPLE[cfg.joint][1]].map((k) => KEYS.indexOf(k)), d = [];
  t.dz[0].forEach((z0, i) => { const z1 = t.dz[1][i]; if (z0 && z1) d.push(ks.reduce((s, k) => s + z0[k] - z1[k], 0) / ks.length); });
  if (d.length < 10) return null;
  const m = median(d);
  return Math.abs(m) < 0.02 ? null : m < 0 ? "left" : "right";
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
  if (M.jumpy) F.push(`The ${J.toLowerCase()} point jumped between frames, so FormTrackCheck.Ai probably lost the joint at moments.`);
  if (M.hidden.length) F.push(`Hard to see: ${M.hidden.join(", ")}.`);
  if (fitness === "poor") F.push(`This camera angle (${PERSPECTIVES[persp]}) can't measure this position reliably. ${adviceOf(cfg, plane)}`);
  return Object.assign(t, { plane, angles: ang.map(Math.round), eccentric: [], concentric: [], reps: [], metrics, findings: F });
}

// The verdict shows on screen from the bottom of the lowering phase until the end of the lift.
const NEAR = 10; // within 10° of the standard counts as near-full
// Lockout is no longer checked: FormTrackCheck.Ai judges full depth / full extension only, so every lockout
// branch below (rep verdicts, playback banner) stays off.
function lockOf() { return null; }
// at(i): the angle at turning point i (see measureSide)
function repVerdicts(cfg, at, con, ecc, cI, isEdge) {
  const open = cfg.ecc === "open", lk = lockOf(cfg);
  return (con || []).map(([a, b], k) => {
    // the end position is the turning point the lift starts from (the bottom of a curl, the depth of a squat)
    const angle = Math.round(at(cI[k][0]));
    const before = (ecc || []).filter((e) => e[1] <= a + 0.05 && e[1] >= a - 2).pop(), start = before ? Math.max(before[0], before[1] - 0.4) : a;
    const r = { start, end: b, angle };
    // closing lifts finish at the top: was the arm or leg straight there?
    if (lk != null) { const top = Math.round(at(cI[k][1])); Object.assign(r, { lock: top, lock_at: lk, locked: top >= lk }); }
    const label = open ? "Extension" : "Depth";
    const lim = limOf(cfg);
    // no standard, or the clip starts mid-rep (the "bottom" is only where the video begins): not graded
    if (lim == null || (isEdge && isEdge(cI[k][0]))) return Object.assign(r, { full: null, label: "" });
    const short = Math.max(0, open ? lim - angle : angle - lim);
    return Object.assign(r, { lim, full: short === 0, near: short > 0 && short <= NEAR, short, label });
  });
}
const grade = (r) => r.full ? "good" : r.near ? "almost full" : "partial";
function lockText(r) { return r.lock == null ? "" : r.locked ? ` Locked out at the top (${r.lock}°).` : ` Didn't lock out at the top (${r.lock}°; ${r.lock_at}° or more counts).`; }
function repText(r, i) {
  if (!r.label) return r.lock != null ? `Rep ${i + 1}:${lockText(r)}` : "";
  return `Rep ${i + 1}: ${grade(r)} ${r.label.toLowerCase()} (${r.angle}°${r.full ? "" : `, ${r.short}° short of ${r.lim}°`}).` + lockText(r);
}
// top: false while the lift hasn't reached the top yet, so the lockout part isn't shown before it happens
export function verdictText(r, top = true) {
  const lk = r.lock == null || !top ? "" : r.locked ? " · lockout ✓" : ` · no lockout (${r.lock}°)`;
  if (!r.label) return r.lock == null ? "" : (r.locked ? "✓ Locked out · " : "✕ No lockout · ") + r.lock + "°";
  return (r.full ? "✓ Good " : r.near ? "≈ Almost full " : "✕ Partial ") + r.label.toLowerCase() + " · " + r.angle + "°" + (r.full ? "" : ` (${r.short}° short)`) + lk;
}
// Why the rig checks the end of every rep (shown next to the per-rep verdicts)
export const FULL_RANGE_NOTE = "Why full depth matters: reaching full depth on squats, lunges, hinges and pushes, and a straight arm at the bottom of pulls, trains the muscle through its whole working range. Strength is built mostly in the range you train, so cutting reps short leaves the end range weaker. Training at long muscle lengths is linked to as much or more muscle growth than shorter partial reps, and it keeps the joint used to its full range. Full extension means straight and controlled, not snapping into the joint.";

// The simple result a member sees first: exercise, rep count, a depth verdict per rep (Good / Almost / Partial)
// and the ONE thing to fix. Reads only saved fields, so older analyses and Configure corrections work too.
// The tip follows a fixed order: filming problems first (nothing else can be trusted without them), then depth,
// then praise. Depth (full extension on pulls and curls) is the only thing judged.
const RANGE_TIP = {
  squat: "Sit down until your thighs are parallel on every rep.", lunge: "Lower until your front thigh is parallel on every rep.",
  hinge: "Push your hips further back on every rep.", hpush: "Lower until your elbows reach 90° on every rep.", vpush: "Lower the weight to shoulder level on every rep.",
};
export function simpleSummary(t) {
  if (!t || t.failed) return null;
  const cfg = cfgFor(t), m = t.metrics || {}, open = cfg.ecc === "open";
  const J = (JOINT_NAME[cfg.joint] || "joint").toLowerCase(), limb = cfg.joint === "knee" || cfg.joint === "hip" ? "leg" : "arm";
  const reliable = m.fit !== "poor" && !m.jumpy && !m.pointing;
  const gradeOf = (r) => {
    if (r.label) return r.full ? "Good" : r.near ? "Almost" : "Partial";
    return null;
  };
  const list = Array.isArray(t.reps) ? t.reps : [];
  const reps = !reliable || cfg.hold ? [] : list.map((r, i) => ({ n: i + 1, grade: gradeOf(r) })).filter((x) => x.grade);
  const count = list.length || Number(m.reps) || 0;
  // a name FormTrackCheck.Ai set from the video follows the movement (also after it is changed in Configure)
  const named = t.detect && cfg.move && MOVES[cfg.move] && (!t.exercise || MOVE_KEYS.some((k) => MOVES[k].name === t.exercise));
  const out = { exercise: named ? MOVES[cfg.move].name : t.exercise || "", hold: !!cfg.hold, count, duration: t.duration, reps, tip: "", read: cfg.move ? readAs(t, cfg) : "" };
  const tip = (x, kind = "fix") => { out.tip = x; out.kind = kind; return out; };
  if (t.match && t.match.text) return tip(t.match.text, "note");
  if (m.missing && m.missing.length) return tip(`Film with your ${m.missing.join(" and ").toLowerCase()} in frame for the whole set.`);
  if (m.pointing) return tip("Film side-on for this exercise so FormTrackCheck.Ai can measure it.");
  if (m.fit === "poor") return tip(adviceOf(cfg, t.plane || cfg.plane));
  if (m.jumpy) return tip(`Film again with your ${J} in clear view so FormTrackCheck.Ai can follow it.`);
  const leanD = Array.isArray(m.lean) ? m.lean[1] - m.lean[0] : 0;
  if (cfg.hold) {
    if (m.angle_spread > 15) return tip("Hold the position stiller.");
    if (m.confidence !== "low" && leanD > 8) return tip("Keep your torso still during the hold.");
    return tip("Solid hold. Try holding it a little longer next time.", "praise");
  }
  if (!count) return tip("No reps were found. Film the whole set with your whole body in view.");
  const part = reps.some((r) => r.grade === "Partial"), almost = reps.some((r) => r.grade === "Almost");
  const range = open ? `Straighten your ${limb}s fully at the bottom of every rep.` : RANGE_TIP[cfg.move] || "Go deeper on every rep.";
  if (part) return tip(range);
  if (almost) return tip("Almost there. " + range);
  if (!reps.length) return tip(cfg.auto && !cfg.move ? "Reps counted. If this is one of the 7 movements, pick it in Configure to check depth." : "Reps counted. This exercise has no depth standard, so no rep is graded.", "note");
  return tip(open ? "Full extension on every rep. Keep it up." : "Full depth on every rep. Keep it up.", "praise");
}

// The simple result card: headline, one chip per rep, the tip, and a closed "See details" holding the rest.
export function simpleView(t, details, opts = {}) {
  const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const s = simpleSummary(t), box = mk("div", "pf-simple");
  if (s) {
    box.append(mk("p", "pf-simple-head", (s.exercise ? s.exercise + " · " : "") + (s.hold ? `held ${s.duration} s` : `${s.count} rep${s.count === 1 ? "" : "s"}`)));
    if (s.read) box.append(mk("p", "pf-read muted", s.read));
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

// Player with rig overlay, rig toggle and Configure. opts.onSave(tracking) persists corrections.
export function mountPlayer(container, src, tracking, opts = {}) {
  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props || {}); kids.forEach((k) => k != null && n.append(k)); return n; };
  const slow = opts.slow ?? 0.5; // half speed: slower turns a 30 fps clip into a slideshow
  if (tracking && tracking.frames && !(tracking.metrics && tracking.metrics.confidence)) compute(tracking);
  const wrap = el("div", { className: "player" });
  const video = el("video", { crossOrigin: "anonymous", src, muted: true, playsInline: true, loop: true, controls: true, preload: "auto" });
  video.setAttribute("playsinline", "");
  const canvas = el("canvas");
  const hud = el("div", { className: "hud" });
  const phase = el("span"), deg = el("span");
  hud.append(phase, deg); wrap.append(video, canvas, hud);
  const banner = el("div", { className: "rig-verdict", hidden: true }); wrap.append(banner);
  const conf = el("div", { className: "rig-conf" }); wrap.append(conf);
  container.append(wrap);
  const ctx = canvas.getContext("2d");
  let slowOn = opts.slowNegatives === true, show = true, editing = false;
  const RED = "#E12626", GREEN = "#1FA34A", AMBER = "#F5A524", MONO = '"IBM Plex Mono", ui-monospace, Menlo, monospace';
  // outside Configure the rig is drawn like the homepage figures: the measured chain in white, an angle wedge
  // that turns solid at full depth, a dashed full-depth guide (side view) and one angle label
  const HOT = { knee: [["sh", "hip"], ["hip", "kn"], ["kn", "an"]], hip: [["sh", "hip"], ["hip", "kn"], ["kn", "an"]], elbow: [["sh", "el"], ["el", "wr"]], shoulder: [["hip", "sh"], ["sh", "el"], ["el", "wr"]] };
  const DIM = { elbow: [["sh", "hip"]] };
  const VIEW_NAME = { side: "Side view", front: "Front view", rear: "Rear view", oblique: "Angled side view" };
  let lastBanner = "";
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
    conf.className = "rig-conf " + m.confidence; conf.hidden = !editing && m.confidence === "high";
    conf.textContent = "Confidence " + m.confidence + (editing ? " · " + (tracking.perspective === tracking.perspective_auto && tracking.view_label ? tracking.view_label.split(" · ")[0] : PERSPECTIVES[tracking.perspective || "left"]) : "");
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
    if (!has()) { phase.textContent = tracking === null ? "No tracking" : "Tracking"; deg.hidden = true; banner.hidden = true; return; }
    const t = !video.paused && shownT != null ? shownT : video.currentTime, fi = editing ? cur : fiAt(t), i = Math.round(fi);
    const s = box().w / 420, P = points(fi), vis = tracking.vis && tracking.vis[i], SL = slotsOf();
    const cfg = cfgFor(tracking), open = cfg.ecc === "open";
    // outside Configure only the main side is drawn and measured (left vs right is no longer shown)
    const drawn = editing ? SL : [SL.find((x) => x.name === tracking.side) || SL[0]].filter(Boolean);
    const tracked = (x) => !vis || editing || TRIPLE[tracking.joint].some((k) => vis[x.off + KEYS.indexOf(k)] > 0 || isManual(i, x.off + KEYS.indexOf(k)));
    const labeled = drawn.filter((x) => tracked(x));
    const angAt = (name) => { const A = sideAngles(name), a0 = A[Math.floor(fi)] ?? 0, a1 = A[Math.min(A.length - 1, Math.floor(fi) + 1)] ?? a0; return Math.round(a0 + (a1 - a0) * (fi - Math.floor(fi))); };
    const label = JOINT_NAME[tracking.joint], view = viewOf(tracking.perspective || "left");
    deg.hidden = false; deg.textContent = !labeled.length ? `${label} —` : labeled.length === 2 ? `${label} L ${angAt("left")}° · R ${angAt("right")}°` : `${label} ${angAt(labeled[0].name)}°`;
    const e = !editing && eccAt(t), slowed = !!(e && slowOn && e[1] - e[0] >= 0.4);
    if (!editing) { const want = slowed ? slow : 1; if (video.playbackRate !== want) video.playbackRate = want; }
    // left of the HUD: reps completed so far and the camera view, as on the homepage ("Rep 3/6 · Side view")
    const main = labeled[0], C = main ? sideOf(main.name).concentric || tracking.concentric || [] : [];
    const R = main ? sideReps(main.name) || [] : [];
    let k = -1; C.forEach((c, j) => { if (t >= c[0] - 0.05) k = j; });
    const done = Math.max(C.filter((c) => c[1] <= t + 0.03).length, k + 1); // the rep in progress once its bottom is reached
    phase.textContent = editing ? "Configure · frame " + (i + 1) + "/" + tracking.frames.length : !main ? "Not tracked"
      : (tracking.metrics.hold ? "Hold" : C.length ? `Rep ${done}/${C.length}` : "No reps") + " · " + (VIEW_NAME[view] || "Side view") + (slowed ? ` · ${slow}×` : "");
    const reliable = tracking.metrics.fit !== "poor" && !tracking.metrics.jumpy && !tracking.metrics.pointing;
    // per-rep verdict, from the bottom of rep k (when its depth is known) until the bottom of the next rep
    const rv = !editing && k >= 0 && R[k] && R[k].label ? R[k] : null;
    if (rv && show && reliable) {
      const txt = rv.full ? `✓ Rep ${k + 1} · ${rv.angle}° · ${open ? "full extension" : "full depth"}` : `✕ Rep ${k + 1} · ${rv.angle}° · ${rv.short}° ${open ? "short" : "above depth"}`;
      banner.hidden = false; banner.classList.toggle("ok", !!rv.full); banner.classList.toggle("flag", !rv.full);
      if (txt !== lastBanner) { banner.textContent = txt; banner.classList.remove("pop"); void banner.offsetWidth; banner.classList.add("pop"); lastBanner = txt; }
    } else { banner.hidden = true; lastBanner = ""; }
    if (editing) return drawEdit(P, vis, i, drawn, labeled, angAt, s);
    if (!show || !main) return;
    const off = main.off, Q = (k) => P[off + KEYS.indexOf(k)], tri = TRIPLE[tracking.joint];
    const low = (k) => vis && vis[off + KEYS.indexOf(k)] < LOW_VIS && !isManual(i, off + KEYS.indexOf(k));
    if (vis && tri.every((k) => vis[off + KEYS.indexOf(k)] === 0 && !isManual(i, off + KEYS.indexOf(k)))) return;
    const A = Q(tri[0]), V = Q(tri[1]), Cc = Q(tri[2]), a = angAt(main.name);
    const a1 = Math.atan2(A[1] - V[1], A[0] - V[0]), a2 = Math.atan2(Cc[1] - V[1], Cc[0] - V[0]);
    let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const lim = limOf(cfg), reached = lim != null && (open ? a >= lim : a <= lim);
    const line = (p, q, color, w, dash) => { ctx.setLineDash(dash || []); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(...p); ctx.lineTo(...q); ctx.stroke(); ctx.setLineDash([]); };
    const tiny = (txt, x, y) => { ctx.font = `500 ${Math.round(10 * s)}px ${MONO}`; const w = ctx.measureText(txt).width; ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(x - 4 * s, y - 8 * s, w + 8 * s, 16 * s); ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(txt, x, y); };
    ctx.lineCap = "round";
    // 1. context bones, dim
    (DIM[tracking.joint] || []).forEach(([p, q]) => line(Q(p), Q(q), "rgba(255,255,255,.45)", 2 * s));
    // 2. angle wedge: dashed and faint until full depth is reached, then solid
    ctx.beginPath(); ctx.moveTo(...V); ctx.arc(V[0], V[1], 26 * s, a1, a1 + d, d < 0); ctx.closePath();
    ctx.fillStyle = reached ? "rgba(255,255,255,.22)" : "rgba(255,255,255,.08)"; ctx.fill();
    ctx.setLineDash(reached ? [] : [3 * s, 3 * s]); ctx.strokeStyle = reached ? "#fff" : "#C8C8C8"; ctx.lineWidth = (reached ? 1.5 : 1.2) * s; ctx.stroke(); ctx.setLineDash([]);
    // 3. full-depth guide (side view only, where the picture shows the real angle)
    if (lim != null && view === "side") {
      const len = (u, w) => Math.hypot(u[0] - w[0], u[1] - w[1]);
      if (tracking.joint === "knee" && lim === 90) {
        // squats and lunges: "parallel", a level line through the knee; the hip at this line is full depth
        // sized from the leg (the thigh looks short side-on at the bottom); the label sits under the far end, past the hip
        const Lg = Math.max(len(A, V), len(Cc, V)), dx = Math.sign(A[0] - V[0]) || 1, x0 = V[0] + dx * Lg * 1.9, x1 = V[0] - dx * Lg * 0.35;
        line([x0, V[1]], [x1, V[1]], "rgba(0,0,0,.45)", 3 * s); line([x0, V[1]], [x1, V[1]], "rgba(255,255,255,.9)", 1.3 * s, [3 * s, 5 * s]);
        ctx.font = `500 ${Math.round(10 * s)}px ${MONO}`; const cw = ctx.measureText("PARALLEL · 90°").width, B = box();
        const cx = dx < 0 ? x0 - cw - 8 * s : x0 + 8 * s;
        if (cx >= B.x + 4 * s && cx + cw <= B.x + B.w - 4 * s) tiny("PARALLEL · 90°", cx, V[1]);
        else tiny("PARALLEL · 90°", dx < 0 ? x0 : x0 - cw, V[1] + 14 * s);
      } else {
        // the bone at full depth: hinges ghost the torso against the thigh, the rest ghost the far bone
        const hinge = tracking.joint === "hip", base = hinge ? a2 : a1, sg = hinge ? -Math.sign(d) : Math.sign(d), L = hinge ? len(A, V) : len(Cc, V);
        const th = base + sg * lim * Math.PI / 180, G = [V[0] + Math.cos(th) * L, V[1] + Math.sin(th) * L];
        line(V, G, "rgba(0,0,0,.45)", 3 * s); line(V, G, "rgba(255,255,255,.9)", 1.5 * s, [4 * s, 5 * s]);
        tiny(lim + "°", G[0] + Math.cos(th) * 10 * s - 8 * s, G[1] + Math.sin(th) * 10 * s);
      }
    }
    // 4. the measured chain: dark outline, then white (dashed where the joint is hard to see)
    const hot = HOT[tracking.joint] || [];
    hot.forEach(([p, q]) => line(Q(p), Q(q), "rgba(0,0,0,.55)", 8 * s));
    hot.forEach(([p, q]) => line(Q(p), Q(q), "#fff", 3.5 * s, low(p) || low(q) ? [6 * s, 6 * s] : null));
    // 5. joints of the chain
    [...new Set(hot.flat())].forEach((k) => {
      const j = off + KEYS.indexOf(k), r = 7 * s;
      ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(...P[j], r, 0, 7); ctx.fill();
      ctx.fillStyle = isManual(i, j) ? AMBER : low(k) ? "#8A8A8A" : "#fff"; ctx.beginPath(); ctx.arc(...P[j], r - 3 * s, 0, 7); ctx.fill();
    });
    // 6. the live angle, on the open side of the joint so it never covers the limb
    const u = (p) => { const x = p[0] - V[0], y = p[1] - V[1], n = Math.hypot(x, y) || 1; return [x / n, y / n]; };
    const side = u(A)[0] + u(Cc)[0] > 0 ? -1 : 1;
    ctx.font = `500 ${Math.round(12 * s)}px ${MONO}`; const txt = a + "°", tw = ctx.measureText(txt).width, bw = tw + 12 * s;
    const lx = side > 0 ? V[0] + 14 * s : V[0] - 14 * s - bw;
    ctx.fillStyle = "rgba(0,0,0,.78)"; ctx.fillRect(lx, V[1] - 12 * s, bw, 24 * s);
    ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(txt, lx + 6 * s, V[1]);
  }
  // Configure: every joint of both sides, draggable, with AI / corrected / low-confidence colours
  function drawEdit(P, vis, i, drawn, labeled, angAt, s) {
    ctx.lineCap = "round";
    const parts = PARTS[tracking.joint] || KEYS, bones = BONES.filter(([p, q]) => parts.includes(p) && parts.includes(q)), tri = TRIPLE[tracking.joint];
    drawn.forEach(({ off, name }) => {
      const Q = (k) => P[off + KEYS.indexOf(k)];
      bones.forEach(([p, q]) => { ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = 8 * s; ctx.beginPath(); ctx.moveTo(...Q(p)); ctx.lineTo(...Q(q)); ctx.stroke(); });
      bones.forEach(([p, q]) => {
        const low = vis && (vis[off + KEYS.indexOf(p)] < LOW_VIS || vis[off + KEYS.indexOf(q)] < LOW_VIS);
        ctx.setLineDash(low ? [6 * s, 6 * s] : []);
        ctx.strokeStyle = name === "left" && drawn.length === 2 ? "#DCE9FF" : "#fff"; ctx.lineWidth = 3.5 * s; ctx.beginPath(); ctx.moveTo(...Q(p)); ctx.lineTo(...Q(q)); ctx.stroke();
      });
      ctx.setLineDash([]);
      KEYS.forEach((k, jj) => {
        if (!parts.includes(k)) return;
        const j = off + jj, man = isManual(i, j), low = vis && vis[j] < LOW_VIS && !man, r = 9 * s;
        ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(...P[j], r, 0, 7); ctx.fill();
        if (low) { ctx.strokeStyle = RED; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.arc(...P[j], r - 2 * s, 0, 7); ctx.stroke(); }
        else { ctx.fillStyle = man ? AMBER : "#fff"; ctx.beginPath(); ctx.arc(...P[j], r - 3 * s, 0, 7); ctx.fill(); }
        if (sel === j) { ctx.strokeStyle = AMBER; ctx.lineWidth = 2 * s; ctx.beginPath(); ctx.arc(...P[j], r + 4 * s, 0, 7); ctx.stroke(); }
      });
      if (!labeled.some((x) => x.name === name)) return;
      const vx = Q(tri[1]), other = drawn.length === 2 ? P[(off ? 0 : NK) + KEYS.indexOf(tri[1])] : null, outward = other ? (vx[0] >= other[0] ? 1 : -1) : 1;
      ctx.font = `500 ${Math.round(12 * s)}px ${MONO}`; const txt = (drawn.length === 2 ? (name === "left" ? "L " : "R ") : "") + angAt(name) + "°", tw = ctx.measureText(txt).width;
      const lx = outward > 0 ? vx[0] + 14 * s : vx[0] - 14 * s - tw - 12 * s;
      ctx.fillStyle = "rgba(0,0,0,.78)"; ctx.fillRect(lx, vx[1] - 12 * s, tw + 12 * s, 24 * s);
      ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(txt, lx + 6 * s, vx[1]);
    });
  }
  let drawChain = 0; // each 'play' starts a new draw chain and retires the previous one
  function loop(id, now, md) { if (id !== drawChain) return; shownT = md && md.mediaTime != null ? md.mediaTime : null; draw(); if (!video.paused) (video.requestVideoFrameCallback ? video.requestVideoFrameCallback((n, m) => loop(id, n, m)) : requestAnimationFrame(() => loop(id))); }
  video.addEventListener("play", () => loop(++drawChain)); video.addEventListener("pause", () => { shownT = null; draw(); }); video.addEventListener("seeked", draw); video.addEventListener("timeupdate", () => { if (video.paused) draw(); });
  video.addEventListener("loadedmetadata", () => { size(); draw(); }); video.addEventListener("loadeddata", () => { size(); draw(); });
  if (window.ResizeObserver) new ResizeObserver(() => { size(); draw(); }).observe(video); else window.addEventListener("resize", () => { size(); draw(); });

  // ------------------------------------------------------------ toolbar + Configure
  const bar = el("div", { className: "rig-bar" });
  const toggle = el("button", { type: "button", className: "btn ghost small", textContent: "Hide tracking" });
  toggle.onclick = () => { show = !show; toggle.textContent = show ? "Hide tracking" : "Show tracking"; draw(); };
  const legend = el("span", { className: "rig-legend" }, el("i", { className: "auto" }), "AI", el("i", { className: "man" }), "Corrected", el("i", { className: "low" }), "Low confidence");
  bar.append(toggle);
  const cfgBtn = el("button", { type: "button", className: "btn small", textContent: "Configure" });
  if (has()) bar.append(cfgBtn);
  bar.append(legend); legend.hidden = true;
  container.append(bar);
  setConf();

  const panel = el("div", { className: "rig-config", hidden: true });
  container.append(panel);
  let cur = 0, sel = -1, mode = "joint", undo = [], dirty = false;
  const snap = () => JSON.stringify({ f: tracking.frames, m: tracking.manual || {}, p: tracking.perspective, pl: tracking.plane, c: tracking.cfg, sl: tracking.side_locked || false });
  const push = () => { undo.push(snap()); if (undo.length > 40) undo.shift(); dirty = true; };
  const scrub = el("input", { type: "range", min: 0, max: has() ? tracking.frames.length - 1 : 0, step: 1, value: 0, ariaLabel: "Frame" });
  const goTo = (i) => { cur = Math.max(0, Math.min(tracking.frames.length - 1, i)); scrub.value = cur; video.currentTime = Math.min(video.duration || 1e9, timeOf(cur)); draw(); };
  scrub.oninput = () => goTo(+scrub.value);
  const btn = (text, fn, cls) => { const b = el("button", { type: "button", className: "btn ghost small " + (cls || ""), textContent: text }); b.onclick = fn; return b; };
  const modeJ = btn("Move a joint", () => setMode("joint")), modeR = btn("Move whole skeleton", () => setMode("rig"));
  function setMode(m) { mode = m; modeJ.classList.toggle("on", m === "joint"); modeR.classList.toggle("on", m === "rig"); }
  const scope = el("select", { ariaLabel: "Apply corrections to" }, el("option", { value: "near", textContent: "This moment (blends into nearby frames)" }), el("option", { value: "all", textContent: "Whole video" }));
  // 1. Movement: which of the 7 movements was filmed (decides the joint read and the full-depth standard)
  const move = el("select", { ariaLabel: "Movement" });
  // 2. Camera view: where the camera was (side view is best for every movement)
  const VIEWS = { side: "Side view", oblique: "Angled side (less exact)", front: "Facing the camera (not read)", rear: "From behind (not read)" };
  const camView = el("select", { ariaLabel: "Camera view" }, ...Object.keys(VIEWS).map((k) => el("option", { value: k, textContent: VIEWS[k] })));
  // 3. Full-depth angle: the standard every rep is checked against
  const fullIn = el("input", { type: "number", min: 30, max: 180, step: 1, inputMode: "numeric", ariaLabel: "Full-depth angle in degrees" });
  const note = el("p", { className: "muted rig-note" });
  const curCfg = () => cfgFor(tracking);
  function syncSelects() {
    const c = curCfg(), lim = limOf(c), mv = c.move && MOVES[c.move], curl = c.move === "hpull" && isCurl(tracking.exercise);
    move.replaceChildren(...(mv ? [] : [el("option", { value: "", textContent: "Not set (reps only)" })]), ...MOVE_KEYS.map((k) => el("option", { value: k, textContent: curl && k === "hpull" ? "Curl (read as a pull)" : MOVES[k].name })));
    move.value = mv ? c.move : "";
    camView.value = viewOf(tracking.perspective || "left");
    fullIn.value = lim == null ? "" : lim; fullIn.disabled = lim == null; fullIn.placeholder = lim == null ? "Pick a movement" : "";
    const f = fitOf(c, tracking.perspective || "left", tracking.plane || c.plane), def = mv ? mv.full : null;
    note.textContent = (mv ? `${curl ? "Curl" : `${mv.name} (${mv.eg})`}: reads the ${JOINT_NAME[c.joint].toLowerCase()}; full depth is ${stdOf(c)}${def != null && lim !== def ? ` (default ${def}°)` : ""}. ` : "Pick the movement to check depth on every rep. ") +
      (tracking.perspective_auto ? "Detected view: " + (VIEW_NAME[viewOf(tracking.perspective_auto)] || PERSPECTIVES[tracking.perspective_auto]).toLowerCase() + ". " : "") +
      (f === "good" ? "Side view: depth is checked on every rep." : f === "fair" ? "Angled side view: less exact. " + adviceOf(c, tracking.plane) : "Depth is read from the side view only. " + adviceOf(c, tracking.plane));
  }
  move.onchange = () => { if (!MOVES[move.value]) return; push(); tracking.cfg = resolveExercise(tracking.exercise, { move: move.value }).cfg; tracking.plane = "sagittal"; tracking.side_locked = false; recalc(); };
  camView.onchange = () => {
    push(); const sideOk = (x) => x === "left" || x === "right";
    tracking.perspective = camView.value !== "side" ? camView.value : sideOk(tracking.perspective) ? tracking.perspective : sideOk(tracking.perspective_auto) ? tracking.perspective_auto : "left";
    recalc();
  };
  fullIn.onchange = () => {
    const v = Math.round(+fullIn.value); if (!(v >= 30 && v <= 180)) { syncSelects(); return; }
    push(); tracking.cfg = Object.assign({}, curCfg(), { full: v }); recalc();
  };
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
    el("div", { className: "grid2 rig-selects" }, field("Movement", move), field("Camera view", camView)),
    field("Full-depth angle (°)", fullIn),
    note,
    el("p", { className: "rig-sub", textContent: "Fix the skeleton" }),
    el("div", { className: "rig-row" }, btn("◀", () => goTo(cur - 1)), scrub, btn("▶", () => goTo(cur + 1))),
    el("div", { className: "rig-row" }, modeJ, modeR, btn("Scale −", () => scaleBy(0.97)), btn("Scale +", () => scaleBy(1.03)), btn("Rotate ⟲", () => rotateBy(-3)), btn("Rotate ⟳", () => rotateBy(3))),
    field("Apply corrections to", scope),
    el("div", { className: "rig-row" },
      btn("Undo", () => {
        const s = undo.pop(); if (!s) return; const o = JSON.parse(s);
        if (o.full) { Object.keys(tracking).forEach((key) => delete tracking[key]); Object.assign(tracking, o.full); scrub.max = tracking.frames.length - 1; goTo(Math.min(cur, tracking.frames.length - 1)); }
        else { tracking.frames = o.f; tracking.manual = o.m; tracking.perspective = o.p; tracking.plane = o.pl; tracking.cfg = o.c; tracking.side_locked = o.sl; }
        recalc();
      }),
      btn("Reset", () => {
        if (!tracking.auto_frames) return; push(); tracking.frames = JSON.parse(JSON.stringify(tracking.auto_frames)); tracking.manual = {}; tracking.perspective = tracking.perspective_auto || tracking.perspective;
        if (tracking.cfg_auto !== undefined) tracking.cfg = tracking.cfg_auto && JSON.parse(JSON.stringify(tracking.cfg_auto));
        tracking.plane = cfgFor(tracking).plane || tracking.plane; tracking.side_locked = false; recalc();
      }),
      btn("Auto-align this frame", autoAlign), btn("Re-track video", retrack),
      btn("Recalibrate", () => { recalc(); M_toast("Measurements recalculated from the current skeleton."); }),
      saveBtn, btn("Done", () => setEditing(false))));
  // Re-detect the body on the paused frame at full resolution and blend it into nearby frames.
  async function autoAlign() {
    note.textContent = "Reading this frame at full resolution…";
    try {
      const c = document.createElement("canvas"), k = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
      c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k); c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
      const p = await detectImage(c, inverted(tracking.cfg, tracking.exercise)); if (!p) { note.textContent = "FormTrackCheck.Ai couldn't find a body on this frame. Drag the joints by hand."; return; }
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
      const cfgAuto = tracking.cfg_auto;
      Object.keys(tracking).forEach((key) => delete tracking[key]); Object.assign(tracking, t);
      // the new video read is the AI baseline Reset returns to; the AI's original movement stays the default
      tracking.auto_frames = JSON.parse(JSON.stringify(tracking.frames)); if (cfgAuto !== undefined) tracking.cfg_auto = cfgAuto;
      scrub.max = tracking.frames.length - 1; goTo(Math.min(cur, tracking.frames.length - 1)); recalc(); note.textContent = "Re-tracked. Save corrections to keep it.";
    } catch (ex) { note.textContent = "Couldn't re-track: " + ex.message; }
  }
  const M_toast = (msg) => (window.MSP && window.MSP.toast ? window.MSP.toast(msg) : null);

  function setEditing(on) {
    editing = on; panel.hidden = !on; legend.hidden = !on; cfgBtn.textContent = on ? "Close Configure" : "Configure";
    wrap.classList.toggle("editing", on); canvas.style.pointerEvents = on ? "auto" : "none"; canvas.style.touchAction = on ? "none" : "";
    video.controls = !on;
    if (on) {
      if (!tracking.auto_frames) tracking.auto_frames = JSON.parse(JSON.stringify(tracking.frames));
      if (tracking.cfg_auto === undefined) tracking.cfg_auto = tracking.cfg ? JSON.parse(JSON.stringify(tracking.cfg)) : null;
      video.pause(); setMode("joint"); syncSelects(); setConf(); goTo(Math.round(fiAt(video.currentTime)));
    } else { sel = -1; setConf(); draw(); }
  }
  cfgBtn.onclick = () => setEditing(!editing);
  return { video, setSlow(on) { slowOn = on; draw(); }, configure: setEditing, tracking };
}
