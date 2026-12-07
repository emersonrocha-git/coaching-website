// FormTrackCheck.ai movement guide: for each of the 7 movements, the muscles it works, the optimal flexion point (the full-depth standard
// the rig grades every rep against, the same numbers as MOVES in app/tracker.js), a side checklist, how to get
// into position, and how to film it. Sample videos (illustrated, side view) live in /img/demo/<key>.mp4 (no rig)
// and /img/demo/<key>-rig.mp4 (with the rig). Plain data: safe to import anywhere (no MediaPipe).
// Below the 7: more exercises with a sample of their own (MORE), each read like its movement, and the groups every
// sample picker shows them in (SAMPLE_GROUPS): the 7 major movements first, then Push, Pull, Curl, Hinge and Squat.
export const GUIDE_ORDER = ["squat", "hinge", "lunge", "hpush", "vpush", "hpull", "vpull"];

export const GUIDE = {
  squat: {
    name: "Squat", muscles: "quads and glutes", joint: "Knee", angle: 90, dir: "or less",
    flexion: "Full depth is the knee at 90° or less. Your hip crease drops level with the top of your knee. Your thighs are parallel to the floor.",
    examples: ["Back squat", "Front squat", "Goblet squat", "Box squat", "Hack squat", "Leg press"],
    checklist: [
      "Flexion point: knee at 90° or less on every rep",
      "Heels stay flat",
      "Knees move out over the toes",
      "Chest up, back flat, core braced",
      "Stand all the way up between reps",
    ],
    setup: [
      "With a bar: rest it on your upper back, hands just outside your shoulders. Then step back.",
      "Stand with your feet about shoulder-width apart, toes turned out slightly (15–30°).",
      "Breathe deep into your belly. Brace, ribs down.",
      "Bend at the hips and knees at the same time. Sit down between your heels.",
      "Let your knees move forward and out over your toes. Keep your heels down and your chest up.",
      "Lower under control until your thighs are parallel to the floor, or slightly below. Keep your back flat.",
      "Push up through the middle of your foot and stand tall. Breathe and brace again for the next rep.",
    ],
    film: "Side view only: camera at hip height, 2–3 m away, with your whole body and your feet in frame.",
  },
  hinge: {
    name: "Hinge", muscles: "hamstrings, glutes and lower back", joint: "Hip", angle: 100, dir: "or less",
    flexion: "Full depth is the hip at 100° or less. Your hips push back until your hamstrings are fully stretched. Your back stays flat.",
    examples: ["Deadlift", "Sumo deadlift", "Romanian deadlift", "Stiff-leg deadlift", "Good morning", "Hip thrust", "Glute bridge", "Kettlebell swing"],
    variant: "Some lifts stop higher: Romanian and stiff-leg deadlifts, good mornings, hip thrusts, glute bridges. For these, you can set full depth to 110° in Configure.",
    checklist: [
      "Flexion point: hip at 100° or less",
      "Back stays flat from hips to head",
      "Bar or weight stays close to the legs",
      "Knees bent, hips push back",
      "Hips and shoulders rise together",
    ],
    setup: [
      "Stand with your feet hip-width apart, the bar over the middle of your feet.",
      "Hold the bar just outside your legs. If it starts on the floor, flatten your back and stand up with it first.",
      "Bend your knees slightly and keep them there. This is a hip movement, not a squat.",
      "Take a big breath and brace. Push your hips straight back. Your torso tips forward as they go.",
      "Keep the bar close and slide it down your legs. Keep your back flat and your neck in line with it.",
      "Lower under control to the flexion point. Deadlift: the bar reaches the floor. RDL: your hamstrings are fully stretched. Stop before your back rounds.",
      "Push your hips forward to stand tall. Squeeze your glutes at the top. Do not lean back.",
    ],
    film: "Side view only: camera at hip height, with the bar, your back and your feet all in frame.",
  },
  lunge: {
    name: "Lunge", muscles: "quads and glutes", joint: "Front knee", angle: 90, dir: "or less",
    flexion: "Full depth is the front knee at 90° or less. Your front thigh is parallel to the floor. Your back knee is just above the floor.",
    examples: ["Forward lunge", "Reverse lunge", "Walking lunge", "Bulgarian split squat", "Split squat", "Step-up"],
    checklist: [
      "Flexion point: front knee at 90° or less",
      "Front heel stays down",
      "Torso tall over the hips",
      "Back knee drops straight down, just above the floor",
      "Front knee in line with the toes",
    ],
    setup: [
      "Take a long step. At the bottom, your front shin should be close to vertical.",
      "Stand tall with your weight through your whole front foot and the ball of your back foot.",
      "Bend both knees and lower straight down.",
      "Keep your torso tall and your front knee in line with your toes.",
      "Lower under control until your front thigh is parallel to the floor. Your back knee is just above it.",
      "Push through your front foot to come back up. Do all reps on one leg, then switch. On walking lunges, alternate legs.",
    ],
    film: "Side view only: camera at hip height, with your working (front) leg nearer the camera and both feet in frame.",
  },
  hpush: {
    name: "Horizontal push", muscles: "chest, shoulders and triceps", joint: "Elbow", angle: 90, dir: "or less",
    flexion: "Full depth is the elbow at 90° or less at the bottom. Push-up: your chest comes within a fist of the floor. Bench press: the bar touches your lower chest. Dip: your shoulders drop to elbow level.",
    examples: ["Push-up", "Bench press", "Dumbbell press", "Incline press", "Dip", "Machine chest press"],
    checklist: [
      "Flexion point: elbow at 90° or less",
      "Body in one straight line (push-ups)",
      "Elbows about 45° from the body, not out wide",
      "Wrists stacked over the elbows",
      "Arms straight at the top of every rep",
    ],
    setup: [
      "Bench: lie with your eyes under the bar and your feet flat. Push-up: start at the top with your arms straight.",
      "Set your hands slightly wider than your shoulders, wrists stacked over the elbows.",
      "Push-up: squeeze your glutes and brace. Your body is one straight line from head to heels. Bench: pull your shoulder blades back and down.",
      "Lower under control with your elbows about 45° from your body.",
      "Go down until your elbows reach 90° or less. Push-up: chest a fist from the floor. Bench: bar on your lower chest.",
      "Press back up until your arms are straight, keeping the same body position.",
    ],
    film: "Side view only: camera at the height of the bench or the floor, with your whole body and both hands in frame.",
  },
  vpush: {
    name: "Vertical push", muscles: "shoulders and triceps", joint: "Elbow", angle: 90, dir: "or less",
    flexion: "Full depth is the elbow at 90° or less at the bottom. Your hands or the bar come back down to shoulder level (about chin height).",
    examples: ["Overhead press", "Dumbbell shoulder press", "Seated overhead press", "Arnold press", "Pike push-up", "Handstand push-up"],
    checklist: [
      "Flexion point: elbow at 90° or less",
      "Forearms vertical, wrists over the elbows",
      "Ribs down, glutes squeezed, no arching",
      "Bar or dumbbells move straight up",
      "Arms straight overhead at the top",
    ],
    setup: [
      "Hold the bar just outside your shoulders. Standing: feet hip-width apart. Squeeze your glutes, ribs down.",
      "Start with the weight at shoulder level. Forearms vertical, wrists stacked over the elbows.",
      "Press straight up. Move your head back a little to let the bar pass, then forward again.",
      "Finish with your arms straight and the weight over the middle of your feet.",
      "Lower under control until your hands are back at shoulder level, elbows at 90° or less, before the next rep.",
    ],
    film: "Side view only: camera at chest height, with your whole body and the weight at the top in frame.",
  },
  hpull: {
    name: "Horizontal pull", muscles: "upper back, lats and biceps", joint: "Elbow", angle: 170, dir: "or more", open: true,
    flexion: "Full extension is the elbow at 170° or more at the start of every rep. Lower under control until your arms are fully straight and your shoulder blades reach forward. Then row again.",
    examples: ["Barbell row", "Dumbbell row", "Seated cable row", "Chest-supported row", "Inverted row", "Pendlay row"],
    checklist: [
      "Flexion point: arms straight, elbow at 170° or more",
      "Back flat, torso angle steady",
      "Pull the elbows back along the body",
      "Squeeze the shoulder blades at the top",
      "No jerking or swinging",
    ],
    setup: [
      "Bent-over: hinge forward with a flat back and slightly bent knees. Seated: sit tall, knees slightly bent.",
      "Hold the weight with your arms straight. Let your shoulder blades reach forward. This is the stretched position.",
      "Pull your elbows back along your sides until your hands reach your lower ribs.",
      "Squeeze your shoulder blades together for a moment at the top.",
      "Lower under control until your arms are fully straight again (elbow at 170° or more) before the next rep.",
    ],
    film: "Side view only: camera at chest height, with your whole body, the weight and your hands in frame.",
  },
  vpull: {
    name: "Vertical pull", muscles: "lats and biceps", joint: "Elbow", angle: 170, dir: "or more", open: true,
    flexion: "Full extension is the elbow at 170° or more at the bottom. Start every rep from a full hang, or arms fully up on a pulldown.",
    examples: ["Pull-up", "Chin-up", "Lat pulldown", "Assisted pull-up", "Neutral-grip pull-up"],
    checklist: [
      "Flexion point: arms straight, elbow at 170° or more",
      "Shoulders set down before pulling",
      "Chest up, legs still (no swinging)",
      "Chin over the bar, or bar to upper chest",
      "Lower all the way between reps",
    ],
    setup: [
      "Hold the bar a little wider than your shoulders. For chin-ups, palms face you. On a pulldown, sit with your thighs under the pad.",
      "Hang with your arms straight. Pull your shoulders down, away from your ears, without bending the elbows.",
      "Pull your elbows down toward your ribs, chest up, until your chin is over the bar. On a pulldown, pull the bar to your upper chest.",
      "Keep your legs still and your body steady. No swinging.",
      "Lower under control all the way to a full hang, elbows at 170° or more, before the next rep.",
    ],
    film: "Side view only: far enough back to keep your hands on the bar and your feet in frame.",
  },
};

