# Decision log

One table per development round, appended after each worker's round.

## Round 0 — Foundation

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-27 | Lead | Empty repository; browser available for automated play | TypeScript + Vite in the browser, no runtime dependencies, all art and audio procedural | Plays anywhere from a link, can be tested end to end, and has no asset licensing questions |
| 2026-12-27 | Lead | Turn-based rules can be simulated thousands of times; real-time feel cannot | Turn-based tactical roguelite | Balance can be measured with bots instead of guessed |
| 2026-12-27 | Lead | Procedural art is strongest in silhouette and light | Core rule: lit creatures are stone, dark creatures are flesh | One rule supplies the mechanic, the look and the story |
| 2026-12-27 | Lead | Web search for the title found no existing game of that name | Title: Vesperstone | Names both halves of the rule: evening light and stone |
| 2026-12-27 | Lead | Three workers start at once | Freeze `src/core/types.ts` as the contract before any feature work | Renderer, UI and simulation can be built in parallel and meet cleanly |

## Round 1 — Worker A: core simulation

Runs are from `npm run balance` at vigil 0 unless noted. "Lookahead" searches 5 actions deep and keeps 8 lines; "naive" looks one move ahead.

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-27 | Worker A | Early lookahead runs kept the shutter closed 85-98% of the time from floor 2 to 4 and 99% of the hearts they lost went to the Gathering, not to creatures | While the tile you stand on is dark, creatures strike in the action that brings them beside you, with no wind-up | Darkness was strictly better than light. Now your own light is what buys the warning. Closed time fell to about 40-60% on most floors |
| 2026-12-27 | Worker A | Traces showed creatures walking into brazier light, turning to stone for ever, and walling the player in | Creatures balk for 3 turns at fixed light before entering; stone crumbles after 10 turns in it and pays nothing | Keeps braziers safe without prisons, and no creature can block a floor permanently |
| 2026-12-27 | Worker A | The Sun could be held for ever beside lit braziers, unshovable and unhurtable | A fire whose light falls on a boss goes out, one a turn | Removes an unwinnable state and gives one turn of borrowed safety |
| 2026-12-27 | Worker A | Three evaluation errors in the bot (shrine counted as progress, waiting raised its score, ended lines overwritten) had made the game look far harder: 23% rose to 78% with only the bot fixed | Fix the judge before tuning the game, then harden it | Numbers from a broken player would have made the game too easy |
| 2026-12-27 | Worker A | Final: lookahead 113/240 (47%); hooded 48, votive 42, bullseye 47, janus 52 (each about ±13); naive 0/1000 | Votive begins with 6 hearts, Janus with 4, the others with 5 | At equal hearts Janus won 68% and Votive 40% (40 runs each) |
| 2026-12-27 | Worker A | Eclipse 29% of lookahead deaths, the Gathering 46%, all others below 8% | One eclipse at most in a floor's cast; the Gathering takes hearts only from its 12th visit | At two per floor eclipses caused 42% of deaths. No creature is now above 35% for the strong bot; husks are 41% for the naive one |
| 2026-12-27 | Worker A | Vigil 8: lookahead 10/80 (12.5%) | Keep the eight vigil rules as they are | Hard, still winnable; Votive suffers most there (1 of 20) |
| 2026-12-27 | Worker A | Exhaustive search of tutorial floors 1-4 (all reachable states) | Each lesson is a small locked puzzle | Search finds a solution, no trapped state, and no solution once the lesson's move is forbidden |
| 2026-12-27 | Worker A | 1200 generated floors in tests; an early template left a sealed tile and hung generation, and the spawn list could run dry | Hand-drawn templates with symmetric tile groups, validated, with an open fallback | Floors read as designed and every one can be finished |

