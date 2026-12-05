# Business and build plan

Name: **Skedaddle** (chosen 5 December 2026).

**Decided so far.** Name: Skedaddle, on `skedaddle.games` with `playskedaddle.com`. Positioning: party games for outside, five games in one pack. Customers: consumers only for now (friends, families, parties); the Event and Operator prices in section 8 and their rows in the section 14 test are parked until the consumer side has been tested. Where sections below still say Gallivant or describe events and operators, read them with that in mind.

**What it costs.** To build: nothing beyond the Claude subscription already in use, since the building is done in these sessions. To run: about $5 a month for Cloudflare and about $30 a year for the domains, until there are thousands of games a month. Each game costs under 5 cents, so the price is set by what people will pay, not by cost. Version 2, 5 December 2026, rewritten after your first round of answers. What changed from version 1: the product is now positioned as **outdoor party games** instead of scavenger hunt software, there is a lineup of five games with ready-made and make-your-own versions of each, the pricing has four ways to earn instead of one, and building is tied to a go or no-go checkpoint with numbers.

Contents: 1 Summary · 2 What we have today · 3 Name · 4 Logo and brand · 5 Positioning and customers · 6 Competition · 7 The games · 8 Pricing and how it makes money · 9 Product roadmap (what gets coded) · 10 Website · 11 Marketing · 12 Automation · 13 Legal, privacy, safety · 14 Money and the go/no-go test · 15 Open questions · 16 Calendar · 17 Sources

---

## 1. Summary

**What it is.** Party games for outside. A crew splits into teams, phones are the controllers, and the neighborhood, park, campus or city is the board. No app to install: scan a code and play. It ends with everyone back in one room watching the reveal.

Your phrase for it is right: *friendslop in real life*. Cheap, chaotic, cooperative games you play with your people, except you are outdoors looking at the place you're in.

**The closest model is Jackbox, not Goosechase.** Jackbox sells a pack of five party games for about $25 to $30; one person buys, everyone else joins free from a phone with a room code. That is this product, moved outdoors. It also answers your "maybe five game types": yes, exactly five, sold as one pack.

**Premade and hosted are not two products.** Every game can be played two ways: pick a ready-made one, or make your own. What makes that possible is an **autopilot game master**: the app starts the clock, judges, and runs the reveal, so nobody has to sit out as host. A person can still take over as game master for big events. One engine, one code path.

**Is the competition too big?** No. The largest consumer player, Let's Roam, is about 30 people with revenue estimated near $5 million. Goosechase belongs to Kahoot and has been raising prices toward $400 and up per event. They are small companies that prove people pay, and none of them is a party-game brand for friend groups and families.

**Will it make money?** Honestly: unknown until tested, and the plan is built so finding out is cheap. Games sold to friend groups at $24 will not make a living alone. The money is in four layers that share one product:

1. **Party Pass** for friends and families: $24 a day or $59 a year.
2. **Local hunts**: ready-made games for a specific city, $29 a team, also sold through tour marketplaces that already have the buyers.
3. **Events** for companies, schools and big groups: $249 to $999, self-serve.
4. **Operators**: tour companies, hotels, campgrounds, museums and towns who run games for their own customers, $99 a month and up. This is the recurring part.

**The test.** Build only the minimum (many hosts, autopilot, two games), put it in front of real groups and real checkout pages for six weeks, and decide at the end of January against written numbers (section 14). The cost of finding out is about six weeks and under $500.

---

## 2. What we have today

| Area | State |
|---|---|
| Player web app | Done. Join by QR, lobby, how-to-play cards, send photo + location, outside-area warning, messages from host. |
| Host ("admin") app | Done. Phone-first. Photos, play area, home base, teams, live map, judge queue, messages, TV controls, photo sets. |
| TV screen | Done. Lobby with QR, live map, no-spoiler mode, animated results reveal, how-to-play demo. |
| Stack | One Cloudflare Worker (1,058 lines), D1 database, KV for photos, plain JavaScript, no framework. 6,600 lines total. |
| Tests | Five scripts that run against a local server. No CI. |

