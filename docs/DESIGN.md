# VESPERSTONE — design

> *Light holds them. Only darkness lets you end them.*

A turn-based tactical roguelite for the browser. You are the last lamplighter, carrying a flame down
through a drowned cathedral to the thing that swallowed the sun.

## The one rule
- A creature **in light is stone**: it cannot act and your blade cannot hurt it. It can be **shoved**.
- A creature **in darkness is flesh**: it moves and attacks, and your blade can kill it.
- An **awake** creature is flesh in any light (`data.loose` above 0). Some are awake from the start in the deep; the rest are woken by the bell
  or by standing too long in light that is not yours.
- Your lantern throws a **cone in the direction you face**, and you face the way you move. What you look at stops.
  What you turn your back on comes.
- **Bodies cast shadows.** A stone creature blocks the beam, and whatever stands behind it is free.

Every other rule exists to make that one more interesting. If a feature does not interact with light, cut it.

## Turn order (exact)
1. The player performs one action. Whether a target is stone or flesh is decided by the light *as displayed before the action*.
2. Light is recomputed once: the **snapshot**. Nothing the creatures do changes it during their phase.
3. Each creature, oldest first: stone in the snapshot does nothing, and a wind-up in progress is held, not lost. Flesh acts.
   **Every blow is telegraphed**: it is wound up on fixed tiles in one action and lands on those tiles in the next.
   A creature that walks up to your side winds up in that same action. A husk, lurcher, eclipse or wraith whose blow meets nobody is
  **carried into the tile it struck**. Creatures never mark a wall.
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
- **Hearts**: 5 (Bullseye 6, Votive 4). They come back through relics, boons, shrines and ash.
- **Oil**: burns 1 a turn while the shutter is open (Votive: every other turn). At 0 an open lantern still
  lights the one tile you face. A kill gives 3, a flask 15, a stair 8.
- **Ash**: 1 to 6 for a kill. Spent at shrines, and after a floor on mending: 1 heart for 30 ash, and 25 more for each heart after the first,
  for the rest of the descent. Taking no boon gives 2 ash. A wounded player who can heal has a 20% chance of a free
  one-heart boon in the last slot after a floor without a keeper. A shrine offers two hearts for 16 ash. Paper Shroud spends all your ash to stop a blow if you have at least 12.
- **The Gathering**: the first creature crawls from the dark after 30 turns, then the gaps shrink from 10 turns to 3.
  **While your shutter is closed the count runs twice as fast**, except for the Votive. At most 5 of those it called stand at once.
  From the 7th toll on, each wakes every creature for one turn. From the 14th on, each lights the cold brazier nearest to you, so every floor
  opens in the end. From the 20th on, each also takes a heart: that only ends what would never end.
  Where a keeper stands the bell calls nobody; every toll wakes the keeper instead, and it is silent once the keeper has fallen.

## A floor
Light every brazier to open the stair, then descend. A run is 12 floors in three strata, with a boss on 4, 8 and 12.
After each floor come the boons (relics change rules; tools are active), then a choice of 2 descents with known omens.

A floor opens with **at most 9 creatures**. Depth makes them costlier, not more numerous: up to 8 are drawn from the floor's budget, and
omens and relics add theirs. From floor 5 on, Bellringers, Eclipses and Cantors start on watch over the braziers.
From floor 3 on some creatures stand in file, each in the shadow of the one before it. From floor 5 on every second husk is a lurcher, and 2 to 4
creatures are awake from the start; those begin far from you.
The Gathering calls nothing more while 12 creatures stand.

**Fixed light** (braziers of radius 2, moonbeams, candles, flares) is safe ground, but not for ever:
- Creatures balk at its edge for 3 turns, then walk in and turn to stone.
- Stone that stands in brazier or moonlight for 10 turns wakes, and light never holds it again.
- A brazier whose light falls on a boss goes out, one each turn.

**Set pieces**: three of four descents have one floor with a light of its own (`floor.rule`), never more than one.
- *The Turning Lamp* (`lamp`): a beam 5 tiles deep turns about a pillar, a quarter every 2 turns.
- *The Drowned Choir* (`tide`): the rule is turned over for the whole floor. Light frees, darkness holds.
- *The Field of Candles* (`pyre`): whatever dies burns on as a candle for 8 turns.

## Endings
A fallen keeper leaves its **shade** on the floor where it stood. Any light burns it, but you have one action first to close the shutter.
Wait on it in the dark and it goes with you; each one carried brings the bell 6 turns sooner on every later floor. The Drowned Sun leaves one only
to somebody who carries two, and all fires go out with it: take that one too and the descent ends at **dusk**, let it burn and it ends at **dawn**.
State: `shades`, `ending`, marks of kind `shade`.

