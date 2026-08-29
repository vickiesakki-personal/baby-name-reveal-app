# Baby Name Reveal — Live Prediction Game

A three-screen live app for a South Indian naming ceremony: guests scan a QR
code and predict the baby's name, predictions stream onto the projector in
real time, the organizer locks guessing and plays an embedded reveal video,
and then announces the winner — all synced instantly across every device.

---

## 1. Architecture

```
Next.js 14 (App Router, TypeScript, Tailwind)
        │
        ├── /display   — projector/TV screen (public, read-only)
        ├── /guest     — mobile page guests reach via QR code
        └── /organizer — PIN-protected control panel
        │
        ▼
Supabase (Postgres + Realtime + RLS)
        ├── events          (current state machine step)
        ├── predictions     (guest guesses)
        ├── winners         (published only after ANNOUNCE WINNER)
        └── event_secret    (the real name — service-role access only)
```

**Why Supabase:** free tier, hosted Postgres, and a realtime layer built on
Postgres logical replication — guests' inserts appear on the projector in
well under a second with no extra infrastructure to run at the venue.

### Data flow
- `/display`, `/guest`, and `/organizer` all read `events`, `predictions`,
  and `winners` directly from Supabase using the **anon key** and Realtime
  subscriptions (fast, simple, and safe — those tables never contain the
  secret name).
