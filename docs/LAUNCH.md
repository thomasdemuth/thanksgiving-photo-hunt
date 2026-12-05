# What is left before Skedaddle is live

Everything here needs a person. It is about an hour in total. Do them in this order.

1. **Play one game.** Open https://skedaddle-staging.twmdemuth.workers.dev on your phone, start a Snap Judgment game, and get two or three people to join. Nothing below matters until this works on real phones.
2. **Check the name.** On the USPTO search, open serial 88183663 (Saddle Skedaddle) and read the class 041 text. If it only covers cycling tours, carry on. If it is broad, pick another name before spending money.
3. **Buy the domain.** `skedaddle.games` (about $20 a year). In Cloudflare, add it and attach it to the Worker `skedaddle-staging` under Settings, Domains & Routes.
4. **Email sign-in.** Make a free Resend account, verify the domain, and add two secrets to the Worker: `RESEND_API_KEY` and `EMAIL_FROM` (for example `Skedaddle <hello@skedaddle.games>`).
5. **Payments.** Make a Stripe account. Add two secrets to the Worker: `STRIPE_SECRET_KEY`, and `STRIPE_WEBHOOK_SECRET` from a webhook that points at `https://skedaddle.games/api/stripe/webhook` and listens for `checkout.session.completed`. Until then the app is free for up to 8 players and says passes go on sale soon.
6. **Legal.** Have someone qualified read `public/privacy.html` and `public/terms.html`, then take off the "Draft" notes.

Not needed to launch: a company, a trademark filing, an app store listing.

## What runs by itself

- Games: timer, judging and results run on autopilot.
- Limits: free games stop at 8 players; a pass raises that to 50.
- Clean-up: every day, locations are deleted a day after a game ends, and games and photos after 30 days.
- Passes: Stripe takes the payment and the pass is added without anyone doing anything.

## What does not exist yet

- Three of the five games (Breadcrumbs, Ghosted, Land Grab).
- Photos still live in Cloudflare KV, which is fine for hundreds of games but should move to R2 before thousands.
- Nobody has been told the product exists. `docs/BUSINESS_PLAN.md` section 11 has the marketing plan.