## Equipment tactics
- With Blackened Knife, snuff your own tile for a stronger strike even if Lidless Saint keeps your shutter open.
- Lay Blessed Salt across a doorway to charge Held Breath while enemies approach. One strike spends the charge.
- With Tallow Hands, a Grave Candle marks a safe patch and returns 8 oil. The light left by waiting with Dripping Candle gives no oil.
- When aiming a tool, the forecast can show where the Cap will enable the Knife, whether Salt will charge Held Breath,
  or how much oil the Candle will restore before the lamp burns fuel. Strike forecasts combine the two damage bonuses.
  Danger takes priority when the panel is crowded. Keyboard aiming announces the target and its forecast.
- Offers explain interactions with equipment you carry. The codex shows a pairing once both items are known. Conflicts take priority.

## Vigils
Eight rules against you, each added to those before: 1 less heart of capacity, the bell 14 turns sooner and up to one more creature awake on each floor; a second extra creature awake where the floor permits it; every blow 1 more heart;
another heart of capacity lost and a one-heart wound on the first floor, with no mending for ash or as a boon; an awake wraith on every floor without a keeper; a boon only from floors left before the 5th toll
(keepers always leave theirs); the bell calls two creatures at a time, the second an awake lurcher; and at last the flame gutters as you walk, so the lantern holds nothing on a turn in which you step.
At every depth and vigil at least half of the creatures on a floor can be held by light.

## The Stations
24 fixed puzzles outside the descent, in rising difficulty. One heart, no chance, no Gathering, no oil burned, and nothing wakes. The goal is to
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
| lurcher | 1 | Moves two tiles at a time, goes round the light, and its blow reaches the tile behind you too. How long can you look away? |
| moth | 1 | Inverted: moves only in light, helpless in the dark. Drains 6 oil. Casts no shadow, flies over pits. Pushed against a wall it changes places with you. |
| cantor | 1 | Sings along a whole line for 1, and hits any creature in it. Use stone as cover. |
| brute | 3 | Cannot be shoved. Swings across three tiles for 1, then rests a turn. |
| eclipse | 2 | No light but a flare survives near it. Moves every other turn. |
| snuffer | 1 | Ignores you and puts out braziers, whose light does not hold it. |
| wraith | 2 | Passes through walls and pillars; pits do not hold it. Strikes for 2. |
| monstrance | 1 | Walks like a husk. In any light it is stone and shines 2 tiles around, which may reach the next one. Whom does your light hold through it? |
| echo | 1 | Answers each of your steps with the opposite one, and stands when you stand. Strikes for 2. Where do your own steps lead it? |
| **The Sexton** | 4 | Until first hurt he raises one husk at a time and never strikes: shove it into him, or let him come and strike in the dark. Then two husks and an arc for 1. Every wound sends him to the farthest dark grave. |
| **The Twin Saints** | 5 each | Light on both holds only the nearer, and the free one grows wrathful. No light holds the last one two turns running. |
| **The Drowned Sun** | 20 | Burns rows and columns, then diagonals, for 2. At high tide light frees and darkness holds. The tide turns every 8 turns, in its last third every 5, and then it burns all eight ways. |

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

## The cathedral in 3D
A fixed camera suits the one-month development goal. Raised stone catches the lantern at different heights,
the shafts drop below the floor and the far arcade frames the room. The same procedural artwork and combat
rules work on every floor. Keeping north at the top lets a player judge a shove or a line of fire without
having to steer the camera.

The board is a depth-tested mesh. The bearer and creatures are illustrated standees, with attack marks,
previews and aiming cues drawn over the masonry. A steeper view keeps the back rows within reach on narrow
screens. Pointer input reverses the camera projection on the floor plane. Flat view uses the same run and
artwork from directly above.

## Architecture
- `src/core` — pure deterministic simulation, no DOM, JSON-serialisable state. Public surface: `src/core/index.ts`, types: `src/core/types.ts`.
- `src/render` — WebGL2 renderer. Consumes `GameState` + `GameEvent[]`. Never mutates state.
- `src/audio` — procedural WebAudio. Consumes the same events.
- `src/ui` — DOM overlay: HUD, menus, tutorial, settings.
- `src/app` — glue: input, game loop, saves, meta-progression.
- `tools` — bots and balance reports.

No runtime dependencies and no external assets: all art and sound are procedural.
