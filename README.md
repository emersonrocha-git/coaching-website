# Emerson Rocha Performance

emersonrochaperformance.com

The website for an online fitness and mindset coaching business: method, programs, coach bio, FAQ and an application form for a free video consult.

Brand guide: [BRAND.md](BRAND.md). Coach: Emerson Rocha, ISSA Certified Personal Trainer. The site is greyscale by design. Prices and testimonials are still drafts to replace.

## How it's built

No build step. Push to `main` and Vercel redeploys.

What changed in each version: [CHANGELOG.md](CHANGELOG.md). It's private on the website: only the signed-in coach sees it, under **Changelog** in the coach dashboard. **With every release:** add a changelog entry and bump the version in two places in `index.html` (`<meta name="msp-version">` and the `v1.0.0` in the footer).

| Piece | What it does | Where |
| --- | --- | --- |
| Website | The public homepage | `index.html` |
| Log in | One page for everyone: the coach lands on the dashboard, clients on their portal | `login/` → emersonrochaperformance.com/login |
| Client portal | Clients see their workouts, routines, nutrition, goals and form videos | `client/` → emersonrochaperformance.com/client |
| Coach dashboard | You add clients and log everything that shows up in their portal | `coach/` → emersonrochaperformance.com/coach |
| Shared code | Sign-in, views, styles | `app/core.js`, `app/views.js`, `app/styles.css` |
| AI form tracker | Pose tracking that runs in the browser (Google MediaPipe), tracking overlay, slowed negatives | `app/tracker.js`, model in `app/vendor/mediapipe/` |
| Database + sign-in | Supabase. Row-level security: clients see only their own records | `supabase/schema.sql` |
| Public settings | Gives the browser the Supabase address | `api/config.js` |
| Privacy policy | Required because the portal stores health-related data | `privacy.html` |

## Before launch

- [ ] Check the bio wording in the "Your coach" section
- [x] Brian Buckmire approved his quote and photo (2026-12-04). Get each new client's OK before using their name or photo
- [x] Create the Stripe deposit link and add `DEPOSIT_PAYMENT_LINK` in Vercel (below)
- [x] Set up Supabase and add the two Vercel variables (below)
- [x] Put your contact email in `privacy.html` (replace `[CONTACT EMAIL]`)

## Set up the client workflow (about 20 minutes)

### 1. Supabase (database, sign-in, video storage)

