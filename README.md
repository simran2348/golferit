# Golferit ⛳

A 3D mini golf game that runs inside a Reddit post, built on [Devvit Web](https://developers.reddit.com/).

Every day a new **Daily Challenge** post appears with a player's course the moderators approved. Players putt across a colorful low-poly course on a floating island, try to sink the ball in as few strokes and as little time as possible, compete on that post's leaderboard, and keep a daily streak going.

## How to play

1. Open a Golferit post and tap **Play**.
2. **Press anywhere, pull back, release.** The arrow shows direction, and its length and color (green → red) show power.
3. Get the ball in the cup in as few strokes as you can:
   - A ball that rolls over the cup too fast skips across it.
   - Water or out of bounds costs **+1 stroke**, and the ball goes back to where you shot from.
   - Moving obstacles (windmill blades, sliders, spinners) can block your shot, so timing matters.
   - On a bridge you're safe; roll off it and you're in the water.
   - Sand slows the ball right down. Boost pads push it along their arrows. Roll into a portal's swirling entry and the ball pops out of its glowing exit of the same colour, still moving the same way. Portals only work one way.
   - The hole ends after 10 strokes.
4. Use the **+ / −** buttons to zoom. Zoomed in, the camera follows the ball; **⤢** shows the whole course again. Buttons are used instead of pinch so a zoom can never be mistaken for a putt.
5. Your score is saved if you're logged in to Reddit. Tap 🏆 on the post to see the leaderboard. In the game, **360°** (under 🏆) shows the course on its own: drag to spin, pinch or scroll to zoom. Windmills and tunnels turn see-through as the ball reaches them, so you can follow it through. The result popup shows the top 10 and a comment box, pre-filled with your score and yours to edit. It's posted from your account as a reply under the app's pinned score comment on that post (created on the first score), never as a top-level comment, and only once per finished round.

**Join:** logged-in players who aren't moderators see a green **Join r/<subreddit>** button next to Play on the post. Tapping it subscribes them to the subreddit the post is in, from their own account, and only on that tap. Reddit doesn't let apps check who is subscribed, so the app remembers who joined through the button and stops showing it to them. Players who joined some other way see it once; tapping it then does nothing on Reddit's side and hides it.

**Daily streak:** finish the day's challenge on that day (UTC) to extend your streak 🔥. Replaying the same day doesn't add to it, older dailies and community courses don't count, and missing a daily resets it. Days with no daily (paused by the moderators) don't break a streak.

**Ranking:** fewest strokes first, then fastest time. The timer starts at your first putt and stops when the ball drops in.

## Features

- Every course is built by a player in the editor: community courses, and daily challenges the moderators approve
- Three.js low-poly look: floating islands (more around bigger courses), a cat at play, gliding birds, wooden walls, water, soft shadows, a fixed isometric camera with button zoom
- Daily challenge post at 00:00 UTC once a moderator starts it, using the next approved player course, plus daily streaks
- Rapier physics with a fixed 120 Hz step (the same result on every device's frame rate)
- Works with mouse and touch; fills the whole view from 360 px phones to desktop fullscreen, with larger controls and a two-column editor toolbox on wide screens
- Server-timed and server-validated scores, personal bests, and a leaderboard per post (Devvit Redis)

## Course editor

Tap **🛠 Build your own course** (under the 🏆) on any Golferit post to open the editor.

- **Paint** track and water on a 15 × 15 grid. Walls are generated around the track automatically.
- **Place** the tee, the cup and obstacles: bumpers, angled walls, tunnels, boost pads, portals, spinners, windmills and sliders, plus bridges (on water) and sand traps. Tap a placed obstacle again to turn it.
- **Portals** come in up to three one-way pairs: purple, then red, then yellow. Each tap with the tool places the next one, entry first, then its exit; a dashed arrow shows where each entry leads. Tap a placed portal to swap its pair's entry and exit.
- **Separate pieces of track** are allowed when portals link them: entries on the tee's side, exits on the cup's side. Extra pieces nothing leads to are fine, but a portal can't lead to a dead end (a piece the ball can't get to the cup from). Each piece floats on its own island with open sky around it, even when the pieces are only a tile apart.
- **3D** shows the course from any angle, with a **▶ Test** button to play it straight away.
- **Undo** steps back one stroke at a time. Drafts **autosave to the server** (one per player), so they survive app updates and follow you across devices.
- The status bar explains anything that would stop the course from working: no tee or cup, pieces of track not linked by portals, a portal pointing the wrong way, tiles touching only at a corner, track surrounding empty space, and so on.
- **▶ Test** plays the draft in the real 3D engine. Nothing is submitted to any leaderboard. Sink the ball to **verify** the course; any edit clears the verification.
- **Publish** appears once you've sunk the ball, both in the result popup and in the editor. Name the course there (the button stays disabled until you do), then choose: a **community course** (posted right away from your account, with its own leaderboard) or a **daily challenge** (reviewed by the moderators first).

### Publishing

| Step     | What happens                                                                                                                                                                                                                                                                                                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Verify   | You sink the ball in **▶ Test**. The winning shot log is kept with the exact layout it was played on.                                                                                                                                                                                                                                                                                            |
| Publish  | The server rebuilds the course from the design and checks your shot log against it. A broken course or a forged run is rejected.                                                                                                                                                                                                                                                                 |
| Post     | Posted from your own account (you pressed Publish), titled `<name> · Par <n>`, so it goes through the subreddit's usual rules for user posts. Daily challenges are the exception: moderators approve each one and the app account posts it, crediting you in the title. The whole design is stored in the post's data (≤ 1.4 KB of the 2 KB limit), so the course is frozen and loads instantly. |
| Cooldown | One publish per player every 5 minutes.                                                                                                                                                                                                                                                                                                                                                          |

Community courses don't count toward streaks. Moderators remove them like any other post.

### Player courses as daily challenges

1. **Submit:** choosing **Daily challenge** runs the same checks, then puts the course on the review list instead of posting it. The moderators get a modmail. Each player can have one course waiting at a time.
2. **Review:** moderators with the "posts" permission see **Review courses** on every Golferit post. Courses show one at a time in a carousel (3D picture, name, creator, par, the creator's strokes) with **Accept**, **Test** and **Reject**. Test plays it in the real game; when the round ends, a popup offers Accept or Reject with optional remarks. The creator gets a modmail from the subreddit either way, including the remarks (the deciding moderator stays anonymous). The server checks moderator status on every decision.
3. **Queue:** approved courses are posted first approved, first posted. Moderators can still remove one from the queue.
4. **Its turn:** each daily takes the next course in the queue, and it leaves the queue once posted. Each course is used once. When the queue is empty, no daily is posted that day: the schedule skips it and the next approved course becomes the next number. There are no built-in holes any more.

On their own daily, creators aren't ranked, because they've already practised the course. Finishing it still counts for their streak.

## Tech stack

| Layer    | Tools                                               |
| -------- | --------------------------------------------------- |
| Client   | React 19, Three.js, Rapier 3D, Tailwind CSS 4, Vite |
| Server   | Node.js, Hono, Devvit Redis                         |
| Language | TypeScript (strict)                                 |

## Getting started

Requires **Node 24.18+** (see `.nvmrc`) and a Reddit account connected to [Reddit Developers](https://developers.reddit.com/).

```bash
npm install
npm run login   # once: authorise the Devvit CLI
npm run dev     # playtest live on r/golferit_dev (rebuilds on save)
```

Installing the app posts nothing. Daily challenges start when a moderator uses **Post today's daily challenge** for the first time (or **Resume daily challenges**). From then on a scheduled task posts a new one every day at 00:00 UTC. Moderators also get these subreddit menu items (**⋯ menu**):

- **Post today's daily challenge**: the first time, posts daily #1 and starts the daily schedule. After that it's a fallback if the scheduled task hasn't run yet (it never posts twice for one day).
- **Pause daily challenges** / **Resume daily challenges**: stop or restart the automatic daily post. Resume also starts the schedule if nobody has yet (first post at the next 00:00 UTC). While paused, **Post today's daily challenge** still works for a one-off. Numbering carries on where it stopped: pause after #3 and the next daily is #4.
- **Reset daily challenges**: start over at #1. Empties the review list and the approved queue, allows today's daily to be posted again, and turns the automatic post off until the next **Post today's daily challenge**. Daily posts already made stay up and playable.

## Commands

| Command              | What it does                                |
| -------------------- | ------------------------------------------- |
| `npm run dev`        | Live playtest on Reddit (`devvit playtest`) |
| `npm run build`      | Build client and server into `dist/`        |
| `npm run test:types` | TypeScript type check                       |
| `npm run lint`       | ESLint                                      |
| `npm run test`       | Unit tests (same as `test:unit`)            |
| `npm run test:unit`  | Unit tests (`src/**/*.test.ts`)             |
| `npm run deploy`     | Type check, lint, then upload a new version |
| `npm run launch`     | Deploy and publish for review               |

## Testing

```bash
npm run test                                     # all unit tests
npm run test -- --test-name-pattern=parseDesign  # only matching tests
```

Tests use Node's built-in runner (`node:test` + `node:assert/strict`). No extra dependencies. Test files sit next to the code as `*.test.ts`. Node runs the TypeScript directly.

Source files import without extensions (`./geometry`). `tools/test-resolve.mjs` is a resolve hook that retries those with `.ts`, then `/index.ts`. Test files import with explicit `.ts` and are type-checked by `tools/tsconfig.test.json`.

| Module                               | What's covered                                                     |
| ------------------------------------ | ------------------------------------------------------------------ |
| `shared/scoring.ts`                  | Score packing round-trip, strokes beat time, time clamp, duration  |
| `shared/daily.ts`                    | UTC date keys, post data, own dailies, streak rules                |
| `shared/course/rules.ts`             | Cup capture, bridges, water, out of bounds, stroke limit, labels   |
| `shared/course/geometry.ts`          | Point in polygon, area, bounds, offsets, wall segments             |
| `shared/course/obstacles.ts`         | Moving-obstacle timing, ramp height, sand, boost pads, portals |
| `shared/editor/design.ts`            | Grid helpers, immutability, starter design, `parseDesign` rejects  |
| `shared/editor/buildCourse.ts`       | Every item builds; bridges join; each invalid design has its error |
| `server/services/roundValidation.ts` | Request parsing, round plausibility checks                         |

Only pure logic is unit tested. Rendering (Three.js), physics (Rapier), Redis and Devvit APIs are checked by playtesting with `npm run dev`.

## Project structure

```
src/
  shared/          Code used by both client and server
    types/         Course data model (plain JSON-serializable data)
    constants/     Dimensions and rules
    course/        Geometry, game rules, moving-obstacle timing
    daily.ts       Daily post data, date helpers
    editor/        Editor design model and design → course builder
    scoring.ts     Score packing (strokes + time) and time formatting
    api.ts         Request/response types
  client/          Runs in the iframe on reddit.com
    splash.tsx     Feed preview: title, hole, a still 3D picture, buttons
    game.tsx       Full-screen game entry
    editor.tsx     Course editor entry (3D loads only for test play)
    editor/        Editor screen, grid, tools, test play
    game/
      engine/      Renderer, camera, lighting, render loop, cleanup
      objects/     3D meshes built from course data
      physics/     Rapier world (loaded as a separate chunk)
      logic/       Game state machine and per-step rules
      controls/    Pull-back shot input
    components/    HUD, leaderboard, result card
    services/      API client and the store that submits scores
  server/
    routes/        API, moderator menu, install trigger, scheduler
    services/      Posts, rounds, validation, leaderboard, streaks (Redis)
```

## How it works

**Data-driven courses.** A course is plain data (outline, tee, cup, water, obstacles) in `src/shared`. The renderer, the physics colliders and the server validator all read the same definition, so they can't drift apart. That data model is what a future course editor would produce.

**The game loop stays out of React.** `GameEngine` owns Three.js and Rapier and runs its own frame loop. React only re-renders on game events (a shot, a stop, a penalty, the finish). The timer updates the page directly instead of re-rendering React.

**Moving obstacles depend only on time.** The windmill's blade angle is `windmillBladeAngle(obstacle, t)` and a slider's position is `sliderOffset(obstacle, t)`. The visual mesh and its physics collider evaluate the same function, so they stay in sync.

**Each post knows its hole.** When the app creates a post it attaches `postData`: the whole player-made design, plus `{ date, number }` for a daily. Client and server both read it from Devvit's context, so the splash shows the challenge instantly and the server validates scores against the right course.

**The ramp is retired.** The editor no longer offers it, saved drafts lose theirs when resumed, and new courses can't include one (`RETIRED_ITEMS`). The engine still supports it so posts already published with ramps play exactly as before.

**The built-in holes are gone.** Every post now carries its own player-made course. Posts made on the old built-in holes (and posts from before post data) have nothing to play: the splash and game say "This course is no longer available", and the server refuses rounds on them.

**Editor designs build real courses.** A design is a tile string plus a list of items. `buildCourseFromDesign` traces the track's edges into the wall outline, turns water regions into ponds set slightly in from the walls, sizes each slider to its corridor, and adds scenery. It's pure and shared, so the client previews with it and the server can re-run it before anything is published.

**Dailies count up, not by date.** Each subreddit keeps a counter of posted dailies (`dailyCount`). Each daily also records the date of the one before it (`dailyPrev:<date>`), which is what streaks check, so paused days neither skip numbers nor break streaks. Subreddits from before the counter carry on from their old date-based number. The scheduler and the moderator menu both go through one function that creates at most one post per day.

**Fast first load.** Rapier's WebAssembly is about 1.65 MB gzipped, so it's loaded in its own chunk after the course is already on screen. The game shell is about 157 KB gzipped, and the feed splash never loads Rapier. It loads Three.js after it's on screen, renders the course once into a still picture and frees the WebGL context, so a feed of posts never holds many.

## Scoring and anti-cheat

Player identity always comes from Devvit's trusted request context, never from the request body.

1. **First putt:** `POST /api/round/start`. The server stores a single-use round with its own start time.
2. **Ball holed:** `POST /api/round/submit` with the shot log (time, position, direction and power for each shot) and the penalty count.
3. **The server:**
   - takes the official time from its own clock;
   - counts strokes itself (shots + penalties) instead of trusting a client number;
   - rejects implausible rounds: not starting from the tee, shots off the course, invalid power or direction, too many strokes, impossibly fast;
   - keeps only each player's best score.

Scores are stored in a Redis sorted set per post. The score packs strokes and time together (`strokes × 10⁸ + ms`, lower is better), so a single ranked read returns the leaderboard.

> **Limitation:** these are plausibility checks, not a full replay. Each player's best shot log is stored so a deterministic server-side replay can be added later.

| Endpoint                        | Purpose                                                                  |
| ------------------------------- | ------------------------------------------------------------------------ |
| `GET /api/init`                 | Current user, post's challenge info, your best on this post, your streak |
| `GET /api/leaderboard`          | Top 10, your best and rank, player count                                 |
| `POST /api/round/comment`       | Your own text about your last round, as a reply under the pinned comment |
| `POST /api/round/start`         | Begin an official, server-timed round                                    |
| `POST /api/round/submit`        | Validate and record a finished round                                     |
| `GET /api/editor/draft`         | Your saved editor draft (logged in)                                      |
| `PUT /api/editor/draft`         | Save your editor draft (structure-checked)                               |
| `POST /api/editor/publish`      | Post a verified course as a community course                             |
| `POST /api/editor/submit-daily` | Send a verified course to the moderators                                 |
| `GET /api/review/status`        | Is the viewer a moderator, and how many courses are waiting              |
| `GET /api/review/list`          | Waiting and approved courses (moderators)                                |
| `POST /api/review/decision`     | Approve, reject or remove a course (moderators)                          |

## Things to know

- **Logged-out viewers** can play and see the leaderboard, but scores aren't saved. They can also try the editor and test-play what they build, but a banner tells them up front that nothing will be saved, and **Publish** is replaced by a disabled "Log in to publish".
- **Leaderboards are per post.** Each daily and each community course has its own board.
- **Days are UTC.** The daily post and streak days roll over at 00:00 UTC, which isn't midnight for most players.
- **The timer is real elapsed time.** It keeps running if you switch tabs mid-round.
- **Rounds that hit the 10-stroke limit aren't submitted.**
- **WebGL 2 is required.** Unsupported devices see a message instead of the game.

## Roadmap

- [x] 3D course, lighting, responsive layout
- [x] Physics, shot controls, hazards, stroke counting
- [x] Timed, server-validated scores and leaderboards
- [x] Daily challenge with streaks, button zoom
- [x] Bridges, tunnels, sliding obstacles
- [x] Course editor (track, water, obstacles, test play, server drafts)
- [x] Publish community courses as posts
- [x] Player courses as daily challenges, reviewed by moderators
- [ ] Creator rankings
- [ ] Ramps and elevation
- [ ] Server-side replay validation

## License

BSD-3-Clause. See [LICENSE](LICENSE).
