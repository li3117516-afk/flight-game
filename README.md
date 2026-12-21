# 云脊航线 · Ridgewind Courier

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/li3117516-afk/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/li3117516-afk/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

An original, fully offline flight game. You are the Lantern Isles' mail
pilot: take off from the harbour runway, thread eight glowing sky-rings
over pine ridges, lighthouse straits and harbour towns, ride the ridge
wind home, and grease the landing on Runway 36.

## How to fly

Open `game/index.html` in any desktop browser. No build step, no
server, no network: markup, styles, logic, Canvas art and synthesized
WebAudio sound are all in the files under `game/`.

- **Take off** — hold `Shift` to spool the throttle up; at flying speed,
  ease back with `↑` / `W` and climb toward the gold beacon.
- **Bank & pitch** — `←` `→` / `A` `D` bank into a turn, `↑` `↓` /
  `W` `S` pitch. The mouse steers too: lean it left or right to bank,
  raise or lower it to climb or descend.
- **Throttle & brake** — `Shift` / `Ctrl` work the throttle, `Space`
  is the air-brake for the approach.
- **Cameras** — `C` swaps the chase view for a lit cockpit: airspeed,
  altimeter, artificial horizon, heading and climb gauges, with the
  prop spinning ahead of the windscreen. `M` mutes, `P` pauses,
  `R` restarts the route.

## The flight model

A small honest model, not an on-rails demo: thrust against drag and
gravity along the flight path, turns that come from bank angle, a wing
that stalls below about 26 m/s (buffet, nose-drop and a warning horn),
ridge wind that strengthens with altitude and fades in the harbour
bowl, fuel that burns with throttle, and terrain that ends the flight
if you meet it. Touch-and-goes are allowed; the scored landing needs
all eight rings, a heading near 360°, and a gentle sink rate — the
softer the touchdown, the bigger the bonus.

## The world

- **Lantern Isles** — a hand-shaped archipelago rendered as shaded
  low-poly terrain: snow-crowned ridge, pine slopes, sand shores, a
  harbour town of lit houses, villages, sailboats, a rotating
  lighthouse beam, drifting clouds and flocks of birds, all at golden
  hour.
- **HUD** — speed and altitude tapes, a compass strip with the exact
  heading, a target arrow with distance and climb/descent to the next
  ring, throttle and fuel bars, stall / terrain / low-fuel warnings,
  and a live chart of the isles with the mail route drawn on it.
- **Scoring** — each ring pays for centring and for combo streaks;
  the landing pays for softness, and a time bonus rewards a brisk
  route. Your best score is kept in `localStorage`.
- **Sound** — a puttering prop engine that follows the throttle, wind
  that rises with airspeed, ring chimes that climb with the combo,
  a stall horn, touchdown thumps and a small fanfare, all synthesized.

## Repository structure

- `game/index.html` — page, styles and the mission/help panels.
- `game/src/world.js` — the archipelago: peaks, terrain height,
  runway, the eight rings, towns, forest, boats, lighthouse, clouds.
- `game/src/audio.js` — WebAudio synthesis: engine, wind, chimes.
- `game/src/game.js` — flight model, 3D projection, terrain/object
  rendering, chase plane and cockpit, HUD, rings, landing and scoring.
- `screenshots/` — four real 1280×720 captures: the chase view
  threading Ferry Crossing, the cockpit over Ridge Crown, banking past
  the lighthouse, and final approach to Runway 36.
- `main.ts` — Node 22 hand-in program (standard library only): copies
  `game/` and `screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`)
  and writes `dossier.json` via the vendored make.fun library.
  Deterministic output.
- `vendor/makefun-game.ts` — the competition kit's library, copied
  unchanged.
- `LICENSE` — MIT.

## Run the hand-in program

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
