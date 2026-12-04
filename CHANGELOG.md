# Changelog

What changed on emersonrochaperformance.com, newest first. Add an entry with every release and update the version in `index.html` (`<meta name="msp-version">`).

## 1.21.0 — 2026-12-04

- **The rig fits any video size.** Landscape laptop and webcam recordings, portrait phone clips and odd dimensions are now drawn at the right place. The rig follows the picture inside its letterbox rather than the whole player, and dragging joints in Configure Rig lands where you point.
- **Exact sync on any frame rate.** form.ai stores the real time of every frame it reads, so the rig no longer drifts ahead of or behind the body on variable-frame-rate recordings, which are common from laptops and webcams.
- **Wide videos get a wide player.** Landscape videos use the full width, and the player resizes with the window.
- **Smoother rig without lag.** A speed-adaptive filter removes jitter when you're still but doesn't drag behind fast reps.
- **Configure Rig: "Auto-align this frame"** re-reads the body at full resolution on the frame you're looking at and snaps the rig to it, blended into nearby frames. **"Re-track video"** runs the whole analysis again.

## 1.20.0 — 2026-12-04

- **Live form.ai rig while recording.** The camera screen now draws the rig on the preview as you film: only the joints the exercise uses, the live angle, and an arc that turns green when you reach the target or full range (for example 90° on a dip). It holds through brief tracking misses instead of flickering.
- **Recordings get analyzed.** Before, a recording made without ticking the consent box was saved but never analyzed, so no rig appeared. Now form.ai asks for consent when you start recording or upload, and remembers your answer.
- **Authenticator name.** New authenticator setups now show as "Emerson Rocha Performance" instead of "localhost".

## 1.19.1 — 2026-12-04

- **form.ai now recommends front-facing video.** Recording tips, camera advice and the homepage say "film facing the camera (front-on) with your whole body in frame". Side-on still works.
- A front-on view of a sagittal movement (curl, squat, press) is now rated usable rather than unreliable. Its rep verdicts are shown, and angles toward the camera use the 3D body model.

## 1.19.0 — 2026-12-04

- **Camera angle from the 3D body model.**
  - form.ai works out the body's rotation to the camera on every frame, for example "Rear-left diagonal · 130° from facing the camera".
  - Front and rear views are told apart by nose depth. It also flags when you turn during the clip.
  - Front, rear, both sides and diagonals are recognised.
- **Body regions in view.** form.ai reports how much of the clip shows the arms, torso and lower body, and warns when a region the exercise needs is out of frame.
- **Only the needed body parts.** Each exercise tracks and draws only its own joint chain: arm plus torso for elbow work, torso and leg for hips and knees.
- **Reads the body more carefully.** It analyzes every frame at 30 fps (previously 15) at up to 1280 px, measures the side the camera sees best, and smooths over 7 frames.
  - When the camera isn't side-on, it uses the 3D joint angle, but only when that's steadier than the 2D one.
- **Smart exercise entry.**
  - Type any exercise: library names match exactly, and other names are recognised from keywords (curl, press, dip, row, raise, squat…).
  - It tells you what it will measure, and flags movements it can't measure yet (calves, shrugs, wrists).
  - "What to measure" and "Target angle" can override the guess.
- **Target angles and degree verdicts.**
  - A live angle arc at the measured joint turns green when the target or full range is reached.
  - Each rep shows a verdict, for example "✓ 90° reached · 88°" or "✕ 104° · target 90°".
  - Dips default to a 90° target. The target can also be set in Configure Rig.
  - Verdicts are withheld when tracking isn't reliable enough.
- **Fix:** analyzing a second video in the same session no longer fails or locks onto the previous video (each analysis now gets a fresh model).
- **Homepage:** the AI Form Analysis section now explains per-rep degrees and target verdicts.

## 1.18.0 — 2026-12-04

- **form.ai exercise library grows from 12 to 121 exercises**, grouped in the picker by the 7 major movements:
  - Squat, Hip hinge, Horizontal push, Vertical push, Horizontal pull, Vertical pull, Core stability.
  - Also Lunge / single leg, Legs (isolation), Arms, Shoulders, and Carries & power.
