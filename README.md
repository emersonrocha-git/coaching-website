# Ironroot Coaching website

The website for an online fitness and mindset coaching business: method, programs, coach bio, FAQ and an application form for a free video consult.

"Ironroot Coaching" and "Jordan Hale" are placeholder names.

## How it's built

The whole site is one file, `index.html`, with no build step. Open it in a browser to see it.

## Before launch

- [ ] Replace the business name, coach name, bio and credentials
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
3. To use your own domain, open **Settings → Domains** in the project.

Every push to `main` redeploys the site automatically.
