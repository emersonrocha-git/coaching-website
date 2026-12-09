# Changelog

What changed on emersonrochaperformance.com, newest first. Add an entry with every release and update the version in `index.html` (`<meta name="msp-version">`, which the footer reads) and in `sw.js` (`VERSION`).

## 1.30.6 — 2026-12-09

- **FormTrackCheck.ai Christmas sale: $15.99/month.** Anyone who joins before midnight Eastern on New Year's pays $15.99 a month for as long as they stay (their Stripe subscription keeps that price). `api/_rig.js` holds the sale end and price; checkout charges it (skipping `STRIPE_RIG_PRICE_ID` during the sale) and the welcome email states the price the member actually pays. The homepage buy box, sale strip, free analysis page, terms and lapsed-member page show the sale price until it ends, then go back to $19.99 on their own. The member account card and coach view no longer print a fixed price.

## 1.30.5 — 2026-12-07

- **Tidier log in.** One column: email, password, then full-width Continue and Create account. "Forgot password?" moved onto the Password label's line, and saved logins no longer turn the email field blue.

## 1.30.4 — 2026-12-07

- **Build with AI from the coach portal.** A client's Routines tab now opens with "Build with AI": the same questions as the member's program builder, asked about that client (goal, days, session length, equipment, split, focus, exercises per session, notes), plus their details. FormTrackCheck.ai writes the program and saves it as Emerson's routines for that client, ready to adjust, after the ones already there. It isn't marked as built by FormTrackCheck.ai, so a member's own rebuild never replaces it. `api/program.js` accepts the coach's token with a `clientId`; the daily limit per client still applies.

## 1.30.3 — 2026-12-07