- All **writes** (submitting a prediction, locking, starting the reveal,
  announcing a winner, deleting a prediction, resetting) go through Next.js
  **API routes** using the **service-role key**, which is never sent to the
  browser. This is also where business rules are enforced (e.g. "you can
  only submit while `PREDICTIONS_OPEN`").

### State machine
```
PREDICTIONS_OPEN → PREDICTIONS_LOCKED → REVEAL_PLAYING → NAME_REVEALED → WINNER_REVEALED
```
The current state lives in the `events` table. Every screen subscribes to
that row, so a refresh (or a projector reboot) simply re-syncs to whatever
state the event is currently in — nothing restarts from scratch.

## 2. Database schema

See [`supabase/schema.sql`](supabase/schema.sql) — run it once in the
Supabase SQL editor. It creates:

- `events` — one row per event: state, tie-handling rule, similarity
  threshold, and the name's meaning (shown on the reveal screen).
- `predictions` — guest id (random id generated in the guest's browser,
  used to prevent duplicate submissions from the same device), guest name,
  original prediction (for display), normalized prediction (for matching),
  timestamp.
- `event_secret` — **the real name, in its own table with zero Row Level
  Security policies for anon/authenticated roles.** Only a server holding
  the service-role key can read it.
- `winners` — populated only when the organizer presses **ANNOUNCE
  WINNER**; this is the first moment any winner information becomes public.

Realtime is enabled on `events`, `predictions`, and `winners` only —
`event_secret` is never added to the realtime publication.

## 3. How the secret name is protected

This was the most important requirement, so it's enforced in layers:

1. **It's never in any client bundle, HTML, or JS.** The name lives only in
   the `event_secret` table and in your `.env` file (used to seed that
   table). It's never hardcoded into any `app/**` file that ships to the
   browser.
2. **Row Level Security blocks it at the database.** `event_secret` has RLS
   enabled with **no policies at all** for the `anon`/`authenticated`
   roles, so even a guest with your Supabase URL and anon key cannot query
   it directly.
3. **One narrow, self-checking API route.** `GET /api/reveal-name` is the
   only endpoint that can ever return the name. On *every single request*
   it re-checks the event's current state, live from the database. If the
   state isn't `NAME_REVEALED` or `WINNER_REVEALED`, it returns `403` and
   nothing else. There's no client-side flag or cached value to tamper
   with — the gate is enforced fresh, server-side, every time.
4. **The prediction wall never reveals correctness.** Predictions are
   displayed exactly as submitted, with no "correct/close" indicator,
   scoring, or highlighting — even an exact match to "EMAYA" looks like any
   other guess until the reveal video has actually played.
5. **Winner calculation happens server-side**, using the `SUPABASE_SERVICE_ROLE_KEY`,
   inside `/api/organizer/winner/calculate` (organizer-auth gated) — the
   comparison logic and the answer never reach the browser during
   calculation, only the organizer's final, chosen result gets published.

## 4. MP4 reveal video playback

The video is a plain HTML5 `<video>` element on `/display`, so there's no
dependency on YouTube or any external service (important for spotty venue
WiFi).

- **Recommended:** drop your file at `public/reveal-video.mp4` — it's
  bundled with the app and served locally, so playback never depends on
  live internet at the venue.
- Alternatively, set `NEXT_PUBLIC_REVEAL_VIDEO_URL` to a hosted URL (e.g. a
  Supabase Storage public URL) if you'd rather not rebuild/redeploy to
  swap the video.

When the organizer presses **PLAY REVEAL VIDEO**, the event state moves to
`REVEAL_PLAYING`; the display screen goes full-black and plays the video
with native controls hidden. When the video's `onEnded` event fires, the
display calls `/api/organizer/reveal/complete`, which moves the state to
`NAME_REVEALED` — this is the exact moment `/api/reveal-name` starts
returning the answer. Browsers naturally hold the last rendered frame once
a video ends (with controls hidden), so the final frame stays on screen
under the name/meaning text.

## 5. Winner matching

Implemented in [`lib/similarity.ts`](lib/similarity.ts):

- Guesses are normalized (lowercased, trimmed, accents/punctuation
  stripped, whitespace collapsed) before comparison — the original spelling
  is kept separately for display.
- **Exact match** (normalized guess === normalized "Emaya") wins outright.
  If several guests match exactly, `tie_handling` on the `events` row
  decides: `ALL_EXACT_WINNERS` (default) or `EARLIEST_EXACT_SUBMISSION`.
- If nobody matches exactly, similarity is scored with **normalized
  Levenshtein distance** (`1 - editDistance / longerLength`, so 1.0 =
  identical). Only guesses at or above `similarity_threshold` (default
  `0.55`, tune it on the `events` row) are eligible, which keeps unrelated
  names from being treated as "close" just because they share a couple of
  letters. The highest-scoring guess(es) become the closest-match
  suggestion.
- The organizer always sees the **suggested winner with its similarity %**
  privately first (`Calculate Suggested Winner`) and must press **CONFIRM
  WINNER** — nothing is ever chosen or shown to guests automatically.

---

## 5a. Rehearsal mode

The organizer dashboard has two tabs: **LIVE MODE** and **REHEARSAL MODE**
(a banner at the top always shows which one is active).

Rehearsal is a fully isolated second event row (`REHEARSAL_EVENT_ID`,
seeded in `supabase/schema.sql`), with its own predictions, its own
winner, and its own mini copy of the state machine. It's reached only
through dedicated `/api/organizer/rehearsal/*` routes (auth-gated, and
`REHEARSAL_EVENT_ID` is deliberately **not** a `NEXT_PUBLIC_` variable, so
it's never knowable from any browser). None of those routes ever touch
`NEXT_PUBLIC_EVENT_ID` — this is enforced both by code review and by a
static test (`tests/rehearsal-isolation.test.ts`).

In rehearsal mode you can:
- **GENERATE SAMPLE PREDICTIONS** — inserts ~9 canned test guesses (an
  exact uppercase, lowercase, and mixed-case match; several near
  misses; a couple of unrelated guesses) so you can rehearse matching
  without needing real guests.
- Walk through **LOCK GUESSES → PLAY REVEAL VIDEO → (name reveal
  preview) → Calculate Suggested Winner → CONFIRM WINNER & ANNOUNCE**,
  exactly mirroring the live flow.
- **RESET REHEARSAL** any time (confirmation required) to clear rehearsal
  predictions/winner and start over — this can never affect live data.
- **Exit Rehearsal** to return to the live dashboard instantly.

Real guests scanning the QR code always submit to the **live** event only
— `/guest` has no rehearsal mode and no way to reach the rehearsal event.

## 5b. Pre-event readiness panel

The top of the live dashboard shows a readiness checklist combining:
- **Client-side checks:** the reveal MP4 is found and its metadata loads,
  a best-effort audio-track detection, whether the Realtime WebSocket is
  connected, and whether an `/display` screen is currently present (via a
  Supabase Realtime Presence channel `/display` joins on load).
- **Server-side checks** (`GET /api/organizer/readiness`): Supabase
  connectivity, that the secret answer row exists, and — importantly — a
  **live security self-test** that attempts to read `event_secret` using
  the public anon key and confirms it's rejected by RLS. If that probe
  ever succeeds, the panel shows a bright `ERROR`, because it would mean
  the secret really is exposed.

Each row shows `READY` / `WARNING` / `ERROR`. **TEST REVEAL VIDEO** stays
available from this panel for a full manual playback/audio check — it
never changes live or rehearsal event state.

## 6. Local development

```bash
npm install
cp .env.example .env.local     # then fill in the real values (see below)
npm run dev
```

Open:
- `http://localhost:3000/display` — projector screen
- `http://localhost:3000/guest` — guest page (open on your phone, or scan
  the QR code shown on `/display`, which points at your deployed URL)
- `http://localhost:3000/organizer` — control panel (enter your PIN)

## 7. Supabase setup

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** and run the contents of `supabase/schema.sql`. This
   creates the tables, RLS policies, realtime publication, and seeds one
   event with the secret name `EMAYA`. **Edit the last `insert` statement
   first if you want a different `event_id` or you're reusing this schema
   for another baby's ceremony.**
3. Go to **Project Settings → API** and copy:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (keep this secret —
     it's only ever read on the server)
4. Set `NEXT_PUBLIC_EVENT_ID` to the same UUID you used in the live seed
   insert (the default `00000000-0000-0000-0000-000000000001` works out
   of the box if you didn't change it), and `REHEARSAL_EVENT_ID` to the
   second seeded UUID (`00000000-0000-0000-0000-000000000002` by
   default).

## 8. Environment variables

See `.env.example`. In summary:

| Variable | Where used | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | client + server | public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | client + server | public, read-only via RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | server only | **secret**, never exposed |
| `ORGANIZER_PIN` | server only | the PIN organizers type to log in |
| `ORGANIZER_SESSION_SECRET` | server only | random string used to sign the login cookie — generate one with `openssl rand -hex 32` |
| `NEXT_PUBLIC_EVENT_ID` | client + server | which LIVE event row to use |
| `REHEARSAL_EVENT_ID` | server only | the isolated rehearsal event row — never sent to the browser |
| `NEXT_PUBLIC_REVEAL_VIDEO_URL` | client | defaults to `/reveal-video.mp4` |

## 8a. Automated tests

```bash
npm test          # vitest — normalization, winner matching, isolation guards
npm run typecheck  # tsc --noEmit
npm run lint       # next lint
npm run build      # full production build
```

`tests/similarity.test.ts` and `tests/winner.test.ts` cover, with no
database required (they test the pure `lib/similarity.ts` and
`lib/winner.ts` modules directly):
- every case variation of the secret name normalizing identically
  (`EMAYA`, `emaya`, `Emaya`, `eMaYa`, `"  EMAYA  "`)
- leading/trailing trim and internal-whitespace collapsing, without
  destroying legitimate multi-word names (`"Anu   Priya"` → `"anu
  priya"`, never `"anupriya"`)
- exact-match detection winning over closest-match regardless of how
  many near-misses exist
- both tie-handling modes (`ALL_EXACT_WINNERS`, `EARLIEST_EXACT_SUBMISSION`)
  and that the result is deterministic across repeated runs (never random)
- closest-match similarity scoring being case-insensitive, threshold
  behavior (raising/lowering `similarity_threshold` changes what counts
  as "close"), and unrelated names never being force-ranked as a match

`tests/rehearsal-isolation.test.ts` statically verifies every rehearsal
route imports `REHEARSAL_EVENT_ID` and never references
`NEXT_PUBLIC_EVENT_ID` (and vice versa for live routes), and that the
live reset endpoint still requires the full `"RESET LIVE EVENT"` phrase.

## 9. Deployment

Deploy to **Vercel** (simplest path for Next.js):

```bash
npm i -g vercel
vercel
```

Then in the Vercel project's **Settings → Environment Variables**, add all
the variables from `.env.example` with your real values. Redeploy after
adding them.

If you're bundling the video locally, add `public/reveal-video.mp4` to the
project *before* deploying (it's git-ignored by default in this repo —
remove that line from `.gitignore` if you want it committed, or upload it
directly in your deployment pipeline).

## 10. Uploading / replacing the reveal video

- Simplest: put the final file at `public/reveal-video.mp4` (exactly that
  name) and redeploy. See `public/README-VIDEO.txt`.
- Use the **TEST REVEAL VIDEO** button in the organizer dashboard any time
  beforehand to confirm the file plays with audio — this never touches the
  live event state, so you can test as many times as you like.

## 11. Generating / using the guest QR code

You don't need to generate anything separately — `/display` renders a live
QR code (via `qrcode.react`) that always points at `<your deployed
URL>/guest`. Just open `/display` on the venue's TV/projector once your
site is deployed, and the correct QR code appears automatically.

## 12. Testing before the ceremony — suggested run-through

1. Deploy the app and open `/organizer` on your laptop/phone; log in with
   your PIN.
2. Open `/display` on the actual projector/TV you'll use at the venue.
3. Use **TEST REVEAL VIDEO** in the organizer panel to confirm video +
   audio playback on that specific device/browser.
4. From 2–3 other phones, open `/guest` (or scan the QR code on
   `/display`) and submit a few test predictions — confirm they appear
   live on `/display` within a second or two.
5. Press **LOCK GUESSES** → confirm the guest page now shows "Predictions
   are now closed."
6. Press **PLAY REVEAL VIDEO** → confirm it plays full-screen on
   `/display`, and that the name screen appears automatically once it
   ends.
7. Press **Calculate Suggested Winner**, review the result, then **CONFIRM
   WINNER** → confirm the celebration screen appears on `/display`.
8. Press **RESET EVENT** (type `RESET` to confirm) to wipe the test data
   and put predictions back open before the real event starts.

---

### Notes on reliability at the venue

- The reveal video is served as a local static file by default — it will
  keep working even if venue WiFi degrades once loaded, since Next.js
  serves it directly from the same box.
- All screens auto-reconnect to Supabase Realtime if the connection drops
  (a small "Reconnecting…" badge shows on `/display` while it does).
- Refreshing any screen at any point re-syncs it to the *current* event
  state rather than restarting the experience.
- Guest submissions are rate-limited per IP and deduplicated per-device to
  avoid accidental double-submits; the organizer can manually delete any
  obviously invalid row before locking.
