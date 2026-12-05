# SameSpot: business and build plan

Working name: **SameSpot** (see section 3). Written 5 December 2026. Everything here is a recommendation with a default chosen, so work can proceed; the decisions that are yours are collected in section 14.

Contents: 1 Summary · 2 What we have today · 3 Name · 4 Logo and brand · 5 Customers · 6 Competition · 7 Pricing · 8 Product roadmap (what gets coded) · 9 Website · 10 Marketing · 11 Automation · 12 Legal, privacy, safety · 13 Money · 14 Open questions · 15 Calendar · 16 Sources

---

## 1. Summary

**The product.** A host takes photos around a neighborhood, park, campus or office. Teams get those photos on their phones and race to stand in the *same spot* each one was taken from and send a picture back. GPS quietly judges every answer, nobody sees scores during the game, and the host reveals the results on a TV at the end like a game show.

**Why it can be a business.**

- The game already works and has been played by a real family. The hard parts (GPS judging with a close-call queue, iPhone HEIC photos, location-permission help, random teams, the TV reveal) are built.
- No app to install. Players scan a QR code. Every competitor found in an app-store search requires an install.
- The mechanic is different. Other scavenger hunt apps are lists of text missions ("take a photo with a stranger"). This is "find where this exact photo was taken", which needs no writing from the host and works for ages 6 to 80.
- It costs almost nothing to run (under 5 cents a game), so a $19 event pass is about 95% margin.
- Each game shows the product to 10 to 40 people, most of whom host something themselves within a year.

**The business in one line.** Self-serve, pay-per-event, no sales calls: free for small games, **$19** for a party, **$49** for a big event, **$99/year** for people who host often, **$299** for organizations.

**The plan in one line.** Turn the single family game into a multi-host product in December, let people play free over the holidays to collect photos and testimonials, turn on payments in January, and make Easter (28 March 2027) the first paid season and Thanksgiving 2027 the big one.

**What is needed from you.** About ten decisions (section 14), roughly two hours of account setup that only a person can do (company, bank, Stripe, domain), and about 30 minutes a week approving what the automation queues up.

---

## 2. What we have today

| Area | State |
|---|---|
| Player web app | Done. Join by QR, lobby, how-to-play cards, send photo + location, outside-area warning, messages from host. |
| Host ("admin") app | Done. Phone-first. Photos, play area, home base, teams, live map, judge queue, messages, TV controls, photo sets. |
| TV screen | Done. Lobby with QR, live map, no-spoiler mode, animated results reveal, how-to-play demo. |
| Stack | One Cloudflare Worker (1,058 lines), D1 database, KV for photos, plain JavaScript, no framework. 6,600 lines total. |
| Tests | Five scripts that run against a local server. No CI. |

**What stops it being a product** (all addressed in section 8):

1. **One game for the whole world.** The server always loads "the newest game" (`src/worker.js:214` and `:474`). There is no notion of separate hosts or separate games running at once.
2. **One shared host password** set as a server secret. No sign-up.
3. **No payments, no limits, no plans.**
4. **Family-specific wording and defaults.** The turkey icon, "Dad" in the copy, and a default play area that is a hard-coded block of the West Village in Manhattan (`src/worker.js:23`).
5. **Photos stored in KV**, which is the wrong store at volume (25 MB limit, pricier). R2 is the right one; the README already notes this.
6. **Map tiles come from OpenStreetMap's free servers**, whose usage policy does not allow a commercial product to lean on them.
7. **No data-retention rules.** Player locations and photos are kept forever.
8. **No landing page, terms, privacy policy, emails, analytics or error alerts.**

The good news: every table already carries a `game_id`, so item 1 is a contained change, not a rewrite.

---

## 3. Name

**Recommendation: SameSpot.**

It says the mechanic in two words (stand in the same spot), it is easy to say out loud at a party ("we're playing SameSpot"), it is not tied to one holiday, and it is not tied to photos only, which leaves room for later game modes.

| Name | Domain checked 5 Dec 2026 | Notes |
|---|---|---|
| **SameSpot** | **samespot.app available ($30/yr)**, playsamespot.com available ($10), samespot.games available ($20). samespot.com is taken. | Recommended. A web search found no app, game or company using the name. |
| MatchTheShot | matchtheshot.com available ($10) | Very clear, good for search, but long and reads like a golf or basketball product. Good tagline material instead. |
| Spot the Hunt | spotthehunt.com available ($10) | Friendly, but word order is odd and "hunt" pulls toward hunting. |
| SnapSpot Hunt | snapspothunt.com available ($10) | "Snap" sits close to Snapchat. |
| Photo Hunt (current) | not checked | Generic, cannot be protected, and "Photo Hunt" is a well-known bar arcade game. |
| Rejected because the .com and alternatives were taken | standhere, stoodhere, findthisspot, spothunt, exactspot, hunthere, findtheframe, spotreveal, wherewasthis | |

