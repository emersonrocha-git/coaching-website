// FormTrackCheck.Ai sample videos: an illustrated side view of each of the 7 movements, and of more exercises that
// follow them (grouped by Push, Pull, Curl, Hinge and Squat in app/move-guide.js), drawn in SVG in the same style
// as the homepage cause-and-effect figure. Every loop is 3 reps that reach (or pass) the optimal flexion point from
// app/move-guide.js. Drawn twice: without the rig (just the athlete) and with the rig (measured bones, joints, the
// angle wedge, the full-depth guide, and the app's HUD and rep banner, all inside the SVG).
// The MP4s in /img/demo/ are rendered from this file (one loop at 30 fps). No dependencies, no external assets.
//
//   drawDemo(svg, key, t, { rig, ghost }) draws the frame at time t (seconds, deterministic, loops every DEMO_DURATION);
//                                       ghost: light figure, no background (laid over a client's video)
//   mountDemo(container, key, { rig, autoplay }) -> { setRig, play, pause, destroy }

const NS = "http://www.w3.org/2000/svg", RAD = Math.PI / 180;
export const DEMO_MAJOR = ["squat", "hinge", "lunge", "hpush", "vpush", "hpull", "vpull"];

// tempo of every rep: down to the flexion point, pause there, back up, short rest at the top
const DOWN = 1.2, HOLD = .3, UP = 1.0, REST = .5, REP = DOWN + HOLD + UP + REST, REPS = 3;
export const DEMO_DURATION = REP * REPS; // 9 s per loop
export const DEMO_REP = REP; // seconds per rep at normal speed
// the flexion-point frame of rep 1 (middle of the pause at the bottom): used for posters and reduced motion
export const DEMO_STILL_T = 1.35; // DOWN + HOLD / 2
// Where each part of a rep begins, in seconds into the rep at normal speed. Every sample lowers to its flexion point
// first (eccentric), holds there (isometric), then lifts back (concentric).
export const DEMO_PHASES = { ecc: 0, iso: DOWN, con: DOWN + HOLD };

/* ---------- look (homepage figure) ---------- */
const FLESH = "#383838", FLESH_O = "#595959", FAR = "#2B2B2B", FAR_O = "#444444";
const PLATE = "#3A3A3A", PLATE_O = "#5C5C5C", HUB = "#1A1A1A", STEEL = "#6A6A6A";
// ghost: the light see-through figure laid over a client's video (outline white, so it shows on dark and bright video)
const GHOST = { [FLESH]: "#D6D6D6", [FLESH_O]: "#FFFFFF", [FAR]: "#A3A3A3", [FAR_O]: "#EDEDED", [PLATE]: "#BDBDBD", [PLATE_O]: "#FFFFFF",
  [HUB]: "#7A7A7A", [STEEL]: "#E5E5E5", "#2C2C2C": "#A3A3A3", "#8A8A8A": "#FFFFFF" };
const DIM = "#5E5E5E", MONO = "'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace";
const SOFT = { fill: "rgba(255,255,255,.07)", stroke: "#A8A8A8", sw: 1.2, dash: "3 3" };
const STRONG = { fill: "rgba(255,255,255,.17)", stroke: "#FFFFFF", sw: 1.5, dash: "none" };

/* ---------- geometry ---------- */
const SH = 78, TH = 80, TO = 92, UA = 62, FA = 56, NK = 28, HR = 19; // shin, thigh, torso, upper arm, forearm (to grip), neck, head
const WD = { foot: 10, shin: 20, thigh: 28, torso: 38, neck: 12, ua: 15, fa: 13 };
const sin = (a) => Math.sin(a * RAD), cos = (a) => Math.cos(a * RAD);
const pol = (p, a, l) => [p[0] + cos(a) * l, p[1] + sin(a) * l];
const dir = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) / RAD;
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const add = (p, v) => [p[0] + v[0], p[1] + v[1]];
const lerp = (a, b, x) => a + (b - a) * x;
const lerpP = (p, q, x) => [lerp(p[0], q[0], x), lerp(p[1], q[1], x)];
const r1 = (x) => Math.round(x * 10) / 10;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function ang3(p, j, q) { let d = Math.abs(dir(j, p) - dir(j, q)) % 360; return d > 180 ? 360 - d : d; }
// the middle joint of a two-bone chain from a to b (sign picks which way it bends)
function ik(a, b, l1, l2, sign) {
  const d = clamp(dist(a, b), Math.abs(l1 - l2) + 1e-6, l1 + l2 - 1e-6);
  const beta = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)) / RAD;
  return pol(a, dir(a, b) + sign * beta, l1);
}
const reach = (a) => Math.sqrt(UA * UA + FA * FA - 2 * UA * FA * cos(a)); // shoulder-to-grip distance at elbow angle a

/* ---------- the 7 movements (world units: ankle at 0,0, facing right, floor at y = 5) ---------- */
// each pose(d, b) takes d = 0 at the top (start) .. 1 at the flexion point, b = this rep's bottom value, and returns
// flesh limbs, equipment, the measured angle [p, joint, q] and the context bones the rig draws dimmed.
function leg(A, s, knee) { // shin s° forward of vertical, knee angle -> K, H
  const K = [A[0] + SH * sin(s), A[1] - SH * cos(s)], th = 180 - knee - s;
  return { K, H: [K[0] - TH * sin(th), K[1] - TH * cos(th)] };
}
function plate(c, r) {
  return [{ t: "c", c, r, fill: PLATE, stroke: PLATE_O, sw: 2 }, { t: "c", c, r: Math.max(5, r * .2), fill: HUB, stroke: STEEL, sw: 1.5 }];
}
function body(o) { // standard near-side body
  const f = [];
  if (o.heel) f.push(["foot", o.heel, o.toe, WD.foot]); else if (o.toe) f.push(["foot", o.A, o.toe, WD.foot]);
  f.push(["shin", o.A, o.K, WD.shin], ["thigh", o.K, o.H, WD.thigh], ["torso", o.H, o.S, WD.torso], ["neck", o.S, o.hd, WD.neck]);
  if (o.El) f.push(["ua", o.S, o.El, WD.ua], ["fa", o.El, o.W, WD.fa]);
  return f;
}

// equipment. A dumbbell seen from the side (handle along angle a); end-on it's a small plate().
function dumbbell(c, a) {
  const p = pol(c, a, 13), q = pol(c, a + 180, 13), head = (x) => ({ t: "c", c: x, r: 9, fill: PLATE, stroke: PLATE_O, sw: 1.5 });
  return [{ t: "l", p, q, w: 5, c: STEEL }, head(p), head(q)];
}
// a bench or box behind the athlete: a pad with its top at height top, from x0 to x1, on legs
function bench(x0, x1, top, legs) {
  const y = top + 7;
  return [...(legs || [x0 + 16, x1 - 16]).map((x) => ({ t: "l", p: [x, y], q: [x, 2], w: 7, c: "#2C2C2C" })), { t: "l", p: [x0 + 7, y], q: [x1 - 7, y], w: 14, c: PLATE }];
}
const grip = (c) => ({ t: "c", c, r: 5.5, fill: STEEL, stroke: "#8A8A8A", sw: 1.2 }); // a bar or handle seen end-on
const cable = (p, q) => ({ t: "l", p, q, w: 2.2, c: "#8A8A8A" });