**What stops it being a product** (all addressed in section 9):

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

You asked me to keep looking. With the new positioning, the name should be an umbrella for several games and should sound like play, not like software. "SameSpot" is still good, as the name of the first game inside the pack.

| Name | What it says | Domains checked 5 Dec 2026 | Watch out for |
|---|---|---|---|
| **Gallivant** (my pick) | The dictionary meaning is the product: to go from place to place having fun. Works as a verb: "let's gallivant". | gallivant.games and playgallivant.com available. gallivant.app and gallivantgames.com taken. | People may spell it "galavant". A small travel-tracking app called Gallivant World exists. |
| **Skedaddle** | Run off, fast and silly. Kids love saying it. | skedaddle.games and playskedaddle.com available. | A bus-charter company and a cycling-holiday company use the name in other fields. |
| **Free Range** | Unplugged, roaming, outdoors. Easiest to spell. | freerange.games and playfreerange.com available. | Generic words: harder to trademark and to find in search (eggs). |
| **Whereabouts** | Location and groups, slightly mysterious. | whereabouts.games available. playwhereabouts.com taken. | Less playful. Only one good domain. |
| **Hijinks** | Chaotic fun with friends: the friendslop feeling. | hijinks.games available. hijinks.app, playhijinks.com, gohijinks.com taken. | Says nothing about being outside. |
| Out and About | Plain and warm. | outandabout.games available. | Very generic. |
| SameSpot | The first game's mechanic. | samespot.app, playsamespot.com available. | Too narrow for five games. Keep it as a game name. |
| Checked and taken | Recess, Romp, Ruckus, Touch Grass, Offscreen, Lollygag (the .games address or the play-.com address was gone) | | |

**Why Gallivant.** It is the only one whose meaning is the whole pitch, it is a real word nobody else in games owns, it suits a grandmother and a 20-year-old (who will use it half-ironically, which is how friendslop names work), and it leaves room for any game we add.

**Domains to buy if you agree** (about $30 for the first year): `gallivant.games` as the main address and `playgallivant.com` as a redirect and for email. A `.games` address is longer to type than `.app`, so join links should also work from a short address; buy one once the name is final.

**Before committing** (I could not check these from here): a USPTO trademark search in classes 9, 41 and 42 at tmsearch.uspto.gov; the handles `@playgallivant` on Instagram, TikTok and YouTube; and a look at who owns gallivant.com.

**Names inside the product.** A session is a "game". The games have their own names (section 7). The person or autopilot running it is the "game master". The end is "the reveal".

**Taglines.** Primary: **Go outside and play.** Others: "Party games for outside." "Your town is the board." For the first game: "Find the spot. Match the shot."

---

## 4. Logo and brand

**Status.** The logo in `brand/` was drawn for the name SameSpot. If the umbrella name changes, that mark (viewfinder brackets around a dot) becomes the icon for the Same Spot game, and the umbrella brand gets its own wordmark in the same style once you pick the name. Colors, type, look and voice below stay as they are either way. Each of the five games gets one icon in the same disc shape, in its own color, like lines on a transit map.

One principle to add to the brand: **look up.** The games should need the phone for a few seconds at a time. Big type, one action per screen, then the phone goes back in a pocket. The product is the place and the people; say so in the marketing.

Files are in `brand/`; `brand/brand-board.html` shows them together.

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

**Themes.** Holidays become optional skins, not the brand: an emoji and one accent word per theme (Thanksgiving 🦃, Winter ❄️, Easter 🐣, Halloween 🎃, Birthday 🎂, Reunion, Field Day, Team Day). Whoever creates a game picks one; default is none.

---

## 5. Positioning and customers