// More exercises with a side-view sample. Each one is read like its movement (move): the same joint and the same
// standard, unless angle says otherwise (hinges that stop higher are checked at 110°, as in app/tracker.js).
export const MORE = {
  bench: {
    name: "Bench press", move: "hpush",
    flexion: "Full depth is the elbow at 90° or less at the bottom. The bar touches your lower chest.",
    checklist: [
      "Flexion point: elbow at 90° or less",
      "Shoulder blades pulled back and down",
      "Feet flat, hips on the bench",
      "Elbows about 45° from the body, wrists over the elbows",
      "Arms straight at the top of every rep",
    ],
    setup: [
      "Lie with your eyes under the bar and your feet flat on the floor.",
      "Pull your shoulder blades back and down. Keep them there.",
      "Hold the bar slightly wider than your shoulders. Lift it out over your shoulders.",
      "Lower under control to your lower chest, elbows about 45° from your body.",
      "Press back up until your arms are straight.",
    ],
    film: "Side view only: camera at bench height, with your whole body, the bar and both hands in frame.",
  },
  incline: {
    name: "Incline dumbbell press", move: "hpush",
    flexion: "Full depth is the elbow at 90° or less at the bottom. The dumbbells come down level with your chest.",
    checklist: [
      "Flexion point: elbow at 90° or less",
      "Bench set at 30–45°",
      "Shoulder blades back, hips on the seat",
      "Wrists stacked over the elbows",
      "Arms straight at the top of every rep",
    ],
    setup: [
      "Set the bench to 30–45°. Sit back with your feet flat.",
      "Start with the dumbbells over your shoulders, arms straight.",
      "Pull your shoulder blades back and down.",
      "Lower under control until the dumbbells are level with your chest, elbows at 90° or less.",
      "Press straight up until your arms are straight.",
    ],
    film: "Side view only: camera at chest height, with your whole body and the dumbbells at the top in frame.",
  },
  dbpress: {
    name: "Dumbbell shoulder press", move: "vpush",
    flexion: "Full depth is the elbow at 90° or less at the bottom. The dumbbells come back down to shoulder level.",
    checklist: [
      "Flexion point: elbow at 90° or less",
      "Forearms vertical, wrists over the elbows",
      "Ribs down, back against the pad",
      "Dumbbells move straight up",
      "Arms straight overhead at the top",
    ],
    setup: [
      "Sit tall with your back against the pad and your feet flat.",
      "Start with the dumbbells at shoulder level, forearms vertical.",
      "Press straight up until your arms are straight.",
      "Lower under control until the dumbbells are back at shoulder level, elbows at 90° or less.",
    ],
    film: "Side view only: camera at chest height, with your whole body and the dumbbells at the top in frame.",
  },
  dip: {
    name: "Dip", move: "hpush",
    flexion: "Full depth is the elbow at 90° or less at the bottom. Your shoulders drop to elbow level.",
    checklist: [
      "Flexion point: elbow at 90° or less",
      "Shoulders down, away from the ears",
      "Slight forward lean, elbows pointing back",
      "No swinging",
      "Arms straight at the top of every rep",
    ],
    setup: [
      "Hold the bars and step or jump up. Start with your arms straight.",
      "Pull your shoulders down. Lean forward slightly and bend your knees.",
      "Lower under control with your elbows pointing back.",
      "Go down until your shoulders are level with your elbows.",
      "Press back up until your arms are straight.",
    ],
    film: "Side view only: far enough back to keep your head, your hands on the bars and your feet in frame.",
  },
  pulldown: {
    name: "Lat pulldown", move: "vpull",
    flexion: "Full extension is the elbow at 170° or more at the top. Let the bar rise until your arms are fully straight, then pull again.",
    checklist: [
      "Flexion point: arms straight, elbow at 170° or more",
      "Shoulders set down before pulling",
      "Chest up, slight lean back, no swinging",
      "Bar to the upper chest",
      "Arms all the way up between reps",
    ],
    setup: [
      "Sit with your thighs under the pad and your feet flat.",
      "Hold the bar a little wider than your shoulders, arms straight.",
      "Pull your shoulders down, away from your ears.",
      "Pull your elbows down toward your ribs until the bar reaches your upper chest.",
      "Let the bar rise under control until your arms are fully straight, elbows at 170° or more.",
    ],
    film: "Side view only: far enough back to keep the bar at the top and your feet in frame.",
  },
  cablerow: {
    name: "Seated cable row", move: "hpull",
    flexion: "Full extension is the elbow at 170° or more at the start of every rep. Let your arms go fully straight and your shoulder blades reach forward. Then row again.",
    checklist: [
      "Flexion point: arms straight, elbow at 170° or more",
      "Sit tall, back flat",
      "Pull the elbows back along the body",
      "Squeeze the shoulder blades at the end",
      "No leaning back to move the weight",
    ],
    setup: [
      "Sit tall with your feet on the plate and your knees slightly bent.",
      "Hold the handle with your arms straight. Let your shoulder blades reach forward.",
      "Pull the handle to your lower ribs, elbows close to your sides.",
      "Squeeze your shoulder blades together for a moment.",
      "Return under control until your arms are fully straight, elbows at 170° or more.",
    ],
    film: "Side view only: camera at chest height, with your whole body, the handle and your feet in frame.",
  },
  dbrow: {
    name: "One-arm dumbbell row", move: "hpull",
    flexion: "Full extension is the elbow at 170° or more at the bottom. Lower the dumbbell until your arm is fully straight and your shoulder blade reaches down. Then row again.",
    checklist: [
      "Flexion point: arm straight, elbow at 170° or more",
      "Back flat, level with the floor",
      "Pull the elbow back along the body",
      "No twisting to lift the weight",
      "Lower all the way between reps",
    ],
    setup: [
      "Put one knee and the same-side hand on a bench. Keep your back flat.",
      "Hold the dumbbell in your other hand, arm straight down.",
      "Pull your elbow back along your side until the dumbbell reaches your hip.",
      "Keep your hips and shoulders square. No twisting.",
      "Lower under control until your arm is fully straight, elbow at 170° or more.",
    ],
    film: "Side view only: your working arm nearer the camera, with your whole body and the dumbbell in frame.",
  },
  invrow: {
    name: "Inverted row", move: "hpull",
    flexion: "Full extension is the elbow at 170° or more at the bottom. Lower until your arms are fully straight. Then row again.",
    checklist: [
      "Flexion point: arms straight, elbow at 170° or more",
      "Body in one straight line, heels to head",
      "Glutes squeezed, hips don't sag",
      "Chest to the bar",
      "Lower all the way between reps",
    ],
    setup: [
      "Set a bar at about hip height. Lie under it and hold it a little wider than your shoulders.",
      "Straighten your body, heels on the floor. Squeeze your glutes.",
      "Pull your chest to the bar, elbows back along your sides.",
      "Lower under control until your arms are fully straight, elbows at 170° or more.",
    ],
    film: "Side view only: camera at the height of the bar, with your whole body and both hands in frame.",
  },
  curl: {
    name: "Barbell curl", move: "hpull",
    flexion: "Full extension is the elbow at 170° or more at the bottom. Lower the bar until your arms are fully straight. Then curl again.",
    checklist: [
      "Flexion point: arms straight, elbow at 170° or more",
      "Elbows stay at your sides",
      "No swinging or leaning back",
      "Wrists stay straight",
      "Lower under control",
    ],
    setup: [
      "Stand tall with the bar in front of your thighs, palms facing forward.",
      "Keep your elbows at your sides and your chest up.",
      "Curl the bar up toward your shoulders. Only your forearms move.",
      "Lower under control until your arms are fully straight, elbows at 170° or more.",
    ],
    film: "Side view only: camera at elbow height, with your whole body and the bar in frame.",
  },
  hammer: {
    name: "Hammer curl", move: "hpull",
    flexion: "Full extension is the elbow at 170° or more at the bottom. Lower the dumbbells until your arms are fully straight. Then curl again.",
    checklist: [
      "Flexion point: arms straight, elbow at 170° or more",
      "Palms face each other the whole way",
      "Elbows stay at your sides",
      "No swinging or leaning back",
      "Lower under control",
    ],
    setup: [
      "Stand tall with a dumbbell in each hand, palms facing your thighs.",
      "Keep your elbows at your sides and your chest up.",
      "Curl the dumbbells up toward your shoulders, thumbs on top.",
      "Lower under control until your arms are fully straight, elbows at 170° or more.",
    ],
    film: "Side view only: camera at elbow height, with your whole body and the dumbbells in frame.",
  },
  preacher: {
    name: "Preacher curl", move: "hpull",
    flexion: "Full extension is the elbow at 170° or more at the bottom. Lower the bar until your arms are fully straight on the pad. Then curl again.",
    checklist: [
      "Flexion point: arms straight, elbow at 170° or more",
      "Upper arms stay flat on the pad",
      "Hips stay on the seat",
      "Wrists stay straight",
      "Lower under control",
    ],
    setup: [
      "Set the seat so your armpits rest at the top of the pad.",
      "Lay your upper arms flat on the pad and hold the bar, palms up.",
      "Curl the bar up toward your shoulders. Your upper arms stay on the pad.",
      "Lower under control until your arms are fully straight, elbows at 170° or more.",
    ],
    film: "Side view only: camera at pad height, with your whole body, the pad and the bar in frame.",
  },
  rdl: {
    name: "Romanian deadlift", move: "hinge", angle: 110,
    flexion: "Full depth is the hip at 110° or less. Your hips push back until your hamstrings are fully stretched, with the bar just below your knees. Your back stays flat.",
    checklist: [
      "Flexion point: hip at 110° or less",
      "Back stays flat from hips to head",
      "Bar stays close to the legs",
      "Knees slightly bent, hips push back",
      "Stand tall at the top, no leaning back",
    ],
    setup: [
      "Stand tall holding the bar at your hips, feet hip-width apart.",
      "Bend your knees slightly and keep them there.",
      "Take a big breath and brace. Push your hips straight back.",
      "Slide the bar down your thighs. Keep your back flat.",
      "Lower until your hamstrings are fully stretched, bar just below your knees. Stop before your back rounds.",
      "Push your hips forward to stand tall.",
    ],
    film: "Side view only: camera at hip height, with the bar, your back and your feet all in frame.",
  },
  hipthrust: {
    name: "Hip thrust", move: "hinge", angle: 110, muscles: "glutes and hamstrings",
    flexion: "Full depth is the hip at 110° or less at the bottom. Lower your hips toward the floor under control. Then drive up until your hips are level with your knees and shoulders.",
    checklist: [
      "Flexion point: hip at 110° or less at the bottom",
      "Shoulder blades on the bench",
      "Feet flat, shins vertical at the top",
      "Chin tucked, ribs down",
      "Hips level with the knees at the top",
    ],
    setup: [
      "Sit on the floor with your upper back against a bench and the bar over your hips.",
      "Plant your feet about hip-width apart, knees bent.",
      "Tuck your chin and brace.",
      "Drive through your heels. Lift your hips until your body is level from shoulders to knees, shins vertical.",
      "Squeeze your glutes for a moment at the top.",
      "Lower your hips under control, then go again.",
    ],
    film: "Side view only: camera at bench height, with your whole body, the bar and your feet in frame.",
  },
  goodmorning: {
    name: "Good morning", move: "hinge", angle: 110,
    flexion: "Full depth is the hip at 110° or less. Your hips push back until your hamstrings are fully stretched. Your back stays flat.",
    checklist: [
      "Flexion point: hip at 110° or less",
      "Back stays flat from hips to head",
      "Bar stays on the upper back",
      "Knees slightly bent, hips push back",
      "Stand tall at the top",
    ],
    setup: [
      "Rest the bar on your upper back, as for a squat. Stand with your feet hip-width apart.",
      "Bend your knees slightly and keep them there.",
      "Brace. Push your hips straight back and let your torso tip forward.",
      "Lower until your hamstrings are fully stretched. Keep your back flat.",
      "Push your hips forward to stand tall.",
    ],
    film: "Side view only: camera at hip height, with your whole body and your feet in frame.",
  },
  goblet: {
    name: "Goblet squat", move: "squat",
    flexion: "Full depth is the knee at 90° or less. Your hip crease drops level with the top of your knee. Your elbows come down between your knees.",
    checklist: [
      "Flexion point: knee at 90° or less on every rep",
      "Weight held close to the chest",
      "Heels stay flat",
      "Chest up, back flat",
      "Stand all the way up between reps",
    ],
    setup: [
      "Hold a dumbbell or kettlebell against your chest, elbows pointing down.",
      "Stand with your feet about shoulder-width apart, toes turned out slightly.",
      "Brace. Sit down between your heels.",
      "Keep your chest up and the weight close.",
      "Lower until your thighs are parallel to the floor, or slightly below.",
      "Push through the middle of your foot and stand tall.",
    ],
    film: "Side view only: camera at hip height, 2–3 m away, with your whole body and your feet in frame.",
  },
  fsquat: {
    name: "Front squat", move: "squat",
    flexion: "Full depth is the knee at 90° or less. Your hip crease drops level with the top of your knee. Your elbows stay high.",
    checklist: [
      "Flexion point: knee at 90° or less on every rep",
      "Elbows high, bar on the shoulders",
      "Heels stay flat",
      "Torso upright, core braced",
      "Stand all the way up between reps",
    ],
    setup: [
      "Rest the bar on the front of your shoulders, close to your neck. Lift your elbows high.",
      "Step back. Feet about shoulder-width apart, toes turned out slightly.",
      "Brace. Bend at the hips and knees at the same time.",
      "Keep your elbows up and your torso upright.",
      "Lower until your thighs are parallel to the floor, or slightly below.",
      "Push through the middle of your foot and stand tall.",
    ],
    film: "Side view only: camera at hip height, 2–3 m away, with your whole body and your feet in frame.",
  },
  bulgarian: {
    name: "Bulgarian split squat", move: "lunge",
    flexion: "Full depth is the front knee at 90° or less. Your front thigh is parallel to the floor. Your back knee drops toward the floor.",
    checklist: [
      "Flexion point: front knee at 90° or less",
      "Front heel stays down",
      "Torso tall, slight forward lean",
      "Back knee drops straight down",
      "Front knee in line with the toes",
    ],
    setup: [
      "Stand about two steps in front of a bench. Rest the top of your back foot on it.",
      "Keep your weight through your whole front foot.",
      "Bend your front knee and lower straight down.",
      "Keep your front knee in line with your toes.",
      "Lower until your front thigh is parallel to the floor.",
      "Push through your front foot to come back up. Do all reps on one leg, then switch.",
    ],
    film: "Side view only: camera at hip height, with your working (front) leg nearer the camera and both feet in frame.",
  },
};

