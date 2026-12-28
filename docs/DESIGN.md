# VESPERSTONE — design

> *Light holds them. Only darkness lets you end them.*

A turn-based tactical roguelite for the browser. You are the last lamplighter, carrying a flame down
through a drowned cathedral to the thing that swallowed the sun.

## The one rule
- A creature **in light is stone**: it cannot act and your blade cannot hurt it. It can be **shoved**.
- A creature **in darkness is flesh**: it moves and attacks, and your blade can kill it.
- Your lantern throws a **cone in the direction you face**, and you face the way you move. What you look at stops.
  What you turn your back on comes.
- **Bodies cast shadows.** A stone creature blocks the beam, and whatever stands behind it is free.

Every other rule exists to make that one more interesting. If a feature does not interact with light, cut it.

## Turn order (exact)
1. The player performs one action. Whether a target is stone or flesh is decided by the light *as displayed before the action*.
2. Light is recomputed once: the **snapshot**. Nothing the creatures do changes it during their phase.
3. Each creature, oldest first: stone in the snapshot does nothing, and a wind-up in progress is held, not lost. Flesh acts.
   **Every blow is telegraphed**: it is wound up on fixed tiles in one action and lands on those tiles in the next.
   A creature that walks up to your side winds up in that same action.
4. Timed lights, darkness, salt, oil, fixed light (below) and the Gathering tick. Light is recomputed for display.

Everything is deterministic given (state, action), so the UI previews any action exactly. No hidden dice in combat.

## Actions
| Action | Effect |
|---|---|
| move | Step to an adjacent tile and face that way. Into flesh: strike for 1 and face it. Into stone: shove it and face it. Into a brazier: light it. Into a shrine: use it. |
| face | Turn in place. Costs the turn. |
| shutter | Open or close the lantern. Costs the turn. Closed: no cone, no oil burned. |
| wait | Pass. |
| tool | Use a carried tool, with a target if it needs one. |

**Shoving**: stone slides until something stops it. Into a pit: it falls, and pays double ash. Into another creature: both take 1,
stone or not. Into a wall, pillar, glass, brazier or shrine: it rests there unharmed. A creature that cannot move does not slide.

## Resources
- **Hearts**: 5 (Bullseye and Votive 6, Janus 4). A boss heals 1.
- **Oil**: burns 1 a turn while the shutter is open (Votive: every other turn). At 0 the lantern is dark. A kill gives 3, a flask 15, a stair 8.
- **Ash**: 1 to 6 for a kill. Spent at shrines, and after any floor: the first boon is free, a second costs 15 and a third 30.
  Taking none gives 2.
- **The Gathering**: the first creature crawls from the dark after 44 turns, then the gaps shrink from 9 turns to 3.
  **While your lantern is dark the count runs twice as fast**, except for the Votive. From the 14th on, each also takes a heart.

## A floor
Light every brazier to open the stair, then descend. A run is 12 floors in three strata, with a boss on 4, 8 and 12.
After each floor come the boons (relics change rules; tools are active), then a choice of 2 descents with known omens.

A floor opens with **at most 9 creatures**. Depth makes them costlier, not more numerous: up to 8 are drawn from the floor's budget, and
omens and relics add theirs. From floor 5 on, Bellringers, Eclipses and Cantors start on watch over the braziers.
The Gathering calls nothing more while 12 creatures stand.

**Fixed light** (braziers of radius 2, moonbeams, candles, flares) is safe ground, but not for ever:
- Creatures balk at its edge for 3 turns, then walk in and turn to stone.
- Stone that stands in brazier or moonlight for 10 turns crumbles and pays nothing.
- A brazier whose light falls on a boss goes out, one each turn.

## Endings
A boss that dies **while you stand in the dark** leaves its shade with you. Fell all three so and the run ends at **dusk**; otherwise
at **dawn**. State: `shades`, `ending`.

## The Stations
24 fixed puzzles outside the descent, in rising difficulty. One heart, no chance, no Gathering, no oil burned, no crumbling. The goal is to
leave nothing standing, to light every brazier, or to reach the stair. Par is the fewest actions possible, proven by exhaustive search
(`tools/solve.ts`). For each station the tests also forbid the turns that use its idea and prove that it then cannot be finished.

## Strata
1. **The Cloister** — broken nave, moonlight, ivy. Bell, stone, candlewax.
2. **The Cistern** — flooded vaults, teal light, chains and many pits.
3. **The Undersun** — bone, black gold, a wrong red light.

## Bestiary (each asks a different question about light)
| Kind | Hearts | Question |
|---|---|---|
| husk | 1 | The basic lesson. Strikes for 1. |
| lurcher | 1 | Moves two tiles at a time and goes round the light. How long can you look away? |
| moth | 1 | Inverted: moves only in light, helpless in the dark. Drains 6 oil. Casts no shadow, flies over pits. |
| cantor | 1 | Sings along a whole line for 1, and hits any creature in it. Use stone as cover. |
| brute | 3 | Cannot be shoved. Swings across three tiles for 2. |
| eclipse | 2 | No light but a flare survives near it. Moves every other turn. |
| snuffer | 1 | Ignores you and puts out braziers, whose light does not hold it. |
| wraith | 2 | Passes through walls and pillars; pits do not hold it. Strikes for 2. |
| **The Sexton** | 4 | Until first hurt he raises one husk at a time and never strikes: shove it into him, or let him come and strike in the dark. Then two husks and an arc for 1. Every wound sends him to the farthest dark grave. |
| **The Twin Saints** | 6 each | Light on both holds only the nearer, and the free one grows wrathful. |
| **The Drowned Sun** | 20 | Burns rows and columns, then diagonals, for 2. At high tide light frees and darkness holds. |

## Lanterns (starting characters)
- **Hooded** — a 90 degree cone, 4 tiles deep.
- **Bullseye** — a beam one tile wide and 9 long.
- **Votive** — a circle of 2 tiles all round. Safe, but it must be closed to kill.
- **Janus** — cones of 3 tiles ahead and behind; the flanks are always dark.

## Pillars of quality
1. **Legible**: the player can always tell which tiles are lit, what will be free after the action, and which tiles will be hit.
2. **Fair**: every death is traceable to a choice. Preview equals outcome.
3. **Beautiful**: real light. Warm flame against cold dark; silhouettes, long shadows, embers, dust.
4. **Responsive**: input is never blocked by animation; animations fast-forward.
5. **Accessible**: keyboard, mouse, touch, gamepad; reduced motion, colour-independent cues, text scale, rebindable volume.

## Architecture
- `src/core` — pure deterministic simulation, no DOM, JSON-serialisable state. Public surface: `src/core/index.ts`, types: `src/core/types.ts`.
- `src/render` — WebGL2 renderer. Consumes `GameState` + `GameEvent[]`. Never mutates state.
- `src/audio` — procedural WebAudio. Consumes the same events.
- `src/ui` — DOM overlay: HUD, menus, tutorial, settings.
- `src/app` — glue: input, game loop, saves, meta-progression.
- `tools` — bots and balance reports.

No runtime dependencies and no external assets: all art and sound are procedural.
