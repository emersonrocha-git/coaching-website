// PerfectForm.Ai movement guide: for each of the 7 movements, the muscles it works, the optimal flexion point (the full-depth standard
// the rig grades every rep against, the same numbers as MOVES in app/tracker.js), a side checklist, how to get
// into position, and how to film it. Sample videos (illustrated, side view) live in /img/demo/<key>.mp4 (no rig)
// and /img/demo/<key>-rig.mp4 (with the rig). Plain data: safe to import anywhere (no MediaPipe).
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

// Why these 7: shown with the guide, on the PerfectForm.Ai page, the homepage and the IG carousel.
export const WHY = {
  title: "Why the 7 major movements, from the side",
  lede: "Master the form on the 7 major movements and you unlock the fundamentals of every other exercise. They're your gateway to all of it.",
  points: [
    ["The 7 major movements", "They're the fundamentals. They're compound movements: each one works several muscles at once. The position you learn in each one prepares you for other exercises for the same muscles. Train them well, and in the long run you build a well-rounded physique."],
    ["The side view", "From the side, PerfectForm.Ai can track the joints that show if you get the full stimulus. Lower body: hips, knees and ankles. Upper body: shoulders, elbows and wrists. Every movement: your torso."],
    ["Full depth and full extension", "Lower to full depth and finish at full extension on every rep. This gives the muscle its full stimulus through your full range of motion (ROM). If you cut a rep short, you lose part of that stimulus."],
  ],
};