const NAMES = { squat: "Squat", hinge: "Deadlift", lunge: "Lunge", hpush: "Push-up", vpush: "Overhead press", hpull: "Bent-over row", vpull: "Pull-up",
  bench: "Bench press", incline: "Incline dumbbell press", dbpress: "Dumbbell shoulder press", dip: "Dip", pulldown: "Lat pulldown", cablerow: "Seated cable row",
  dbrow: "One-arm dumbbell row", invrow: "Inverted row", curl: "Barbell curl", hammer: "Hammer curl", preacher: "Preacher curl", rdl: "Romanian deadlift", hipthrust: "Hip thrust", goodmorning: "Good morning", goblet: "Goblet squat",
  fsquat: "Front squat", bulgarian: "Bulgarian split squat" };
const MOVES = {
  squat: {
    joint: "Knee", std: 90, open: false, guide: "parallel", bottoms: [62, 60, 64], floorY: 392,
    // bottom: shin 26° forward, thigh at or just below parallel (hip joint level with or under the knee joint)
    pose(d, b) {
      const A = [0, 0], s = lerp(3, 26, d), { K, H } = leg(A, s, lerp(172, b, d));
      const Hb = leg(A, 26, b).H, lb = Math.asin(clamp((14 - Hb[0]) / TO, 0, .95)) / RAD, l = lerp(6, lb, d);
      const S = [H[0] + TO * sin(l), H[1] - TO * cos(l)], hd = pol(S, -90 + l * .45, NK), ta = dir(H, S);
      const B = pol(pol(S, ta + 180, 9), ta - 90, 16), El = pol(S, ta - 136, 44);
      return {
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W: B }), head: hd,
        equip: plate(B, 27), tri: [H, K, A], dim: [[S, H], [S, El], [El, B]], dimJ: [S, El, B],
      };
    },
  },
  hinge: { // conventional deadlift: bar over the middle of the foot, touches the floor every rep
    joint: "Hip", std: 100, open: false, guide: "ghost", labelSide: -1, bottoms: [14, 15, 13], floorY: 392,
    pose(d, sb) {
      const A = [0, 0], BX = 12, R = 36, s = lerp(2, sb, d), K = [SH * sin(s), -SH * cos(s)];
      const yb = lerp(-134, 5 - R, d), sx = 14 * d, W = [BX, yb], S = [BX + sx, yb - Math.sqrt((UA + FA) ** 2 - sx * sx)];
      const H = ik(K, S, TH, TO, -1), El = lerpP(S, W, UA / (UA + FA)), hd = pol(S, dir(H, S) - 6, NK);
      return {
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W }), head: hd,
        equip: plate(W, R), tri: [K, H, S], dim: [[K, A], [S, El], [El, W]], dimJ: [A, El, W, S],
      };
    },
  },
  lunge: { // split stance, feet stay planted: hips drop straight down from between the feet, back knee just above the floor
    joint: "Front knee", std: 90, open: false, guide: "parallel", bottoms: [82, 79, 81], floorY: 392,
    pose(d, b) {
      const A = [0, 0], Hb = leg(A, 88 - b, b).H, H = lerpP([-84, -126], Hb, d), K = ik(A, H, SH, TH, 1); // bottom: front thigh 2° below parallel
      const Ab = [-206, -28], Tb = [-190, 4], Kb = ik(H, Ab, TH, SH, -1);
      const l = lerp(2, 5, d), S = [H[0] + TO * sin(l), H[1] - TO * cos(l)], hd = pol(S, -90 + l, NK);
      const W = add(H, [8, -16]), El = ik(S, W, UA, FA, 1);
      return {
        far: [["bthigh", H, Kb, WD.thigh], ["bshin", Kb, Ab, WD.shin], ["bfoot", Ab, Tb, WD.foot]],
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W }), head: hd,
        equip: [], tri: [H, K, A], dim: [[S, H], [H, Kb], [Kb, Ab], [S, El], [El, W]], dimJ: [S, Kb, Ab, El],
      };
    },
  },
  hpush: { // push-up on the floor: body one straight line, pivoting on the toes
    joint: "Elbow", std: 90, open: false, guide: "ghost", bottoms: [66, 64, 68], floorY: 330, cap: [.45, -1, 36], // 90° caption inside the angle, clear of the angle chip
    // elbows ~45° from the body, so the upper arm reads shorter from the side (UP); at the bottom the forearm is
    // vertical (wrist under the elbow) and the chest is about a fist from the floor
    pose(d, b) {
      // the ankles roll forward over the toes on the way down, so the body slides forward a little
      const A = [lerp(-8, 4, d), -16], T = [-4, 3], L = SH + TH + TO, UP = 50, a = lerp(170, b, d);
      const D = Math.sqrt(UP * UP + FA * FA - 2 * UP * FA * cos(a)), Sof = (th) => pol(A, -th, L);
      if (!this._W) { // place the hands so the forearm is vertical at the middle bottom
        const b0 = this.bottoms[1], Sy = -FA + UP * cos(b0), Sx = 4 + Math.sqrt(L * L - (Sy - A[1]) ** 2);
        this._W = [Sx - UP * sin(b0), 0];
      }
      const W = this._W; let lo = 0, hi = 60;
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (dist(Sof(m), W) > D) hi = m; else lo = m; }
      const th = (lo + hi) / 2, u = -th, K = pol(A, u, SH), H = pol(K, u, TH), S = pol(H, u, TO), hd = pol(S, u - 8, NK);
      const El = ik(S, W, UP, FA, 1);
      return {
        flesh: [["foot", A, T, WD.foot], ...body({ A, K, H, S, hd, El, W }), ["hand", W, add(W, [13, 2]), 8]], head: hd,
        equip: [], tri: [S, El, W], dim: [[A, K], [K, H], [H, S]], dimJ: [A, K, H],
      };
    },
  },
  vpush: { // standing barbell overhead press
    joint: "Elbow", std: 90, open: false, guide: "ghost", bottoms: [48, 46, 50], floorY: 392, noCap: true, // the press arm crosses any fixed caption spot, so the dashed line stands alone
    // bottom: bar at chin height, forearm vertical (wrist over the elbow), elbows a little forward so the upper arm reads short
    pose(d, b) {
      const A = [0, 0], K = [1, -SH], H = [0, -SH - TH], S = [3, -SH - TH - TO], hd = pol(S, -90 - 10 * d, NK);
      const phi = lerp(-88, 90 - b, d), u = lerp(UA, 56, d), a = lerp(174, b, d);
      const El = pol(S, phi, u), W = pol(El, phi + 180 + a, FA);
      return {
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W }), head: hd,
        equip: plate(W, 26), tri: [S, El, W], dim: [[A, K], [K, H], [H, S]], dimJ: [A, K, H],
      };
    },
  },
  hpull: { // bent-over barbell row: torso ~45°, arms hang straight, row to the lower ribs
    joint: "Elbow", std: 170, open: true, guide: "ghost", bottoms: [174, 176, 173], floorY: 392,
    pose(d, b) {
      const A = [0, 0], K = [SH * sin(8), -SH * cos(8)], H = [K[0] - TH * sin(32), K[1] - TH * cos(32)];
      const S = pol(H, -46, TO), hd = pol(S, -46 - 4, NK);
      const W = lerpP(add(S, [-32, 50]), pol(S, 97, reach(b)), d), El = ik(S, W, UA, FA, 1);
      return {
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W }), head: hd,
        equip: plate(W, 30), tri: [S, El, W], dim: [[A, K], [K, H], [H, S]], dimJ: [A, K, H],
      };
    },
  },
  vpull: { // pull-up from a dead hang, chin over the bar at the top
    joint: "Elbow", std: 170, open: true, guide: "ghost", bottoms: [175, 177, 174], floorY: 392, pullup: true,
    pose(d, b) {
      const B = [0, -372], S = lerpP(add(B, [-42, 2]), pol(B, 85, reach(b)), d), El = ik(S, B, UA, FA, 1);
      const td = lerp(80, 91, d), H = pol(S, td, TO), K = pol(H, td - 14, TH), A = pol(K, td + 52, SH), T = pol(A, td + 30, 22);
      const hd = pol(S, td + 180 + lerp(6, 22, d), NK);
      return {
        flesh: [["foot", A, T, WD.foot], ...body({ A, K, H, S, hd, El, W: B }), ["hand", B, B, 13]], head: hd,
        back: [{ t: "l", p: add(B, [0, -3]), q: [104, -375], w: 6, c: PLATE }, { t: "l", p: [104, -400], q: [104, 5], w: 11, c: "#2C2C2C" }],
        equip: [{ t: "c", c: B, r: 5.5, fill: STEEL, stroke: "#8A8A8A", sw: 1.2 }],
        tri: [S, El, B], dim: [[S, H], [H, K], [K, A]], dimJ: [H, K, A],
      };
    },
  },

  /* ----- more exercises, each read like its movement (same joint, same standard; hinges that stop higher: 110°) ----- */
  bench: { // barbell bench press: the forearm stays vertical, the bar comes down to the lower chest
    joint: "Elbow", std: 90, open: false, guide: "ghost", bottoms: [50, 48, 52], floorY: 392,
    // elbows about 45° from the body, so the upper arm reads shorter from the side at the bottom
    pose(d, b) {
      const H = [-60, -89], S = [32, -89], A = [-150, 0], K = ik(H, A, TH, SH, 1), hd = pol(S, -6, NK);
      const Eb = [S[0] - 50 * sin(b), S[1] + 50 * cos(b)], W = lerpP(add(S, [-2, -117]), add(Eb, [0, -FA]), d);
      const El = ik(S, W, lerp(UA, 50, d), FA, -1);
      return {
        back: bench(-94, 86, -70),
        flesh: body({ A, heel: add(A, [7, 1]), toe: add(A, [-29, 2]), K, H, S, hd, El, W }), head: hd,
        equip: plate(W, 28), tri: [S, El, W], dim: [[H, S], [K, H], [A, K]], dimJ: [H, K, A],
      };
    },
  },
  incline: { // incline dumbbell press: back on a 40° bench, the dumbbells go straight up over the shoulders
    joint: "Elbow", std: 90, open: false, guide: "ghost", bottoms: [58, 56, 60], floorY: 392,
    pose(d, b) {
      const H = [-50, -84], S = pol(H, -40, TO), A = [-138, 0], K = ik(H, A, TH, SH, 1), hd = pol(S, -46, NK);
      const Eb = [S[0] - 44 * sin(b), S[1] + 44 * cos(b)], W = lerpP(add(S, [0, -117]), add(Eb, [0, -FA]), d);
      const El = ik(S, W, lerp(UA, 44, d), FA, -1), P0 = pol(pol(H, 50, 27), 140, 4), P1 = pol(pol(S, 50, 27), -40, 40);
      return {
        back: [{ t: "l", p: [P1[0] - 12, P1[1] + 16], q: [P1[0] - 12, 2], w: 7, c: "#2C2C2C" }, { t: "l", p: [-92, -52], q: [-92, 2], w: 7, c: "#2C2C2C" },
          { t: "l", p: P0, q: P1, w: 14, c: PLATE }, { t: "l", p: [-106, -58], q: [-44, -58], w: 14, c: PLATE }],
        flesh: body({ A, heel: add(A, [7, 1]), toe: add(A, [-29, 2]), K, H, S, hd, El, W }), head: hd,
        equip: plate(W, 13), tri: [S, El, W], dim: [[H, S], [K, H], [A, K]], dimJ: [H, K, A],
      };
    },
  },
  dbpress: { // seated dumbbell shoulder press, back against the pad: elbows out to the side, so the upper arm reads short
    joint: "Elbow", std: 90, open: false, guide: "ghost", bottoms: [46, 44, 48], floorY: 392, noCap: true,
    pose(d, b) {
      const H = [0, -82], K = [80, -78], A = [82, 0], S = [-2, -174], hd = pol(S, -88, NK);
      const Eb = [S[0] + 36 * sin(b), S[1] + 36 * cos(b)], El = lerpP(add(S, [2, -UA]), Eb, d), W = pol(El, -90 - lerp(5, 0, d), FA);
      return {
        back: [{ t: "l", p: [-24, -50], q: [-24, 2], w: 7, c: "#2C2C2C" }, { t: "l", p: [44, -50], q: [44, 2], w: 7, c: "#2C2C2C" },
          { t: "l", p: [-32, -72], q: [-32, -196], w: 12, c: PLATE }, { t: "l", p: [-30, -57], q: [50, -57], w: 14, c: PLATE }],
        flesh: body({ A, heel: [75, 1], toe: [111, 2], K, H, S, hd, El, W }), head: hd,
        equip: plate(W, 13), tri: [S, El, W], dim: [[A, K], [K, H], [H, S]], dimJ: [A, K, H],
      };
    },
  },
  dip: { // parallel-bar dip: the forearm stays over the hand, the shoulders drop to elbow level
    joint: "Elbow", std: 90, open: false, guide: "ghost", bottoms: [78, 75, 80], floorY: 392,
    pose(d, b) {
      const W = [0, -170], f = lerp(3, 14, d), a = lerp(172, b, d), El = pol(W, -90 - f, FA), S = pol(El, 90 - f - a, UA);
      const l = lerp(8, 26, d), H = pol(S, 90 + l, TO), K = pol(H, 84, TH), A = pol(K, 150, SH), T = pol(A, 172, 22), hd = pol(S, -90 + lerp(4, 16, d), NK);
      return {
        back: [{ t: "l", p: [72, -160], q: [72, 2], w: 10, c: "#2C2C2C" }, { t: "l", p: [-46, -163], q: [86, -163], w: 7, c: PLATE }],
        flesh: [["foot", A, T, WD.foot], ...body({ A, K, H, S, hd, El, W }), ["hand", W, add(W, [9, 0]), 9]], head: hd,
        equip: [], tri: [S, El, W], dim: [[S, H], [H, K], [K, A]], dimJ: [H, K, A],
      };
    },
  },
  pulldown: { // lat pulldown: thighs under the pad, the bar goes from arms straight overhead down to the upper chest
    joint: "Elbow", std: 170, open: true, guide: "ghost", bottoms: [175, 177, 174], floorY: 392,
    pose(d, b) {
      const H = [0, -82], K = [80, -78], A = [78, 0];
      const at = (x) => { const l = lerp(14, 3, x), S = pol(H, -90 - l, TO); return { l, S, W: lerpP(add(S, [24, -8]), pol(S, -83, reach(b)), x) }; };
      const { l, S, W } = at(d), e = at(1), e1 = dir(e.W, ik(e.S, e.W, UA, FA, 1)), hd = pol(S, -90 - l * .5 - lerp(8, 0, d), NK);
      // wide grip: the forearm stays close to the cable's line, the elbows travel out and down (so the upper arm reads shorter mid-rep)
      const El = pol(W, lerp(96, e1, d) - 17 * sin(180 * d), FA);
      return {
        back: [{ t: "l", p: [122, -344], q: [122, 2], w: 11, c: "#2C2C2C" }, { t: "l", p: [8, 2], q: [122, 2], w: 6, c: "#2C2C2C" }, { t: "l", p: [8, -50], q: [8, 2], w: 8, c: "#2C2C2C" },
          { t: "l", p: [14, -342], q: [122, -342], w: 7, c: PLATE }, { t: "l", p: [62, -106], q: [122, -106], w: 5, c: PLATE }, cable(W, [18, -338]),
          { t: "l", p: [-30, -57], q: [44, -57], w: 14, c: PLATE }],
        flesh: body({ A, heel: [71, 1], toe: [107, 2], K, H, S, hd, El, W }), head: hd,
        equip: [{ t: "c", c: [62, -106], r: 10, fill: PLATE, stroke: PLATE_O, sw: 1.5 }, grip(W)],
        tri: [S, El, W], dim: [[S, H], [H, K], [K, A]], dimJ: [H, K, A],
      };
    },
  },
  cablerow: { // seated cable row: feet on the plate, the handle goes from arms straight to the lower ribs
    joint: "Elbow", std: 170, open: true, guide: "ghost", bottoms: [175, 176, 174], floorY: 372,
    pose(d, b) {
      const H = [0, -48], A = [146, -36], K = ik(H, A, TH, SH, -1), l = lerp(-6, 9, d), S = pol(H, -90 + l, TO), hd = pol(S, -90 + l * .5, NK);
      const W = lerpP(add(H, [30, -48]), pol(S, 20, reach(b)), d), El = ik(S, W, UA, FA, 1);
      return {
        back: [{ t: "l", p: [192, -150], q: [192, 2], w: 12, c: "#2C2C2C" }, { t: "l", p: [164, -40], q: [164, 2], w: 7, c: "#2C2C2C" }, cable(W, [188, -100]),
          { t: "l", p: [158, -18], q: [172, -74], w: 7, c: PLATE }, ...bench(-36, 62, -30)],
        flesh: body({ A, heel: add(A, [-2, 8]), toe: add(A, [12, -30]), K, H, S, hd, El, W }), head: hd,
        equip: [grip(W)], tri: [S, El, W], dim: [[S, H], [H, K], [K, A]], dimJ: [H, K, A],
      };
    },
  },
  dbrow: { // one-arm dumbbell row: far knee and hand on the bench, back level, the near arm rows
    joint: "Elbow", std: 170, open: true, guide: "ghost", bottoms: [175, 177, 174], floorY: 392,
    pose(d, b) {
      const A = [0, 0], K = [8, -77.6], H = [-10, -155.5], S = pol(H, -8, TO), hd = pol(S, -14, NK);
      const W = lerpP(add(S, [-34, 30]), pol(S, 92, reach(b)), d), El = ik(S, W, UA, FA, 1);
      const Kf = add(H, [43, 67.5]), Af = add(Kf, [-77.5, 6]), Ef = add(S, [3, 44]), Wf = add(S, [6, 86]);
      return {
        back: bench(-62, 114, -76),
        far: [["fthigh", H, Kf, WD.thigh], ["fshin", Kf, Af, WD.shin], ["ffoot", Af, add(Af, [-20, 8]), WD.foot], ["fua", S, Ef, WD.ua], ["ffa", Ef, Wf, WD.fa]],
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W }), head: hd,
        equip: dumbbell(W, 0), tri: [S, El, W], dim: [[S, H], [H, K], [K, A]], dimJ: [H, K, A],
      };
    },
  },
  invrow: { // inverted row under a bar at hip height: body one straight line, pivoting on the heels
    joint: "Elbow", std: 170, open: true, guide: "ghost", bottoms: [175, 177, 174], floorY: 340,
    pose(d, b) {
      const B = [0, -160], A = [-201.8, -8], L = SH + TH + TO, TOP = 30.3, Sof = (th) => pol(A, -th, L);
      let lo = 0, hi = TOP; // the body angle where the arms are straight (elbow at b)
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (dist(Sof(m), B) > reach(b)) lo = m; else hi = m; }
      const th = lerp(TOP, (lo + hi) / 2, d), K = pol(A, -th, SH), H = pol(K, -th, TH), S = pol(H, -th, TO), hd = pol(S, -th - 14, NK);
      const El = ik(S, B, lerp(34, UA, d), FA, -1); // wide grip: the upper arm reads short when the chest is at the bar
      return {
        back: [{ t: "l", p: [120, -196], q: [120, 2], w: 11, c: "#2C2C2C" }, { t: "l", p: B, q: [120, -160], w: 6, c: PLATE }],
        flesh: [["foot", add(A, [-3, 9]), pol(A, -100, 24), WD.foot], ...body({ A, K, H, S, hd, El, W: B }), ["hand", B, B, 13]], head: hd,
        equip: [grip(B)], tri: [S, El, B], dim: [[A, K], [K, H], [H, S]], dimJ: [A, K, H],
      };
    },
  },
  curl: { // standing barbell curl: the elbow stays at the side, the forearm lowers until the arm is straight
    joint: "Elbow", std: 170, open: true, guide: "ghost", bottoms: [175, 176, 174], floorY: 392,
    pose(d, b) {
      const A = [0, 0], { K, H } = leg(A, 3, 172), S = [H[0] + TO * sin(5), H[1] - TO * cos(5)], hd = pol(S, -87, NK);
      const El = pol(S, 97, UA), W = pol(El, 97 - (180 - lerp(48, b, d)), FA);
      return {
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W }), head: hd,
        equip: plate(W, 22), tri: [S, El, W], dim: [[S, H], [H, K], [K, A]], dimJ: [H, K, A],
      };
    },
  },
  hammer: { // hammer curl: the same path with dumbbells, palms facing in (the dumbbell is seen side-on)
    joint: "Elbow", std: 170, open: true, guide: "ghost", bottoms: [176, 174, 175], floorY: 392,
    pose(d, b) {
      const A = [0, 0], { K, H } = leg(A, 3, 172), S = [H[0] + TO * sin(5), H[1] - TO * cos(5)], hd = pol(S, -87, NK);
      const fa = 97 - (180 - lerp(54, b, d)), El = pol(S, 97, UA), W = pol(El, fa, FA);
      return {
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W }), head: hd,
        equip: dumbbell(W, fa + 90), tri: [S, El, W], dim: [[S, H], [H, K], [K, A]], dimJ: [H, K, A],
      };
    },
  },
  preacher: { // preacher curl: seated, the upper arm flat on the angled pad, the forearm lowers until the arm is straight
    joint: "Elbow", std: 170, open: true, guide: "ghost", bottoms: [174, 175, 173], floorY: 392,
    pose(d, b) {
      const H = [0, -82], K = [80, -78], A = [82, 0], S = pol(H, -72, TO), hd = pol(S, -78, NK);
      const El = pol(S, 42, UA), W = pol(El, 42 - (180 - lerp(52, b, d)), FA), P0 = pol(pol(S, 42, 6), 132, 14), P1 = pol(pol(El, 42, 8), 132, 14);
      return {
        back: [{ t: "l", p: [-24, -50], q: [-24, 2], w: 7, c: "#2C2C2C" }, { t: "l", p: [34, -50], q: [34, 2], w: 7, c: "#2C2C2C" }, { t: "l", p: [-30, -57], q: [44, -57], w: 14, c: PLATE },
          { t: "l", p: lerpP(P0, P1, .55), q: [lerpP(P0, P1, .55)[0], 2], w: 9, c: "#2C2C2C" }, { t: "l", p: P0, q: P1, w: 13, c: PLATE }],
        flesh: body({ A, heel: [75, 1], toe: [111, 2], K, H, S, hd, El, W }), head: hd,
        equip: plate(W, 15), tri: [S, El, W], dim: [[S, H], [H, K], [K, A]], dimJ: [H, K, A],
      };
    },
  },
  rdl: { // Romanian deadlift: knees soft, hips straight back, the bar slides down the thighs to just below the knees
    joint: "Hip", std: 110, open: false, guide: "ghost", labelSide: -1, bottoms: [-70, -66, -73], floorY: 392,
    pose(d, yb) {
      const A = [0, 0], BX = 10, s = lerp(1, -5, d), K = [SH * sin(s), -SH * cos(s)];
      const y = lerp(-132, yb, d), sx = lerp(-6, 26, d), W = [BX, y], S = [BX + sx, y - Math.sqrt((UA + FA) ** 2 - sx * sx)];
      const H = ik(K, S, TH, TO, -1), El = lerpP(S, W, UA / (UA + FA)), hd = pol(S, dir(H, S) - 6, NK);
      return {
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W }), head: hd,
        equip: plate(W, 32), tri: [K, H, S], dim: [[K, A], [S, El], [El, W]], dimJ: [A, El, W],
      };
    },
  },
  hipthrust: { // upper back on a bench, bar over the hips: the hips drop toward the floor, then drive up level with the knees
    joint: "Hip", std: 110, open: false, guide: "ghost", bottoms: [40, 42, 39], floorY: 340,
    pose(d, b) {
      const A = [0, 0], S = [-172, -78], H = pol(S, lerp(1, b, d), TO), K = ik(A, H, SH, TH, 1);
      const hd = pol(S, 180 + lerp(12, 34, d), NK), B = add(H, [6, -24]), El = add(lerpP(S, B, UA / (UA + FA)), [0, 8]);
      return {
        back: bench(-262, -150, -58),
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W: B }), head: hd,
        equip: plate(B, 32), tri: [K, H, S], dim: [[K, A], [S, El], [El, B]], dimJ: [A, El, B],
      };
    },
  },
  goodmorning: { // bar on the upper back, knees soft, hips straight back until the torso is close to level
    joint: "Hip", std: 110, open: false, guide: "ghost", labelSide: -1, bottoms: [66, 68, 64], floorY: 392,
    pose(d, lb) {
      const A = [0, 0], s = lerp(2, -6, d), { K, H } = leg(A, s, lerp(174, 156, d));
      const l = lerp(5, lb, d), S = [H[0] + TO * sin(l), H[1] - TO * cos(l)], ta = dir(H, S), hd = pol(S, ta - 8, NK);
      const B = pol(pol(S, ta + 180, 9), ta - 90, 16), El = pol(S, ta - 136, 44);
      return {
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W: B }), head: hd,
        equip: plate(B, 25), tri: [K, H, S], dim: [[K, A], [S, El], [El, B]], dimJ: [A, El, B],
      };
    },
  },
  goblet: { // goblet squat: the weight held at the chest keeps the torso more upright
    joint: "Knee", std: 90, open: false, guide: "parallel", bottoms: [62, 60, 64], floorY: 392,
    pose(d, b) {
      const A = [0, 0], s = lerp(3, 28, d), { K, H } = leg(A, s, lerp(172, b, d));
      const l = lerp(4, 24, d), S = [H[0] + TO * sin(l), H[1] - TO * cos(l)], hd = pol(S, -90 + l * .4, NK), ta = dir(H, S);
      const W = pol(pol(S, ta + 180, 10), ta + 90, 28), El = pol(S, ta + 158, 50);
      return {
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W }), head: hd,
        equip: plate(W, 15), tri: [H, K, A], dim: [[S, H], [S, El], [El, W]], dimJ: [S, El, W],
      };
    },
  },
  fsquat: { // front squat: bar on the front of the shoulders, elbows high, torso upright
    joint: "Knee", std: 90, open: false, guide: "parallel", bottoms: [62, 60, 64], floorY: 392,
    pose(d, b) {
      const A = [0, 0], s = lerp(3, 30, d), { K, H } = leg(A, s, lerp(172, b, d));
      const Hb = leg(A, 30, b).H, lb = Math.asin(clamp(-Hb[0] / TO, 0, .95)) / RAD, l = lerp(4, lb, d);
      const S = [H[0] + TO * sin(l), H[1] - TO * cos(l)], hd = pol(S, -90 + l * .4, NK), ta = dir(H, S);
      const B = pol(pol(S, ta + 180, 6), ta + 90, 15), El = pol(S, ta + 102, 52);
      return {
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W: B }), head: hd,
        equip: plate(B, 27), tri: [H, K, A], dim: [[S, H], [S, El], [El, B]], dimJ: [S, El, B],
      };
    },
  },
  bulgarian: { // rear foot up on a bench, front foot planted: the hips drop straight down
    joint: "Front knee", std: 90, open: false, guide: "parallel", bottoms: [82, 79, 81], floorY: 392,
    pose(d, b) {
      const A = [0, 0], Hb = leg(A, 88 - b, b).H, H = lerpP([-50, -146], Hb, d), K = ik(A, H, SH, TH, 1);
      const Ab = [-178, -77], Tb = [-202, -73], Kb = ik(H, Ab, TH, SH, -1);
      const l = lerp(4, 14, d), S = [H[0] + TO * sin(l), H[1] - TO * cos(l)], hd = pol(S, -90 + l * .6, NK);
      const W = add(S, [lerp(2, 6, d), 114]), El = ik(S, W, UA, FA, 1);
      return {
        back: bench(-250, -162, -66),
        far: [["bthigh", H, Kb, WD.thigh], ["bshin", Kb, Ab, WD.shin], ["bfoot", Ab, Tb, WD.foot]],
        flesh: body({ A, heel: [-7, 1], toe: [29, 2], K, H, S, hd, El, W }), head: hd,
        equip: dumbbell(W, 0), tri: [H, K, A], dim: [[S, H], [H, Kb], [Kb, Ab], [S, El], [El, W]], dimJ: [S, Kb, Ab, El],
      };
    },
  },
};
export const DEMO_KEYS = Object.keys(MOVES);

