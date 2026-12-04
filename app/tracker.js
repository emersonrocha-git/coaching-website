// form.ai: the AI form tracker. Runs Google's MediaPipe pose model in the browser, so videos are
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
const JOINT_DEFAULT = { elbow: L("elbow", "close", "sagittal"), shoulder: L("shoulder", "close", "frontal"), hip: L("hip", "close", "sagittal"), knee: L("knee", "close", "sagittal") };
export function resolveExercise(name, o = {}) {
  const n = String(name || "").trim(), lc = n.toLowerCase();
  const key = Object.keys(EXERCISES).find((k) => k.toLowerCase() === lc);
  let cfg = key ? Object.assign({}, EXERCISES[key]) : null, how = key ? "library" : null;
  if (!cfg && lc) for (const [re, c] of GUESS) if (re.test(lc)) { if (c) { cfg = Object.assign({}, c); how = "guessed"; } else how = "unsupported"; break; }
  if (o.joint && JOINT_DEFAULT[o.joint] && (!cfg || cfg.joint !== o.joint)) { cfg = Object.assign({}, JOINT_DEFAULT[o.joint]); how = "manual"; }
  if (cfg && o.target !== undefined && o.target !== null && o.target !== "" && isFinite(+o.target)) cfg.target = Math.max(0, Math.min(180, Math.round(+o.target)));
  if (cfg) delete cfg.group;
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
async function getLandmarker() {
  if (!filesetPromise) filesetPromise = FilesetResolver.forVisionTasks(BASE + "/wasm");
  const fileset = await filesetPromise;
  const opts = (delegate) => ({ baseOptions: { modelAssetPath: BASE + "/pose_landmarker_full.task", delegate },
    runningMode: "VIDEO", numPoses: 1, minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4 });
  try { return await PoseLandmarker.createFromOptions(fileset, opts("GPU")); }
  catch (e) { return await PoseLandmarker.createFromOptions(fileset, opts("CPU")); }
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
  const cfg = opts.cfg || resolveExercise(exercise).cfg || EXERCISES["Biceps curl"];
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = url;
  await new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error("This video format can't be read in this browser. Try an MP4.")); });
  const duration = Math.min(await fixDuration(video, opts.duration), MAX_SECONDS);
  if (!duration) throw new Error("The video has no length.");
  const aspect = video.videoWidth / video.videoHeight, fps = SAMPLE_FPS;
  onProgress && onProgress(0, "Loading form.ai");
  const lm = await getLandmarker();

  // Pass 1: read the body on every frame (2D image points + 3D body-space points).
  const raw = [], ts = [], total = Math.floor(duration * fps);
  const clockBase = clock + 1000;
  // Copy each decoded frame to a canvas first: passing a just-seeked <video> can hand the model a stale or blank frame.
  const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale); canvas.height = Math.round(video.videoHeight * scale);
  const cx = canvas.getContext("2d", { willReadFrequently: true });
  for (let i = 0; i <= total; i++) {
    const t = i / fps;
    await seek(video, Math.min(t, duration - 0.01));
    // the frame actually shown after a seek can differ from the time asked for (variable frame rates,
    // webcam/laptop recordings), so keep the real media time of every sample for exact playback sync
    let mt = null;
    if (video.requestVideoFrameCallback) await new Promise((res) => { let done = false; video.requestVideoFrameCallback((now, md) => { done = true; mt = md && md.mediaTime; res(); }); setTimeout(() => { if (!done) res(); }, 150); });
    ts.push(Math.round((mt != null ? mt : video.currentTime) * 1000));
    cx.drawImage(video, 0, 0, canvas.width, canvas.height);
    // the model needs ever-increasing timestamps across every video analyzed in this session
    const r = lm.detectForVideo(canvas, (clock = Math.max(clock + 1, clockBase + Math.round(t * 1000) + 1)));
    const f = r.landmarks && r.landmarks[0] ? { p: r.landmarks[0], w: r.worldLandmarks && r.worldLandmarks[0] } : null;
    raw.push(f);
    if (i % 3 === 0) onProgress && onProgress(i / total, "Reading your body · frame " + i + " of " + total);
  }
  URL.revokeObjectURL(url);
  try { lm.close(); } catch (e) {}
  const found = raw.filter(Boolean).length;
  if (found < raw.length * 0.5) throw new Error("form.ai couldn't find you in most of the video. Film with your whole body in frame.");
  onProgress && onProgress(1, "Working out the camera angle");

  // Pass 2: camera angle, body regions in view, which side to measure.
  const view = cameraView(raw, aspect);
  const regions = {};
  Object.keys(REGIONS).forEach((g) => { let n = 0; raw.forEach((f) => { if (f && REGIONS[g].reduce((s, j) => s + (f.p[j].visibility || 0), 0) / REGIONS[g].length >= 0.5) n++; }); regions[g] = Math.round(n / raw.length * 100); });
  // measure the side the camera sees best for this exercise's joints (visibility first, then nearness)
  const tri = TRIPLE[cfg.joint], sv = [0, 0], sz = [0, 0];
  raw.forEach((f) => { if (!f) return; tri.forEach((k) => [0, 1].forEach((sd) => { const q = f.p[IDX[k][sd]]; sv[sd] += q.visibility || 0; sz[sd] += q.z; })); });
  const side = Math.abs(sv[0] - sv[1]) > 0.04 * Math.max(sv[0], sv[1]) ? (sv[0] >= sv[1] ? 0 : 1) : (sz[0] <= sz[1] ? 0 : 1);

  // Pass 3: per-frame points, visibility (0-9) and the 3D joint angle; gaps filled from neighbours.
  let pts = raw.map((f) => f ? KEYS.map((k) => { const q = f.p[IDX[k][side]]; return [q.x, q.y]; }) : null);
  const vis = raw.map((f) => f ? KEYS.map((k) => Math.round(Math.max(0, Math.min(1, f.p[IDX[k][side]].visibility || 0)) * 9)) : KEYS.map(() => 0));
  let a3d = raw.map((f) => { if (!f || !f.w) return null; const [A, B, C] = tri.map((k) => f.w[IDX[k][side]]);
    const u = [A.x - B.x, A.y - B.y, A.z - B.z], v = [C.x - B.x, C.y - B.y, C.z - B.z], d = Math.hypot(...u) * Math.hypot(...v) || 1;
    return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / d))) * 180 / Math.PI; });
  const fill = (arr, mix) => { for (let i = 0; i < arr.length; i++) if (arr[i] == null) { let a = i - 1; while (a >= 0 && arr[a] == null) a--; let b = i + 1; while (b < arr.length && arr[b] == null) b++; arr[i] = a < 0 ? arr[b] : b >= arr.length ? arr[a] : mix(arr[a], arr[b]); } return arr; };
  fill(pts, (x, y) => x.map((q, j) => [(q[0] + y[j][0]) / 2, (q[1] + y[j][1]) / 2]));
  a3d = a3d.some((x) => x != null) ? fill(a3d, (x, y) => (x + y) / 2).map((x) => Math.round(x)) : null;
  // speed-adaptive smoothing: strong when a joint is still (kills jitter), light when it moves fast
  // (no lag). Run forwards and backwards and averaged, so nothing is shifted in time.
  if (opts.smooth !== false) { const tsec = ts.map((x) => x / 1000); KEYS.forEach((_, j) => [0, 1].forEach((d) => { const out = oneEuro(pts.map((q) => q[j][d]), tsec); out.forEach((v, i) => { pts[i][j][d] = r4(v); }); })); }

  return compute({
    v: 5, exercise, cfg, joint: cfg.joint, fps, ts: monotonic(ts), width: video.videoWidth, height: video.videoHeight, side: side ? "right" : "left", duration: r1(duration), aspect: Math.round(aspect * 1000) / 1000,
    perspective: view.perspective, perspective_auto: view.perspective, yaw: view.yaw, view_label: view.label, turning: view.turning, regions,
    plane: cfg.plane, found: Math.round(found / raw.length * 100), frames: pts, vis, a3d,
  });
}