**Domains to buy** (about $60 for the first year):

- `samespot.app` as the main address. `.app` forces HTTPS, is short for typing a join link, and reads well on a QR poster.
- `playsamespot.com` as a redirect, for people who assume `.com` and for email sending.
- Optional: `samespot.games`.

**Before committing** (things I could not check from here):

- A USPTO trademark search for "SameSpot" in classes 9, 41 and 42 at tmsearch.uspto.gov. Ten minutes.
- Handles: `@samespot` or `@playsamespot` on Instagram, TikTok, YouTube, Facebook. Use `playsamespot` everywhere if `samespot` is gone on any of them, so all handles match.
- Whether the owner of samespot.com is an active business in a related field.

**Naming inside the product.** A game is a "hunt". The person running it is the "host" (replaces "admin"). The pictures to find are "spots". What a team sends back is a "find". The end is "the reveal". The big screen is "the TV".

**Taglines.**

- Primary: **Find the spot. Match the shot.**
- For the landing page headline: "The photo scavenger hunt where you have to stand exactly here."
- For hosts: "Take ten photos. We run the rest."

---

## 4. Logo and brand

Files are in `brand/`. Open `brand/brand-board.html` to see them together.

**The mark.** An orange disc with four white corner brackets and a white dot in the middle. The brackets are a camera viewfinder; the dot is the spot you stand on. The disc is the same shape as the subway-line bullets the app's look is already based on, and it works as a map pin head, an app icon and a favicon without changes.

| File | Use |
|---|---|
| `logo-mark.svg` | Favicon, social avatar, map pins, loading screen |
| `logo-mark-ink.svg` | One-color contexts, dark-on-light print |
| `logo-lockup.svg` | Website header, emails, documents |
| `logo-lockup-reverse.svg` | On dark or photo backgrounds (the TV) |
| `app-icon.svg` | Home-screen icon, 512 px square (full bleed, the phone rounds the corners) |

**Rules.** Clear space around the logo equal to the dot's diameter. Minimum size 16 px for the mark, 90 px wide for the lockup. Never recolor the disc except orange or ink. Never put the orange disc on an orange background; use the ink version.

**Color.** Kept from the existing app so nothing needs redesigning.

| Name | Hex | Use |
|---|---|---|
| Spot orange | `#e8590c` | Logo, primary buttons, the one accent |
| Ink | `#111111` | Text, TV background |
| Paper | `#f7f5f0` | Page background |
| White | `#ffffff` | Cards |
| Line | `#d6d6d6` | Borders |
| Muted | `#666666` | Secondary text |
| Easy / Medium / Hard | `#00933c` / `#fccc0a` / `#ee352e` | Difficulty only |
| Team colors | Red `#ee352e`, Blue `#0039a6`, Green `#00933c`, Orange `#e8590c`, Purple `#6f42c1`, Yellow `#d4a106`, Teal `#0f8b8d`, Pink `#d63384` | Teams only |

One caution: team Orange is the same as the brand orange. Rename and recolor that team to Amber `#f59f00` so a team is never mistaken for the product's own buttons.

**Type.** Helvetica Neue, falling back to Helvetica and Arial. System fonts only: nothing to download, nothing to license, instant on a phone with weak signal. Four sizes, already defined in `public/style.css`. The wordmark is weight 800 with tight spacing; for print and merchandise, convert the wordmark text to outlines once the name is final.

**Look.** Transit signage: flat color, thick type, plain rectangles, 6 px corners, no gradients, no shadows, no illustrations of cartoon characters. Photography does the emotional work: real families and real streets.

**Voice.** Short sentences. Says what happens. Written for a ten-year-old and a grandparent at once. No exclamation marks except at the reveal. "Sent" not "Submission received". "You're outside the game area" not "Geofence violation". The existing app copy is the reference.

**Themes.** Holidays become optional skins, not the brand: an emoji and one accent word per theme (Thanksgiving 🦃, Winter ❄️, Easter 🐣, Halloween 🎃, Birthday 🎂, Reunion, Field Day, Team Day). The host picks one when creating a hunt; default is none.

---

## 5. Customers

Ranked by how well the product fits today and how cheaply they can be reached.