/* ---------- timeline ---------- */
const ease = (x) => (1 - Math.cos(Math.PI * clamp(x, 0, 1))) / 2;
function phase(t) { // -> { rep (1..3), d, seg }
  t = ((t % DEMO_DURATION) + DEMO_DURATION) % DEMO_DURATION;
  const rep = Math.min(REPS, Math.floor(t / REP) + 1), x = t - (rep - 1) * REP;
  if (x < DOWN) return { rep, d: ease(x / DOWN), seg: "down", x: x / DOWN };
  if (x < DOWN + HOLD) return { rep, d: 1, seg: "hold", x: (x - DOWN) / HOLD };
  if (x < DOWN + HOLD + UP) return { rep, d: 1 - ease((x - DOWN - HOLD) / UP), seg: "up", x: (x - DOWN - HOLD) / UP };
  return { rep, d: 0, seg: "rest", x: (x - DOWN - HOLD - UP) / REST };
}
const cache = {};
function info(key) { // per movement: the angle at the bottom of each rep, when each rep crosses the flexion point, fit
  if (cache[key]) return cache[key];
  const m = MOVES[key], angle = (d, b) => { const p = m.pose(d, b); return ang3(...p.tri); };
  const bottoms = m.bottoms.map((b) => Math.round(angle(1, b)));
  const past = (a) => (m.open ? a >= m.std : a <= m.std);
  const cross = m.bottoms.map((b) => { // time into the down phase when the angle first reaches the flexion point
    let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (past(angle(ease(mid), b))) hi = mid; else lo = mid; }
    return hi * DOWN;
  });
  // fit: every point of the figure over the loop, scaled to sit on the floor line, centred, clear of the HUD
  let x0 = 1e9, x1 = -1e9, y0 = 1e9;
  for (const b of m.bottoms) for (let i = 0; i <= 10; i++) {
    const p = m.pose(i / 10, b), pts = [];
    p.flesh.forEach((f) => { pts.push([f[1], f[3] / 2], [f[2], f[3] / 2]); });
    pts.push([p.head, HR]);
    (p.far || []).forEach((f) => { pts.push([f[1], f[3] / 2], [f[2], f[3] / 2]); });
    (p.equip || []).concat(p.back || []).forEach((e) => { if (e.t === "c") pts.push([e.c, e.r]); else pts.push([e.p, e.w / 2], [e.q, e.w / 2]); });
    pts.forEach(([q, r]) => { x0 = Math.min(x0, q[0] - r); x1 = Math.max(x1, q[0] + r); y0 = Math.min(y0, q[1] - r); });
  }
  const top = 62, k = Math.min(1.12, 312 / (x1 - x0), (m.floorY - top) / (5 - y0)), cx = (x0 + x1) / 2;
  return (cache[key] = { bottoms, cross, past, k, cx });
}
export function demoBottoms(key) { return info(key).bottoms.slice(); }
// The measured joints [p, joint, q] and their angle at time t, in the drawing's coordinates (viewBox 0 0 360 450),
// plus the floor line's height and how far into the rep the sample is (d: 0 at the top .. 1 at the flexion point):
// used to line the sample up over a client's own video (app/align.js).
export function demoTri(key, t) {
  const m = MOVES[key], inf = info(key), ph = phase(t), pose = m.pose(ph.d, m.bottoms[ph.rep - 1]);
  const Z = (p) => [180 + inf.k * (p[0] - inf.cx), m.floorY + inf.k * (p[1] - 5)];
  return { tri: pose.tri.map(Z), angle: ang3(...pose.tri), floorY: m.floorY, d: ph.d };
}