- **How each exercise is set up:** it has its own measured joint, lowering direction and plane of motion. Exercises where a full-range verdict doesn't apply (flyes, rack pulls, leg raises, jumps) skip that verdict.
- **Holds and carries** (plank, side plank, hollow hold, wall sit, Pallof press, farmer's, suitcase and overhead carries):
  - These have no rep count.
  - form.ai reports hold time, the average joint angle, how steady the position stays, and torso movement.
- **Tracking glitches:** form.ai now catches joint points that jump implausibly between frames. When that happens it lowers confidence, says so, and hides per-rep verdicts.

## 1.17.0 — 2026-12-04

- **form.ai** is the new name for the AI form tracker.
- **Configure Rig** in the video viewer:
  - Drag single joints, move, scale or rotate the whole rig, and scrub frame by frame.
  - Apply a correction to the current moment (it blends into nearby frames) or to the whole video.
  - Undo, Reset rig, Recalibrate and Save corrections. Corrected joints show in amber.
  - Coaches can correct any video. Clients can correct their own videos until a video is coach-verified.
- **Camera perspective and anatomical plane:**
  - The camera view (front, rear, left or right lateral, oblique) is detected automatically, and you can change it by hand.
  - Each exercise has a default plane (sagittal, frontal, transverse or multiplanar), also changeable.
  - The analysis checks whether the view suits the plane. When it doesn't, it recommends a better camera angle, labels the angles as estimates and hides rep verdicts.
- **Confidence:**
  - Joint visibility is recorded for every frame.
  - Hard-to-see joints are drawn as red rings with dashed bones.
  - A high, medium or low confidence badge shows on the video.
  - Hidden joints are listed in the observations.
- **Other video viewer changes:**
  - A "Hide rig" toggle.
  - Range of motion and estimated time under tension added to the measurements.
  - Lighter skeleton smoothing.
- AI observations are labelled "Automated" and coach reviews "Coach-verified". The coach button is now "Approve & save review".
- **Privacy:**
  - A consent checkbox appears before any form.ai analysis.
  - Videos are never used for training.
  - Clients can delete their own videos.
  - A not-medical-advice disclaimer has been added.
- About section rewritten, with the brand statement "Human expertise. Artificial intelligence. Individual performance."
- Plan benefits now name form.ai: movement analysis, coach-verified assessments, and comprehensive assessments on Private Coaching.

## 1.16.3 — 2026-12-04

- The Emerson Formula: shortened Emerson's quote to "What muscle looks like on one person won't look the same on another."

## 1.16.2 — 2026-12-04

- **The Emerson Formula updated** to the six-principle version: Explore freely. Train intentionally. Progress sustainably. (The Sandbox Phase, Respect Your Individuality with Emerson's quote, Simplify the Fundamentals, Progress With Intention, Master the Psychology, Build for Longevity.)

## 1.16.1 — 2026-12-04

- **The Emerson Formula** is now a note in every member's workflow (coaching clients and RIG members): a new "The Formula" tab with the three principles and the seven foundational movement patterns, and a "Read the Formula" card on the dashboard.

## 1.16.0 — 2026-12-04

- **RIG standalone membership** ($19.99/month, 7-day free trial): a new "Your Performance. Your Control." section on the homepage with Start Your Free Trial and Explore Personalized Coaching, clear billing and cancellation terms, and two new FAQs. Checkout runs on Stripe; the membership switches on automatically and a welcome email goes out.
- **RIG is included in every coaching plan**, Founding Members too (noted on each plan and in the comparison table).
- **Self-guided portal for RIG members**: a personal dashboard (sessions this week/month, sets, active-day streak, bodyweight), workout logging with the same logger Emerson uses, self-set goals, daily habits with a 7-day view and streaks, self-set nutrition targets, the AI form tracker, and an Account tab to manage or cancel through Stripe, with an upgrade path to coaching. Messaging stays part of coaching only.
- **Coaching clients** can now also log their own workouts, set their own goals and track habits, alongside everything Emerson logs.
- **Coach dashboard**: RIG members are labelled with their trial or renewal date, and a Move to coaching button switches one to coaching (cancelling the $19.99 subscription) while keeping all their history.
- Ended or unpaid RIG memberships pause access but keep every record; members can restart in one tap (no second free trial).

## 1.15.0 — 2026-12-04

- **Private mode**: the public sees only a "Coming soon" page; every other page and the API are hidden. Emerson opens the site once with his private access link to see the real site on that device. Turn it off by deleting `SITE_ACCESS_KEY` in Vercel and redeploying.

## 1.14.0 — 2026-12-04

- **Password reset works**: "Forgot password" now emails a link from noreply@ (sent with Resend) that opens this site's own "Choose a new password" screen, instead of the broken localhost link. Accounts with an authenticator app enter their 6-digit code first. New passwords are typed twice. The link works once and expires in 1 hour; asking for it never reveals whether an email has an account.

## 1.13.1 — 2026-12-04

- Error messages no longer start with a "!" (login, portal, dashboard and the apply form).

## 1.13.0 — 2026-12-04

- **Installable app**: the site installs on phones like an app, with its own Home Screen icon, opening full screen straight to the login. An **Install app** button on the login screen and in the portal/dashboard opens Android's install prompt, or on iPhone shows the three Add to Home Screen steps.
- Works on a weak connection: the app's look and code are kept on the phone, while workouts and messages always load fresh. Offline, it shows a simple "You're offline" screen.

## 1.12.0 — 2026-12-04

- **Automatic confirmation email**: applicants get an email from noreply@emersonrochaperformance.com saying their application is in, that you'll reach out to confirm their consult time, and with the $50 deposit button. Sends once `RESEND_API_KEY` is set in Vercel; until then applications still save as before.
- Applications now go through `api/apply.js`, which saves them with the same database rules (spam trap included) and then sends the email.

## 1.11.0 — 2026-12-04

- **The changelog is now private.** It's only in the coach dashboard (**Changelog** button), for the signed-in coach. The public changelog page and its footer link are gone, and the file itself can't be opened from the website.
- The $50 deposit button now works even when the Stripe link is saved in Vercel under a slightly different name.

## 1.10.3 — 2026-12-04

- Fixed: applications couldn't save on new Supabase projects, which no longer give the website table access by default. `supabase/schema.sql` now grants it (row-level security still applies). The form also shows the database's error if a save fails.

## 1.10.2 — 2026-12-04

- **Log in** in the header now opens the real login (emersonrochaperformance.com/login). The demo stays available from the tour's "Try the live demo" button.
- Contact email added to the privacy policy.

## 1.10.1 — 2026-12-04

- Removed the Ask Milo AI assistant from the client portal, coach dashboard, demo and the homepage tour. `ANTHROPIC_API_KEY` is no longer used and can be deleted from Vercel.
- Tour screenshots retaken without the Milo button.

## 1.10.0 — 2026-12-04

- **See exactly what you get**: a product tour on the homepage with the real app screens (workouts, live logging, nutrition, goals, AI Form Analysis, messages, Ask Milo) in a phone frame. Rotates on its own, tap any feature to jump to it, with a "Try the live demo" button. Added to the menu as "The App".
- Simpler, shorter copy: the coach bio, the About section and the Philosophy intro. The separate workflow box under Programs is replaced by the tour.

## 1.9.0 — 2026-12-04

- **Ask Milo**: an AI assistant (powered by Claude) in the client portal and coach dashboard. Milo answers questions about training, nutrition basics and the app using the client's own workouts, goals and targets, streams his answers, and sends anything medical or program-changing back to Emerson. Turn on with `ANTHROPIC_API_KEY` in Vercel. The demo shows a sample answer.

## 1.8.1 — 2026-12-04

- Log in feels smoother: each step fades and slides out while the next glides in, fields and buttons ease on focus and press, a wrong code gives a gentle shake, and dots show which step you're on.

## 1.8.0 — 2026-12-04

- "Become a Founding Member": the offer reads as an exclusive opportunity (first 10, Transformation at $199/month for six months, saving $300, help shape the platform, no long-term commitment) with its own apply button.
- "How the packages differ": a comparison table of Essential, Transformation and Private across training, dashboard, nutrition, AI form tracker, habits, check-ins, messaging, video calls and program adjustments. Fits on phones without sideways scrolling.
- Header fits on the smallest phones again.
- The AI form tracker is included in Essential too (plan card and comparison table).

## 1.7.0 — 2026-12-04

- New look: matte black with a slightly shiny background (soft top light and a faint diagonal sheen), charcoal and graphite grey accents, polished silver buttons and metallic headlines.
- The same look across the website, log in, demo, coach dashboard, client portal and loading screen. Every visitor sees the dark design.

## 1.6.2 — 2026-12-04

- Hugo's review: the text thread is reworded to keep the same meaning in cleaner language, labelled "Text from Hugo".

## 1.6.1 — 2026-12-04

- FAQ: "Do I have to fit a set schedule?" Your training regimen and days are recommended around your schedule.
- The form section is now called **AI Form Analysis** (menu and section label).

## 1.6.0 — 2026-12-04

- AI rig in the app: every recorded or uploaded set is tracked rep by rep. While you lift, the line from hips to hand lights up and the rig gives a verdict for that rep: green "✓ Full extension" only when the arm is fully straight (170° or more), red "✕ Near-full extension" otherwise. Presses and squats get the same check for depth.
- Findings list each rep's verdict and angle, for example "Rep 1: near-full extension (139°)".
- The demo includes a real tracked curl video for Jamie, with a coach review.

## 1.5.3 — 2026-12-04

- Form analysis rig: at the bottom of each rep, where lowering turns into lifting, the arm lines, elbow angle and a banner turn red with "✕ Near-full extension".

## 1.5.2 — 2026-12-03

- New domain: emersonrochaperformance.com (site links, footer, login instructions and setup guide). mrshoulders.com redirects to it.

## 1.5.1 — 2026-12-03

- Fixed the login and demo pages, which a merge had broken in 1.5.0.
- Hugo's text thread no longer includes the "masseuse" message.

## 1.5.0 — 2026-12-03

- New name: **Emerson Rocha Performance** (was Mr. Shoulders Performance) across the site, login, demo, dashboard, portal, privacy page and logo images. The shoulders M logo stays. The domain stays mrshoulders.com for now.

## 1.4.5 — 2026-12-03

- Demo login at mrshoulders.com/demo: the real dashboard and client portal with sample data saved only in the visitor's browser. "Try as coach" / "Try as client", any password, authenticator code 123456. The header's Log in button points here until Supabase login is fully set up; the real login stays at /login.

## 1.4.4 — 2026-12-03

- Skyline header is taller and fades lower, so more of the city shows.
- Login shows the exact Google or Supabase error message when a sign-in fails.
- The Continue with Google button only appears when Google is switched on in Supabase.

## 1.4.3 — 2026-12-03

- Tap any before or after photo to magnify it on the page (full, uncropped photo), step through all four, and close to return. Nothing opens in a new tab.
- Bio: "I started out thin".

## 1.4.2 — 2026-12-03

- Coach section: all four before and after photos are the same square size in one full-width row (2×2 on phones), with the bio in two columns underneath. No more empty space beside the photos.

## 1.4.1 — 2026-12-03

- Second before and after in the coach section, labelled "Two years natural".

## 1.4.0 — 2026-12-03

- Messages: clients message Emerson from a Messages tab in their portal; Emerson replies from the dashboard.
- Notifications: new messages appear live with a pop-up, an unread count on the Messages button and tab, the count in the browser tab title, and an optional browser notification.
- Messages inbox in the dashboard lists every client by latest message, with unread ones on top.

## 1.3.1 — 2026-12-03

- Application form: "What goals do you want to reach?" with Build muscle & size, Get lean & defined, Lose body fat, Get stronger, Wider shoulders & V-taper, Athletic & functional, Consistency & habits, and Confidence & mindset, plus a box to describe the physique they're working toward. Goals show in the applications inbox.

## 1.3.0 — 2026-12-03

- Continue with Google on the log in page: no email confirmation needed, then the authenticator code as usual.

## 1.2.0 — 2026-12-03

- Full-screen loading screen (the logo with a left-to-right shine) on every page load and refresh, when moving between pages, and when switching tabs or clients in the dashboard and portal.
- Clearer login messages when an email link has expired, the email already has an account, or too many emails were sent.

## 1.1.1 — 2026-12-03

- Deposit policy: the $50 is refunded only if you attend the consult and don't join. Missed calls without 24 hours' notice aren't refunded.

## 1.1.0 — 2026-12-03

- Log in with a password and an authenticator app (Google Authenticator, Authy, 1Password) instead of emailed codes. First-time setup scans a QR code; after that it's email, password and a 6-digit code.
- The database requires the authenticator step for every request, so a password alone opens nothing.
- New loading animation: the logo with a shine sweeping left to right.
- Create account, forgot password and reset password screens.
- Form analysis copy: the rig maps your path and range on every rep to check you get the full stimulus, reviewed by Emerson with his ISSA-backed exercise science.
- About: every program combines AI, coaching expertise and the science behind the ISSA certification.

## 1.0.1 — 2026-12-03

- New coach bio: "The Philosophy Behind Mr. Shoulders Performance", ending with "Build the body. Develop the person. Sustain the transformation."
- Form analysis rig: the elbow sits in the shadow at the inner elbow and stays steady through each rep.
- Review titles: Influencer & Recording Artist, Attorney & ABC News Journalist.
- Bigger before and after photos that stay in view while you read the bio.
- Shorter page addresses: mrshoulders.com/privacy and /changelog.

## 1.0.0 — 2026-12-02 · Launch

### Website
- Greyscale brand, the shoulder-M logo with a V-taper torso, and the name Mr. Shoulders Performance.
- Slogan: the intersection between fitness, science, the future of AI & entrepreneurism.
- Lower Manhattan skyline header and an About section, each fading into the page, plus a before and after beside the coach bio.
- Form analysis: a 1080p, 30 fps looping curl clip with the tracking rig on every rep and slow-motion negatives.
- Programs: Essential $149, Transformation $249 (recommended), Private Coaching $449, and a founding members offer of $199/month for six months for the first 10 clients.
- Consult applications with a $50 deposit that comes off the first month or is refunded in full.
- Reviews from Hugo D. Almonte, Brian Buckmire and Andrea Tomasetti.
- Sections fade in quickly as you scroll.

### Client workflow
- One log in page with emailed codes. The coach lands on the dashboard; clients land on their portal.
- Coach dashboard: clients, workout logger, history with progress charts, routines, nutrition targets, goals, form videos with reviews, and an applications inbox.
- Client portal: workouts, routines, nutrition check-ins, goals and form check.
- Record a set: the camera opens in the page, the clip saves straight to the client's profile, and AI form tracking runs in the background.
- Privacy enforced by the database: clients see only their own records.
