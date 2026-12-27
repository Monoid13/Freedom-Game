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