/* ---------- SVG drawing: a pool of elements per svg, one <g> per layer so z-order stays fixed ---------- */
const LAYERS = ["bg", "back", "farO", "far", "bodyO", "body", "equip", "dim", "guide", "hotO", "hot", "joints", "labels", "hud"];
const states = new WeakMap();
let uid = 0;
function setup(svg, key, rig, ghost) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  svg.setAttribute("viewBox", "0 0 360 450");
  const id = "pfd" + (++uid), st = { key, rig, ghost, layers: {}, pool: {}, used: {} };
  const defs = document.createElementNS(NS, "defs");
  defs.innerHTML =
    `<radialGradient id="${id}g" cx="50%" cy="28%" r="70%" fx="50%" fy="28%" gradientTransform="translate(.5 .28) scale(1.2 .8) translate(-.5 -.28)">` +
    `<stop offset="0" stop-color="#262626"/><stop offset=".55" stop-color="#151515"/><stop offset="1" stop-color="#0B0B0B"/></radialGradient>` +
    `<pattern id="${id}p" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M0 .5H28M.5 0V28" stroke="rgba(255,255,255,.03)" stroke-width="1" fill="none"/></pattern>`;
  svg.appendChild(defs);
  LAYERS.forEach((k) => { const g = document.createElementNS(NS, "g"); svg.appendChild(g); st.layers[k] = g; });
  const bg = (fill) => { const r = document.createElementNS(NS, "rect"); r.setAttribute("width", 360); r.setAttribute("height", 450); r.setAttribute("fill", fill); st.layers.bg.appendChild(r); };
  if (!ghost) { bg(`url(#${id}g)`); bg(`url(#${id}p)`); }
  states.set(svg, st); return st;
}
function mkE(st) {
  return function E(k, layer, tag, attrs, text) {
    let n = st.pool[k];
    if (!n) { n = document.createElementNS(NS, tag); st.layers[layer].appendChild(n); st.pool[k] = n; }
    for (const a in attrs) n.setAttribute(a, attrs[a]);
    if (text != null && n.textContent !== text) n.textContent = text;
    n.removeAttribute("display"); st.used[k] = 1; return n;
  };
}
const ln = (p, q) => ({ x1: r1(p[0]), y1: r1(p[1]), x2: r1(q[0]), y2: r1(q[1]) });
const P = (p) => r1(p[0]) + "," + r1(p[1]);
const textW = (s, fs, ls) => s.length * (fs * .602 + ls); // monospace advance

