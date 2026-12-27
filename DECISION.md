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
