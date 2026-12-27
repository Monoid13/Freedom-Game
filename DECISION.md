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
