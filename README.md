# ፊደል — Amharic Fidel

A self-contained React app for learning the Amharic script (fidel): all 34
consonant families across 7 vowel orders, vocabulary, phrases, a spaced-repetition
review queue, a word builder, a speed round, a letter-tracing pad, and a reader.

Originally built as a Claude.ai artifact (a single component running in a
sandboxed environment with its own `window.storage` API). This is that same
component — logic, curriculum, and copy unchanged apart from one privacy
paragraph (see "The one copy change" below) — running as an installable
Vite + React PWA.

## Running it locally

```bash
npm install
npm run dev
```

Then open the printed `http://localhost:5173` URL.

```bash
npm run build    # production build to dist/
npm run preview  # serve that build locally
```

The app runs fully with zero setup below — nothing here requires an
account with anyone.

## Persistence

Everything — `xp`, `cards`, streaks, and any letter/word/phrase you record
yourself — lives in this device's own `localStorage` by default, via
`src/lib/windowStorage.js`, a polyfill for the artifact sandbox's
`window.storage.get/set/delete` API. Single-device, no account, nothing
sent anywhere else, unless you turn on sync (below).

Recordings and lesson progress share the browser's one small storage
area (about 5MB, less in practice on iPhone). So recordings are made at
24kbps mono (about 10KB for a one-second clip, roughly a fifth of the
browser default), a single clip is capped at ~250KB, and all recordings
together get a budget of about 1.8 million characters
(`CLIP_BUDGET_CHARS` in `src/lib/clipStorage.js`). A clip that would go
over the budget is refused with a message, so recordings can never fill
the space progress needs to save.

## Syncing progress across devices (optional)

Off by default. Turned on from the More tab ("Sync across devices," near
"start over"): tap **create a sync code** on one device, then enter that
same code on another to bring your progress and recordings over. From
then on, changes on a linked device push automatically — no further
action needed on that device.

**No account, no email — the code is the only credential.** It's a
random 10-character string generated on-device
(`generateSyncCode()` in `src/lib/progressSync.js`), and it's genuinely
the only way in: the actual security lives in Postgres, not the app.
The `progress` table (in its own dedicated Supabase project — separate
from any other project on the account, specifically so this can't ever
touch unrelated data) has row-level security enabled with **no
policies at all**, which blocks all direct table access — no listing,
no enumeration, nothing readable without the exact code. The only way
to read or write is through two `SECURITY DEFINER` SQL functions,
`get_progress(code)` / `put_progress(code, state)`, each scoped to the
one row matching that exact code. `put_progress` also rejects any
payload over 10MB, so calling the RPC directly with an arbitrary code
can't be used to grow the database without bound.

All three RPCs (`get_progress`, `put_progress`, `get_compare_stats`
below) are also rate-limited, since there's no account/auth layer here
to hang a limit off of otherwise -- just the code-as-credential design
itself. Each is capped per caller IP (30/min for `put_progress`, 60/min
for the two read-only ones), and `put_progress` is additionally capped
per sync code (20/min) so one code can't be hammered regardless of
which IP the calls come from. The caller's real IP is available via
`x-forwarded-for`/`cf-connecting-ip`, which Supabase's own edge proxy
sets on every request before it reaches Postgres -- confirmed with a
real call through the live REST endpoint, not assumed from docs. None
of these limits matter for normal use: the app debounces its own
auto-push to roughly one call every couple of seconds at most -- they
only stop a runaway loop, a bug, or a script from hammering the
database directly.

That schema was applied directly to the Supabase project via its
migration tooling rather than living as a file in this repo -- nothing
in this app's own source needs to define it. This whole matrix (direct
table access denied, cross-code isolation, malformed/oversized payload
handling, both flavors of rate limit) was verified live against the
database as the `anon` role, not just assumed from the schema.

The client talks to Supabase's REST endpoint with a plain `fetch()` — no
`@supabase/supabase-js` dependency — since the app only ever needs two
RPC calls, and the full SDK (auth/realtime/storage clients included)
would have added ~200KB to the bundle for that. The project URL and
publishable/anon key are hardcoded in `src/lib/progressSync.js`; that's
intentional, not an oversight — Supabase's anon key is designed to be
public, with RLS doing the actual access control, so there's nothing
to keep secret and no environment variable or build secret needed.