1. Create a free account at [supabase.com](https://supabase.com) and click **New project**. Use a strong database password and a US region.
2. Open **SQL Editor → New query**, paste all of `supabase/schema.sql`, and click **Run**.
3. Make yourself the coach: in the SQL editor run this line with your own email:
   `insert into public.coaches (email) values (lower('you@example.com'));`
4. Logins use a password plus an authenticator app. Open **Authentication → Multi-Factor** (or **MFA**) and make sure **TOTP / Authenticator app** is enabled. Leave **Confirm email** on under **Authentication → Providers → Email**: each person confirms their email once when they create their account. The default email templates are fine.
5. Open **Authentication → URL Configuration**: set **Site URL** to `https://emersonrochaperformance.com` and add `https://emersonrochaperformance.com/login/` under **Redirect URLs**.
6. Open **Project Settings → API** and copy the **Project URL** and the **anon public** key.
7. Supabase's built-in email sender is limited to a few emails an hour. Before you have more than a handful of clients, add your own email sender under **Authentication → SMTP Settings** (Resend, Postmark or similar).

### 2. Vercel

In the project's **Settings → Environment Variables**, add `SUPABASE_URL` and `SUPABASE_ANON_KEY` with the two values from step 6, then redeploy.

### 3. Day to day

- **Add a client:** sign in at emersonrochaperformance.com/coach, open **Add a client**, enter their name and email. You can log sessions for them right away.
- **Logging in:** everyone uses emersonrochaperformance.com/login (the **Log in** button in the header).
  - **First time:** tap **Create account**, use the email you were added with, pick a password (10+ characters), and open the confirmation email once. Then scan the QR code with an authenticator app (Google Authenticator, Authy, 1Password) and enter its 6-digit code.
  - **Every time after:** email, password, then the 6-digit code from the app. You land on the dashboard; clients land on their portal.
  - **Lost phone:** in Supabase, open **Authentication → Users**, pick the person, and remove their MFA factor. Next login they scan a new QR code.
  - The database itself refuses every request that hasn't passed the authenticator step, so a stolen password alone opens nothing.
- **Log a session:** pick the client, open **Log workout**, add exercises and sets, and save. It appears in their portal immediately. Drafts are kept on your phone if you get interrupted.
- **Record a set:** on a client's **Form videos** tab, tap **Record a set**. The camera opens full screen; tap the button to start and again to stop. The clip is in that client's profile right away, and the AI tracking is added a few seconds later in the background (a bar at the bottom shows progress). Clients can do the same from **Form check** in their portal, or upload a video they already have.
- **Review:** open a video, watch the tracking with slowed negatives, and write your review. If the tracker couldn't follow a video, it says so and you review it by eye.
- Recordings are 720p, about 10 MB for a 30-second set, which keeps uploads fast and within Supabase's file size limit. The camera needs the live site (HTTPS); it won't open from a local file.

Who can see what is enforced by the database, not the website: you see everything, each client sees only their own records, and anyone else who signs in sees nothing.

### 4. Continue with Google (Gmail login, about 10 minutes)

Google login skips the email confirmation step. Everyone still enters their authenticator code after it.

1. Go to [console.cloud.google.com](https://console.cloud.google.com), create a project called "Emerson Rocha Performance", then open **APIs & Services → OAuth consent screen**. Choose **External**, app name "Emerson Rocha Performance", your email as support and developer contact, and **Publish** the app.
2. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**. Type: **Web application**.
   - **Authorized JavaScript origins:** `https://emersonrochaperformance.com`
   - **Authorized redirect URIs:** the callback URL Supabase shows in the next step (it looks like `https://abcdxyz.supabase.co/auth/v1/callback`).
3. In Supabase, open **Authentication → Sign In / Providers → Google**, turn it on, and paste the **Client ID** and **Client secret** from Google. Save.
4. Clients must use Google with the **same Gmail address** you added them under.

### Messages and notifications

- Clients message you from **Messages** in their portal. You see new ones live: a pop-up, an unread count on the **Messages** button and on that client's tab, and the count in the browser tab title.
- Tap **Turn on notifications** once in the dashboard to also get a browser notification when the dashboard is in a background tab. Clients can do the same for your replies.
- Live delivery uses Supabase Realtime, which `supabase/schema.sql` switches on for messages. Without it, new messages still show up within 20 seconds.
- Notifications need the dashboard open in a browser tab. Phone notifications while the site is closed are a possible next step.

## Demo login

emersonrochaperformance.com/demo runs the real dashboard and portal on sample data stored only in the visitor's browser (no Supabase needed). Tap **Try as coach** or **Try as client**, any password, code **123456**. **Reset demo** in the black bar restores the sample data.

The header's **Log in** button opens the real login. The tour's **Try the live demo** button opens the demo.

## Consult applications and the $50 deposit

Applications from the homepage form save straight into Supabase (no form service needed) and show up under **Applications** in your coach dashboard. After applying, the visitor gets a **Pay $50 deposit** button.

1. In [Stripe](https://dashboard.stripe.com), create a **Payment Link** for a $50 product called "Consult deposit".
2. Copy the link (it looks like `https://buy.stripe.com/...`) and add it in Vercel as `DEPOSIT_PAYMENT_LINK`, then redeploy. The button fills in the applicant's email for you.
3. When a deposit comes in, set that application to **Deposit paid** and email them call times. If they join, take $50 off their first month. If they attend and don't join, refund the deposit from Stripe and mark it **Deposit refunded**. If they miss the call without 24 hours' notice, keep the deposit.

Until `DEPOSIT_PAYMENT_LINK` is set, applications still save, and the confirmation says you'll email them the deposit link.

## Confirmation emails

Every applicant gets an automatic email from noreply@emersonrochaperformance.com (sent by `api/apply.js` through [Resend](https://resend.com)): their application is in, you'll reach out to confirm the consult time, plus the $50 deposit button. The sending key is `RESEND_API_KEY` in Vercel (a sending-only key for this domain). Sent emails and their delivery status are listed in Resend under **Emails**.

## Put it online (Vercel, about 5 minutes)

1. Sign in at [vercel.com](https://vercel.com) with **Continue with GitHub**.
2. Click **Add New → Project** and pick the `coaching-website` repository. Leave Framework Preset set to **Other** and click **Deploy**.
3. Connect the domain: in the project open **Settings → Domains**, add `emersonrochaperformance.com`, and let Vercel also add `www.emersonrochaperformance.com`.
4. Vercel then lists the DNS records to create. Add them where you bought emersonrochaperformance.com (usually an **A** record for `emersonrochaperformance.com` and a **CNAME** for `www`). The site goes live once DNS updates, usually within an hour, and Vercel sets up HTTPS on its own.

Every push to `main` redeploys the site automatically.

## Moving from mrshoulders.com

Keep mrshoulders.com in Vercel (Settings → Domains → Edit → **Redirect to** emersonrochaperformance.com, 308) so old links still work. In Supabase, keep both domains under Redirect URLs until nobody uses the old one.

## Logo

The mark is an "M" drawn as a pair of broad shoulders on long, lean arms. A head sits above it. Files in `logo/`:

- `mark-black.svg`, `mark-white.svg`: the mark for light and dark backgrounds (sharp at any size, for print and merch)
- `profile-light.png`, `profile-dark.png`: 1024 × 1024 profile pictures for Instagram, TikTok and others
- `lockup-light.png`, `lockup-dark.png`: the mark with "Emerson Rocha Performance", for banners and posts

## Private mode ("Coming soon")

While the Vercel env var `SITE_ACCESS_KEY` is set, `middleware.js` shows everyone `coming-soon.html` and blocks the API.
Open `https://emersonrochaperformance.com/?access=<SITE_ACCESS_KEY>` once on each device/browser to see the real site (lasts a year; `?access=off` signs that browser out).
To launch publicly: Vercel → mr-shoulders → Settings → Environment Variables → delete `SITE_ACCESS_KEY` → Deployments → Redeploy.

## FormTrackCheck.ai membership ($19.99/month)

The FormTrackCheck.ai membership is the self-guided membership: logging, goals, habits and the AI form tracker. It used to be called RIG; the name is gone from everything people see, but the code still uses `rig` internally (the `plan = 'rig'` value, `api/rig-*` routes, `rig_demos`, `/rig/try`, `.rig-*` classes and Stripe metadata `product: "rig"`), so leave those as they are. It's $19.99/month for everyone, billed from the day they join and every month until they cancel. There's no free trial. Members cancel from Account → Manage membership and keep access until the end of the month they've paid for. Personalized coaching is a separate product with its own prices.

Flow: email in the homepage `#rig` section → `api/rig-checkout` → Stripe Checkout (charges $19.99 that day) → Stripe calls `api/stripe-webhook` → a `clients` row with `plan = 'rig'` is created and a welcome email is sent → the member creates their login with the same email. Access lasts while the Stripe subscription is active or past_due (enforced in the database by `my_client_id()`; `trialing` still counts, but only old test data has it).

### Free analysis (instead of a trial)

Anyone can try one FormTrackCheck.ai exercise analysis before joining, at emersonrochaperformance.com/rig/try (`rig/try.html`):

- They enter their email first. `api/rig-demo` checks it: members are sent to log in, everyone else gets one free analysis per email.
- The analysis runs on their own device. The video is never uploaded.
- It counts as used only once an analysis succeeds, so a video that fails doesn't use it up.
- One per email is a soft limit: someone with a second email address can try again. That's accepted, since nothing costly runs on the server.
- Each email is saved in the `rig_demos` table (Supabase → Table Editor → `rig_demos`) with when they tried it and which exercise. Only you can read it. If you plan to email these people, say so in `privacy.html` first.

Setup, once:
1. Database: run `supabase/rig.sql` (after `schema.sql`), then `supabase/rig-demo.sql` for the free analysis (it's also in `setup-all-in-one.sql`). Until `rig-demo.sql` is run, /rig/try says the free analysis isn't available yet.
2. Vercel env vars: `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API → service_role; server only, never in the browser), `STRIPE_SECRET_KEY` (sk_live_…) and `STRIPE_WEBHOOK_SECRET` (whsec_…). Optional `STRIPE_RIG_PRICE_ID` (a $19.99/month recurring price, no trial); without it checkout uses $19.99/month directly. Optional `RIG_DEMO_SECRET`: any long random string, used to sign free-analysis links. Without it, a key is derived from `SUPABASE_SERVICE_ROLE_KEY`. Changing either only restarts analyses that are in progress.
3. Stripe → Developers → Webhooks → add endpoint `https://emersonrochaperformance.com/api/stripe-webhook` with events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.
4. Stripe → Settings → Billing → Customer portal: turn on cancel and payment-method updates (used by Account → Manage membership), and set cancellations to happen at the end of the billing period, so members keep access to the end of the paid month.

Until `STRIPE_SECRET_KEY` is set, joining answers "Memberships open soon". The free analysis doesn't need Stripe.

The webhook path is exempt from private mode; it only accepts requests signed with `STRIPE_WEBHOOK_SECRET`. `api/rig-demo` is blocked in private mode like the rest of the API, so /rig/try only works in browsers that have unlocked the site.

Moving a FormTrackCheck.ai member to coaching: Coach dashboard → pick them → Move to coaching (cancels their $19.99 subscription right away; data stays). The rest of the month they paid for isn't refunded automatically; refund it from Stripe if you want to.

## Client details and BMI

Coach dashboard → **Details** tab, and the member's **Account** tab: height (cm or ft + in), weight, birth date (age), sex, dominant side, training experience, injuries and limitations, and preferred units. BMI is shown from height and the latest weigh-in with the WHO adult category (no adult category under 20, where growth charts apply) and always with the note that it's a light suggestion, not a verdict. Weigh-ins are the bodyweight entries in nutrition check-ins, so the card, the check-ins and the bodyweight chart agree. The form-video uploader asks only for the exercise (what to measure and a target angle sit under **Configure**); the weight used can be added on the video afterwards. Left vs right comparison was removed in 1.23.

Setup, once: run `supabase/profile.sql` in the Supabase SQL editor (after `schema.sql` and `rig.sql`; it's also in `setup-all-in-one.sql`). Until it's run, the Details card can't save but everything else keeps working, and videos save without the weight.

## Program builder (FormTrackCheck.ai)

Members and coaching clients answer 5 quick questions in the portal's **Routines** tab (goal, days a week, minutes a session, equipment, anything to add). `api/program.js` sends the answers, with their training experience, age, sex and injuries from the Details card (never their name or email), to Anthropic's Claude (Opus 5.5). Claude writes a program built on the 7 major movements from the exercise list in `api/_program.js`. Every program is checked before it's saved: the right number of days, listed exercises only, sane sets and reps, and each session trimmed to the time they picked. It's saved as their routines, one per training day, and replaces the last program the builder wrote. Emerson's own routines are never touched. For coaching clients the program shows up in the coach dashboard's **Routines** tab, labelled with their answers; save a change and it becomes your routine. A build takes a minute or two and costs a few cents on your Anthropic account.

Limits: 3 saved programs per member per 24 hours, and 6 tries (failed builds count too). Only members with a live membership can build; the coach can't.

Coach review: on coaching plans every form video also gets Emerson's review within 24 hours, unless the client turns it off for that video. Videos with review turned off don't appear in **To review**.

Setup, once:
1. Anthropic: create an API key at console.anthropic.com (Settings → API keys) and add it in Vercel → mr-shoulders → Settings → Environment Variables as `ANTHROPIC_API_KEY` (Production), then redeploy. Until it's set, the builder says it isn't switched on yet. Set a monthly spend limit in the Anthropic Console (Settings → Limits) as a backstop.
2. Database: run `supabase/program.sql` in the Supabase SQL editor (after `schema.sql` and `rig.sql`; it's also in `setup-all-in-one.sql`). It keeps a row per build attempt (Table Editor → `program_builds`), so failed builds count toward the daily limit and two requests at once can't slip past it. Until it's run, the builder still works and counts saved programs only.
