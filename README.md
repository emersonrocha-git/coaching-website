# MrShoulders.com

The website for an online fitness and mindset coaching business: method, programs, coach bio, FAQ and an application form for a free video consult.

Coach: Emerson Rocha. The bio text, credentials, prices and testimonials are still drafts to replace.

## How it's built

The whole site is one file, `index.html`, with no build step. Open it in a browser to see it.

## Before launch

- [ ] Replace the draft bio and credentials with your own
- [ ] Add a coach photo (it replaces the "Coach photo goes here" box in the "Your coach" section)
- [ ] Set your real prices in the Programs section
- [ ] Replace the three placeholder testimonials with real client quotes, used with permission
- [ ] Connect the application form (below)

## Connect the application form

The form checks the answers, but it doesn't send them anywhere until you connect it:

1. Create a free form at [formspree.io](https://formspree.io) (or any service that accepts JSON posts).
2. Copy the form's endpoint URL, for example `https://formspree.io/f/abcdwxyz`.
3. In `index.html`, find `var FORM_ENDPOINT = "";` near the bottom and paste the URL between the quotes.

Applications then go to your inbox. Until you connect it, the form shows a note saying that nothing was sent.

## Put it online (Vercel, about 5 minutes)

1. Sign in at [vercel.com](https://vercel.com) with **Continue with GitHub**.
2. Click **Add New → Project** and pick the `coaching-website` repository. Leave Framework Preset set to **Other** and click **Deploy**.
3. Connect the domain: in the project open **Settings → Domains**, add `mrshoulders.com`, and let Vercel also add `www.mrshoulders.com`.
4. Vercel then lists the DNS records to create. Add them where you bought MrShoulders.com (usually an **A** record for `mrshoulders.com` and a **CNAME** for `www`). The site goes live once DNS updates, usually within an hour, and Vercel sets up HTTPS on its own.

Every push to `main` redeploys the site automatically.