export function drawDemo(svg, key, t, opts = {}) {
  const m = MOVES[key]; if (!m) throw new Error("move-demo: unknown key " + key);
  const rig = !!opts.rig, ghost = !!opts.ghost, C = ghost ? (c) => GHOST[c] || c : (c) => c;
  let st = states.get(svg); if (!st || st.key !== key || st.rig !== rig || st.ghost !== ghost) st = setup(svg, key, rig, ghost);
  st.used = {}; const E = mkE(st), inf = info(key), ph = phase(t), b = m.bottoms[ph.rep - 1], pose = m.pose(ph.d, b);
  const Z = (p) => [180 + inf.k * (p[0] - inf.cx), m.floorY + inf.k * (p[1] - 5)], k = inf.k;

  // floor and equipment behind the body
  E("floor", "back", "line", Object.assign(ln([40, m.floorY], [320, m.floorY]), { stroke: ghost ? "#FFFFFF" : "#3A3A3A", "stroke-width": ghost ? 2 : 1, "stroke-dasharray": "2 6", "stroke-linecap": "round" }));
  const gear = (pre, layer) => (e, i) => {
    if (e.t === "c") { const c = Z(e.c); E(pre + i, layer, "circle", { cx: r1(c[0]), cy: r1(c[1]), r: r1(e.r * k), fill: C(e.fill), stroke: C(e.stroke), "stroke-width": e.sw }); }
    else E(pre + i, layer, "line", Object.assign(ln(Z(e.p), Z(e.q)), { stroke: C(e.c), "stroke-width": r1(e.w * k), "stroke-linecap": "round" }));
  };
  (pose.back || []).forEach(gear("bk", "back"));
  // the athlete: outline pass then fill pass so only the silhouette edge shows
  const limb = (pre, lo, lf, co, cf, f) => {
    const p = Z(f[1]), q = Z(f[2]), w = f[3] * k;
    E(pre + "o" + f[0], lo, "line", Object.assign(ln(p, q), { stroke: C(co), "stroke-width": r1(w + 3), "stroke-linecap": "round" }));
    E(pre + "f" + f[0], lf, "line", Object.assign(ln(p, q), { stroke: C(cf), "stroke-width": r1(w), "stroke-linecap": "round" }));
  };
  (pose.far || []).forEach((f) => limb("r", "farO", "far", FAR_O, FAR, f));
  pose.flesh.forEach((f) => limb("b", "bodyO", "body", FLESH_O, FLESH, f));
  const hd = Z(pose.head);
  E("ho", "bodyO", "circle", { cx: r1(hd[0]), cy: r1(hd[1]), r: r1(HR * k + 1.5), fill: C(FLESH_O) });
  E("hf", "body", "circle", { cx: r1(hd[0]), cy: r1(hd[1]), r: r1(HR * k), fill: C(FLESH) });
  (pose.equip || []).forEach(gear("eq", "equip"));

  if (rig) {
    const [p0, J0, q0] = pose.tri, p = Z(p0), J = Z(J0), q = Z(q0), a = ang3(p0, J0, q0), past = inf.past(a);
    // dimmed context bones and joints
    pose.dim.forEach((bn, i) => E("bd" + i, "dim", "line", Object.assign(ln(Z(bn[0]), Z(bn[1])), { stroke: DIM, "stroke-width": 2, "stroke-linecap": "round" })));
    pose.dimJ.forEach((j, i) => { const c = Z(j); E("jd" + i, "joints", "circle", { cx: r1(c[0]), cy: r1(c[1]), r: 3, fill: DIM }); });
    // full-depth guide
    if (m.guide === "parallel") {
      dash(E, "par", [J[0] - 124, J[1]], [J[0] + 26, J[1]], "#7A7A7A", 1.2, "3 5");
      tiny(E, "par", [Math.max(64, J[0] - 130), J[1]], "PARALLEL", "end"); // left of the line, clear of the thigh
    } else {
      const a1 = dir(J, p), a2 = dir(J, q), sg = ((((a2 - a1) % 360) + 540) % 360 - 180) >= 0 ? 1 : -1;
      const gl = dist(J, q) * .92, gd = a1 + sg * m.std, G = pol(J, gd, gl);
      dash(E, "ghost", J, G, "#A0A0A0", 1.5, "4 5");
      // caption beside the ghost, on the side away from the measured bone
      // (cap: [how far along the ghost, which side (-1 = toward the measured bone), how far off it] where the default meets the angle chip)
      const [ca, cs, co] = m.cap || [.62, 1, 13];
      const C = pol(pol(J, gd, gl * ca), a1 + sg * (m.open ? m.std - 90 : m.std + 90) + (cs < 0 ? 180 : 0), co);
      if (!m.noCap) tiny(E, "ghost", [clamp(C[0], 22, 338), clamp(C[1], 50, m.floorY - 8)], m.std + "°", "middle");
    }
    // angle wedge: soft until the flexion point, strong once it is reached
    wedge(E, "w", J, dir(J, p), dir(J, q), 26, past ? STRONG : SOFT);
    // measured chain
    [[p, J], [J, q]].forEach((bn, i) => {
      E("bo" + i, "hotO", "line", Object.assign(ln(bn[0], bn[1]), { stroke: "rgba(0,0,0,.55)", "stroke-width": 8, "stroke-linecap": "round" }));
      E("bh" + i, "hot", "line", Object.assign(ln(bn[0], bn[1]), { stroke: "#fff", "stroke-width": 3.5, "stroke-linecap": "round" }));
    });
    [p, J, q].forEach((c, i) => {
      E("jo" + i, "joints", "circle", { cx: r1(c[0]), cy: r1(c[1]), r: 7, fill: "#000" });
      E("ji" + i, "joints", "circle", { cx: r1(c[0]), cy: r1(c[1]), r: 4, fill: "#fff" });
    });
    // ring pulse at the moment the rep reaches the flexion point
    if (ph.seg === "down" || ph.seg === "hold") {
      const since = (ph.seg === "down" ? ph.x * DOWN : DOWN + ph.x * HOLD) - inf.cross[ph.rep - 1];
      if (since >= 0 && since < .7) { const x = since / .7; E("ring", "joints", "circle", { cx: r1(J[0]), cy: r1(J[1]), r: r1(9 + 18 * x), fill: "none", stroke: "#fff", "stroke-width": 1.5, opacity: r1((1 - x) * .9) }); }
    }
    label(E, J, p, q, Math.round(a) + "°", m.labelSide || 1);
    // HUD and banner (as in the app)
    hudBox(E, "hl", 12, 12, `REP ${ph.rep}/${REPS} · SIDE VIEW`, "#fff");
    const hr = `${m.joint.toUpperCase()} ${Math.round(a)}°`;
    hudBox(E, "hr", 348 - textW(hr, 11, .88) - 16, 12, hr, "#fff");
    // banner: from the bottom of rep n until the bottom of the next; hidden until rep 1 reaches its flexion point
    const atBottom = ph.seg === "hold" || ph.seg === "up" || ph.seg === "rest";
    if (atBottom || ph.rep > 1) {
      const n = atBottom ? ph.rep : ph.rep - 1;
      const since = atBottom ? (ph.seg === "hold" ? ph.x * HOLD : ph.seg === "up" ? HOLD + ph.x * UP : HOLD + UP + ph.x * REST) : DOWN * ph.x + 99;
      banner(E, `✓ REP ${n} · ${inf.bottoms[n - 1]}° · ${m.open ? "FULL EXTENSION" : "FULL DEPTH"}`, since);
    }
  }
  for (const kk in st.pool) if (!st.used[kk]) st.pool[kk].setAttribute("display", "none");
}