// Live rig on the camera preview while recording. Draws only the joints the exercise uses, with the
// live angle and arc (green once the target / full range is reached). Returns stop().
export async function liveRig(video, canvas, cfg) {
  cfg = cfg || EXERCISES["Biceps curl"];
  const lm = await getLandmarker(), ctx = canvas.getContext("2d"), parts = PARTS[cfg.joint] || KEYS, tri = TRIPLE[cfg.joint];
  const bones = BONES.filter(([p, q]) => parts.includes(p) && parts.includes(q)), sv = [0, 0];
  const lim = cfg.target != null ? cfg.target : ("full" in cfg ? cfg.full : FULL[cfg.ecc][cfg.joint]), open = cfg.ecc === "open";
  let stopped = false, last = -1, raf = 0, smoothA = null, seen = 0;
  function tick() {
    if (stopped) return;
    raf = requestAnimationFrame(tick);
    if (video.readyState < 2 || !video.videoWidth || video.currentTime === last) return;
    last = video.currentTime;
    let r; try { r = lm.detectForVideo(video, (clock = Math.max(clock + 1, Math.round(performance.now())))); } catch (e) { return; }
    const d = window.devicePixelRatio || 1, cw = canvas.clientWidth, ch = canvas.clientHeight;
    if (canvas.width !== Math.round(cw * d)) { canvas.width = Math.round(cw * d); canvas.height = Math.round(ch * d); }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    // keep the last rig on screen through a brief detection miss instead of flickering
    const p = r.landmarks && r.landmarks[0]; if (!p) { if (performance.now() - seen > 600) { ctx.clearRect(0, 0, cw, ch); smoothA = null; } return; }
    seen = performance.now(); ctx.clearRect(0, 0, cw, ch);
    // object-fit: contain mapping from the camera frame to the on-screen box
    const vw = video.videoWidth, vh = video.videoHeight, sc = Math.min(cw / vw, ch / vh), ox = (cw - vw * sc) / 2, oy = (ch - vh * sc) / 2;
    tri.forEach((k) => [0, 1].forEach((sd) => { sv[sd] = sv[sd] * 0.95 + (p[IDX[k][sd]].visibility || 0); }));
    const side = sv[0] >= sv[1] ? 0 : 1, P = {}, V = {};
    parts.forEach((k) => { const q = p[IDX[k][side]]; P[k] = [ox + q.x * vw * sc, oy + q.y * vh * sc]; V[k] = q.visibility || 0; });
    const raw = angle([P[tri[0]][0], P[tri[0]][1]], [P[tri[1]][0], P[tri[1]][1]], [P[tri[2]][0], P[tri[2]][1]], 1);
    smoothA = smoothA == null ? raw : smoothA * 0.6 + raw * 0.4; const a = Math.round(smoothA);
    const hit = lim != null && (open ? a >= lim - 5 : a <= lim + 5);
    ctx.lineCap = "round";
    bones.forEach(([x, y]) => { ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(...P[x]); ctx.lineTo(...P[y]); ctx.stroke();
      ctx.setLineDash(V[x] < 0.5 || V[y] < 0.5 ? [6, 6] : []); ctx.strokeStyle = "#fff"; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(...P[x]); ctx.lineTo(...P[y]); ctx.stroke(); ctx.setLineDash([]); });
    const vx = P[tri[1]], a1 = Math.atan2(P[tri[0]][1] - vx[1], P[tri[0]][0] - vx[0]), a2 = Math.atan2(P[tri[2]][1] - vx[1], P[tri[2]][0] - vx[0]);
    let dd = a2 - a1; while (dd > Math.PI) dd -= 2 * Math.PI; while (dd < -Math.PI) dd += 2 * Math.PI;
    ctx.fillStyle = hit ? "rgba(31,163,74,.5)" : "rgba(245,165,36,.4)"; ctx.strokeStyle = hit ? "#1FA34A" : "#F5A524"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(...vx); ctx.arc(vx[0], vx[1], 26, a1, a1 + dd, dd < 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    parts.forEach((k) => { ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(...P[k], 7, 0, 7); ctx.fill();
      if (V[k] < 0.5) { ctx.strokeStyle = "#E12626"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(...P[k], 5, 0, 7); ctx.stroke(); } else { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(...P[k], 4, 0, 7); ctx.fill(); } });
    ctx.font = "600 15px ui-monospace, Menlo, monospace"; const txt = a + "°" + (hit && lim != null ? " ✓" : ""), tw = ctx.measureText(txt).width;
    ctx.fillStyle = hit ? "rgba(31,163,74,.9)" : "rgba(0,0,0,.75)"; ctx.fillRect(vx[0] + 14, vx[1] - 13, tw + 14, 26);
    ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(txt, vx[0] + 21, vx[1]);
  }
  tick();
  return function stop() { stopped = true; cancelAnimationFrame(raf); try { ctx.clearRect(0, 0, canvas.width, canvas.height); } catch (e) {} try { lm.close(); } catch (e) {} };
}

// One Euro filter (Casiez et al.), zero-phase: forward and backward passes averaged.
function oneEuro(x, t, minCutoff = 1.5, beta = 6, dCutoff = 1) {
  const alpha = (cut, dt) => { const r = 2 * Math.PI * cut * dt; return r / (r + 1); };
  const pass = (xs, tsx) => { const out = [xs[0]]; let dx = 0;
    for (let i = 1; i < xs.length; i++) { const dt = Math.max(1e-3, Math.abs(tsx[i] - tsx[i - 1]));
      const d = (xs[i] - out[i - 1]) / dt; dx = dx + alpha(dCutoff, dt) * (d - dx);
      const cut = minCutoff + beta * Math.abs(dx); out.push(out[i - 1] + alpha(cut, dt) * (xs[i] - out[i - 1])); } return out; };
  const f = pass(x, t), b = pass(x.slice().reverse(), t.slice().reverse()).reverse();
  return f.map((v, i) => (v + b[i]) / 2);
}

function monotonic(ts) { for (let i = 1; i < ts.length; i++) if (ts[i] < ts[i - 1]) ts[i] = ts[i - 1]; return ts; }

// Single-image detection at full resolution, used by Configure Rig's "Auto-align this frame".
export async function detectImage(source) {
  if (!filesetPromise) filesetPromise = FilesetResolver.forVisionTasks(BASE + "/wasm");
  const fileset = await filesetPromise, o = (delegate) => ({ baseOptions: { modelAssetPath: BASE + "/pose_landmarker_full.task", delegate }, runningMode: "IMAGE", numPoses: 1, minPoseDetectionConfidence: 0.3 });
  let lm; try { lm = await PoseLandmarker.createFromOptions(fileset, o("GPU")); } catch (e) { lm = await PoseLandmarker.createFromOptions(fileset, o("CPU")); }
  try { const r = lm.detect(source); return r.landmarks && r.landmarks[0] ? r.landmarks[0] : null; } finally { try { lm.close(); } catch (e) {} }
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
  const a = Math.abs(yaw), lr = yaw < 0 ? "left" : "right";
  const perspective = a <= 25 ? "front" : a >= 155 ? "rear" : a >= 65 && a <= 115 ? lr : "oblique";
  const label = perspective === "oblique" ? (a < 90 ? "Front-" : "Rear-") + lr + " diagonal" : PERSPECTIVES[perspective];
  return { perspective, yaw: Math.round(yaw), label: label + " · " + Math.round(a) + "° from facing the camera", turning: spread > 45 };
}

// (Re)calculates angles, reps, tempo, confidence and observations from t.frames. Used after
// analysis and after Configure Rig corrections, so measurements always match the rig shown.
export function compute(t) {
  const cfg = t.cfg || EXERCISES[t.exercise] || EXERCISES["Biceps curl"], fps = t.fps, aspect = t.aspect;
  const tri = TRIPLE[cfg.joint], pts = t.frames, P = (i, k) => pts[i][KEYS.indexOf(k)];
  const plane = t.plane || cfg.plane, persp = t.perspective || "left", fitness = fit(plane, persp);

  // Side-on to the movement, the 2D image angle is the most accurate. When the camera isn't, use the
  // 3D body-model angle instead (an estimate). Hand-corrected rigs always use the corrected 2D points.
  const edited = t.manual && Object.keys(t.manual).length > 0;
  // a joint angle can't change ~700°/s between frames; frequent jumps mean the rig lost the joint
  const countJumps = (a) => { let n = 0; for (let i = 1; i < a.length; i++) if (Math.abs(a[i] - a[i - 1]) > 45 * 15 / fps) n++; return n; };
  const ang2d = pts.map((_, i) => angle(P(i, tri[0]), P(i, tri[1]), P(i, tri[2]), aspect));
  const has3d = !!(t.a3d && t.a3d.length === pts.length && fitness !== "good" && !edited);
  const j2 = countJumps(ang2d), j3 = has3d ? countJumps(t.a3d) : Infinity;
  const use3d = has3d && j3 <= j2; // 3D only when it's at least as steady as the image angle
  const rawAng = use3d ? t.a3d.slice() : ang2d, jumps = use3d ? j3 : j2;
  const jumpy = jumps > Math.max(1, rawAng.length * 0.04);
  const ang = smooth(rawAng, Math.max(1, Math.round(fps / 15) * 2));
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

  metrics.jumps = jumps; metrics.jumpy = jumpy; metrics.source = use3d ? "3d" : "2d";
  if (cfg.target != null) metrics.target = cfg.target;
  const missing = (NEEDS[cfg.joint] || []).filter((g) => t.regions && t.regions[g] < 60);
  metrics.missing = missing.map((g) => REGION_NAME[g]);
  if (cfg.hold) return holdResult(t, cfg, ang, lean, metrics, fitness, plane, persp, hiddenJoints, jumpy);
  const reps = repVerdicts(cfg, ang, con, fps, ecc);
  const J = JOINT_NAME[cfg.joint], F = [], est = fitness === "poor" ? " (estimate)" : "";
  F.push(`${metrics.reps} rep${metrics.reps === 1 ? "" : "s"} detected.`);
  if (metrics.eccentric_s != null) F.push(`Lowering phase averages ${metrics.eccentric_s} s. ` + (metrics.eccentric_s < 1.5 ? "That's quick; 2–3 seconds keeps tension on the muscle." : "Good control."));
  if (metrics.concentric_s != null) F.push(`Lifting phase averages ${metrics.concentric_s} s.`);
  if (metrics.tut_s != null) F.push(`Estimated time under tension: ${metrics.tut_s} s.`);
  F.push(`${J} angle moves between ${metrics.angle_min}° and ${metrics.angle_max}° (range of motion ${metrics.rom}°)${est}.` +
    (fitness !== "poor" && cfg.joint === "elbow" && cfg.ecc === "open" && metrics.angle_max < 170 ? " The arm doesn't fully straighten at the bottom." : "") +
    (fitness !== "poor" && cfg.joint === "knee" && metrics.angle_min > 100 ? " Depth stops above parallel." : ""));
  if (fitness !== "poor" && !jumpy) reps.forEach((r, i) => { if (r.label) F.push(repText(r, i)); });
  if (cfg.target != null && (fitness === "poor" || jumpy)) F.push(`Target angle ${cfg.target}°: not judged on this video, because the tracking isn't reliable enough.`);
  if (use3d) F.push("Angles are measured from the 3D body model because the camera isn't side-on to the movement (estimate).");
  if (t.view_label) F.push(`Camera angle: ${t.view_label}${t.turning ? " (you turn during the clip)" : ""}.`);
  if (missing.length) F.push(`Out of view for much of the video: ${metrics.missing.join(", ").toLowerCase()}. Keep ${missing.length > 1 ? "them" : "it"} in frame for this exercise.`);
  if (confidence !== "low" && metrics.lean[1] - metrics.lean[0] > 10) F.push(`Torso angle changes ${metrics.lean[1] - metrics.lean[0]}° during the set, which usually means momentum is helping.`);
  if (confidence !== "low" && metrics.drift != null && metrics.drift > 15) F.push(`Upper arm drifts about ${metrics.drift}° during the set. Keep the elbows pinned.`);
  if (jumpy) F.push(`The ${J.toLowerCase()} point jumped between frames ${jumps} times, so form.ai probably lost the joint at moments. Check the rig with Configure Rig or film again with the joint in clear view.`);
  if (hiddenJoints.length) F.push(`Hard to see: ${hiddenJoints.join(", ")}. Measurements involving ${hiddenJoints.length > 1 ? "these joints" : "this joint"} are less reliable.`);
  if (fitness === "poor") F.push(`This camera angle (${PERSPECTIVES[persp]}) can't measure ${PLANES[plane].toLowerCase()}-plane movement reliably. ${ADVICE[plane]}`);
  else if (persp === "front") F.push("Front-on view: the recommended camera angle for the rig.");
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
// With a target angle (e.g. 90° on a dip), a rep passes when the end position is within 5° of it or beyond.
// The verdict shows on screen from the bottom of the lowering phase until the end of the lift.
function repVerdicts(cfg, ang, con, fps, ecc) {
  const pad = Math.round(fps / 5);
  return (con || []).map(([a, b]) => {
    const i = Math.round(a * fps), win = ang.slice(Math.max(0, i - pad), i + pad + 1);
    const open = cfg.ecc === "open", angle = Math.round(open ? Math.max(...win) : Math.min(...win));
    const before = (ecc || []).find((e) => Math.abs(e[1] - a) < 0.2), start = before ? Math.max(before[0], a - 0.4) : a;
    if (cfg.target != null) return { start, end: b, angle, target: cfg.target, full: open ? angle >= cfg.target - 5 : angle <= cfg.target + 5, label: open ? "Extension" : "Depth" };
    const lim = "full" in cfg ? cfg.full : FULL[cfg.ecc][cfg.joint];
    if (lim == null) return { start, end: b, angle, full: null, label: "" };
    return { start, end: b, angle, full: open ? angle >= lim : angle <= lim, label: open ? "Extension" : "Depth" };
  });
}
function repText(r, i) {
  if (r.target != null) return r.full ? `Rep ${i + 1}: reached the ${r.target}° target (${r.angle}°).` : `Rep ${i + 1}: stopped at ${r.angle}°, ${Math.abs(r.angle - r.target)}° short of the ${r.target}° target.`;
  return `Rep ${i + 1}: ${r.full ? "full" : "near-full"} ${r.label.toLowerCase()} (${r.angle}°).`;
}
export function verdictText(r) {
  if (r.target != null) return r.full ? `✓ ${r.target}° reached · ${r.angle}°` : `✕ ${r.angle}° · target ${r.target}°`;
  return (r.full ? "✓ Full " : "✕ Near-full ") + r.label.toLowerCase() + " · " + r.angle + "°";
}

// Player with rig overlay, rig toggle and Configure Rig. opts.onSave(tracking) persists corrections.
export function mountPlayer(container, src, tracking, opts = {}) {
  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props || {}); kids.forEach((k) => k != null && n.append(k)); return n; };
  const slow = opts.slow ?? 0.3;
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
  let slowOn = opts.slowNegatives !== false, show = true, editing = false;
  const RED = "#E12626", GREEN = "#1FA34A", AMBER = "#F5A524";
  const CHAIN = { elbow: [["hip", "sh"], ["sh", "el"], ["el", "wr"]], shoulder: [["hip", "sh"], ["sh", "el"], ["el", "wr"]], knee: [["sh", "hip"], ["hip", "kn"], ["kn", "an"]], hip: [["sh", "hip"], ["hip", "kn"], ["kn", "an"]] };
  const has = () => tracking && tracking.frames && tracking.frames.length;
  const inEcc = (t) => has() && tracking.eccentric.some(([a, b]) => t >= a && t <= b);
  const repAt = (t) => (tracking.reps || []).find((r) => t >= r.start && t <= r.end);
  // media time -> fractional frame index, using the real sample times when available
  const fiAt = (t) => {
    const n = tracking.frames.length, ts = tracking.ts;
    if (!ts || ts.length !== n) return Math.min(n - 1, Math.max(0, t * tracking.fps));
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
  function points(fi) {
    const i0 = Math.floor(fi), i1 = Math.min(tracking.frames.length - 1, i0 + 1), f = fi - i0, B = box(), P = {};
    KEYS.forEach((k, j) => { const a = tracking.frames[i0][j], b = tracking.frames[i1][j]; P[k] = [B.x + (a[0] + (b[0] - a[0]) * f) * B.w, B.y + (a[1] + (b[1] - a[1]) * f) * B.h]; });
    return P;
  }
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!has()) { phase.textContent = tracking === null ? "No tracking" : "Tracking"; deg.hidden = true; banner.hidden = true; return; }
    const t = !video.paused && shownT != null ? shownT : video.currentTime, fi = editing ? cur : fiAt(t), i = Math.round(fi);
    const s = box().w / 420, P = points(fi);
    const vis = tracking.vis && tracking.vis[i];
    const rep = editing ? null : repAt(t), lifting = !!rep;
    const a = tracking.angles[i] ?? 0;
    deg.hidden = false; deg.textContent = `${JOINT_NAME[tracking.joint]} ${a}°`;
    const ecc = !editing && inEcc(t);
    phase.textContent = editing ? "Configure rig · frame " + (i + 1) + "/" + tracking.frames.length : tracking.metrics.hold ? "Hold" : ecc ? (slowOn ? `Lowering · ${slow}×` : "Lowering") : "Lifting";
    if (!editing) { const want = ecc && slowOn ? slow : 1; if (video.playbackRate !== want) video.playbackRate = want; }
    if (rep && rep.label && show && tracking.metrics.fit !== "poor" && !tracking.metrics.jumpy) {
      banner.hidden = false; banner.classList.toggle("ok", !!rep.full);
      banner.textContent = verdictText(rep);
    } else banner.hidden = true;
    if (!show && !editing) return;
    ctx.lineCap = "round";
    const parts = PARTS[tracking.joint] || KEYS, bones = BONES.filter(([p, q]) => parts.includes(p) && parts.includes(q));
    bones.forEach(([p, q]) => { ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = 8 * s; ctx.beginPath(); ctx.moveTo(...P[p]); ctx.lineTo(...P[q]); ctx.stroke(); });
    const chain = (CHAIN[tracking.joint] || []).map((x) => x.join("-"));
    bones.forEach(([p, q]) => {
      const hot = lifting && (chain.includes(p + "-" + q) || chain.includes(q + "-" + p));
      const low = vis && (vis[KEYS.indexOf(p)] < LOW_VIS || vis[KEYS.indexOf(q)] < LOW_VIS);
      ctx.setLineDash(low ? [6 * s, 6 * s] : []);
      ctx.strokeStyle = hot ? (rep && rep.full ? GREEN : RED) : "#fff"; ctx.lineWidth = (hot ? 4.5 : 3.5) * s; ctx.beginPath(); ctx.moveTo(...P[p]); ctx.lineTo(...P[q]); ctx.stroke();
    });
    ctx.setLineDash([]);
    // angle arc at the measured joint: green once the target / full range is reached in the current rep
    const tri = TRIPLE[tracking.joint], vx = P[tri[1]], a1 = Math.atan2(P[tri[0]][1] - vx[1], P[tri[0]][0] - vx[0]), a2 = Math.atan2(P[tri[2]][1] - vx[1], P[tri[2]][0] - vx[0]);
    let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const tg = tracking.metrics.target, open = (tracking.cfg || EXERCISES[tracking.exercise] || {}).ecc === "open";
    const hit = tg != null ? (open ? a >= tg - 5 : a <= tg + 5) : rep && rep.full;
    ctx.fillStyle = hit ? "rgba(31,163,74,.45)" : "rgba(245,165,36,.35)"; ctx.strokeStyle = hit ? GREEN : AMBER; ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.moveTo(...vx); ctx.arc(vx[0], vx[1], 26 * s, a1, a1 + d, d < 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    KEYS.forEach((k, j) => {
      if (!parts.includes(k)) return;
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
  function loop(now, md) { shownT = md && md.mediaTime != null ? md.mediaTime : null; draw(); if (!video.paused) (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(loop) : requestAnimationFrame(() => loop())); }
  video.addEventListener("play", () => loop()); video.addEventListener("pause", () => { shownT = null; draw(); }); video.addEventListener("seeked", draw); video.addEventListener("timeupdate", () => { if (video.paused) draw(); });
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
  const norm = (e) => { const r = canvas.getBoundingClientRect(), B = box(canvas.width / r.width); return [(e.clientX - r.left - B.x) / B.w, (e.clientY - r.top - B.y) / B.h, { width: B.w, height: B.h }]; };
  canvas.addEventListener("pointerdown", (e) => {
    if (!editing) return;
    const [x, y, r] = norm(e), f = tracking.frames[cur];
    let best = -1, bd = 1e9; const parts = PARTS[tracking.joint] || KEYS; f.forEach((p, j) => { if (!parts.includes(KEYS[j])) return; const d = Math.hypot((p[0] - x) * r.width, (p[1] - y) * r.height); if (d < bd) { bd = d; best = j; } });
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
    el("div", { className: "grid2 rig-selects" }, field("Camera perspective", persp), field("Anatomical plane", plane)),
    field("Target angle (°) · each rep is checked against it", target), note,
    el("div", { className: "rig-row" },
      btn("Undo", () => { const s = undo.pop(); if (!s) return; const o = JSON.parse(s); tracking.frames = o.f; tracking.manual = o.m; tracking.perspective = o.p; tracking.plane = o.pl; tracking.cfg = o.c; recalc(); }),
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
      const p = await detectImage(c); if (!p) { note.textContent = "form.ai couldn't find a body on this frame. Drag the joints by hand."; return; }
      const sd = tracking.side === "right" ? 1 : 0, f = tracking.frames[cur], target = KEYS.map((key) => { const q = p[IDX[key][sd]]; return [q.x, q.y]; });
      push(); const saveScope = scope.value; scope.value = "near";
      applyDelta((pt, j, i) => { const dx = target[j][0] - f[j][0], dy = target[j][1] - f[j][1]; return [pt[0] + dx, pt[1] + dy]; }, KEYS.map((_, j) => j));
      scope.value = saveScope; Object.keys(tracking.manual || {}).forEach((i) => { if (Math.abs(i - cur) <= tracking.fps / 2) delete tracking.manual[i]; });
      recalc(); note.textContent = "Frame re-detected and blended into the surrounding half second.";
    } catch (ex) { note.textContent = "Auto-align isn't available for this video (" + ex.message + "). Drag the joints by hand."; }
  }
  // Run the whole analysis again on this video (e.g. after changing the exercise settings).
  async function retrack() {
    if (!confirm("Re-track the whole video? Your hand corrections will be replaced (you can undo).")) return;
    try {
      push(); note.textContent = "Re-tracking…";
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