**The sentence.** For any group that has an afternoon together, [name] is a pack of team games you play outside with your phones, where the place you're in is the board. Unlike scavenger hunt software, it takes no setup, costs about what a board game does, and is built to be funny.

**What we are and aren't.**

| We are | We are not |
|---|---|
| Party games for outside | Event software |
| Something you play because it's fun | Something HR books |
| Teams, chaos, a reveal | A list of tasks |
| Mostly looking at the world | Mostly looking at a phone |
| Ready in a minute | Something you build first |

**One product, several front doors.** You named families, parties, ice breakers, city tours and corporate team building. That is too many to build for separately, but not too many to sell to, because the game is identical and only the landing page and the price change.

| Front door | What they want | What they get | What they pay |
|---|---|---|---|
| Friend groups, 16 to 35 | Something to do together that isn't a bar or a screen | The pack, ready-made games, play right now | Party Pass |
| Families and parties | Everyone from 6 to 80 doing one thing | Same, plus make-your-own for the neighborhood | Party Pass |
| Visitors and locals in a city | A fun way to see the place | Local hunts | Per team |
| Ice breakers: orientation, new teams, youth groups, classrooms | Strangers talking within ten minutes | Snap List with ice-breaker packs | Party Pass or Events |
| Company team days | An offsite activity that isn't embarrassing | Any game with a person as game master, logo, invoice | Events |
| Operators: tours, hotels, camps, museums, towns | An activity to offer their own customers | Their own branded games on our engine | Monthly |

**Who to aim the brand at.** Friend groups and families. They set the tone, they spread it for free, and a brand that friends think is fun sells to companies more easily than a brand built for companies sells to friends. Companies and operators are where more of the money is, and they get their own pages, but they buy the same playful thing.

---

## 6. Competition

Figures come from third-party trackers and business directories that disagree with each other; treat them as rough.

| Competitor | What it is | Size and price seen | Where we differ |
|---|---|---|---|
| Goosechase (owned by Kahoot) | Mission lists for companies and schools. App install. | Free for 3 teams. A single event was tracked at $199, then $399 from April 2026, then a slider by headcount. | A game, not a tool. No install. A tenth of the price for small groups. |
| Scavify | Corporate hunts. App install. | Quote only; one review says from about $1,080 an event. | Public prices, self-serve. |
| Let's Roam | Ready-made city hunts, per ticket. App install. | About 30 staff; revenue estimated near $5M. About $12 to $15 a person. | Teams against each other with a reveal; make your own; one price per team. |
| Eventzee, Loquiz, Actionbound, Locatify | Builders for events, schools, tourism. | Quotes and subscriptions. | No building needed. |
| HuntMob, Scavos, Scavvy and a dozen small apps | Consumer photo hunts. App install; host approves each photo. | Free or cheap. | Autopilot judging, several games, the reveal. |
| Jackbox | Indoor party games, phones as controllers, room codes. | About $25 to $30 for five games; host buys. | The model we copy, outdoors. Not a competitor for the same afternoon. |
| Board games, lawn games, Etsy printables | What families actually buy today. | $3 to $40. | Live, automatic, different every time. |

**Reading it.** The business customers are served by tools that are getting more expensive. The city-tour customers are served by one mid-sized company. The friend-group customer, the one who made cheap co-op video games the biggest sellers of the last two years, is served outdoors by nobody. That is the opening, and it is the one you described.

**What protects us.** Nothing technical. Speed, a brand people like, a growing library of ready-made games per city, and search rankings earned early.

---

## 7. The games

Five games, one engine. Each has ready-made versions and a make-your-own version. Each can run on autopilot or with a person as game master.