function dash(E, k, p, q, c, w, da) { E("d" + k, "guide", "line", Object.assign(ln(p, q), { stroke: c, "stroke-width": w, "stroke-dasharray": da, "stroke-linecap": "round" })); }
function tiny(E, k, p, txt, anchor) {
  E("t" + k, "labels", "text", { x: r1(p[0]), y: r1(p[1]), "text-anchor": anchor, "dominant-baseline": "central", fill: "#A8A8A8", style: `font: 500 10px ${MONO}; letter-spacing: .06em` }, txt);
}
function wedge(E, k, c, a1, a2, r, st) {
  const d = (((a2 - a1) % 360) + 540) % 360 - 180, p1 = pol(c, a1, r), p2 = pol(c, a1 + d, r);
  E("w" + k, "guide", "path", { d: "M" + P(c) + "L" + P(p1) + "A" + r + " " + r + " 0 0 " + (d > 0 ? 1 : 0) + " " + P(p2) + "Z", fill: st.fill, stroke: st.stroke, "stroke-width": st.sw, "stroke-dasharray": st.dash });
}
// angle label in a black box, on the open side of the joint (away from the two bones)
function label(E, J, p, q, txt, side) {
  const u1 = [p[0] - J[0], p[1] - J[1]], u2 = [q[0] - J[0], q[1] - J[1]], n1 = Math.hypot(...u1), n2 = Math.hypot(...u2);
  let v = [-(u1[0] / n1 + u2[0] / n2), -(u1[1] / n1 + u2[1] / n2)], nv = Math.hypot(...v);
  if (nv < .35) { v = [u1[1] / n1, -u1[0] / n1]; if (v[0] * side < 0) v = [-v[0], -v[1]]; nv = 1; } // nearly straight: to one side
  v = [v[0] / nv, v[1] / nv];
  const w = txt.length * 7.22 + 12, h = 24, dd = 20 + Math.abs(v[0]) * w / 2 + Math.abs(v[1]) * h / 2;
  const cx = clamp(J[0] + v[0] * dd, 8 + w / 2, 352 - w / 2), cy = clamp(J[1] + v[1] * dd, 50 + h / 2, 402 - h / 2);
  E("lr", "labels", "rect", { x: r1(cx - w / 2), y: r1(cy - h / 2), width: r1(w), height: h, rx: 3, fill: "rgba(0,0,0,.78)" });
  E("lt", "labels", "text", { x: r1(cx - w / 2 + 6), y: r1(cy + .5), "dominant-baseline": "central", fill: "#fff", style: `font: 500 12px ${MONO}` }, txt);
}
function hudBox(E, k, x, y, txt, color) {
  const w = textW(txt, 11, .88) + 16;
  E(k + "r", "hud", "rect", { x: r1(x), y, width: r1(w), height: 22, rx: 3, fill: "rgba(0,0,0,.6)" });
  E(k + "t", "hud", "text", { x: r1(x + 8), y: y + 11.5, "dominant-baseline": "central", fill: color, style: `font: 500 11px ${MONO}; letter-spacing: .08em; font-variant-numeric: tabular-nums` }, txt);
}
function banner(E, txt, since) {
  const w = textW(txt, 12, .84) + 24, h = 28, s = since < .35 ? 1.07 - .07 * ease(since / .35) : 1, cx = 180, cy = 450 - 14 - h / 2;
  const g = E("bn", "hud", "g", { transform: `translate(${cx} ${cy}) scale(${r1(s * 100) / 100})` });
  if (!g._kids) {
    g._kids = [document.createElementNS(NS, "rect"), document.createElementNS(NS, "rect"), document.createElementNS(NS, "text")];
    g._kids.forEach((n) => g.appendChild(n));
  }
  const [bgR, ring, tx] = g._kids;
  const at = (n, o) => { for (const a in o) n.setAttribute(a, o[a]); };
  at(bgR, { x: r1(-w / 2), y: -h / 2, width: r1(w), height: h, rx: 3, fill: "rgba(0,0,0,.72)" });
  at(ring, { x: r1(-w / 2 + .75), y: -h / 2 + .75, width: r1(w - 1.5), height: h - 1.5, rx: 2.5, fill: "none", stroke: "#fff", "stroke-width": 1.5 });
  at(tx, { x: 0, y: .5, "text-anchor": "middle", "dominant-baseline": "central", fill: "#fff", style: `font: 500 12px ${MONO}; letter-spacing: .07em; font-variant-numeric: tabular-nums` });
  if (tx.textContent !== txt) tx.textContent = txt;
}