| # | Who | When they need it | What they pay now | Plan |
|---|---|---|---|---|
| 1 | **Family hosts**: the person who organizes Thanksgiving, Easter, reunions, the cousin weekend | 6 to 8 fixed dates a year | Nothing, or a printable from Etsy ($3 to $8) | Free, then Party $19 |
| 2 | **Birthday parents**, kids 7 to 14 | Year-round | $200 to $500 on a party venue; $20 to $40 on games | Party $19 |
| 3 | **Teachers, camp and youth-group leaders, scout leaders** | Field day, orientation, end of term, every week at camp | Often a free educator plan elsewhere | Host Pass $99/yr |
| 4 | **Neighborhood and community organizers**: block parties, HOAs, churches, libraries, running clubs | Spring to fall | Little | Big Event $49 |
| 5 | **Bachelorette, wedding-weekend and friend-trip planners** | Year-round, peaks spring to fall | $15 to $40 per person on city hunts | Party $19 or Big Event $49 |
| 6 | **Companies and universities**: offsites, onboarding, orientation week | Year-round, peaks Sep and Jan | $400 to $1,200 per event | Organization $299 |
| 7 | **Towns, museums, business districts** wanting a public hunt | Festivals | Agencies | Later. Needs a public always-on mode. |

**Start with 1 and 2.** They match what is built, they decide alone in minutes with a card, and their events are full of other future hosts. Group 3 is the first subscription. Group 6 has the most money per sale, but they expect invoices, branding and security answers; serve them through the same self-serve checkout at a higher price and do not build a sales process.

**The buyer's real problem.** "I have twenty people of all ages in one place for an afternoon and I need something everyone can do together that isn't a screen on the couch." The promise is: 15 minutes to set up, 60 to 90 minutes of everyone outside, and one loud moment at the end.

---

## 6. Competition

Prices below come from third-party trackers and reseller listings and they disagree with each other; treat them as rough and re-check before quoting any of them publicly.

| Competitor | What it is | Price seen | Where SameSpot differs |
|---|---|---|---|
| Goosechase (owned by Kahoot) | Mission-list hunts for companies and schools. App install. | Free for 3 teams. A single paid event was tracked at $199, raised to $399 in April 2026, then moved to a slider by participant count. Older support pages list $499 for 100 people. | No install, a fraction of the price, built for families first. |
| Scavify | Corporate hunts and engagement. App install. | Quote only; one review site says from about $1,080 per event. | Self-serve with public prices. |
| Eventzee, Loquiz, Actionbound, Locatify | Builders for events, schools and tourism. App install. | Quote or subscription. | Zero writing: photos are the clues. |
| Let's Roam and similar | Pre-made city hunts sold per ticket. | About $12 to $15 per person. | Your own place and your own photos, one price for the whole group. |
| HuntMob, Snapling, PlaySnapGo and other small apps | Consumer photo hunts. App install. Host approves every photo by hand. | Free or cheap. | GPS judges automatically; the TV reveal. |
| Etsy printables | Paper lists. | $3 to $8. | Live map, automatic scoring, the reveal. |

**Position.** Not "a cheaper Goosechase". SameSpot is *the photo-matching hunt*: one mechanic, done well, no install, with a game-show ending. That is a category of one today; I found no product that combines find-the-photo's-spot, GPS judging and no install.

**What competitors could copy.** All of it, in a few months. The defenses are speed, the family niche they ignore, search rankings earned early (section 10), and a library of ready-made hunts.

---

## 7. Pricing

One-time passes, because most hosts run one or two events a year and resent subscriptions for that.

| Plan | Price | Limits | For |
|---|---|---|---|
| **Free** | $0 | 1 hunt at a time, up to 8 players, up to 6 spots, results on phones (no TV reveal) | Trying it in the yard. Small families play free forever, which is marketing. |
| **Party** | **$19** per hunt | Up to 30 players, 30 spots, TV reveal, photo recap page for 30 days | Family holidays, birthdays |
| **Big Event** | **$49** per hunt | Up to 100 players, co-hosts, recap for 90 days | Reunions, block parties, weddings, school events |
| **Host Pass** | **$99** per year | Unlimited hunts of up to 40 players, saved photo sets, themes | Teachers, camps, youth groups, the family that plays every holiday |
| **Organization** | **$299** per hunt, or $999 per year | Up to 300 players, your logo on the TV and recap, invoice and receipt, data deleted on request | Companies, universities |

Details:

- A pass is used up when the host presses Start, not when it is bought. "Reset and play again" on the same day is free.
- Money-back if the game didn't work, no questions, within 7 days (automated, section 11).
- Launch offer for the first season: Party at $9 with code `FIRST`.
- Teachers: Host Pass free for the first year for anyone with a school email, in exchange for a testimonial. Schools are how Goosechase spread.
- Prices end in 9 and are whole dollars. No per-player pricing; it makes hosts do arithmetic.
- Revisit after 100 paid hunts. The likeliest change is Party going to $24 or $29.

**Why a free plan with real limits.** The player cap (8) is the lever: almost every event worth paying for has more than 8 people, and the host discovers that while inviting people, before the game, when $19 is an easy yes.

---

## 8. Product roadmap: what gets coded

Sizes: S is under a day of agent work, M is one to two days, L is three to five. Each milestone ends deployable.

### M0. Foundations (S)

- Rename "admin" to "host" in copy; remove the turkey and "Dad" from defaults; move holiday flavor into themes.
- GitHub Actions: run the test scripts against a local Worker on every push; deploy to a staging Worker on merge to `main`; deploy to production on a tagged release; apply database migrations automatically.
- A numbered migration runner so nobody applies SQL files by hand.
- Staging and production as separate Workers and databases.

### M1. Many hosts, many hunts (L). The main change.

- **Host accounts by email link.** No passwords: enter an email, tap the link. Tables: `hosts`, `host_login_tokens`, `host_sessions`. The existing invite and session code is reused for co-hosts.
- **Hunts belong to hosts.** Add `host_id` to `games` and `photo_sets`. Replace the two "newest game" lookups with a lookup by join code (for joining and the TV) or by the player's token (for everything after joining).
- **Join codes and links.** A 4-letter code, no confusing letters, unique among live hunts: `samespot.app/KQRT`. The QR code encodes that. The TV is `samespot.app/tv/KQRT`.
- **Host dashboard** at `/host`: list of hunts, "New hunt", duplicate, delete.
- **Create-a-hunt wizard**: name and theme, then "walk around and take your photos", then the play area drawn automatically around the photos' locations with a margin (replaces the hard-coded Manhattan block), then home base at the host's current location, then teams, then a share screen with the QR.
- **Co-hosts** per hunt (the current "admins" feature, scoped to one hunt).
- Every host endpoint checks that the hunt belongs to the signed-in host. A test proves host A cannot read or change host B's hunt.

### M2. Production hardening (M)

- Photos move from KV to R2, with a one-time copy script.
- Photos shrink in the browser before upload (longest side 2,000 px) to save data on weak signal.
- Map tiles from a provider that allows commercial use (Stadia Maps, MapTiler, or self-hosted Protomaps on R2).
- Limits: sign-up and join rate limits, Cloudflare Turnstile on the email form, upload size and type checks, player caps enforced on the server.
- **Retention job** (daily): location trails deleted 24 hours after a hunt ends; players' photos deleted when the recap expires; abandoned hunts deleted after 90 days.
- "Delete this hunt and everything in it now" button for hosts.
- Error alerts to email; uptime check; a status page.
- A load test: 20 hunts of 30 players at once.

### M3. Payments (M)

- Stripe Checkout for passes and the Host Pass; Stripe Tax on; customer portal for receipts and cancelling.
- Webhook sets the plan on the hunt or host. Server enforces the caps.
- Upgrade prompts at the natural moments: the 9th player tries to join; the host taps "TV reveal" on Free.
- Promo codes. Automatic refund rule.
- Emails: receipt, "your hunt is ready", "your recap is ready".

### M4. The parts that sell it (M)

- **Recap page**: after the reveal, a shareable page with the final scores, every spot beside each team's attempt, and "Save all photos". Private link, expires by plan. Footer: "Host your own hunt, free."
- **End-of-game screen on every player's phone**: scores, the recap link, and "Host your own".
- **"Email me the photos"**: an optional field for adults at the end. This is the only place a player's email is ever asked for.
- **Themes.**
- **Demo hunt**: a fake game anyone can watch from the landing page, showing the phone, the host view and the TV reveal, using the existing how-to-play animation.
- Post-game two-question survey for the host (would you play again; what went wrong).

### M5. Less work for the host (L)