| # | Game | How it plays | Ready-made version | Make your own | Built? |
|---|---|---|---|---|---|
| 1 | **Same Spot** | Teams get photos and must stand where each was taken and send a picture back. GPS judges. | Local hunts made for a city or park | Take 10 photos of your neighborhood | Yes |
| 2 | **Snap List** | A list of things to photograph: "your whole team off the ground", "something older than all of you", "the worst parking job". At the reveal everyone votes on the best. | Packs that work anywhere: Friends, Family, Ice Breaker, Team Day, Date, Holiday | Write your own list | No. Small: reuses teams, sending photos and the reveal. |
| 3 | **Trail** | One clue at a time; reaching a spot unlocks the next, with a bit of story at each stop. | City and neighborhood tours | Drop pins and write clues | No. Medium. Opens the city-tour market. |
| 4 | **Hide and Seek** | One team hides inside the play area. Seekers get a hint every few minutes and the area shrinks. | Works anywhere: draw the area and go | Same | No. Medium: reuses the live map and boundary. |
| 5 | **Turf** | The map is cut into zones. A team claims a zone by getting there and sending a photo; others can steal it. Most zones at the end wins. | Works anywhere | Same | No. Medium. |

**Three ways in, on the first screen:**

- **Play now**: games that need no setup (Snap List, Hide and Seek, Turf). Pick, share the code, go.
- **Play here**: ready-made local games near you (Same Spot and Trail).
- **Make your own**: for your street, your office, your wedding weekend.

**Order to build.** Same Spot exists. Snap List next, because it is cheap, needs no location setup, and gives a stranger something to play within a minute of landing on the site. Then Trail, because it unlocks local hunts and operators. Then Hide and Seek and Turf, which are the most "friendslop" and the best on video.

**On your worry about over-complicating.** The risk is real if each game grows its own screens. The rule that prevents it: every game is the same five steps (join, teams, play, come back, reveal) and differs only in what the play screen asks for and how it is judged. If a game idea needs a sixth step, it doesn't ship.

**Ready-made local games without visiting every city.** Three sources, in order: hunts that hosts choose to publish; operators who build their own; and games assembled from openly licensed, geotagged photos (Wikimedia Commons, Mapillary) and checked by a person or by Claude before going live. The third needs a license and quality check before we rely on it.

---

## 8. Pricing and how it makes money

**The principle.** One person pays, everyone else plays free, like Jackbox. Prices are flat, public, and bought with a card in a minute. No "contact sales".

| Product | Price | What it includes | Who buys |
|---|---|---|---|
| **Free** | $0 | Snap List starter pack and one small Same Spot, up to 6 players | Anyone trying it |
| **Party Pass, day** | **$24** | All five games, all packs, up to 30 players, for 24 hours | Friends, families, parties |
| **Party Pass, year** | **$59** | The same, all year, up to 30 players a game | Families, teachers, youth leaders, friend groups who play monthly |
| **Local hunt** | **$29 per team** (up to 6 people) | One ready-made city game | Visitors, date nights, bachelorettes |
| **Event 50** | **$249** | Up to 50 players, person or autopilot game master, your logo, invoice | Small company teams, classes |
| **Event 150** | **$499** | Up to 150 | Offsites, orientation |
| **Event 500** | **$999** | Up to 500 | Conferences, campuses |
| **Operator** | **$99 a month**, or $990 a year | Publish your own branded games, unlimited plays up to 30 players each, your own join page | Tour companies, hotels, camps, museums, towns |

Notes:

- A day pass costs less than $1 to $3 a head for a normal group, and less than one round of drinks.
- The day pass starts when the first game starts, and money comes back automatically if the game didn't work.
- The Events prices sit well under what was tracked for Goosechase ($399 and up) and Scavify (about $1,080) while being ten to forty times the Party Pass. Same product; they are paying for headcount, a logo and an invoice.
- Operators selling a game to their own customers at $10 to $30 a head earn back the monthly fee with one booking.
- Local hunts can also be listed on tour marketplaces (Viator, GetYourGuide and similar). They keep roughly 20% to 30%, but they bring buyers who are already searching for something to do in that city.
- Later, once there is a library: creators who publish a local hunt that sells get a share.