/* ---------- live player ---------- */
export function mountDemo(container, key, { rig = false, autoplay = true } = {}) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("role", "img"); svg.setAttribute("focusable", "false");
  svg.style.cssText = "display:block;width:100%;height:auto;aspect-ratio:4/5";
  container.appendChild(svg);
  let reduce = false; try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  let t = reduce ? DEMO_STILL_T : 0, raf = 0, last = null, playing = autoplay && !reduce, inView = true, alive = true;
  const g = MOVES[key], b = info(key).bottoms, name = NAMES[key];
  const aria = () => svg.setAttribute("aria-label", `${name} sample video, side view, ${rig ? "with FormTrackCheck.Ai tracking" : "without FormTrackCheck.Ai"}: 3 reps reaching the flexion point (${g.joint.toLowerCase()} ${g.open ? "at " + g.std + "° or more" : "at " + g.std + "° or less"}; reps at ${b.join("°, ")}°).`);
  const draw = () => drawDemo(svg, key, t, { rig });
  const tick = (ts) => { raf = 0; if (last != null) t = (t + Math.min(.1, (ts - last) / 1000)) % DEMO_DURATION; last = ts; draw(); loop(); };
  const loop = () => { if (alive && playing && inView && !document.hidden && !raf) raf = requestAnimationFrame(tick); };
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; last = null; };
  const onVis = () => { if (document.hidden) stop(); else loop(); };
  document.addEventListener("visibilitychange", onVis);
  let io = null;
  if ("IntersectionObserver" in window) { io = new IntersectionObserver((es) => es.forEach((e) => { inView = e.isIntersecting; if (inView) loop(); else stop(); })); io.observe(svg); }
  aria(); draw(); loop();
  return {
    setRig(v) { rig = !!v; aria(); draw(); },
    play() { playing = true; loop(); },
    pause() { playing = false; stop(); },
    destroy() { alive = false; stop(); document.removeEventListener("visibilitychange", onVis); if (io) io.disconnect(); svg.remove(); },
  };
}