- **Scout mode**: the host walks the route with the phone, taps once per photo; location, order and a suggested difficulty are filled in. Offline-tolerant.
- **Photo coach**: Claude looks at each hunt photo and warns "this could be anywhere, add a landmark" or "a face is visible", and suggests a hint line. A few cents per hunt.
- **Hunt library**: hosts can publish a hunt for a public place (a park, a downtown, a campus) for others to reuse. Each one is also a search landing page.
- **Instant hunt** (research first): build a hunt for any address from street-level imagery. Mapillary's imagery is openly licensed with attribution; confirm the license terms and image quality before promising this. Google Street View's terms do not allow this use.
- Printable kit: QR poster, rules sheet, winner certificates as one PDF.

### M6. Later

- Installable home-screen app with offline queueing of finds.
- Live updates over Durable Objects instead of polling, if scale needs it.
- Spanish, then French and German.
- Other modes: riddle clues, "then and now" with old photos, always-on public hunts for towns and museums.
- Organization features: logo upload, single sign-on, export.

**Order and dependencies.** M0 → M1 → M2 → free public beta. M3 → paid launch. M4 runs alongside M3. M5 after launch, in the order usage data says.

---

## 9. Website

A draft of the home page is at `site/index.html`.

**Structure.** One domain. Marketing pages are static files served by the same Worker; the game is at `/KQRT`, the host area at `/host`.

| Page | Purpose |
|---|---|
| `/` | Headline, 20-second demo video, how it works in three steps, the reveal, occasions, pricing, questions, "Start a free hunt" |
| `/pricing` | The table from section 7, questions about refunds and limits |
| `/how-it-works` | For hosts: a full walkthrough with screenshots |
| `/demo` | The watchable fake game |
| `/for/thanksgiving`, `/for/easter`, `/for/birthday-parties`, `/for/family-reunions`, `/for/team-building`, `/for/classrooms`, `/for/camps`, `/for/bachelorette`, `/for/block-parties`, `/for/halloween`, `/for/christmas` | One page per occasion, each with its own photos, a sample spot list and a themed call to action |
| `/ideas/…` | Articles (section 10) |
| `/hunts/…` | The public hunt library, when M5 ships |
| `/help` | Help center: location not working, iPhone photos, TV setup, refunds |
| `/safety` | How to run a safe hunt; what data is kept |
| `/terms`, `/privacy` | Legal |
| `/about` | The Thanksgiving story, with the real photos |

**Home page copy.**

