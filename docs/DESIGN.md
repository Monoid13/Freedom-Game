# VESPERSTONE — design

> *Light holds them. Only darkness lets you end them.*

A turn-based tactical roguelite for the browser. You are the last lamplighter, carrying a flame down
through a drowned cathedral to the thing that swallowed the sun.

## The one rule
- A creature **in light is stone**: it cannot act and cannot be hurt by your blade. It can be **shoved**.
- A creature **in darkness is flesh**: it moves and attacks, and your blade can kill it.
- Your lantern throws a **cone in the direction you face**, and you face the way you move. What you look at stops.
  What you turn your back on comes.
- **Bodies cast shadows.** A stone creature blocks the beam, and whatever stands behind it is free.

Every other rule exists to make that one more interesting. If a feature does not interact with light, cut it.

## Turn order (exact)
1. Player performs one action. Whether a target is stone or flesh is decided by the light *as displayed before the action*.
2. Light is recomputed once: the **snapshot**. Nothing the enemies do changes it during their phase.
3. Each enemy, in ascending id: in the snapshot's light -> frozen (a wind-up in progress is held, not lost); otherwise it acts.
   Attacks are always telegraphed: one turn to wind up on fixed tiles, the next to strike those tiles.
4. Timed lights, statuses, oil and the Gathering tick. Light is recomputed for display.

Everything is deterministic given (state, action). The UI may therefore preview any action exactly. No hidden dice in combat.

## Actions
| Action | Effect |
|---|---|
| move | Step to an adjacent tile and face that way. Into flesh: strike (1 damage) and face it. Into stone: shove it 1 tile and face it. Into a brazier: light it. Into a shrine: use it. |
| face | Turn in place (costs the turn). |
| shutter | Open or close the lantern (costs the turn). Closed: no cone, no oil burned. |
| wait | Pass. |
| tool | Use a carried tool, with a target if it needs one. |

Shoving: into a pit destroys; into another creature hurts both for 1, stone or not; into a wall does nothing.

## Resources
- **Hearts**: health. Rare healing.
- **Oil**: burns 1 per turn with the shutter open. At 0 the lantern fails. Kills and flasks restore a little, so aggression is rewarded.
- **Ash**: currency from kills, spent at shrines.
- **The Gathering**: stay too long on a floor and new husks crawl from the dark, faster and faster. Stalling is never optimal.

## A floor
Light every brazier to open the stair, then descend. Braziers are permanent light: safe ground, but nothing can be killed there.
Killing is optional but pays. A floor should take 20-45 turns. A run is 12 floors in three strata, a boss on 4, 8 and 12, 25-35 minutes.
After each floor choose 1 of 3 boons (relics change rules; tools are active), then 1 of 2 descents with known omens.

## Strata
1. **The Cloister** — broken nave, moonlight, ivy. Bell, stone, candlewax.
2. **The Cistern** — flooded vaults, teal light, chains and many pits.
3. **The Undersun** — bone, black gold, a wrong red light.

## Bestiary (each asks a different question about light)
| Kind | Question |
|---|---|
| husk | The basic lesson. 1 hp. |
| lurcher | Moves two tiles in the dark. How long can you look away? |
| moth | Inverted: moves only in light, is helpless in the dark, drains oil. Translucent: casts no shadow. |
| cantor | Attacks along a whole line from range. Use stone as cover. |
| brute | 3 hp, cannot be shoved, hits a wide arc. |
| eclipse | Carries a pool of darkness that eats light around it. Kill it first? |
| snuffer | Ignores you and puts out braziers. |
| wraith | Passes through walls and pillars; pits do not hold it. |
| Bosses | **The Sexton** (raises husks from graves), **The Twin Saints** (only ever freeze one; the free one grows stronger), **The Drowned Sun** (inverts the rule in phases). |

## Lanterns (starting characters)
- **Hooded** — balanced 90 degree cone, range 4.
- **Bullseye** — a one-tile-wide beam with very long range.
- **Votive** — short circle all round, no facing: safe, but killing is hard.
- **Janus** — front and back short cones; the flanks are open.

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
