# arcade feed

An endless, scroll-snapping feed of one-level arcade games, in English and Québec French. Sister project of [puzzle feed](https://puzzle.garand.dev): same shell, look and themes, but each card is a short real-time arcade level scored with stars (turn-based games go to puzzle feed, see [Which feed?](#which-feed)). Static site, no backend; profile and stats live in `localStorage`.

## Development

```sh
mise install          # once: installs the pinned Node
npm ci
npm run dev           # http://localhost:5190 (puzzle feed uses 5180)
npm run check         # fmt:check, lint, typecheck, knip, test — what CI runs
npm run e2e:smoke     # every game × 3 levels in Chrome with random input: fails on any exception
npm run e2e:fit       # every card on small phones, both languages: fails on anything cut or overlapping
npm run e2e:shots     # screenshots of every game, to look at (options at the top of scripts/e2e-*.mjs)
```

The Android app (on the F-Droid repo at https://fdroid.garand.dev) bundles the same build: see [android-foss/README.md](android-foss/README.md). Releases are `vX.Y.Z` tags.

## How a card works

1. The card deals a level (`GameDef.create`) and shows it behind a **start gate** (rules, ★★ / ★★★ goals, best score). Nothing moves until the player taps Play (or Space / Enter).
2. While playing, the card runs one `requestAnimationFrame` loop and calls the game's `frame(dt)` (`dt` capped at 1/20 s). Only the visible card ever runs.
3. Scrolling away, hiding the tab, another window, turning the phone sideways, opening a sheet, or P / Esc **pauses**; coming back shows Resume. The game gets the keyup of every key still held.
4. The game calls `ctx.win()` or `ctx.lose()`. Stars come from the final score (`GameDef.stars(d)` gives the ★★ and ★★★ thresholds; any clear earns ★). The result panel shows the score, the best score at that difficulty, and from the second try the best on that very level. Again replays the same seed. Next scrolls on, by itself after a clear unless the player probably wants another try (the next star was close, or they're already retrying).

## Levels

Each game has its own level, Easy to Master (`src/core/levelling.ts` has the rules, `store.ts` the storage).

- **Up** after two ★★★ clears in a row or three clears with ★★ or more, **down** after two losses in a row. Getting back to a level the game was eased off from takes three ★★★ or five ★★, so players between two levels don't bounce.
- **One result per seed.** The first try at a level decides, since replays are easier. A level lost first and cleared on a retry counts as a plain ★ clear, so Again never demotes or promotes twice.
- **Leaving counts.** Scrolling away from (or skipping) a run after 8 seconds is a loss for the level. Less than that, or a card never started, is nothing. Coming back and finishing replaces it.
- **New games start near the player's level**: the starting level from Settings, adjusted by the latest results overall, then in the same category. A game with results of its own is never touched, and picking a starting level by hand starts the estimate over.
- **Picking a level locks it** until the player goes back to Auto. Daily and challenge runs never move a level.

The feed also deals a little less of the games a player keeps leaving (`src/core/taste.ts`, at most halved; Settings > Learn my taste).

## Daily and challenges

- **Daily** (`/daily`, `src/core/daily.ts`): three runs a day, the same for everyone, always Easy, Medium and Hard so scores compare whatever level each player is at. Tries are unlimited and the best score and stars stay. Each slot takes the game that ranks first by a hash of date, slot and id, so adding a game changes only the few slots it wins; a day is stored once opened. Days change at 4 am, like the streaks.
- **Streaks** (`src/core/streak.ts`) forgive one missed day in any seven. A day counts for the daily streak once all three runs were played, won or lost.
- **Challenge links** (`/c/<game>-<level>-<seed>-<score>-<version>`, `src/core/challenge.ts`) open that exact level with the score to beat. The score is only what the link says. **When a change makes the same seed deal another level, bump the game's `genVersion`**: older links then say so instead of opening the wrong level.
- **Goals** (`src/core/goals.ts`) are computed from the profile and shown on the Profile tab.

## Which feed?

A game belongs here, in **arcade feed**, if any of these is true:

1. **Clock**: a timer or countdown can end the level or set the score.
2. **Things move on their own**: the state changes without player input (falling, flowing, enemies, scrolling).
3. **Timing or reflexes**: when you act matters (a timed reveal, sequence playback, tap windows).
4. **Physical skill**: the result comes from continuous aim or power through a physics simulation.

Otherwise it's a **puzzle** and belongs in [puzzle feed](https://puzzle.garand.dev): turn-based, discrete moves, and the board waits forever. Move limits, lives, random refills and hidden info are fine in puzzles.

Tie-break: if every animation were instant and the player took an hour per move, would the game play the same? If yes, it's a puzzle. The same genre may exist in both feeds only if the arcade version adds a real-time element (Memory here flashes its tiles for a moment; puzzle feed's Swap is plain match-3, so Swap, Clusters, Doubles and Crates moved there).

## Games

| Category     | Game (id)                         | One level                                                                        |
| ------------ | --------------------------------- | -------------------------------------------------------------------------------- |
| Aim & bounce | Bricks (`bricks`)                 | break every brick with a paddle and three lives                                  |
| Aim & bounce | Peg Shot (`pegs`)                 | shoot balls through a peg field to clear the orange pegs                         |
| Aim & bounce | Bubble Pop (`bubbles`)            | clear every bubble before the dropping ceiling crosses the line                  |
| Aim & bounce | Sky Guard (`skyguard`)            | intercept a wave of missiles with enough cities still standing                   |
| Aim & bounce | Mini Golf (`golf`)                | sink one seeded hole within the stroke limit                                     |
| Aim & bounce | Archery (`archery`)               | reach a points total with a few arrows, against gravity and wind                 |
| Aim & bounce | Snip (`snip`)                     | cut ropes in the right order and timing to drop a sweet into a hungry critter    |
| Aim & bounce | Sling (`sling`)                   | fling a few stones to pop every grumpy blob sheltered in wood and stone forts    |
| Aim & bounce | Pinball (`pinball`)               | reach a target score with three balls on a seeded flipper table                  |
| Reflex       | Dodge (`dodge`)                   | survive a timed run of falling and flying hazards                                |
| Reflex       | Snake (`snake`)                   | eat a number of pellets on a walled map without crashing                         |
| Reflex       | Whack (`whack`)                   | tap a number of critters before the timer, never the spiky decoys                |
| Reflex       | Rocks (`rocks`)                   | shoot every rock and its fragments in a wrap-around field; misses jam the gun    |
| Reflex       | Formation (`formation`)           | clear a marching formation before it lands                                       |
| Reflex       | Paddle Duel (`duel`)              | beat the rival paddle to a target score                                          |
| Reflex       | Slice (`slice`)                   | swipe through every tossed fruit without slicing the bombs                       |
| Reflex       | Maze Chase (`chase`)              | eat every seed in a hedge maze while dodging the hunting owls                    |
| Reflex       | Claim (`claim`)                   | fence off a share of the field while sparks and crawlers hunt your line          |
| Reflex       | Beat (`beat`)                     | tap the lanes in time with a synthesised song and finish with enough accuracy    |
| Reflex       | Trails (`trails`)                 | ride a light cycle that leaves a solid trail and outlast every rival             |
| Reflex       | Sky Raid (`raid`)                 | weave through bullet-pattern waves and shoot down the boss at the end            |
| Run & fly    | Flutter (`flutter`)               | flap through a number of gates                                                   |
| Run & fly    | Runner (`runner`)                 | jump and duck your way to the finish line                                        |
| Run & fly    | Lander (`lander`)                 | touch down softly and upright on a pad with limited fuel                         |
| Run & fly    | Crossing (`crossing`)             | hop across roads and rivers to fill the home slots in time                       |
| Run & fly    | Marble Run (`tilt`)               | tilt the board to roll a marble past pits into the goal hole in time             |
| Run & fly    | Hop (`hop`)                       | bounce from platform to platform up to the finish flag                           |
| Stack & drop | Falling Blocks (`falling-blocks`) | clear a number of lines from a rubble start without topping out                  |
| Stack & drop | Fruit Merge (`merge`)             | merge a limited crate of fruit up to a target size before the jar overflows      |
| Stack & drop | Block Stack (`tower`)             | time each drop to stack a tower to a target height                               |
| Stack & drop | Gem Fall (`gemfall`)              | drop sticks of three gems to line up colours and clear a number before overflow  |
| Think        | Mines (`mines`)                   | open every safe cell of a no-guess mine field against the clock                  |
| Think        | Memory (`memory`)                 | tap back the tiles that flashed, round after round, before the clock runs out    |
| Think        | Copycat (`echo`)                  | repeat a growing sequence of pads for a number of rounds                         |
| Think        | Dig (`dig`)                       | dig tunnels to lead a share of the water into the pipe, avoiding rock and sludge |
| Think        | Pipeline (`pipeline`)             | lay pipes so the flow passes enough of them before it spills                     |
| Think        | Bastion (`bastion`)               | build and upgrade towers to hold the keep through every wave of creeps           |
| Match        | Marble Chain (`chain`)            | pop a rolling marble chain by shooting 3 of a kind before it reaches the hole    |

## Layout

```
src/
  main.ts          shell: tabs, routing (/, /daily, /daily/<n>, /c/<code>, /games, /game/<id>, /play/<id> feed of one game, /stats, /settings)
  core/            types (GameDef, GameCtx), store (profile), levelling, taste, daily, streaks, challenge links, goals, i18n, rng, telemetry
  ui/              DOM helpers, sheets, help dialog, result panel, confetti
  app/             feed (deals ahead when idle, puts far cards to sleep), nav, turn-your-phone card, update banner, card/ (card, frame loop, clock, fit, on-screen pad, settings sheet)
  pages/           Daily, Games (search names in aliases.ts), single card, Profile with goals, Settings
  kits/arena/      canvas playfield in world units: DPR scaling, theme colours, pointer → world, style-aware pieces
                   (box, block, ball, gem, field), fx (bursts, rings, floating text, shake, flash), easing
  kits/gesture/    pointer gestures on the canvas (press, drag, swipe, tap, release), arrow/WASD key directions and held left / right keys
  kits/level/      clamp, twists that suit a level kind, picking a hand-made level
  kits/glyph/      shapes that pair with palette colours, a second cue for colour-matched pieces
  kits/sound/      8-bit sound effects synthesised with Web Audio (no files), and short vibrations
  games/<id>/      one game per folder: index.ts (auto-registered), rules.ts (pure logic), style.css
  styles/          tokens and shared components (from puzzle feed) + arcade.css (gate, stars)
android-foss/      Capacitor Android app for F-Droid (npm run build:android)
test/              vitest (happy-dom): registry contract, store, per-game rules
```

## Adding a game

Create `src/games/<id>/index.ts` exporting a `GameDef` (see `src/core/types.ts` and `src/games/bricks/` as the example):

- Add the names people search the genre by to `src/pages/aliases.ts` (generic words, both languages; they're never shown).
- `name` / `rules` getters via `L()`, both ≤ 60 characters; `help()` with a goal, 3–6 steps (rules then controls) and tips.
- `category`: `match`, `aim`, `reflex`, `move`, `stack` or `think` (`src/core/categories.ts`).
- `genVersion`: leave it out; bump it (from 1) when the same seed starts dealing another level.
- `stars(d)` → `[two, three]` score thresholds, `par(d)` → typical run length in seconds.
- `create(ctx)`: build into `ctx.root` (usually `new Arena(ctx.root, W, H, redraw)`), report with `ctx.score()`, `ctx.lives()`, `ctx.status()`, end with `ctx.win()` / `ctx.lose()`. Return `{ frame, draw, onKey, destroy }`. `onKey` gets keydown and keyup; for left / right held to move, use `LeftRight` from `kits/gesture`, so rolling from one key to the other never stops dead. The game must redraw fully from `draw()`: cards far off screen give their canvas back, and it comes back blank.
- Variety: deal one of several level kinds (layouts, twists, enemy mixes) with `dealKind(ctx.rng, d, KINDS)` from `core/variety.ts` and name it with `ctx.variant({ id, name, blurb })` for the start gate. `stars(d)` can't see the kind, so keep every kind's score potential comparable, and test that each one can be cleared.
- Combos: big combos should unlock real events (a power, a bonus wave, a multiplier), not just points. `kits/combo` has a `Combo` counter with milestones, `comboPop` for each step and `comboTier` for a milestone (`fx.strip`, a tag at the top edge that leaves the action visible). Keep `fx.banner`, across the middle of the field, for breaks in play: a new wave, a boss.
- Sound: call `sfx(name)` from `kits/sound` at each discrete event (a hit, a pop, a shot), with `pitch` or a combo `step` so repeats don’t grate, and `haptic(ms)` for big impacts only. The card already plays the start, lost-life, win and lose sounds.
- Pointer input on the canvas (`touch-action: none` is set by the arena), so drags never scroll the feed.
- On-screen buttons: `pad` lists buttons under the field (`left` / `right` thumb groups, or `'dpad'`), each sending a key your `onKey` already handles (helpers in `core/pad.ts`). Leave it out for games played by tapping the pieces. Players can hide them in Settings.
- Colours only from theme tokens (`arena.colors`), scoped tone in `style.css`: `[data-puzzle='<id>'] { --accent: var(--pN); }`.
- Keep game logic pure in `rules.ts` and test it (Bricks has an autopilot that must clear every level).