## Round 1 — Worker B: rendering and sound

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-27 | Worker B | Sampled floor luminance on 6 boards in 3 strata (25 lit, 228 dark tiles; tiles beside the bearer or behind tall props left out): dimmest lit 54/255, brightest dark 50/255; at least 12 apart within each of the 5 boards that had lit samples | Smooth light is gated by the rules' own tile map and keeps a floor of brightness, plus an engraved outline on the border | Pretty light may never contradict who is stone |
| 2026-12-27 | Worker B | First pass sampled the map bilinearly and drew diagonal borders between tiles | Sharpen the sampling so that the border follows tile edges with small round corners | The player has to count tiles, not guess at curves |
| 2026-12-27 | Worker B | Full-screen red on a hit hid the board for about 100 ms in frame captures | Damage colour only at the screen's edge, at 40% of the first strength; none with reduced motion | The next decision is made while the effect still plays |
| 2026-12-27 | Worker B | 512 angles x 12 lights = 6144 shadow fragments a frame, solved exactly per angle | One-dimensional shadow maps instead of marching every pixel | Soft shadows from many lights at a price an integrated GPU can pay |
| 2026-12-27 | Worker B | Software GL at 1366x768: high 212 ms, low 58 ms a frame; Worker C had measured low as no faster than high | Low draws the lit scene at 0.62 scale, with cheaper shaders, two bloom steps and no reflections; never under 38 px a tile | A cheap path has to be cheap where it is needed, and still readable on a phone |
| 2026-12-27 | Worker B | 57 effects rendered offline: first pass scattered from -13 to -46 dBFS peak; after trims all within 1 dB of target, worst-case pile-up peaks at -3.9 dBFS with no clipped sample | Per-sound trims from measurement, then limiter and soft ceiling | The bench cannot listen, so levels are set by numbers |
| 2026-12-27 | Worker B | A test with 16 events in one turn dropped the player's own hurt sound at the cap of 9 | Three ranks of sounds; life-and-death ones are never dropped | Sound has to carry the most important fact of the turn |
| 2026-12-27 | Worker B | Turn timeline tested with 14 creatures moving twice: ends within 340 ms | Creatures act together after the player's deed; a new input fast-forwards the rest | Input is never blocked by animation |

## Round 1 — Worker C: interface, app shell and end-to-end tests

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-27 | Worker C | Browser tests import `src/core` and compare the page's state with `step()` after every key press, click, tap, swipe and pad button | Test input against the exact expected state, not against "something changed" | A lost, doubled or misread input fails on the turn it happens |
| 2026-12-27 | Worker C | The renderer needs about 0.25 s to animate a turn | Hold one input while animating; a second one fast-forwards the first | Nine unpaced presses give exactly nine turns in the test |
| 2026-12-27 | Worker C | A relic can catch the last blow, so damage >= hearts is not the same as dying; checked on more than 1500 actions | The fatal warning asks the simulation whether the run ends | A false alarm would teach players to ignore the warning |
| 2026-12-27 | Worker C | `step()` costs about 0.03 ms | Describe what a creature will do by simulating a wait, not with separate prose rules | The description cannot drift from the rules when balance changes |
| 2026-12-27 | Worker C | At 844x390 the board needs the full height; at 360x640 it needs the full width | Three layouts (rails, side rails with pad, stacked) chosen from the window's shape; the renderer gets the free rectangle as insets | The board keeps the scarce dimension at every size |
| 2026-12-27 | Worker C | Software drawing at 1366x768 ran at 8 frames per second | Detail setting with an automatic step down, and covered or still scenes drawn only now and then | Slow machines stay playable and dialogs do not drain a battery |
| 2026-12-27 | Worker C | The page is served network-first and only content-hashed files cache-first; tested offline and with a changed page | Ship the service worker | It cannot hide an update, which was the condition for having one |
| 2026-12-27 | Worker C | Starting the lessons replaced the single saved descent | Lessons are never written to disk and the descent waits | Looking something up must not cost a run |
| 2026-12-27 | Worker C | 13 relics and 4 tools of 40 start locked, 17 relics and 6 tools are open | Deeds add lanterns, vigils and kinds of offer, never strength; the daily opens everything | More choice for returning players, equal terms for shared scores |