Every sync is **pull, merge, then push** (`syncNow()` in
`src/lib/progressSync.js`), run shortly after any change and again each
time the app comes back to the foreground. The merge keeps, per letter,
whichever copy has been practiced more; takes the higher XP and best
speed; combines finished lessons from both sides; and takes the streak
from whichever device was used most recently. Recordings merge clip by
clip, newest change wins, using per-clip change times in `aud:meta`, so
a clip deleted on one device doesn't come back from the other. "Start
over" stamps `resetAt`, and the most recent reset wins outright, so sync
can't undo it.

Earlier versions pulled only once, when a device was first linked, and
then pushed on every open. Opening an older device therefore replaced
newer progress on the server. That's what the merge fixes.

Known limit: XP earned separately on two devices on the same day takes
the higher of the two rather than the sum. Mastery is never lost.

### Comparing progress with someone else (optional, read-only)

Also off by default, and entirely separate from syncing above — this
never touches your own device's data or theirs. From the More tab, add
someone else's sync code to a watch list to see their level, mastered-
letter count, and streak alongside your own.

This calls a dedicated `get_compare_stats(code)` RPC rather than
`get_progress`, so it can only ever return that one aggregate summary —
never recordings, never the raw per-card progress map, never anything
that would let watching a code reconstruct someone's actual data. Nothing
here can write: there's no equivalent of `put_progress` reachable from
this feature, so a compare code can't affect anyone's progress, watcher
or watched.

## Installing as an app (PWA)

The app is installable on both Android and iOS, but the two platforms
trigger it differently:

- **Android (Chrome):** open the deployed URL. Chrome shows its own
  install affordance (an icon in the address bar, or "Install app" in the
  ⋮ menu) once it's decided the page qualifies — a valid manifest, icons,
  and an active service worker, all of which are already in place here.
  This can take a visit or two for Chrome's own engagement heuristics to
  kick in; it's not something the app can force.

- **iOS (Safari recommended):** open the URL in **Safari** and tap the
  Share icon → **Add to Home Screen** → Add. There's no automatic prompt
  on iOS the way there is on Android; it's always this manual step.

  Correction from an earlier version of this doc: Chrome and other iOS
  browsers *can* also trigger "Add to Home Screen" — it's an OS-level
  share-sheet action, not exclusive to Safari's own UI. But Chrome's
  version of that dialog includes an "Open as Web App" toggle with a
  real tradeoff either way, confirmed from two separate real reports:
  **on**, the icon runs as an actual standalone app (no browser chrome)
  but inherits Chrome-on-iOS's own flakiness there — it's reopened as a
  fresh tab instead of a stable instance for one user, and gotten stuck
  serving an old cached version through several real deploys for
  another (see "Updates apply automatically" below) — while **off**, it
  reliably shows the current version because it isn't really running
  standalone at all, just reopening a normal Chrome tab each time (full
  browser chrome, tabs, everything). Neither is "fixed" by turning the
  toggle one way; it's a real choice between "looks like an app,
  sometimes stale" and "always fresh, doesn't look like an app." Safari
  hits neither problem, hence the recommendation — worth mentioning to
  family when you send the link.

Both platforms then get a standalone app (no browser chrome), the ፊ icon,
and offline access after the first load, via the service worker generated
by `vite-plugin-pwa` (`src/../vite.config.js`).

Install help lives as a collapsible card on Home itself (right after
Daily Quests), same open/close pattern as Stage two or the More tab's
sections rather than a separate top-bar button or a dark modal. It
opens by default on the very first visit — the person most likely to
need "you can add this to your home screen" is someone opening a link
a friend just shared, not someone already invested — then collapses to
a single row after that, but tapping its header brings the steps back
anytime; it never disappears the way the old one-shot banner used to.
Hidden entirely once the app is actually running standalone.

### Getting into an actual app store (future, not started)

Two real paths, neither free of cost or effort. Done so far toward
either: the fonts are bundled in the app (no runtime Google Fonts
request), which both stores' review processes and offline first launch
need.
- **Android / Google Play**: the most accessible route — a Trusted Web
  Activity wraps this same PWA with very little extra code (tools like
  PWABuilder.com can generate most of it), for a one-time $25 Google Play
  developer fee.