**Why this can make money when $19-a-hunt could not.** Version 1 had one buyer who pays once or twice a year. This has a cheap pass that spreads the brand, and three buyers above it who pay 10 to 500 times more for the same games: groups booking an event, tourists buying per team through channels that already exist, and operators paying every month.

---

## 9. Product roadmap: what gets coded

Sizes: S is under a day of agent work, M is one to two days, L is three to five. Each stage ends deployable. Stage A is the only one to build before the go/no-go test.

### Stage A. Enough to test (about two weeks)

- **A1. Foundations (S).** Tests run on every push; staging and production deploys; automatic database migrations. Family wording, the turkey and the hard-coded Manhattan play area become defaults a game can change.
- **A2. Many games at once (L).** Accounts by email link (no passwords). Games belong to an account. Replace the two "newest game" lookups with lookup by join code or by the player's token. Four-letter join codes and short links. A dashboard: my games, new game. A test proving one account cannot see another's games.
- **A3. Autopilot game master (M).** Start, timer, automatic judging of close calls, automatic end and reveal on every phone, with the TV optional. The person who made the game can play in it.
- **A4. Snap List (M).** Prompt packs as data, the play screen, and a voting reveal. Six starter packs written with Claude and edited by hand.
- **A5. The essentials for strangers (M).** Photos to R2 and shrunk before upload; map tiles from a provider that allows commercial use; rate limits; player caps; daily deletion of locations and old photos; error alerts.
- **A6. Checkout (S).** Stripe for the day pass and the Event tiers, so the test measures real payments.
- **A7. The site (S).** Home page, one page per front door, pricing.

### Stage B. If the test says go

- **Trail (M)** and the **local library (M)**: publish a game, browse by city, each one a public page.
- **Recap page (S)**: scores and every photo, shareable, with "play your own" at the bottom. End-of-game screen on every phone.
- **Operator accounts (M)**: branded join page, their games, monthly billing.
- **Event features (S)**: logo upload, invoice, person-as-game-master tools that already exist (judge queue, messages, live map).
- **Year pass, promo codes, referral codes, automatic refunds (S).**
- **Themes and seasonal packs (S).**

### Stage C. Growing

- **Hide and Seek (M)** and **Turf (M)**.
- **Scout mode (M)**: walk and tap to build a Same Spot or Trail game.
- **Game coach (S)**: Claude checks make-your-own photos and clues and suggests fixes.
- **Auto-built local games (L)** from openly licensed geotagged photos, after the license check.
- **Marketplace listings (S each)**: Viator, GetYourGuide.
- Installable home-screen app with offline queueing; Spanish; live updates without polling if scale needs it.

**What already exists and carries over unchanged:** teams and random teams, joining by QR, location help, the play-area boundary, messages, the judge queue, the live map, the TV reveal, photo sets.

---

## 10. Website

A draft of the home page is at `site/index.html`. It was written for version 1 (the SameSpot name, one game, the old prices) and will be redone once the name is chosen; treat it as a look at the visual style.

**Structure.** One domain. Marketing pages are static files served by the same Worker; a game is at `/KQRT`, your account at `/me`.

| Page | Purpose |
|---|---|
| `/` | Headline, 20-second video, the three ways in (play now, play here, make your own), the five games, the reveal, who it's for, pricing, questions |
| `/games/same-spot`, `/games/snap-list`, … | One page per game: how it plays, a short clip, "play this" |
| `/pricing` | The table from section 8, questions about refunds and limits |
| `/how-it-works` | For hosts: a full walkthrough with screenshots |
| `/demo` | The watchable fake game |
| `/for/friends`, `/for/families`, `/for/ice-breakers`, `/for/team-building`, `/for/operators` | The front doors from section 5, each with its own words, photos and price |
| `/for/thanksgiving`, `/for/easter`, `/for/birthday-parties`, `/for/family-reunions`, `/for/classrooms`, `/for/camps`, `/for/bachelorette`, `/for/halloween`, `/for/christmas` | One page per occasion, each with a suggested game and pack |
| `/in/[city]` | Local games in that city |
| `/ideas/…` | Articles (section 11) |
| `/help` | Help center: location not working, iPhone photos, TV setup, refunds |
| `/safety` | How to run a safe hunt; what data is kept |
| `/terms`, `/privacy` | Legal |
| `/about` | The Thanksgiving story, with the real photos |