- **Connect Apple Health from the iPhone.** A website can't read the Health app, so an iPhone Shortcut does: the member copies their private sync key (Health tab › Connect Apple Health), adds the "Emerson Rocha Health" Shortcut and sets it to run daily. Each run posts that day's steps, sleep, resting heart rate and active energy to `api/health-sync.js`, which merges them into the day (`source = apple`). The key is derived from the member's id and the server secret (nothing new stored), only adds health numbers, can't read anything, and stops working when the membership lapses. The card appears once `HEALTH_SHORTCUT_URL` (the Shortcut's iCloud link) is set in Vercel; how to build the Shortcut: `docs/apple-health-shortcut.md`. Needs `supabase/health.sql` run on the live database.

## 1.30.2 — 2026-12-07

- **Deleted the authenticator app? Set it up again.** The code screen at login now has "Set up your authenticator again". It emails a link (good for 30 minutes) to the account's address; opening it removes the old authenticator, and the next login shows a new QR code. It needs both the password (the person is signed in, one step short of the code) and the email inbox, so a stolen password alone can't remove it (`api/mfa-reset.js`, `login/app.js`).
- **The authenticator app shows "Emerson Rocha Performance"** as the account name for new setups (QR drawn on the page with `app/vendor/qrcode.js`, MIT). Existing entries keep their old name until they're set up again.
- **Homepage tour: the FormTrackCheck.ai example's joints now sit on the arm** (shoulder, elbow, wrist; `img/tour/form.jpg`).
- **Demo: no banner at the top.** The code box shows the demo code (123456) instead (`app/demo-supabase.js`).

## 1.30.1 — 2026-12-07

- **Founding member offer removed** from the homepage (the card in Programs and the note on Transformation) and from the Terms.

## 1.30.0 — 2026-12-07

- **Christmas sale (coaching only).** 25% off the first month of Essential, Transformation or Private Coaching for anyone who applies before midnight Eastern on New Year's. A strip at the top of the homepage and a card in Programs count down to New Year's, and each coaching plan shows its first-month sale price. FormTrackCheck.ai on its own is unchanged. Everything hides itself at 05:00 UTC on Jan 1, 2027 (sale script at the bottom of `index.html`). Consult requests sent during the sale are marked "Offer: Christmas sale" in the coach's email (`api/apply.js`).
- **AI routine builder works without an Anthropic key.** With no `ANTHROPIC_API_KEY` in Vercel, the builder calls Claude through Vercel's AI Gateway, signed in with the deployment's own OIDC token and billed to the Vercel team (`api/program.js`, `api/_program.js`).

## 1.29.2 — 2026-12-07

- **Straight from paying to "Create your login".** When membership checkout finishes, the page goes to the sign-up screen ("You're in. Create your login") with the email that paid filled in, and an "I already have an account" button. Before, it relied on Stripe's redirect and could miss the welcome (`app/checkout.js`, `api/rig-checkout.js`, `redirect_on_completion: "if_required"`).
- **Buyers never land in the coach's portal.** If this device was signed in to another account (the coach, or another member), the purchase signs it out on this device first. A tab that came from a purchase refuses the coach's login and asks for the member's own (`login/app.js`, `memberMode()`). Already signed in as the email that paid: straight into the member portal. The welcome email's button and the welcome page use the same flow.
- **Support.** New "Message support" form in the member portal (Account) and on a public page at `/support` (linked in the footer, the welcome page and the welcome email). Messages are emailed to `SUPPORT_EMAIL` (or `NOTIFY_EMAIL`) in Vercel with Reply-To set to the sender; the page also shows `SUPPORT_EMAIL` as the support address (`api/support.js`, `app/support.js`, `support.html`).
- Payment permissions in `vercel.json` now allow Stripe's in-page form.

## 1.29.1 — 2026-12-07

- **Checkout fix.** Stripe's current API version renamed the in-page checkout mode from `embedded` to `embedded_page` and rejects the old name, so membership and deposit checkout said "We couldn't start checkout." Both now use `embedded_page` (`api/rig-checkout.js`, `api/deposit-checkout.js`).

## 1.29.0 — 2026-12-07

- **Menu down the left side.** In the member and coach portals, the row of tabs becomes a menu down the left side on screens 900px and wider (`app/styles.css`, "Portal sidebar"). It stays in view while you scroll, and a new page slides in from above or below. Phones keep the row of tabs.

## 1.28.1 — 2026-12-07

- **Real squat video plays in step with the sample.** The real clip under the illustrated sample was stuck on one frame; it's re-rendered from the original video and cut to the same 9-second, 3-rep timeline, so both reach the bottom and stand up together. It follows the sample's clock (`index.html`, the `form-video` script), plays and pauses with it, and corrects any drift.

## 1.28.0 — 2026-12-07

- **Routines: Build your own or Use AI.** Members can build their own routines (exercises, sets, reps, load, rest and a cue for each) and edit or delete them; they're saved through `api/my-routine.js`. The AI builder now has 9 steps the member controls: goal, days, session length, equipment, split, muscles to bring up, exercises per session, notes, and a review page where any step can be changed.
- **Sample videos start right away.** They load before they scroll into view, so there's no still frame first.
- **Smoother portal.** Tab pages slide in from the side of the tab you tapped; buttons, tabs and choices ease on hover and press. Off under "reduce motion".

## 1.27.1 — 2026-12-07

- **New name.** The form check is now called FormTrackCheck.ai. Videos saved under the old name keep working.
- **Checkout in the page.** Joining FormTrackCheck.ai and paying the $50 consult deposit now open Stripe's secure checkout in a window on the site, so buyers never leave it. It needs `STRIPE_PUBLISHABLE_KEY` (pk_...) in Vercel next to `STRIPE_SECRET_KEY`; without it, checkout opens Stripe's own page as before, and the deposit keeps its Payment Link.
- **Decline a consult application.** A Decline button on each application in the coach portal marks it declined and emails the applicant from the no-reply address (mentioning the $50 refund when they paid the deposit; refund it in Stripe).
- **Consult requests email you.** Every consult request is emailed to the address in `NOTIFY_EMAIL` (Vercel), with the answers; reply goes straight to the person.
- **Homepage.** New line: "The intersection between fitness, science, & the future of AI". A real squat video, tracked by FormTrackCheck.ai, sits under the sample. The method now follows the coaching prices, and the Philosophy section is gone.

## 1.27.0 — 2026-12-07

- **Health tab.** Members keep their daily steps, sleep, resting heart rate and active calories in a new Health tab, typed in or imported from Apple Health. Four tiles show the average of the last 7 days; a tap on one shows its trend over 30 days, 90 days or 12 months. Every day is listed and can be changed or deleted, and "Delete all my health data" removes all of it. The coach has the same tiles, trend and days for each client, read-only. To switch it on, run `supabase/health.sql` in the Supabase SQL editor (it is in `setup-all-in-one.sql` too): until then members don't see the tab, and the coach's Health tab says what to run.
- **Apple Health import.** A website can't read the Health app directly (Apple allows that only for iPhone apps), so the import reads the file the Health app makes: profile picture, Export All Health Data, Save to Files. The file is read on the member's own device and is never uploaded; only the daily totals are saved. Pick the last 30 days, 90 days or 12 months, check what was found, then save. The file's numbers replace what was saved for a day, and a number the file doesn't have is kept. When two devices recorded the same day, the one that recorded more is used, so a total can differ a little from the Health app. Steps and active calories from the day the file was made are left out, since that day wasn't over. Weight isn't imported: weigh-ins stay in the Nutrition check-in.
- **Self assessment.** In step 4, under the checklist, clients tick their own read of the set: felt it in the muscles it works, every rep under control, no pain or discomfort, reps left at the end. It is saved with the assessment. The coach sees what the client ticked and can't change it. A client who has the hang of a movement can skip it ("Skip the self assessment"): that is remembered for the exercise on that device until they fill it in again, and the coach sees that it was skipped.
- **Curl samples.** A new Curl group in every picker: barbell curl, hammer curl and preacher curl, checked at full extension (elbow at 170° or more at the bottom). 24 samples in total. A video named as an arm curl is now read against that standard too, and Configure calls it a curl; leg and wrist curls are still set up from the video.
- **Start a sample at any part of the rep.** Three buttons under every sample: Eccentric (lowering), Isometric (hold) and Concentric (lifting). A tap starts the sample from that part of the rep. In the line-up it starts there from the frame your video is on, so the sample's rep can be matched to yours; it is saved with the assessment.
- **Coaching plans.** Each plan now says who it is for and lists what it adds to the plan before it. Essential: a program written by Emerson, updated every month, a monthly check-in, nutrition guidelines, and FormTrackCheck.Ai to check your own form. Transformation adds a weekly check-in, every form video reviewed by Emerson within 24 hours, direct messaging, and habit and mindset coaching. Private Coaching adds a weekly private video call, weekly program adjustments, priority replies, and a performance assessment every 4 weeks. Private Coaching is $349 a month (was $449). The comparison table and the FAQ follow.
- **Fixed:** the line-up of a saved video plays smoothly. In the saved-video view it was drawing about 5 frames a second (measured in Chrome).
- **Privacy:** health data and the self assessment are described.
- **The site is public.** The "Coming soon" page is off; everyone sees the real site.

## 1.26.5 — 2026-12-06

- **New name: FormTrackCheck.Ai.** PerfectForm.Ai is now FormTrackCheck.Ai on every page, in the app, in the program builder and at checkout. Its address is /formtrackcheck; the old /perfectform address still lands on it. Videos saved under the earlier name show the new one. The homepage header was refitted for the longer name: the logo and both buttons now stay on screen at every width (it scrolled sideways on some phones before, at about 430px wide for one), and the free analysis headline fits the smallest phones.
- **Homepage: one product block.** Right after the hero and before the coaching sections: one sample video with FormTrackCheck.Ai tracking, everything in the membership, the price and Join. It replaces the four product sections and the separate product page. About is merged into Coach, where Coach was: the story, the philosophy, the three before and after pairs and the closing quote.
- **21 sample videos.** 14 more side-view samples on top of the 7 major movements. Push: bench press, incline dumbbell press, dumbbell shoulder press, dip. Pull: lat pulldown, seated cable row, one-arm dumbbell row, inverted row. Hinge: Romanian deadlift, hip thrust, good morning. Squat: goblet squat, front squat, Bulgarian split squat. Every picker lists "The 7 major movements (recommended to master these first)", then More exercises by Push, Pull, Hinge and Squat. An exercise keeps its own name and standard: a Romanian deadlift is a hinge checked at 110°.
- **Sample speed.** Every sample has a speed slider, from 0.5× to 3×, that shows how long one rep then takes, so the sample can be matched to your own tempo. Under the two sample videos (both follow it, and it carries to the next sample you open) and in the line-up, where it is saved with the assessment.
- **Line-up: the tracking stays on the video while it plays.** It used to come off on Play. It now follows the sample from the dots you placed, at the speed set; the angle is read on a paused frame.
- **Coach dashboard.** The top card is in two parts. Three counts (Applications, Leads, Messages) open their lists, and the open one shows pressed. Under them, the open client: how many clients, Switch, Add a client, the name, whether they have signed in, and their details. An age of 0 is no longer shown.
- **Line-up fixes from a second review.** A tap on a dot no longer counts as placing it. A late upload doesn't wipe a line-up being changed in the viewer. Turning coach review on or off keeps unsaved corrections as they were. A late automatic check can't undo a review or rename a video. One automatic check at a time on the page. Uploads and results reach the list after a tab switch. A retried upload isn't stored or listed twice.
- **Fixed:** "Apply now" and links to the FAQ land on their section (the before and after photos now hold their space while they load, so the page no longer jumps under a link that is still scrolling). The footer shows the current version.

## 1.26.4 — 2026-12-06

- **Form check in 4 steps.** 1. Filming guidelines right before the upload: from the side, well lit, the whole body in frame, and trimmed so the video starts at the first rep. 2. Upload. 3. Line up the sample: the sample figure goes over the video, and you drag its 3 joints onto your own. 4. Assess form: the angle at those joints against full depth. The automatic tracking is now an optional extra ("Check with FormTrackCheck.Ai") instead of the first step. The progress bar sits at the very bottom of the screen.
- **Coach review on coaching plans.** Every video gets an extra expert assessment: Emerson reviews it within 24 hours of upload and adds cues for the next session. Clients can turn coach review off for a video when they upload it, or later from the video, and the coach's To review list skips those. Said on the homepage and in the FAQ too.
- **Program builder.** Everyone has a Routines tab, $19.99 members included, with 5 quick questions: goal, days a week, minutes a session, equipment and anything to add. FormTrackCheck.Ai (Anthropic's Claude) writes a program built around the 7 major movements, using the training experience, age and injuries from the member's details. Every program is checked before it's saved: the right number of days, exercises from Emerson's list only, sensible sets and reps, and each session cut to fit the time picked without dropping a movement where it can. Coaching clients' programs show in the coach's Routines tab, labelled with their answers; a change Emerson saves makes that day his routine. Up to 3 programs and 6 tries a day per member. A build carries on if the member switches tabs, and if the connection drops the page checks whether the program was saved. To switch it on: `ANTHROPIC_API_KEY` in Vercel and `supabase/program.sql` (see the README).
- **Line-up fixes from a review.** The right angle when a portrait video's line-up is reopened. A late upload or automatic check no longer wipes a newer line-up. A video that was never lined up shows no reading. Save asks for the dots to be placed first. A failed upload can be retried. One automatic check at a time. iPhone: a picked video shows its first frame instead of black.
- **Privacy:** the program builder is described (what is sent to Anthropic, and that name and email are not).

## 1.26.3 — 2026-12-06

- **iPhone: videos open for analysis.** Safari won't start a video by itself (always in Low Power Mode), so FormTrackCheck.Ai now opens the video on the same tap that picks it. If the phone still holds it back after a few seconds, a "Tap to start FormTrackCheck.Ai" button appears; one tap carries on. The progress line says "Opening the video" straight away, and if a video can't be read the message says why.
- **Routine builder.** Routines are now built exercise by exercise: sets, reps, load, rest and a cue for each. Start from a split (Full body, Upper, Lower, Push, Pull, Legs) or add exercises one by one, with names from the client's history. The load is suggested from their last session (a small step up when they hit the top of the rep range or it felt easy), rest follows the reps, and the routine shows its length ("6 exercises · 19 sets · about 55 min"). "Log this routine" fills in Log workout. Clients see a clean plan with their last numbers and a "Start this routine" button that fills in their log. Routines written before keep their text as notes.
- **About: the quote stands on its own.** "What the same amount of muscle looks like on one person, won't look the same on another." now closes the About section on its own centred line, below the text and the photos, followed by "Keep that in mind to avoid comparing yourself to others. Learn to love your body and work around it, not against it."

## 1.26.2 — 2026-12-06

- **iPhone: uploads no longer sit on "Setting up" with nothing happening.** Phones and tablets use the lighter pose model straight away (about 10 MB instead of 30 MB, and no second download after the heavy one turns out too slow). The first time, the model download shows its progress ("Loading FormTrackCheck.Ai (first time only) · 40%"). Safari is nudged to load the video's picture, and every setup step has a time limit with a clear message instead of waiting forever.
- **Your starting point.** New members answer five quick questions before anything else, one per screen with a progress bar: height and weight, birth date, years training (tap to pick), which side they lead with and anything to train around (both skippable). Their weight becomes the first weigh-in, so progress is measured from day one. Then a short welcome ("Welcome to Emerson Rocha Performance. Your digital gym.") leads into the workflow. It's asked once; members who already have these details skip it.
- **Cleaner forms on phones.** Date fields no longer spill over the field next to them on iPhone. Log a session asks the unit once per exercise, so each set is just reps, weight and RPE. Your details lays out one field per line on phones, with shorter choices ("Both", "1 to 3 years") and no extra hint lines.

## 1.26.1 — 2026-12-06

- **Why the 7 major movements is in the member workflow only:** removed from the homepage and the FormTrackCheck.Ai page. It stays in the FormTrackCheck.Ai tab of the portal, above the sample videos.
- **Movement guide:** the "Get into position" steps no longer break apart around a highlighted gym term (for example "upper back" in the squat setup).
- **Reads any side-view video:** long clips (over 20 s) are read at a lower rate, down to 15 frames a second, so a 50-second set no longer stalls partway; the phone screen stays on while it works; a person filmed from far away is found and zoomed in on; a pause or frozen start no longer adds a rep; a video that stops playing partway gives a clear message instead of hanging; pike and handstand push-ups (head below the hips) are kept and read as a vertical push instead of being thrown out (not yet tested on real footage); a walk-in before the set doesn't count against it; iPhone HEVC videos in browsers that can't play them get a clear next step; clips over 60 s say only the first 60 s were checked. Checked on left- and right-facing, portrait, iPhone-rotated, 4K, 60 and 24 fps, variable frame rate, MOV, WebM, dim and silent clips.
- **Kept private:** the brand notes and the database setup files are no longer reachable from the website. The changelog stays coach-only (signed in, with the authenticator step).

## 1.26.0 — 2026-12-06

**FormTrackCheck.Ai covers the 7 major movements, and is built around the side view.**
- **One name, FormTrackCheck.Ai:** one name for the tracking and the $19.99 membership. "Join FormTrackCheck.Ai" on the homepage and the FormTrackCheck.Ai page, and the portal, emails, Terms and Privacy say FormTrackCheck.Ai. Links such as /rig/try keep working.
- **The 7 movements:** Squat (knee), Hinge (hip), Lunge (knee), Horizontal push, Vertical push (elbow, 90°), Horizontal pull, Vertical pull (elbow straight, 170°). Each has one full-depth standard, read at the one joint that shows it. FormTrackCheck.Ai picks the movement from the video; you can change it in Configure (no typing an exercise). No other exercises are read.
- **The Form check tab is now FormTrackCheck.Ai,** in the member portal and the coach view: upload, and the guide for that movement is right below.
- **Side view only:** depth is read from the side view. An angled side view is still read (less exact); facing the camera or from behind, reps aren't graded and you're asked to film from the side. In side view FormTrackCheck.Ai reads the side nearer the camera, and depth is judged at the deepest point of each rep. A clip that starts mid-rep doesn't grade that first rep.
- **Playback looks like the homepage:** only the measured limb is drawn, in white; the angle wedge turns solid at full depth; a dashed full-depth guide (the parallel line on squats and lunges, the target bone on the rest); one angle label; and a per-rep banner ("✓ Rep 2 · 82° · full depth" / "✕ Rep 1 · 106° · 16° above depth") that stays up until the next rep. The HUD shows "Rep 2/6 · Side view".
- **Why the 7 major movements, from the side:** new block on the homepage, the FormTrackCheck.Ai page and the member FormTrackCheck.Ai tab. "Master the form on the 7 major movements and you unlock the fundamentals of every other exercise", then three points: the 7 compound movements (the position in each sets you up for other exercises for the same muscles), the side view (hips, knees and ankles; shoulders, elbows and wrists; torso) and full depth and full extension (full stimulus through your full range of motion).
- **Plain-language explanations:** the FormTrackCheck.Ai copy uses short sentences and everyday words, and gym terms (ROM, compound movement, hinge, glutes, lats and more) show a short definition when you hover over them, focus them or tap them, once per card or section.
- **Sample videos in the portal:** the member FormTrackCheck.Ai tab shows all 7 sample videos, without and with tracking, as tabs that follow the picked movement, with the flexion point, checklist, setup and filming tips.
- **Sets you up for:** each movement's guide lists the exercises its position carries over to and the muscles they share (for example, squat: quads and glutes).
- **Homepage and FormTrackCheck.Ai page:** the curl clip is replaced by the side-view squat sample with tracking, and the notes beside it use the sample's own numbers. The push-up sample's angle label no longer covers the 90° line.
- **Built by a real ISSA-certified coach:** said on the homepage, the FormTrackCheck.Ai page and the free analysis page.
- **Simpler application:** name, email, goals, best time for a call and an optional "Anything else?". Experience, program and time zone questions are gone: the program comes from the Apply button you pressed and the time zone from your device. The confirmation email is unchanged.
- **About:** before and after photos beside the bio. **Results:** a third before and after.
- **One Configure menu:** Movement, Camera view, Full-depth angle, then Fix the skeleton (move joints, scale, rotate, auto-align, re-track). Undo and Reset cover all of it.
- **Upload only:** FormTrackCheck.Ai has no live or in-app camera. Film one set on your phone from the side, then upload it. The Record button is gone from the portal and the coach view.
- **Three steps:** 1. Upload your video (one set, from the side). 2. FormTrackCheck.Ai sets itself up to the video: it finds you and detects the movement, the joint and the side. 3. It checks your form and depth on every rep. Picking the movement is optional; you can change it in Configure. The "What to measure" setting is removed. Homepage, FormTrackCheck.Ai page, free analysis page, FAQ and IG slides explain it this way.
- **No target angle:** every rep is judged against its movement's full-depth standard, which can be changed in Configure.
- **Faster coach review:** videos waiting for review come first, with a count on the FormTrackCheck.Ai tab; recording for a client is folded away; "Mark reviewed" (notes optional); client picker groups Coaching and FormTrackCheck.Ai members.
- **Homepage:** new cause-and-effect section (cause → effect → change) on full depth. Site copy now says 7 major movements and recommends filming from the side.
- **Hinge has one standard:** full depth is the hip at 100° or less. Lifts that stop higher (Romanian and stiff-leg deadlifts, good mornings, hip thrusts, glute bridges) can set the full-depth angle to 110° in Configure.
- **Angled side view:** a camera slightly off the side reads as "Angled side view" (less exact) instead of "Diagonal".
- **Demo:** the sample biceps curl analysis is removed, since a curl isn't one of the 7 movements.

## 1.25.0 — 2026-12-06

**FormTrackCheck.Ai checks one thing: full depth.**
- Each rep is judged only on depth (full extension on curls and rows, depth on squats and presses): Good, Almost or Partial. The lockout check is gone, from the results, the live camera and playback.
- The one tip is about filming or depth only. Tempo, time under tension, torso swing and elbow drift are no longer reported.
- Homepage, FormTrackCheck.Ai page and Terms wording updated to match. The camera advice now says side-on for forward-and-back exercises, as calibration does.

## 1.24.0 — 2026-12-06

**Camera calibration before every recorded set.**
- **FormTrackCheck.Ai sets the camera angle:** side-on for curls, squats, push-ups, deadlifts and other forward-and-back movements; facing the camera for overhead presses, side raises and pull-ups. The exercise card shows which one.
- **Calibrate, then 3-2-1:** when the camera opens, one message at a time guides the set-up (whole body in view, move closer, turn side-on or face the camera, hold still). Once it holds, a 3-2-1 countdown starts recording by itself. The record button stays locked until then, unless the live rig can't run on the device or the exercise can't be measured.
- Reps are counted from the moment recording starts, not during set-up.
- Never stuck: if the set-up can't be matched within 20 seconds, or the rig doesn't load within 25 seconds, the record button works anyway. The screen stays awake while the camera is open.
- Uploads are unchanged.
- **Imbalance removed from the engine:** the left vs right comparison and the strength estimate are no longer calculated or saved. The check that picks the measured side (the working arm on single-arm sets, the front leg on lunges) stays.

## 1.23.0 — 2026-12-05

**A simpler FormTrackCheck.Ai.**
- **Three steps:** pick the exercise, then record or upload. What to measure and a target angle are under **Configure**, closed by default; it opens by itself when the exercise isn't recognised. The weight used is added on the video afterwards, and a one-line notice replaces the consent checkbox and pop-up.
- **Results first:** the rep count, a Good / Almost / Partial verdict for each rep, and the one thing to fix next. Everything else (angles, tempo, camera angle, confidence) is under **See details**. Configure Rig still works on every video. The free analysis shows the same result.
- **Left vs right removed:** the side-by-side table, the left vs right history and the strength-per-side estimate are gone from the portal, the free analysis, the homepage and the FormTrackCheck.Ai page. Results describe the better-seen side.
- **Live camera on a laptop:** the camera is mirrored like a selfie, Flip is hidden when there's only one camera, and close-ups are read again with a margin around the picture. Poses read upside down are ignored. When your head or the joints the exercise needs aren't in view, the rig says "Step back until your head and feet are in view" (head and hips for upper-body exercises).
- The live rig and the playback verdicts use the same words as the results: Good, Almost and Partial.
- The private preview bar at the bottom of the page is removed.

## 1.22.0 — 2026-12-05

**Emerson Rocha Performance + FormTrackCheck.Ai.** The AI form analysis is now called FormTrackCheck.Ai, and the site carries both names. The homepage explains how FormTrackCheck.Ai works (film, read, measure, coach-verified), what it measures, and what it doesn't.

**FormTrackCheck.Ai rebuilt: smooth, two-sided tracking**
- **Both sides tracked.** Every video now tracks the left and right arm (or leg) separately. Each side gets its own angle, rep count, range of motion and tempo, and both are drawn on playback, labelled L and R.
- **Much steadier rig.** Raw pose points are cleaned up before they're drawn:
  - Single-frame glitches are dropped.
  - Each point is smoothed with a zero-lag Kalman smoother, weighted by how clearly the joint is seen.
  - Moments where the model swaps left and right are repaired. Turning around on purpose is not mistaken for a swap.
  - On the test clips, frame-to-frame jitter fell from about 7 px to about 1 px.
- **Rig in sync with the picture.** During playback the rig shows the pose of the exact frame on screen, instead of trailing half a frame behind.
- **Sharper body model.** Recorded videos are read with MediaPipe's most detailed pose model. Devices where it is too slow, or can't load it, switch to the standard model automatically.
- **No invented movement.** When the body is out of view for more than a third of a second, the rig hides and those frames are left out of every measurement. Repeated frames from cameras slower than 30 fps are handled the same way.
- **Close-ups and busy gyms.** Close-ups with the legs cut off are re-read with margin around the body. When two people are in frame, FormTrackCheck.Ai stays on the person being filmed.
- **Better 3D angles.** When you lean toward the camera (rows, push-ups), joint angles from the 3D body model are scaled correctly.

**Reps, full extension and lockout**
- **Rep counter.** Playback shows the reps completed so far (per side when both are tracked). While you film in the app, the live rig counts reps on each side.
- **Every rep graded.** Each rep is marked full, near-full (within 10°) or partial, with how many degrees short it stopped. Presses, squats, hinges and triceps work are also checked for lockout at the top (160° or more). The live rig flashes the result as each rep ends.
- **Why full extension matters.** A short explainer sits next to the rep verdicts and on the homepage.
- **Does the video match the exercise?** If the joint for the chosen exercise barely moves but another joint does reps (for example "Squat" picked but only the elbows moved), FormTrackCheck.Ai says so and suggests what it looks like. When no reps are found it says why: the joint was hidden, it barely moved, or it never completed a rep.
- The first rep of a set is no longer missed. Reps are counted as completed lifts.
- Lowering and lifting time run from when the joint starts moving to when it stops. A pause at the top or bottom no longer counts as lowering or lifting.
- Tracking steadiness is measured as noise around a smooth curve, so a fast, clean set is no longer mistaken for shaky tracking.
- Push-ups and planks filmed head-on are flagged as rough estimates, with no per-rep verdicts and no strength estimate.

**Camera angle, from any side**
- FormTrackCheck.Ai reads the camera angle from the 3D body model: front, rear, left or right side-on, and the four diagonals, with the angle in degrees. Front-on is recommended.
- If you turn during the clip, it says where the view started and ended, and left and right aren't compared on that video. A body pointing at the camera (push-ups) is no longer mistaken for turning.

**Left vs right (side-to-side balance)**
- Each analysis records every rep on each side: range of motion, end position, and lowering and lifting time.
- Reps are paired across sides: in order when the sides take turns, and by overlap in time when they move together.
- A difference is only called when all of these hold:
  - both sides were clearly and steadily in view;
  - there are at least 3 rep pairs;
  - the gap is larger than the normal rep-to-rep variation;
  - the same side is lower on at least 3 of every 4 rep pairs;
  - when the angles come from the 3D estimate, the flat camera view shows the same difference on the same side.
- Off-angle views need a bigger gap, and views more than 40° off front-on aren't compared.
- Lowering and lifting speed are only compared when the sides take turns. On a lift done together they are tied, so a big gap there means a misread and nothing is compared.
- **Single-arm and single-leg work.** Concentration curls and other one-arm sets are measured on the working side and kept in the history, so a left set and a right set can be compared across videos. Lunges and split squats aren't compared within a set, because the front and back legs do different jobs.
- **Holds.** Wall sits and other holds show each side's average angle, without calling a difference.
- **Which side is stronger (estimate).** On alternating sets, a side that lifts each rep consistently quicker, or slows down less as the set goes on, is called the likely stronger side. On lifts both sides do together, a side that reaches the top consistently later is the likely weaker one. Each sign has to hold on at least 3 of every 4 rep pairs. A side that is quicker only because it moved through less range doesn't count, and conflicting signs are reported as mixed. Confidence is shown as low or moderate, never high, and the estimate assumes both sides moved the same weight.
- The **Side-to-side balance** table shows both sides and the gap, all from the same paired reps. The **Left vs right history** card tracks range of motion per side across videos.
- When tracking on one side is hidden or unsteady, findings are reported from the other side.
- FormTrackCheck.Ai compares how your two sides moved on video. The stronger-side estimate comes from lifting speed, not force, and none of it is a medical assessment.

**Configure Rig fixes**
- Rotate ⟲/⟳ works again (it did nothing before).
- Hand corrections now carry into 3D angles, and only on the side you corrected; the other side keeps its 3D measurements.
- Undo after Re-track video restores the whole previous analysis.
- Auto-align no longer shifts the frame it's reading from while it blends.
- While the body is out of view, the HUD shows "Not tracked" instead of a frozen angle.
- "Lowering · 0.5×" only shows when the clip is actually slowed.
- The live rig no longer flickers a side on and off when a joint is borderline visible.

**RIG: $19.99/month, with one free analysis instead of a trial**
- RIG stays $19.99/month for everyone. Members are billed from the day they join, and every month until they cancel.
- The 7-day free trial is gone. Instead, anyone can run one free FormTrackCheck.Ai analysis on a video of their own at /rig/try, unlocked with their email: one per email, no card. The video stays on their device.
- Checkout and the welcome email say you're charged $19.99 today. The member portal no longer mentions a trial: someone signed in without a membership sees Join RIG and Try one free analysis.
- **Free analysis leads** on the coach dashboard: each email, when they asked, when they ran the analysis and on which exercise, and whether they became a member. It needs supabase/rig-demo.sql (also in setup-all-in-one.sql).
- Memberships that started on the old trial keep working. They show as active, with the date of their first payment.

**FormTrackCheck.Ai page**
- A page of its own at /perfectform: what FormTrackCheck.Ai measures (joint angles, every rep graded, reps and tempo, left vs right, live while you film, your progress), how it works in three steps, how private it is and how accurate, and everything RIG includes for $19.99/month. You can join from the page or try one free analysis.
- Linked from the menu, the hero, the form analysis section, the RIG section and the footer.

**Terms**
- A new Terms page at /terms: RIG billing and cancelling, the free analysis, coaching prices and the consult deposit, what FormTrackCheck.Ai results are (estimates, not medical advice), health and safety, and your account. Linked from the footer, the RIG section, the FormTrackCheck.Ai page and Privacy.

**Client details and BMI**
- A **Details** card on the coach dashboard and in the member's Account tab: height (cm or ft + in), weight, birth date (age), sex, dominant side, training experience, injuries and limitations, and preferred units.
- BMI from height and the latest weigh-in, with the WHO adult category (none under 20, where growth charts apply) and a note that it's a rough screening number, not a verdict. Weigh-ins are the bodyweight entries in nutrition check-ins, so the card, the check-ins and the bodyweight chart agree.
- The form-video uploader has an optional **Weight used**. Single-arm sets filmed on both sides with a weight show an estimated 1-rep max per side in the left vs right history (an estimate, not a strength test).
- Needs supabase/profile.sql (also in setup-all-in-one.sql).

**Measured more accurately**
- **Lowering and lifting times** run from when the joint starts moving to when it stops, and a small wobble mid-lift no longer cuts a phase short. Against hand timing on the test clips: squat lowering 1.35 s (1.36 s by hand) and lifting 1.07 s (1.04 s); curl lifting within about 0.02 s.
- The live rig counts the last rep of a set (it could miss it before).
- The "momentum" note only appears on curls, triceps work and raises. It was wrongly shown on squats and lunges.
- Lockout angles in the summary and on each rep now agree.
- Left and right stay correctly labelled when the head is pitched down (push-ups filmed head-on, rows).
- A single-arm exercise filmed with both arms one after the other is measured on both arms, instead of saying only the left arm worked.
- The range of motion in the summary and in each side's line now agree.
- Clearer left vs right wording: when only the flat camera view reaches the 10% gap it says so, and "moved evenly" is only used for gaps under 4%.
- **Lunges and split squats:** the depth verdict comes from the front leg, and each set records which leg led. Sets are listed in the Left vs right history by leading leg, with the front leg's range, so a set leading with each leg can be compared.
- **Playback:** the rep verdict sits below the rep counter instead of over it, near-full reps show in amber, and the lockout tick only appears once the lift reaches the top.
- The "why full extension matters" note also appears next to the rep verdicts in the member portal.
- In the Left vs right history, a flagged gap stays highlighted when the Weight × reps column is shown.
- Older analyses saved before both sides were tracked play back without errors.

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