- **iOS App Store**: Apple doesn't accept a bare PWA — it needs a native
  or WebView wrapper, plus a $99/year Apple Developer Program membership.
  A recurring cost, not a one-time one.

**What I verified vs. what needs your own phone:** I confirmed the
manifest is valid (name, icons at 192/512 including maskable variants,
`display: standalone`) and that the service worker registers and goes
active, using a headless browser. I could not verify the actual "tap Add
to Home Screen and see it appear" flow on a real iPhone or Android
device — this sandbox doesn't have one. Worth a real spot-check once
deployed, on both platforms, before you send the link around.

### Regenerating the icons

`public/icons/*.png` are generated, not hand-drawn — `scripts/gen-icons.mjs`
renders the app's own ፊ mark (rubric-red on ink-black, the same colors as
the in-app top bar) via headless Chromium, centered by measuring the
glyph's actual ink bounding box rather than trusting the font's em-box
(which doesn't center it). Re-run after changing the mark or palette:

```bash
node scripts/gen-icons.mjs
```

### The link preview card

When the URL is shared (texted, dropped in WhatsApp/Slack/iMessage), it
shows a preview card instead of a bare link — `public/og-image.png`
(generated by `scripts/gen-og-image.mjs`, same technique as the icons)
plus the Open Graph/Twitter Card meta tags in `index.html`. Those tags
hardcode the deployed URL (`og:url`, `og:image`) since the spec requires
absolute URLs — update them if the app ever moves off
`ebanezare-tadele.github.io/amharic-app/`. Regenerate the image after
changing its template:

```bash
node scripts/gen-og-image.mjs
```

## Deploying

**GitHub Pages** — no third-party account needed at all, since the repo's
already on GitHub. `.github/workflows/deploy.yml` builds the app and
publishes `dist/` on every push to this branch.

The only thing that has to happen through GitHub's web UI (no API for
this that I have access to, and it's a one-time setting, not something
worth automating anyway):

1. On GitHub: **Settings → Pages → Build and deployment → Source →
   GitHub Actions**. That's the whole manual step.
2. Push to this branch (or **Actions → Deploy to GitHub Pages → Run
   workflow** to trigger it without waiting for a push).
3. The workflow's summary (and the Pages settings page) will show the
   live URL: `https://ebanezare-tadele.github.io/amharic-app/`. That's
   what you text people.

No environment variables needed for this deploy (the `ADDIS_API_KEY` repo
secret is only used by the separate, manually-triggered audio-generation
workflow — see "Hearing pronunciation" below).

Because the repo isn't named `<username>.github.io`, GitHub Pages serves
it from a subpath rather than the domain root — `vite.config.js` sets
`base: '/amharic-app/'` to match. If you ever rename the repo or move to a
custom domain, update `BASE` there to match.

**If you'd rather use Vercel or Netlify instead** (e.g. for a custom
domain without GitHub Pages' subpath, or serverless functions
colocated with the frontend): both are equally zero-config for a plain
Vite build (`vite build` → `dist`), just import the repo from their
dashboard. `vercel.json` in this repo already sets
`Cache-Control: no-cache` on `sw.js`/`manifest.webmanifest` for that path,
if you go that route later.

## Ideas that would need a platform (parked, not built)

Everything shipped so far runs on GitHub alone — no other account, no
cost. These would each genuinely need something more, so they're written
down here rather than half-built. None of this is planned; it's a list to
revisit if/when one of them actually matters to you.

**Standing constraint for all of these:** whatever gets picked has to be
free or as close to it as possible. That's a real design constraint, not
a nice-to-have — it rules out anything with an unavoidable per-use cost
(most cloud TTS APIs) or steers toward the free tier of a paid platform
rather than a plan that costs money from day one. Flagged per item below.

- ~~Cross-device personal progress~~ — built; see "Syncing progress
  across devices" above. Turned out not to need real accounts after
  all — a random per-device code plus database-level access control
  (no policies on the table itself, only two narrow functions) covers
  it without identifying anyone.