**Home page copy.**

- Headline: **Go outside and play.**
- Sub-headline: "Five team games for your friends, your family or your whole office. Your phones are the controllers. Your town is the board."
- Button: **Play now, free**. Under it: "No app to install. One person pays, everyone else joins free."
- The three ways in: "Play now: games that work anywhere. Play here: games made for where you are. Make your own: for your street, your office, your weekend."
- Proof: one real quote and one real photo from Thanksgiving 2026 (needs your permission and the family's).

**Technical.** Static HTML and CSS, no framework, under 100 KB before images, system fonts. Open Graph image and description on every page. `sitemap.xml`, `robots.txt`, structured data for the product and the questions. Cloudflare Web Analytics (no cookies, so no cookie banner). Five events tracked: visited, started sign-up, created a hunt, started a hunt, paid.

---

## 11. Marketing

Budget assumption: $0 to $300 a month until sales cover more. Everything below is designed to be produced by automation and approved by you in batches.

### The loop that matters most

Every game puts the product in front of 10 to 40 people at their happiest moment with it. So: the brand is on the join screen, the TV lobby and the reveal; the recap page gets shared in the family chat; every player's last screen says "Play this with your own crew, free". Measure how many new accounts first arrived as players. One new account for every five games is the target in section 14.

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

### Friend groups: the new main audience

- Short video is the channel. Hide and Seek, Turf and the Snap List reveal are made to be filmed; a group's own clip is the ad.
- A "play this with your friends this weekend" post each Thursday, with one pack.
- College campuses in September and January: one student ambassador per campus gets year passes to give away.
- Creators who already film real-world games with friends: free passes, no script.

### Companies and operators: outreach, not ads

- Companies: the Events page, search ads on team-building phrases, and short personal emails to office managers and offsite planners. Replies are answered by you at first; this is the "work hard to set it up" part.
- Operators: a list of walking-tour companies, hotels, campgrounds, escape rooms, museums and tourism offices per city, built automatically; a three-email sequence offering a free month; a 15-minute setup call for the first ten.
- Tour marketplaces: list each local hunt once the library has them.

### Email

Lists: hosts, players who asked for photos, printable downloaders. Sequences:

- New host: welcome → "take your photos" nudge at day 2 if no hunt → tips the day before their hunt.
- After a hunt: recap link → survey → review request to happy hosts → "next occasion" 3 weeks before the next holiday.
- Seasonal: one email 4 weeks and one 10 days before each holiday on the calendar.

### Partnerships and press

- Teachers and camps: a free first-year pass in exchange for a testimonial.
- 20 family, parenting and party-idea bloggers: a free year pass and the story. Local news loves "local dad's Thanksgiving game becomes an app" in mid-November.
- Product Hunt and Hacker News ("Show HN") at paid launch: small, but they produce the first backlinks.
- A referral code for every host: give $5 off, get a free day pass.

### Paid ads

Not until the free channels show a conversion rate. Then test $10 a day on search ads for exact occasion phrases in the four weeks before each holiday, and stop anything where a day pass costs more than $8 to sell or an event more than $80.

### Seasonal calendar

| When | Push |
|---|---|
| Dec 2026 | Free beta: Christmas and New Year gatherings |
| Jan to Feb | Valentine's and "galentine's" parties, winter birthday parties, company kickoffs |
| Mar | **Easter, 28 Mar 2027**: first seasonal push |
| Apr to Jun | School field days, end-of-year, Mother's and Father's Day, graduation parties, bachelorettes |
| Jun to Aug | Camps, family reunions, 4th of July, block parties |
| Sep to Oct | Orientation weeks, company offsites, Halloween |
| Nov | **Thanksgiving 2027**: the anniversary and the biggest push |
| Dec | Christmas, New Year |

### Numbers to watch

Visitors → free games started → passes and events sold. Players per game. New accounts that were players first. Survey score. Refund rate. Operator trials and conversions. One weekly email with these (section 12).

---

## 12. Automation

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

**Running cost of the automation.** Roughly $20 to $60 a month at the start (section 14).

---

## 13. Legal, privacy, safety

Not legal advice. Budget one paid hour with a lawyer to review the terms and privacy policy before the paid launch. The January test can run on plain template terms, sold to adults only.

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
- Hide and Seek and Turf reward speed, so they get stricter defaults: a smaller play area, a rule screen about roads and private property, and an "adults and teens" label unless a grown-up is on each team.
- Host checklist before Start: "Every spot is on public ground. No spot requires crossing a busy road. Every team with kids has an adult."
- Terms: the host is responsible for choosing safe spots and supervising; liability is limited.
- General liability insurance once revenue justifies it (roughly $400 to $800 a year).

**Content.** Hosts and players upload photos. Terms forbid illegal content; a "report this hunt" link goes to the support queue; Cloudflare's scanning tool for child-abuse imagery is turned on for the photo store. Hunts are private, which keeps this risk small.

**Licenses.** The iPhone photo converter is under the LGPL: keep it as a separate, unmodified file with its license notice (it already is). Leaflet and the QR and EXIF libraries are permissively licensed. Add a `/licenses` page. Map data needs the OpenStreetMap credit shown on every map.

**Trademark.** After the search in section 3 comes back clean, file the chosen name yourself with the USPTO (about $350 per class) once there is revenue.

---

## 14. Money and the go/no-go test

**Cost to run one game.** Under $0.05 on Cloudflare for 30 players and 90 minutes. Card fees on $24 are about $1. Margin about 95%. The business risk is your time and attention, not money.

**Fixed costs, first year.** About $1,100 to $3,300: domains $30 to $60, Cloudflare $60, email $0 to $240, map tiles $0 to $240, social scheduler $0 to $350, Claude for automation and in-product features $240 to $720, LLC $100 to $800 by state, one hour of a lawyer $300 to $500, optional trademark $350.

**Three pictures of year one.** Illustrations built on assumptions, not forecasts.

| | Cautious | Middle | Good |
|---|---|---|---|
| Day passes at $24 | 200 | 1,200 | 5,000 |
| Year passes at $59 | 20 | 150 | 700 |
| Local hunt teams at $29, after about 20% in channel fees | 50 | 600 | 4,000 |
| Events, average $400 | 5 | 50 | 250 |
| Operators at $99 a month, average months paid | 1 × 6 | 12 × 7 | 60 × 8 |
| **Revenue** | **about $9,700** | **about $80,000** | **about $401,000** |

What these say: the cautious case pays its costs and little else. The middle case is a good side income and needs about one event a week and a dozen operators, not viral luck. The good case is a real company and needs the operator and marketplace channels to work. In every case, friend groups and families bring in the smaller share of money and most of the attention.

**The test: six weeks, under $500, decided at the end of January.**

What gets built: Stage A only.

What gets measured:

| Question | How | Go if |
|---|---|---|
| Do strangers finish a game and want another? | 10 groups who are not your family play; two-question survey | 7 of 10 say they'd play again; at least 3 ask how to host |
| Will friend groups and families pay $24? | Real checkout on the site; $150 of search and social ads to the family and friends pages | At least 2% of visitors who start a free game buy a pass, or 10 passes sold to strangers |
| Will companies pay $249 or more? | The Events page with real checkout; $150 of search ads on "team building scavenger hunt" phrases; 30 emails to office managers and offsite planners you or I can find | 3 paid events, or 10 serious enquiries |
| Will operators pay monthly? | 40 emails to walking-tour companies, hotels, campgrounds and escape rooms offering a free first month | 5 take the trial; 2 say they would pay |
| Does it spread? | Count new accounts that first joined as players | 1 new host for every 5 games |

**Decide.**

- Three or more rows pass: go. Build Stage B and commit to the year.
- Events or operators pass but friends and families don't: go, as a business-first product. Keep the playful brand; shift marketing spend.
- Only "strangers like it" passes: it is a nice free game. Leave it running at near-zero cost, or stop.
- Nothing passes: stop. You have spent six weeks and a few hundred dollars.

---

## 15. Open questions

This is the second and last round. Each has the default I will use.

1. **Name.** Default: Gallivant, on `gallivant.games`.
2. **Positioning.** Default: "party games for outside", aimed at friends and families, sold through separate front doors to companies and operators.
3. **The five games.** Default: Same Spot, Snap List, Trail, Hide and Seek, Turf, built in that order.
4. **Prices.** Default: the table in section 8.
5. **The test.** Default: build Stage A now and decide at the end of January against the table in section 14.
6. **Your time.** The test needs about 3 to 5 hours a week from you for six weeks: recruiting groups to play, sending the operator and company emails from your own address, and filming. After that, about 30 to 60 minutes a week. Is that right for "between self-running and serious"?
7. **The family game.** Default: it keeps working at its current address, untouched, until the new version has run a real game.
8. Which state for the LLC, and is there an existing company?
9. Do you have photos or video from Thanksgiving, and may some go on the site?
10. Is anyone else involved who should have a share or a say?

**Access, when you're ready:** authorize the Cloudflare and Stripe connectors (both currently need sign-in), buy the domain, and create a Resend account for email.

---

## 16. Calendar

| When | What | Who |
|---|---|---|
| This week | Answer section 15. Trademark and handle checks. Buy the domain. | You |
| 7 to 20 Dec | Stage A: many games, autopilot, Snap List, essentials | Built here |
| 20 Dec to 3 Jan | Holiday groups play free. Film everything. First ten stranger groups. | You recruit; the product collects |
| Early Jan | Checkout and the site go live. Ads and outreach emails start. LLC and Stripe set up. | Built here; you send and approve |
| **31 Jan** | **Go or no-go** against section 14 | You |
| Feb to Mar, if go | Stage B: Trail, local library, recap, operators. Lawyer review. Paid launch. | Built here |
| Late Mar | Easter (28 Mar): first seasonal push | Automated |
| Apr to Aug | Stage C. Campus, camp, reunion and tourist seasons. Marketplace listings. | Built here |
| Sep to Nov | Orientation weeks, offsites, Halloween, then Thanksgiving with the origin story | Automated; you film |

---

## 17. Sources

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
- Jackbox pricing and model: https://www.weekend.com/post/jackbox-price and https://store.steampowered.com/app/331670/Jackbox_Party_Pack/
- Friendslop games, prices and sales: https://www.pcgamer.com/games/2025-was-the-year-friendslop-reigned-and-so-many-low-cost-ways-to-have-fun-with-your-pals-couldnt-have-come-at-a-better-time and https://appmagic.rocks/blog/friendslop-steam-games-2025
- Let's Roam size (third-party estimates): https://bouncewatch.com/company/lets-roam and https://www.zoominfo.com/c/lets-roam/451130996
- Tour marketplace commissions: https://dmcquote.com/guides/ota-supplier-commission-rates and https://www.trekksoft.com/en/blog/viator-vs-get-your-guide
- Gallivant World app: https://apps.apple.com/us/app/gallivant-world/id6469463065