- Headline: **Find the spot. Match the shot.**
- Sub-headline: "A photo scavenger hunt for your family, your party or your team. You take the photos. They race to stand in the same spots. Results stay secret until the big reveal."
- Button: **Start a free hunt**. Under it: "No app to install. Free for up to 8 players."
- Three steps: "1. Take your photos. Walk around and snap 10 spots. 2. Everyone scans to join. Teams race to find each spot and send a photo from it. 3. Reveal the winner. Scores stay hidden until you show them on the TV."
- Proof: one real quote and one real photo from Thanksgiving 2026 (needs your permission and the family's).

**Technical.** Static HTML and CSS, no framework, under 100 KB before images, system fonts. Open Graph image and description on every page. `sitemap.xml`, `robots.txt`, structured data for the product and the questions. Cloudflare Web Analytics (no cookies, so no cookie banner). Five events tracked: visited, started sign-up, created a hunt, started a hunt, paid.

---

## 10. Marketing

Budget assumption: $0 to $300 a month until paid hunts cover more. Everything below is designed to be produced by automation and approved by you in batches.

### The loop that matters most

Every hunt puts the product in front of 10 to 40 people at their happiest moment with it. So: the brand is on the join screen, the TV lobby and the reveal; the recap page gets shared in the family chat; every player's last screen says "Host your own hunt, free". Measure how many new hosts first arrived as players. If each paid hunt produces even 0.3 new hosts, growth compounds without ads.

### Search (the main channel)

People search by occasion: "thanksgiving scavenger hunt", "family reunion games", "scavenger hunt ideas for teens", "outdoor birthday party games for 10 year olds", "team building scavenger hunt". They search 3 to 6 weeks before the date.

- The `/for/…` pages, one per occasion.
- 40 articles in the first three months, two to three a week after: "25 photo scavenger hunt ideas for [occasion]", "How to run a scavenger hunt for [age]", "Scavenger hunt in [city]: 12 spots to use". Each ends with a ready-to-use spot list and the button.
- Free printables (a paper spot list, certificates) in exchange for an email. Printables are what people search for; the email lets us say "next time, try it live".
- Publish each seasonal page 10 weeks before its date and refresh it yearly at the same address.

### Short video

The reveal is naturally filmable: a room of people shouting at a TV. TikTok, Instagram Reels, YouTube Shorts, Facebook.

- Three formats: the reveal reaction; "can you find this spot?" (show a hunt photo, cut to the team finding it); host's-eye setup in 30 seconds.
- Needs real footage. Film every hunt you run; ask beta hosts for clips in exchange for a free pass.
- Three posts a week, scheduled in batches.

### Communities, by hand at first

Facebook groups for party planning, homeschooling, scout leaders and PTA; Reddit (r/Parenting, r/familyreunion, r/Teachers, r/summercamp) following each community's rules about self-promotion; Nextdoor for a local hunt. One genuine post per community, around the relevant season, from your own account. This cannot and should not be automated.

### Email

Lists: hosts, players who asked for photos, printable downloaders. Sequences:

- New host: welcome → "take your photos" nudge at day 2 if no hunt → tips the day before their hunt.
- After a hunt: recap link → survey → review request to happy hosts → "next occasion" 3 weeks before the next holiday.
- Seasonal: one email 4 weeks and one 10 days before each holiday on the calendar.

### Partnerships and press

- Teachers and camps: the free first-year Host Pass.
- 20 family, parenting and party-idea bloggers: a free Big Event pass and the story. Local news loves "local dad's Thanksgiving game becomes an app" in mid-November.
- Product Hunt and Hacker News ("Show HN") at paid launch: small, but they produce the first backlinks.
- A referral code for every host: give $5 off, get a free Party pass.

### Paid ads

Not until the free channels show a conversion rate. Then test $10 a day on search ads for exact occasion phrases in the four weeks before each holiday, and stop anything where a paid hunt costs more than $8 to acquire.

### Seasonal calendar

| When | Push |
|---|---|
| Dec 2026 | Free beta: Christmas and New Year gatherings |
| Jan to Feb | Valentine's and "galentine's" parties, winter birthday parties, company kickoffs |
| Mar | **Easter, 28 Mar 2027**: first paid season |
| Apr to Jun | School field days, end-of-year, Mother's and Father's Day, graduation parties, bachelorettes |
| Jun to Aug | Camps, family reunions, 4th of July, block parties |
| Sep to Oct | Orientation weeks, company offsites, Halloween |
| Nov | **Thanksgiving 2027**: the anniversary and the biggest push |
| Dec | Christmas, New Year |

### Numbers to watch

Visitors → sign-ups → hunts created → hunts started → hunts paid. Players per hunt. New hosts who were players first. Host survey score. Refund rate. One weekly email with these (section 11).

---

## 11. Automation

The goal: the business runs itself day to day, and you spend about 30 minutes a week approving things and answering what the machines escalate.

| Function | How it runs | Trigger | Your part |
|---|---|---|---|
| Sign-up, hunts, limits | The product | Self-serve | None |
| Payments, receipts, sales tax | Stripe Checkout, Stripe Tax, customer portal | Self-serve | None |
| Refunds | Rule in the Worker: refund automatically if asked within 7 days. Anything else goes to the support queue. | Host taps "Request refund" | Rare exceptions |
| Chargebacks and fraud | Stripe Radar | Automatic | Rare |
| Transactional email | Resend (or Cloudflare's email service), sent by the Worker | Product events | None |
| Marketing email sequences | Same provider's automations, written once | Sign-up, hunt ended, date-based | Approve copy once per season |
| Deploys | GitHub Actions: tests, staging, production, migrations | Merge to `main` / tag | None |
| Dependency and security updates | Dependabot plus a weekly Claude task that opens a pull request and runs tests | Weekly | Merge |
| Errors and uptime | Cloudflare observability, alert emails, an external uptime check | Automatic | Read alerts |
| Bug triage | A scheduled Claude task reads the week's errors and survey complaints and opens issues or fix pull requests | Weekly | Review pull requests |
| Data deletion | Daily cron in the Worker | Daily | None |
| Support, first line | Help center, plus an answer box on `/help` backed by Claude (the small, cheap model) that answers only from the help articles | Host asks | None |
| Support, second line | Email to `help@`; a Claude task drafts replies into your Gmail drafts | Each morning | Read and send, about 5 minutes |
| Articles | A scheduled Claude task writes two or three drafts a week from a keyword list into pull requests | Weekly | Skim and merge |
| Occasion pages | Generated from one template and a data file | When a row is added | None |
| Social posts | A Claude task drafts captions and cuts for the week's clips; Postiz schedules them to every network | Weekly | Approve the queue; supply footage |
| Open Graph images, QR posters, certificates | Generated by the Worker from templates | On demand | None |
| Recap pages | The product | Hunt ends | None |
| Review and testimonial requests | Email to hosts who answered the survey positively | 2 days after a hunt | Pick which to feature |
| Weekly numbers | A Claude task pulls Stripe, the database and analytics into one email | Monday | Read |
| Bookkeeping | Stripe syncs to QuickBooks or Xero; a monthly Claude task reconciles and flags oddities | Monthly | Glance; hand to an accountant yearly |
| Photo coach, hint writing | Claude, inside the product | Host adds a photo | None |

**What cannot be automated.** Forming the company and opening the bank account. Stripe identity verification. Buying the domain. Creating the social accounts. Filming real games. Posting in communities as yourself. Deciding prices. Anything a lawyer or accountant must sign.

**Guardrails on the automation.** Nothing is published or sent to customers without either a rule you set once or your approval in a queue. Automated tasks get the narrowest access that works: the article writer can open pull requests but not deploy; the support drafter can write drafts but not send. Every automated refund and email is logged.

**Running cost of the automation.** Roughly $20 to $60 a month at the start (section 13).

---

## 12. Legal, privacy, safety

Not legal advice. Budget one paid hour with a lawyer to review the terms and privacy policy before taking money.

**Company.** A single-member LLC in your home state, an EIN, a business bank account. Stripe needs these. Keep business money separate from day one.

**Children.** Many players will be under 13. The design keeps the product out of trouble:

- Players have no accounts. They type a first name or nickname. No email, no phone number, no birthday.
- The account holder and payer is always an adult host, who invites the players and supervises.
- No advertising and no third-party trackers anywhere in the player or TV screens.
- The terms say hosts must be 18 or older and are responsible for supervising minors and getting parents' permission.
- Have the lawyer confirm how US children's-privacy law (COPPA) applies to location and photos here, and what a school needs (schools often ask for a student-data agreement).

**Location and photos.**

- Location is collected only while a hunt is live, used only for the game, shown only to the host, teammates and (if the host turns it on) the TV.
- Trails deleted 24 hours after the hunt ends. Photos deleted when the recap expires. Hosts can delete everything immediately.
- Photos are private to the hunt. Recap pages have unguessable links and are not indexed by search engines.
- Never sold, never used for ads. Say this in plain words on the join screen: "Your location is used only for this game and deleted tomorrow."
- European visitors: the same rules satisfy most of GDPR; add a contact for data requests. Do not market to Europe until the lawyer has looked.

**Physical safety.** People will be walking around looking at phones.

- A safety screen in how-to-play: stay on sidewalks, cross at crossings, no running across streets, stay with your team, kids stay with an adult, no private property, be back by the end time.
- The play-area boundary and "you're outside" warning already exist; keep them on by default.
- Host checklist before Start: "Every spot is on public ground. No spot requires crossing a busy road. Every team with kids has an adult."
- Terms: the host is responsible for choosing safe spots and supervising; liability is limited.
- General liability insurance once revenue justifies it (roughly $400 to $800 a year).

**Content.** Hosts and players upload photos. Terms forbid illegal content; a "report this hunt" link goes to the support queue; Cloudflare's scanning tool for child-abuse imagery is turned on for the photo store. Hunts are private, which keeps this risk small.

**Licenses.** The iPhone photo converter is under the LGPL: keep it as a separate, unmodified file with its license notice (it already is). Leaflet and the QR and EXIF libraries are permissively licensed. Add a `/licenses` page. Map data needs the OpenStreetMap credit shown on every map.

**Trademark.** After the search in section 3 comes back clean, file "SameSpot" yourself with the USPTO (about $350 per class) once there is revenue.

---

## 13. Money

**Cost to run one 30-player, 90-minute hunt.** About 40,000 small requests, 150 photos, a few database writes: under $0.05 on Cloudflare. Card fees on $19 are about $0.85. Margin about 95%.

**Fixed costs, first year.**

| Item | Cost |
|---|---|
| Domains | $60 |
| Cloudflare Workers paid plan | $60 ($5/month) |
| Email sending | $0 to $240 |
| Map tiles | $0 to $240 |
| Social scheduler | $0 to $350 |
| Claude for automation and in-product features | $240 to $720 |
| LLC and registered paperwork | $100 to $800, by state |
| Lawyer, one hour | $300 to $500 |
| Trademark, optional | $350 |
| **Total** | **about $1,100 to $3,300** |

**Three pictures of year one.** These are illustrations built on assumptions, not forecasts; nobody knows the conversion rates until real hosts arrive.

| | Cautious | Middle | Good |
|---|---|---|---|
| Hunts started | 1,000 | 6,000 | 25,000 |
| Share that pay | 15% | 20% | 20% |
| Paid hunts | 150 | 1,200 | 5,000 |
| Average pass | $22 | $25 | $27 |
| Host Pass subscribers | 10 | 80 | 400 |
| Organization sales | 0 | 10 | 60 |
| **Revenue** | **about $4,300** | **about $41,000** | **about $193,000** |

The cautious case covers its costs. The middle case needs about 500 hunts started a month on average, concentrated around holidays, which is what ranking on the first page for a handful of occasion searches would bring.

**When to reconsider.** If, after Easter and the summer, fewer than 10% of hosts whose hunts had more than 8 people paid, the price or the free limit is wrong: test before building more. If hosts sign up but do not start hunts, setup is too hard: move Scout mode and the hunt library forward.

---

## 14. Open questions

Each has the default I will use if you don't say otherwise.

**Decisions**

1. **Name.** Default: SameSpot, on `samespot.app`.
2. **Who first.** Default: families and parties first, teachers second, companies through self-serve only.
3. **Prices.** Default: the table in section 7.
4. **Your goal.** A side income that runs itself, or a company you would work on full time or raise money for? Default: a self-running side business, which is what this plan is sized for.
5. **Launch timing.** Default: free beta before Christmas, payments in January, Easter as the first paid season.
6. **Your time and budget.** Default: about 30 minutes a week and up to $300 a month.

**Facts I need**

7. Which state will the LLC be in, and do you already have a company?
8. Do you have photos or video from Thanksgiving 2026, and will the family allow some on the website (faces of adults only, or none)?
9. Is anyone else involved (a co-founder, the family member who ran it) who should have a share or a say?
10. Should the original family game keep working at its current address during the rebuild? Default: yes, untouched, until the new version has run a real game.

**Access I need, when you are ready**

11. Cloudflare: authorize the Cloudflare connector, or add an API token to this environment, so staging and production can be deployed from here.
12. Stripe: create the account and authorize the Stripe connector.
13. The domain, bought by you (Cloudflare Registrar is cheapest and keeps everything in one place).
14. An email-sending account (Resend) once the domain exists.

---

## 15. Calendar

| When | What | Who |
|---|---|---|
| This week | Answer section 14. Buy domains. Trademark and handle checks. Start the LLC. | You |
| This week | M0 foundations | Built here |
| By about 20 Dec | M1 many hosts + M2 essentials (R2, limits, retention). Free beta open. | Built here |
| Christmas to New Year | 5 to 20 real families play free. Collect clips, quotes, bugs. | You invite; product collects |
| January | M3 payments. M4 recap, demo, themes. Website live. Terms reviewed. | Built here; you do Stripe and the lawyer |
| Late January | Paid launch. Product Hunt, Show HN, 20 bloggers. Article engine on. | Automated + you approve |
| February | Easter pages and emails. Teacher program. | Automated |
| March | Easter season. First real numbers. Price review. | You decide |
| April to August | M5 in the order the data says. School, camp and reunion seasons. | Built here |
| September to November | Halloween, then Thanksgiving 2027 with the origin story. | Automated + you film |

---

## 16. Sources

Competitor prices and market figures, checked 5 December 2026. Several are third-party aggregators that disagree with each other.

- Goosechase pricing history: https://pricingsaas.com/companies/goosechase and https://pricingsaas.com/companies/goosechase/diffs/2026W18
- Goosechase plan summary: https://www.xpay.sh/saas-pricing/goosechase/
- Goosechase support, cost article: https://support.goosechase.com/en/articles/4571290-how-much-does-goosechase-cost
- Goosechase's own roundup of competitors: https://blog.goosechase.com/best-scavenger-hunt-apps-your-complete-guide-to-scavenger-hunt-platforms-in-2026/
- Scavify listing and review: https://www.capterra.com/p/192779/Scavify/ and https://eventfolio.pages.dev/tools/scavify
- Eventzee comparison: https://blog.goosechase.com/goosechase-vs-eventzee/
- Let's Roam ticket prices via reseller listings: https://www.aaa.com/tripcanvas/thing-to-do/self-guided-scavenger-hunt-discovering-columbus-104204P81
- Consumer apps: https://apps.apple.com/us/app/huntmob/id1553794206 , https://apps.apple.com/us/app/questovery/id6458731191
- Photo scavenger hunt app market report (paid report, method unclear): https://marketintelo.com/report/photo-scavenger-hunt-apps-market
- Domain availability: Squarespace Domains search, 5 December 2026.