- **Push notifications** (e.g. "come back for today's lesson") — Web Push
  needs a server to hold subscriptions and trigger sends. *Cost: free* —
  a small serverless function on a cron trigger (Supabase Edge Functions,
  Cloudflare Workers + Cron Triggers, etc.) covers this at zero cost for
  personal-scale usage; no separate push-notification SaaS needed.
- **A custom domain** — not a new *platform* exactly, but a domain
  registrar account and DNS changes, if `github.io` ever feels wrong for
  texting to people. *Cost: not free* — domain registration is roughly
  $10-15/year regardless of registrar; there's no genuinely free version
  of "your own domain name." Skippable — the `github.io` URL costs
  nothing and already works.

Worth naming the one tension up front, cost aside: both of the first two
cut against the "no analytics, nothing sent anywhere else" story the app
currently tells about personal data. Not a blocker, just something to
weigh deliberately per feature rather than let creep in.

## Onboarding: the first-launch tour

New, not part of the original artifact — a six-step walkthrough
(`Spotlight` in `src/components/Home.jsx`) shown once, on first launch,
on top of the real Home screen rather than replacing it: it dims
everything but a highlight ring around whatever it's talking about
(level/XP, the tab bar, daily quests, the lesson path), found via
`data-tour` attributes on the actual elements. An earlier version
(`Tour`) showed generic slides before Home rendered at all; replaced
after a real complaint that it hid the app itself behind onboarding.
Skippable at any step, and re-openable anytime via the "?" button next
to the XP bar. Tracked in `state.seenIntro`, a field the original
artifact already had but never used — so this needed no new persistence
plumbing, just a use for a field that was already there.

Alongside it, a few small in-place tips (`Callout`) point out things that
aren't otherwise explained where they'd actually matter: what "level" and
the streak actually track (Home), and how recording your own voice
overrides the built-in pronunciation (Chart). Each shows once,
dismissible, same `seenIntro` tracking.

Neither touches the app's curriculum or lesson logic — this is
onboarding for the app itself, layered on top.

## Script history and badges

Also new, also layered on top rather than editing what was there:

- **"Where this comes from"** (More tab, one of several sections
  collapsed by default to keep that tab short) — a short, researched
  history of the Ge'ez script: its descent from the Ancient
  South Arabian abjad, the 4th-century shift to an abugida (vowel-marking
  system) tied to King Ezana's Aksum stele, where the word "abugida"
  itself comes from, and Amharic's 13th-century split from Ge'ez. Every
  claim here was checked against multiple sources before going in —
  historical content read by learners as fact doesn't get to be a guess.
  The five "silent twin" letters' notes (`FAMS` in `src/content.js`) got
  the same treatment: each now says what sound Ge'ez
  actually distinguished before Amharic merged it away, not just that a
  merger happened.
- **Badges** (`Badges` component, bottom of Home) — eight milestones
  (first letter, all 34 bases, the full 238-cell fidel, level 5, ten
  letters at full mastery, a week streak, a speed-round score, a first
  family recording), each computed live from state that already existed
  — nothing new to persist, nothing that can drift out of sync with the
  data it's based on. Tap one to see what it takes.

Sourcing for the history content, if you want to check it yourself or
extend it:

- [Ge'ez script — Wikipedia](https://en.wikipedia.org/wiki/Ge%CA%BDez_script)
- [Ezana of Axum — Wikipedia](https://en.wikipedia.org/wiki/Ezana_of_Axum)
- [Abugida — Wikipedia](https://en.wikipedia.org/wiki/Abugida)
- [Ge'ez (Ethiopic) script — Omniglot](https://www.omniglot.com/writing/ethiopic.htm)
- [The Amharic Alphabet — EveryAlphabet](https://www.everyalphabet.com/amharic)

## Hearing pronunciation

"► hear it" buttons play, in order: **your own recording** if you've made
one (`Voice` — yours, or a relative's, saved locally on-device), else a
**verified official clip** if the generation pipeline below actually
produced and verified one for that exact letter/word/phrase, else the
**device's own Amharic voice** if the browser happens to ship one (rare —
iOS Safari never does). If none of those is available, the button
doesn't render at all rather than playing something that might be wrong.

### Where the official clips come from

`scripts/generate_edge_audio.py`, run by
`.github/workflows/generate-edge-audio.yml`, renders every letter
(one glyph per call), anchor word and phrase with Microsoft's neural
Amharic voices (`am-ET-MekdesNeural`, falling back to
`am-ET-AmehaNeural`) through [edge-tts](https://github.com/rany2/edge-tts):
free, no API key, no repo secret. Each clip then has to pass two checks
before it ships:

1. **Duration.** The trimmed clip must fall inside a sane band for its
   category. A padded or invented utterance fails here whatever it says.
2. **Content.** [aioxlabs/dvoice-amharic](https://huggingface.co/aioxlabs/dvoice-amharic),
   a speech-recognition model trained on Amharic, transcribes the clip.
   The transcript must be similar enough to the expected text. Words
   and phrases are checked one at a time. A lone syllable is too little
   signal for any ASR model, so each letter row is checked as its seven
   clips joined with short pauses, and must also have at least half its
   letters, heard one at a time, come back with the right consonant.
   [facebook/mms-1b-all](https://huggingface.co/facebook/mms-1b-all)'s
   Amharic adapter gives a second opinion from a different team and
   training set: a row also qualifies if MMS hears the right consonant
   in at least two thirds of its letters. Either way, each letter must
   then be heard with its own consonant by at least one of the two
   models, or it's left out. (The sixth order, a bare consonant, is too
   short for either model to read alone, so it ships with its row.)

A unit that fails is retried with the other voice, then more slowly. If
it never passes, it's left out of `manifest.json`, and the app never
offers it. The per-unit transcripts, similarity scores and attempts are
in `report.json` in the run's `amharic-audio-edge` artifact.

Clips are fetched whole and played from memory through one shared
audio element (`src/lib/player.js`). That keeps playback working on
iPhone (Safari only lets an element start inside a tap, per element),
means a new sound always stops the previous one, and lets the service
worker cache each clip for offline use (see the `official-audio-v3`
rule in `vite.config.js`).

The workflow commits whatever passed straight into
`public/audio/official/`. It runs on **Actions → Generate official audio
(edge-tts + Amharic ASR check) → Run workflow** (set `pilot` to a small
number for a quick trial that commits nothing), and on any push that
changes the generator.

**Why not the earlier clips:** they came from Addis AI's TTS
(`scripts/generate-official-audio.mjs`, kept for history). Running the
dvoice-amharic check against them showed short inputs coming back as
long, unrelated utterances (for example, "ልጅ" heard as "ቆቸ መጀስተ", and
"ሰላም" heard as a twelve-word sentence), while longer phrases passed.
That pattern means a generative model is hallucinating on short input.
Those clips were deleted. Azure's neural voices render the input text
and can't invent a sentence, and the ASR check confirms that on every
clip rather than taking it on trust.

## Updates apply automatically — no re-saving to the home screen

`vite-plugin-pwa`'s default registration script only calls
`navigator.serviceWorker.register()` — it never checks whether a new
version actually took over, and never reloads the page if one does. On
its own, a new deploy would sit installed-but-unused in the background
indefinitely; the page you're looking at keeps running the code it
already loaded until something else triggers a reload.

`src/main.jsx` now registers through `virtual:pwa-register` instead
(`injectRegister: false` in `vite.config.js` turns off the default
script so there's only one registration, not two). With
`registerType: 'autoUpdate'`, that client reloads the page itself the
moment a new service worker actually activates — silently, no "update
available" prompt to tap through.

The other half: a browser only checks a service worker's own script for
byte-level changes roughly once every 24 hours by default, which is
slower than "opens this a few times a week." `main.jsx` forces that
check on every foreground — tab focus or the app coming back from the
background — so a change is picked up the next time it's actually
opened, not whenever the browser's own clock gets around to it.

That covered warm foregrounds, but missed the most common case for an
installed home-screen app specifically: a cold start. The OS kills a
backgrounded PWA's process far more readily than it kills a browser
tab, so most real opens relaunch fresh rather than resume — and a
freshly-loaded page is *born* visible and focused, so neither
`visibilitychange` nor `focus` ever fires; there's no "change" for
either listener to catch. `main.jsx` now also calls the same check
immediately on registration, not only on those two later transitions,
so every open — cold or warm — forces the check instead of silently
depending on the browser's own slower internal timing for however long
the app happens to stay backgrounded-not-killed.

Net effect: push a change, and the next time the installed app is
opened, it's current.

That was the intent from the start, but the first version of this had a
real gap: `registerType: 'autoUpdate'` only configures the *client*
register script above to reload once a new service worker activates —
it does nothing to make that service worker actually activate. Without
`skipWaiting`/`clientsClaim` set in the `workbox` block of
`vite.config.js`, a newly installed service worker just sits in
"waiting" state until every open tab running the *old* one fully
closes — which on a phone PWA that gets backgrounded rather than force-
quit can be days, or never. So the reload logic above was correct but
was never actually triggering for anyone who already had the app open.
`skipWaiting: true` + `clientsClaim: true` make the new service worker
take over immediately once it finishes installing, which is what fires
the "activated" event the reload logic listens for.

Verified end-to-end: built for production, served it, and confirmed
both that `self.skipWaiting()` / `clientsClaim()` are present
unconditionally in the generated `sw.js` (not just wired to a message
that was never actually being sent in auto mode) and that the app
itself works correctly against that build. What this sandbox can't
confirm is the exact reload timing on a real device across an actual
deploy boundary — if it ever seems to lag, force-quitting and reopening
(not just backgrounding) is the reliable fallback.

Confirmed against a real iOS device that this has a real ceiling
regardless: a standalone home-screen icon (Safari's or Chrome's "Open
as Web App" on) can still sit on a stale version for a while even after
a force-quit and relaunch — this is a documented WebKit limitation in
how standalone web apps activate a new service worker, not something
fixable from this app's own JS (skipWaiting + clientsClaim + forcing
the check on every open, including cold starts, is genuinely the full
toolkit here). Deleting the home-screen icon and re-adding it fresh is
the reliable recourse when it happens — see "Installing as an app"
above for the Chrome-specific "Open as Web App" tradeoff this connects
to.

## Structure

- `src/App.jsx` — the root component: state, effects, tab layout.
- `src/components/` — one file per screen (Home, Lesson, Chart, More,
  Reader, Drills, Practice, Numerals, Sync, AudioWidgets).
- `src/content.js` / `src/vocab.js` — the curriculum: letters, words,
  phrases, sentences, topic vocabulary.
- `src/state.js` — persistence plus spaced-repetition helpers
  (`isDue`, `reviewOrder`).
- `src/lib/windowStorage.js` — `window.storage` polyfill, routing
  everything to this device's own `localStorage`.
- `src/lib/progressSync.js` — the optional cross-device sync client (see
  "Syncing progress across devices" above).
- `scripts/generate_edge_audio.py` — generates and verifies the baked-in
  pronunciation clips (see "Hearing pronunciation" above).
- `scripts/generate-official-audio.mjs` — the retired Addis AI generator (see "Hearing pronunciation" above): orchestrates
  Addis AI generation/retries, ffprobe duration checks, and ffmpeg
  silence-gap slicing, all in one file (no other script/dependency).
- `scripts/gen-icons.mjs` + `scripts/icon-template.html` — icon generator.
- `.github/workflows/deploy.yml` — builds and publishes to GitHub Pages
  on every push to this branch.
- `.github/workflows/generate-edge-audio.yml` — generates and verifies
  the built-in clips (see "Hearing pronunciation" above).
  `generate-audio.yml` is the retired Addis AI version.
- `vite.config.js` — `base` for the GitHub Pages subpath, PWA plugin
  config (manifest contents, service worker caching strategy: the
  bundled fonts are precached, the official audio clips/manifest are
  cached at runtime).

## Review (spaced repetition)

Each letter you're quizzed on gets a level from 0 to 6 and a next-due
date (`INTERVALS` in `src/state.js`: 0, 1, 2, 4, 9, 20, 45 days). A right
answer moves it up a level, a miss moves it down one.

The review session and the four review questions in every new lesson
draw from `reviewOrder()`: everything due first, weakest level first,
then longest overdue. A missed letter (level 0) is due again right
away. Earlier versions picked review letters at random and ignored
level 0, so the letters that most needed practice could go unreviewed
indefinitely.