// How every sample picker groups them: the 7 major movements on their own, then the rest by Push, Pull, Curl, Hinge, Squat.
export const SAMPLE_GROUPS = [
  { id: "major", name: "The 7 major movements", note: "recommended to master these first", keys: GUIDE_ORDER },
  { id: "push", name: "Push", keys: ["bench", "incline", "dbpress", "dip"] },
  { id: "pull", name: "Pull", keys: ["pulldown", "cablerow", "dbrow", "invrow"] },
  { id: "curl", name: "Curl", keys: ["curl", "hammer", "preacher"] },
  { id: "hinge", name: "Hinge", keys: ["rdl", "hipthrust", "goodmorning"] },
  { id: "squat", name: "Squat", keys: ["goblet", "fsquat", "bulgarian"] },
];
export const SAMPLE_KEYS = SAMPLE_GROUPS.flatMap((g) => g.keys);
const GROUP_OF = {}; SAMPLE_GROUPS.forEach((g) => g.keys.forEach((k) => { GROUP_OF[k] = g; }));
const built = {};
// Everything a sample needs, by key (one of the 7, or one of MORE): its movement's joint, direction and muscles,
// with its own name, standard, checklist, setup and filming tip. major: one of the 7. group: where pickers list it.
export function sampleOf(key) {
  if (built[key]) return built[key];
  if (GUIDE[key]) return (built[key] = Object.assign({}, GUIDE[key], { key, move: key, major: true, group: "major" }));
  const x = MORE[key], base = x && GUIDE[x.move];
  if (!base || !GROUP_OF[key]) return null;
  return (built[key] = Object.assign({ joint: base.joint, angle: base.angle, dir: base.dir, open: !!base.open, muscles: base.muscles }, x,
    { key, major: false, group: GROUP_OF[key].id, groupName: GROUP_OF[key].name, of: base.name }));
}

// Why these 7: shown only in the portal FormTrackCheck.ai tab (and the IG carousel).
export const WHY = {
  title: "Why the 7 major movements, from the side",
  lede: "Master the form on the 7 major movements and you unlock the fundamentals of every other exercise. They're your gateway to all of it.",
  points: [
    ["The 7 major movements", "They're the fundamentals. They're compound movements: each one works several muscles at once. The position you learn in each one prepares you for other exercises for the same muscles. Train them well, and in the long run you build a well-rounded physique."],
    ["The side view", "From the side, FormTrackCheck.ai can track the joints that show if you get the full stimulus. Lower body: hips, knees and ankles. Upper body: shoulders, elbows and wrists. Every movement: your torso."],
    ["Full depth and full extension", "Lower to full depth and finish at full extension on every rep. This gives the muscle its full stimulus through your full range of motion (ROM). If you cut a rep short, you lose part of that stimulus."],
  ],
};
