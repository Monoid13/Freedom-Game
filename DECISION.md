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
| 2026-12-27 | Worker C | On the touch screenshot the inspect card covered the tile that it described | A card opens in the half of the board that the tile is not in | Reading about a tile must not hide it |
| 2026-12-27 | Worker C | Boss endings play for 2.3 s, and the summary covered them at once | Leave the last blow on screen for up to 2.1 s; any input skips the wait | The end of a descent should be seen, never enforced |
| 2026-12-27 | Worker C | Core 65b89e7 sells further boons, counts the bell twice as fast in the dark and gives shades for the second ending | Show prices on the second offer, "×2" beside the bell, a banner per shade, and a first hint chalked before floor 4 | A rule the player cannot see is a trap |

## Round 2 — Worker B: legibility, bosses, resources and phones

| Date | Agent | Data | Decision | Reasoning |
| --- | --- | --- | --- | --- |
| 2026-12-27 | Worker B | The round 1 lantern sheet had put the bearer inside a glass pane, which the rules forbid; but wraiths do enter pillars and glass, and bosses covered the whole tile behind them | Furniture, brutes and bosses thin to a line drawing over any tile somebody stands on, read from an occupancy channel in the light mask | One rule covers props, wide creatures and bosses, and needs no list of special cases |
| 2026-12-27 | Worker B | First measured run: 11 of 579 cases under 70% visible, the worst 44% (partly the probe's own error, since corrected). Now the least is 74%, the mean 96% | `node tests/visual/run.mjs` draws each figure in white and in black and counts what changes, behind and inside furniture and round every wide creature | Checks the real picture, not an estimate from bounding boxes |
| 2026-12-27 | Worker B | 350 crowded boards: with corners and teeth alone a struck tile kept as little as 48% of its frame; with a full line, at least 78%, mean 87% | The strike frame is drawn a second time over everything; two blows on one tile are one mark, and a live one outranks a held one | The player must never lose a telegraph behind a body |
| 2026-12-27 | Worker B | Nine or more life marks were wider than the owner's tile | Long lives wrap into two rows inside the tile | A boss no longer covers its neighbours' marks |
| 2026-12-27 | Worker B | Frame strips of every entrance, change and ending | Sexton hauls itself out of the ground, saints come down in shafts of light and the survivor takes the dead twin's light, the Sun cracks and bursts; 1.7 s in, 2.3 s out | None of it counts as busy, and acting cuts an entrance to 0.16 s, so input never waits |
| 2026-12-27 | Worker B | Offline levels of the eight new boss sounds before trimming: -6.8 to -21.1 dBFS peak | Trimmed by the difference to their targets; picture and sound share one set of times | The blast is scheduled for the moment it is drawn |
| 2026-12-27 | Worker B | Longest frame script on a first floor, software GL: 372 to 571 ms before; now 24 to 45 ms at best of up to three cold starts, with single runs up to 67 ms on a busy machine | Sprites are painted a cell at a time: behind the title, then what the floor needs, then the rest in quiet frames | No single wait, and one unforeseen creature costs one cell |
| 2026-12-27 | Worker B | Per frame before and after: 34 draw calls to 16, 942 KB of buffers to 4 KB | One batch per layer, uploading only what is used | The old buffers were re-created at full size at every switch between figures and effects |
| 2026-12-27 | Worker B | Texture reads per pixel of the board shader, all braziers lit: mean 13 to 15, dearest 62; low quality mean 8 to 10 | Leave the lighting as it is | The cost is modest, and cutting shadow samples would show |
| 2026-12-27 | Worker B | 50 floors: GL objects constant (13 textures, 6 framebuffers, 15 buffers), heap 3.2 to 3.4 MB. 4,500 turns: heap rises to about 4.5 MB by turn 2,000 and stays between 4.47 and 4.61 | The leak check compares after the warm-up | Nothing accumulates |
| 2026-12-27 | Worker B | 390 px wide, 11 columns: tiles 38.4 px before, 41.5 px now | On small screens the outer wall may run off by 0.8 of a tile instead of 0.42, and painted windows and an undercroft fill the bands above and below | Larger tiles without turning the board or its directions |
| 2026-12-27 | Worker B | The core now slides shoved creatures up to about ten tiles; the longest slide takes 230 ms and its crash still ends inside the 340 ms turn (unit test, 1 to 11 tiles) | Slides run at constant speed with grit and sparks behind them; crash, damage and sound wait for the arrival, and creatures answer after it | The commonest kill has to read as one throw and one blow |

## Round 2 — Worker C: clarity, Stations, first-time help, faster browser tests

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-27 | Worker C | With the mouse on a far husk the heading said "Wait one turn" though a click walks; now checked on every tile of 4 runs, turning or not | One pure function decides what a click does and what the heading says; with nothing pointed at it reads "If you wait" | Words and deeds cannot drift apart when both come from the same answer |
| 2026-12-27 | Worker C | Keys-only play showed only the outcome of waiting; a scripted beginner spent 33 turns shoving stone that could not move | Say what lies straight ahead, which steps hurt, and that a stuck shove spends the turn | Keyboard players get the same warning as mouse players |
| 2026-12-27 | Worker C | A tap straight after a swipe was swallowed by the browser; found when tests ran faster | Buttons of the board act when the finger lands | A lost move is the worst fault a turn-based game can have |
| 2026-12-27 | Worker C | Full browser run: about 15 minutes; nearly all of it drawing pixels in software | Skip draw calls except while a picture is taken, and share the tests over 4 processes: 200 to 320 s in full, 30 s for the smoke selection | Tests that are quick get run |
| 2026-12-27 | Worker C | `app.ts` had 993 lines | Split into session, play, stage, point and pointer; the browser suite passed unchanged before anything else was altered | Each part can be read alone |
| 2026-12-27 | Worker C | Stations cost one heart and have exact pars | Unlimited undo, no fatal-move question, nothing written to ledger or saved descent | A puzzle invites trying; caution belongs to the descent |
| 2026-12-27 | Worker C | A scripted beginner met pits, the bell, shrines and six kinds of creature without a word | One short hint at the first meeting, once ever, gone after 6 actions, can be turned off | Help at the moment it matters, never twice |
| 2026-12-27 | Worker C | Swapping keys can leave a command without one | Rebinding trades keys between commands; arrows, Enter and Escape are fixed | Nobody can lock themselves out |

## Round 2 — Worker A: light as the best strategy, fair floors, the Stations

Final sample at vigil 0: naive 0/200; learner (a 2-ply bot with one careless move in five) 57/500; lookahead (depth 5, width 8) 78/100. `npm run balance` prints tallies as it goes; `node tools/relics.ts` measures one relic at a time.

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-27 | Worker A | 40% of turns on floors 1-4 were spent with the shutter closed (8 runs); 44% of those had no creature near: closing was free oil | While the lantern is dark the Gathering comes twice as fast (the Votive, which must close to kill, is exempt) | One rule gives darkness a price. Closed turns fell to 9-20% on ordinary floors |
| 2026-12-27 | Worker A | Removing the round 1 strike without warning changed closed turns only from 14% to 12% | Every blow is telegraphed again; a creature that reaches your side winds up in the same action | The rule was no longer needed, and it was the hardest one to explain |
| 2026-12-27 | Worker A | Shoves of one tile rarely reached anything | Stone slides until something stops it; a fall pays double ash | Collisions now kill 24 and pits 4.5 creatures per lookahead run |
| 2026-12-27 | Worker A | About 90 ash unspent late in a run | After the free boon a second costs 15 ash and a third 30 | Unspent ash after floor 11 is now 23 (lookahead) and 19 (learner) |
| 2026-12-27 | Worker A | Learner deaths per arrival: at most 31% (floor 12, 83 arrivals); floor 4 19% (389 arrivals) | The Sexton has 4 hearts and, until first hurt, raises one husk at a time and never strikes | The first boss teaches shoving stone into it before it tests anything |
| 2026-12-27 | Worker A | Bullseye learner won 3.2% (4/125) against 9.6-13.6% for the others | Bullseye begins with 6 hearts | 8.0% (20/250) after it, 10.4% (13/125) in the final sample |
| 2026-12-27 | Worker A | Each relic given alone to the learner, 160 paired runs: Glass Heart +2.0 floors, Dripping Candle +1.7, Follow Through +1.3; Mirror Shard -0.3, Kindling Rite -0.1, Lidless Saint 0.0 | Top three weakened (no healing; 3 turns and rare; rare), bottom three given new effects | 240 runs after: +1.5, +1.8, +0.9; +0.5, +0.4, +0.2. The candle is still the strongest |
| 2026-12-27 | Worker A | A floor 9 opened with 15 creatures, from a budget of 29 | At most 9 creatures at the start; depth makes them costlier, and slow or far-reaching ones guard the braziers; the Gathering stops at 12 | Mean 8.4, maximum 9 on floors 5-11 in 500 learner runs. Win rates did not fall |
| 2026-12-27 | Worker A | 24 stations; exhaustive search confirms every par, and finds no solution once the turns that use the station's idea are forbidden | Drawings were found by a search tool, then chosen, ordered and named by hand | A puzzle whose idea can be skipped is not a puzzle |
| 2026-12-27 | Worker A | A keeper killed while you stand in the dark leaves a shade; bots that do not aim for it end at dusk in 5/57 and 15/78 wins | Three shades change the ending to dusk | Rare by accident, readable from the state, and it asks for the central trick at each boss |
| 2026-12-27 | Worker A | Vigil 8: lookahead 34/60 (57%); round 1 was 10/80 at other rules | Left as it is this round | The strongest vigil is now too mild for a perfect searcher; it needs its own round |

## Round 3 — Worker C: looking after itself, late floors, release, accessibility, random play

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-27 | Worker C | No GPU or phone to measure on | A governor judges 40 frames at a time, steps down through quality and pixel density, tries upward again after 20 smooth seconds and waits twice as long after each failure. It goes back to full detail when less did not help | Tested with simulated clocks: a slow device settles within 8 s, a screen fixed at 30 a second keeps its detail |
| 2026-12-27 | Worker C | The board drew every frame even when nobody touched it | Full pace while something moves and 1.5 s after; then 30 pictures a second, 16 after 20 s | Flames need fewer pictures than blows; a battery notices |
| 2026-12-27 | Worker C | In landscape 844x390, 5 or more relics lay under the direction pad; found with kits taken from winning bot runs | Relics stay in one row that scrolls | A thumb must not hit two things |
| 2026-12-27 | Worker C | Forecasts over 6 bot descents: the longest ran to 129 px in a box of 66 px at 360x640 | At most three names, the nearest first; no list of what stays free when three things change; running text and a taller box. A test fits the 60 longest | The words are the game's promise; a promise cut in half is worse than none |
| 2026-12-27 | Worker C | Hints covered a row of the board on phones | There they take the forecast's place for 2 actions and at least 5 s, and give way when the player aims or points | Nothing may hide the board |
| 2026-12-27 | Worker C | Random play found, within its first 4,800 events: a buffered press acted behind the open menu and crashed the next screen; a swipe could leave the page | A menu empties the buffer and stops the clock of the board; the page never overscrolls. It then ran 10,000 events clean, and 4,800 run with every full test | These need a hurried thumb, which no scripted test has |
| 2026-12-27 | Worker C | Contrast measured against the pixels behind every text and icon on every screen at three sizes: faint text fell to 2.96, prices to 3.65 | Lighter faint colour, weaker scroll glow, lighter unaffordable offers; now 4.5 for text and 3 for icons and large text | Measured, not guessed; the test keeps it so |
| 2026-12-27 | Worker C | In a real fight the live log told what happened but not the blow about to fall | A turn is announced first and whole, then `If you wait` with the harm to come | Whoever sees the board sees the mark; whoever listens needs the words |
| 2026-12-27 | Worker C | In a sandboxed frame the browser refused focus and storage | Nothing takes the focus before the first touch or key; the title says when nothing can be kept; `npm run release` writes one file of about 435 kB and a zip | The game should run wherever someone puts it || 2026-12-27 | Worker C | Under load a sideways swipe went back out of the game in 47 of 240 tries (menus allowed sideways panning, and a sheet that does not scroll does not contain it); after the change 0 of 240 | No element lets a sideways pan begin, except a relic row that overflows | The browser decides by touch-action before any script runs |
| 2026-12-27 | Worker C | The offline test waited for an async condition, which Playwright takes as true at once, so in CI it cut the network before anything was kept; a player leaving early had the same gap | The worker keeps whole copies, page first, with a mark written last; the page says when one is ready, and the test waits for that | Files added one by one could mix two builds or be half there |
| 2026-12-27 | Worker C | In Firefox a frame took the focus without a gesture although it asked `document.hasFocus()` | In a frame, focus waits for a real focus, pointer or key event | Only what somebody did counts |
| 2026-12-27 | Worker C | At 390x844 offers stood in two columns and prices were cut off; no test had that size | One column in portrait; 390x844 added to the layout tests | The commonest phone was between the two sizes tested |

## Round 3 — Worker B: rooms, endings, first paint and sound by measurement

| Date | Agent | Data | Decision | Reasoning |
| --- | --- | --- | --- | --- |
| 2026-12-27 | Worker B | Contact sheets of bot runs played with real keys: floors of one stratum looked alike | 26 named rooms with their own paving, inlay, walls, litter and air; a unit test demands two different traits within a stratum | Twelve floors must not look like three |
| 2026-12-27 | Worker B | The stair opening and the turns before the Gathering passed almost unnoticed | A wave of warm light on the last brazier, edges that darken in the last three turns, a double beat at one heart | The board announces what the panel only counts |
| 2026-12-27 | Worker B | Both endings were text on black. In a phone run the panel covered the lamplighter | Two painted scenes, dawn and dusk, with their own music; in portrait the picture stays in the upper 38% | The last choice deserves a place that shows it |
| 2026-12-27 | Worker B | Board painting took 60 to 74 ms in one frame on a busy machine | It is painted a row at a time; the longest frame script is now 22 to 30 ms on the first floor | No long task when a floor begins |
| 2026-12-27 | Worker B | Trace at 1366x768 with software GL: up to 33 ms of script in a task, but up to 61 ms of processor time with the browser's own commit, and 22 to 23 s until the title scene is ready | Left as it is; to be measured on a real GPU | Most of the wait is the software GPU, which says little about players' machines |
| 2026-12-27 | Worker B | Offline sound: one rhythm came back 7 to 12 times in two minutes, and 6 to 25% of tune notes clashed with the chord | Pieces have sections, textures and more tunes; now 3 to 7 times, and 0 to 6% (17% in boss music, passing notes only) | Long runs should not wear the music out |
| 2026-12-27 | Worker B | Ten effects stood less than 6 dB above the music somewhere | Effects retuned, undersun bells raised above the choir; the least is now 6.3 dB (gather, in boss music) | A warning has to be heard |
| 2026-12-27 | Worker B | Firefox warned of texture memory used before it was written. A probe that keeps count of it found the same uses in Chromium | Every render target and sprite sheet is cleared when made; the probe stays in the visual checks | Slow lazy clearing and a dirty console |
| 2026-12-27 | Worker B | Songs and rays drew strike marks on walls and pillars: 540 red pixels on a wall tile, now 0 | Marks only on floor, pit, stairs, or where a creature is | A mark must mean that somebody can be hit |
| 2026-12-27 | Worker B | `run.mjs --quick` took 53 s at load 7 to 12, the full run 397 s | A fixed sample for every change, the full run at the end of a piece of work | Checks that take minutes are not run |

## Round 3 — Lead: review findings of pull request 3

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Lead | Pull request 3 was merged with 10 review comments unread | Every comment is now checked, fixed or answered before a merge; the rule stands in AGENTS.md | A review that nobody reads protects nobody |
| 2026-12-28 | Worker B | 9 of the 10 findings held: 5 were live faults (flare sparks, shared seeds, mipmaps per sprite, the bench cache, a second shove), 4 were traps that today's rules or callers do not reach | All nine fixed at the cause, with tests where logic allows | A trap costs less to remove than to remember |
| 2026-12-28 | Worker B | Finding on scene.ts:529, "any sinking creature is drawn as buried": only the Sexton ever sinks (`src/core/engine.ts:151`) | Does not apply; a sink to a neighbouring grave was shown as a walk and is fixed instead | The picture already matches the only rule that uses it |
| 2026-12-28 | Worker B | The review counted 11 and showed 10; reading the diff again found three more faults | Fixed and tested: sprites from empty mip levels, light sent to a dead Saint, a forecast missing after a reset | The missing one cannot be named, so the whole change was read again |
| 2026-12-28 | Lead | A random-input run left the page once, and an offline test failed once in CI | Both were treated as faults, not as flaky tests | Both were real: 47 of 240 swipes left the game, and early offline play had no copy |

## Round 4 — Worker B: first paint, the feel of a blow, and what newer rules will need

| Date | Agent | Data | Decision | Reasoning |
| --- | --- | --- | --- | --- |
| 2026-12-28 | Worker B | Title at 1366x768, software GL, best of 9 runs taken in turns on a busy machine: 1272 ms before, 834 ms after; the first drawing 854 and 323 ms. One frame took 490 ms, now about 105 ms at half size | Arcades drawn only where they cover something, a small effect shader of their own, and a scale chosen after five frames | Full-screen layers cost most where there is no graphics card |
| 2026-12-28 | Worker B | First floor, same runs: 1035 ms before, 1048 ms after; more than half is the driver compiling | No gain claimed. The way forward is to start the board's shaders while the menu is up | Drawing less does not help when the compiler is the wait |
| 2026-12-28 | Worker B | The budget check failed. Under load the page stood still for up to 56 ms, asking the driver for its shaders in the frame that uploaded the floor and drew it | A fence is watched instead, then the programs are collected 4 ms a frame; the longest such wait seen since is 19 ms | A question to the driver waits for everything it was told before |
| 2026-12-28 | Worker B | Strips at 60 frames a second: strike, blow taken and pit fall read weakest | Longer reach, knock-back away from the blow, shorter flash, a fall that tips over the rim; all within the 340 ms turn | The weight of a blow is in the body that takes it |
| 2026-12-28 | Worker B | A keeper's shade was drawn as salt, and woken stone looked like any other stone | The shade lies aslant in violet and shows in the dark; woken creatures burn along their edges under an open eye | Both change what the player should do next |
| 2026-12-28 | Worker B | Two creatures, their steps and three rooms were drawn before their rules exist; tried on a scratch copy with the newer rules and the two kinds added by hand | Shipped now, unused until the rules know them | The rules can land without waiting for pictures |
| 2026-12-28 | Worker B | Film of 18 turns by a bot with real keys: 90 frames, 640x384, 1863 kB | `docs/play.webp`, made again with `node tests/visual/loop.mjs` | A moving picture explains the light faster than words |
## Round 4 — Worker C: looking back, help in the Stations, the other ending, reasons to return, one glossary

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-27 | Worker C | Forecasts are exact, but after a death there was no way to check that against memory | The last 12 turns are kept with the descent and can be stepped through on the board, each with the forecast that was given; "Try again" keeps the focus | A death is accepted when it can be seen to have been foretold |
| 2026-12-27 | Worker C | The solver proves a shortest way for every station | After three times par (at least 15 actions) or four minutes a step is offered: it takes back what led astray, shows the step, and does it on a second press. The station is marked "with help" until solved alone | Being stuck should end neither the evening nor the honesty of the record |
| 2026-12-27 | Worker C | Stations change places this round; records were kept by place | Records are kept by a lasting id; profile version 3 moves old ones | An update must not hand one room's record to another |
| 2026-12-27 | Worker C | Read as a list, the 10 deeds were done by simply getting deeper; after the first ending only the vigils and the other ending were left | Eight deeds that ask for another way to play, each paid with a letter to read; vigils shown for each lantern; four weeks of dailies; one thing to try named after a descent | Something new at 5 and 20 hours, without grind and without power |
| 2026-12-27 | Worker C | The other ending became a choice, and its rules are written nowhere in the interface | Three inscriptions tell what to do: how it was lost to a candle, how a shadow is picked up, whom to bring. A browser test that does what they say reaches dusk | It should be worked out, and must then work |
| 2026-12-27 | Worker C | One thing had several names (frozen, held, stone; blow, wind-up, raised attack; run, descent; win, ending); 10 rule texts were over 25 words | One glossary; a unit test holds rules, hints and deeds to it and to 25 words. Voices on the walls are exempt | Rules are read in a hurry |
| 2026-12-27 | Worker C | A device drawing a frame in 190 ms was judged after 13 of them | Eight frames in a row over 90 ms are verdict enough | Nobody should wait for the obvious |


## Fix — Worker A: the first lesson

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker A | Found by Worker C playing as a newcomer: the shortest way through lesson 1 took 39 actions, mostly turning in place to wear down an 8-heart Bellringer, which no text taught; following the text led to a blow with no way out | A husk instead of the Bellringer, and the brazier straight up the alcove with the stair beside it. The shortest way is now 9 actions, all of them steps, and it is the way the text describes | Earlier tests proved only that the lesson could be solved and not skipped. They now also bound the length of all four lessons (9, 15, 11 and 10 actions) and play the text of each one literally to its end |

## Lead: Firefox in CI

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Lead | The complete selection in Firefox froze for 30 s in one to three tests, each time others. Measured on one virtual display: a window alone draws 59 frames a second, and 0 while another window covers it | Shares that run side by side each get their own display. No retry and no longer limit | The game was never frozen; the rig hid its windows behind each other |
| 2026-12-28 | Lead | The quick selection missed two layout faults that the complete one found in Firefox | CI runs the complete selection in Firefox and WebKit on every push | It costs three minutes and finds what players would |

## Round 5 — Worker C: playing as a newcomer, playing without pointing, robustness, faster tests

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker C | Lessons and floors 1 to 3 played with an empty profile at 1280x720 and 390x844. Lesson 1 took 39 actions, and doing what it said killed | Reported with a sketch; after the fix an E2E test plays the lessons by the words on the screen alone, at both sizes | The words are all a newcomer has. A solver proves that a room can be passed, not that its text is enough |
| 2026-12-28 | Worker C | When waiting hurt, the tip named only what hurts as well ("Going east hurts") | In the lessons and on floors 1 to 3 of the first six descents it names up to two actions that do not hurt, kills first, or says that everything hurts. Told to screen readers too | The question in that moment is what to do. Later it is left to the player, whose game it is |
| 2026-12-28 | Worker C | A held creature with a raised attack was announced as an attack raised only now, and a tile-by-tile follower of the tips stood before it for good | It says that only the light holds the attack back, and which steps leave it | The two situations need opposite answers |
| 2026-12-28 | Worker C | On a phone there is no log: nothing said who had dealt a wound, and a hint could cover the warning | The wound is named beside the forecast; hints wait until there is no danger; a fallen lesson says why it begins again | A wound without a reason is felt as unfair |
| 2026-12-28 | Worker C | The action buttons had pictures only, while the lessons speak of Turn and the shutter | Every button has its word | There was room for it everywhere |
| 2026-12-28 | Worker C | Whoever skips the lessons is never told what a floor wants | A hint on floor 1: light every brazier, and what the bell counts | It is the goal of the game |
| 2026-12-28 | Worker C | By directions alone the sliders and choices in Settings could not be reached, a gamepad could not move a slider, and "Change keys" had its focus behind the row of buttons | Up and down go to the next row, never past it; letters and gamepads move sliders; the focus scrolls clear of the buttons. Two E2E tests use every screen by keyboard and by gamepad alone and check the ring at each step | Found by the tests, not by reading the code |
| 2026-12-28 | Worker C | Two tabs on one descent overwrote each other: a finished descent could come back | The tab that played last has the descent; the other steps back to the title and says so. Progress and settings are taken over at once | Neither tab may lose or repeat anything |
| 2026-12-28 | Worker C | With a full disk the saved progress was not even read, and a disk that filled up was told nowhere but in Settings | What is there is read; the player is told once, on the board | Silence costs a descent |
| 2026-12-28 | Worker C | While WebGL was lost, a pressed key waited for an animation that never ended | Nothing waits for a picture that is gone. Tests: picture lost on the title, in a turn and at the end; page hidden in a turn; full disk; two tabs | Turns do not need the picture |
| 2026-12-28 | Worker C | A photograph took 7.3 s at 2560x1440, because the game went on drawing behind it | One drawn frame, then none until the photograph is taken; a state already checked does not cross to the test again. The 58 tests of both rounds: 2079 s of work before, 1286 s after, with nothing left out | The time went into pictures nobody looked at |
| 2026-12-28 | Worker C | The title now measures how slow a device is, and scenes appear sooner | A slow device starts its first floor in low detail; a scene counts as shown after 1.3 s and 8 frames instead of 2.2 s and 45 | Finding out twice costs the first seconds of the first floor, and the wait was made for slower scenes |
| 2026-12-28 | Worker C | Two unit tests took 4 to 5 s, and up to their limit under load | Forecasts are kept for each state, and the tests split by run: at most 0.9 s each when alone, with six runs of pointing instead of four | The game gains as well: a forecast is asked for with every movement of the pointer |

## Round 5 — Worker B: no standing still at the start, red means danger, stone that keeps still

| Date | Agent | Data | Decision | Reasoning |
| --- | --- | --- | --- | --- |
| 2026-12-28 | Worker B | The page stood still for 405 to 654 ms at the start (6 runs, load 7): the browser read the new canvas back and waited for the graphics process to compile. In a trace, 884 of 957 ms were waiting and 28 ms were work | A canvas is hidden until its first picture is finished, which a fence tells without waiting. Longest task now 130 to 181 ms; title ready in 2.6 to 2.8 s, before 3.9 to 4.4 s | The menu must answer while the picture is made |
| 2026-12-28 | Worker B | First floor after the click, 3 runs each at load 7: 1371 to 1603 ms before; 1266 to 1645 ms with the above; 784 to 1022 ms with a trial build that also prepares the board behind the menu | `Renderer.progress()` lets the app do that; Worker C has the patch for the stage | Only the app knows when the menu is quiet |
| 2026-12-28 | Worker B | Every stone creature flickered between two shades of stone in each frame: the step down began as soon as it was fully stone | Fixed, with a test | Found by asking that nothing at all move under reduced motion |
| 2026-12-28 | Worker B | Under reduced motion 0.6 to 0.7% of the board changed in 0.6 s | One clock drives all idle motion, and it stands at zero; now 0 pixels. A visual check named `stillness` keeps it so | A quarter of a sway is still a sway |
| 2026-12-28 | Worker B | The lessons' red carpet read as a danger mark, and ten other rooms had cloth or trim near that red | New colours, and a test that keeps floor colours 25 degrees of hue away from the marks. In simulated protanopia and deuteranopia the marks still stand out by frame, claws and brightness | Colour alone must not carry a warning, but it must not lie either |
| 2026-12-28 | Worker B | Pictures of all creatures in three conditions at 390x844 and 1366x768. Weakest: a resting moth had the red edge of a waking one, a flying moth looked like harmless stone, a striker looked like its neighbours | Red edges only on what can act; strikers burn orange under a larger sign that no longer covers the moth and the eclipse | One sign, one meaning |
| 2026-12-28 | Worker B | Woken stone sounded like stone leaving the light, the last turns before the Gathering had no sound, and a deadly forecast shared the sound of a refusal | `crack`; one, two, then three strokes of a small bell in the last three turns; `ui('doom')`, two heartbeats, for the app to call | Three warnings that ask for three different answers |

## Lead: findings of the complete selection on round 5 of the interface

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Lead | "Gamepad alone" failed once in CI: a slider moved two steps on one press, because a slow frame passed the 320 ms after which a held direction repeats | One look adds at most 100 ms to the time a direction counts as held | A hitch must never turn one step into two; in this game that can end a run |
| 2026-12-28 | Lead | WebKit: a title drawn once stays at brightness 5.8 for 3 s and becomes 46.0 only when another frame is drawn | The tests draw two frames there before they take a picture. The game must draw at least one more frame after the last change | WebKit shows the frame before the last one; two earlier guesses about waiting were wrong |
| 2026-12-28 | Lead | Firefox warned about memory that was never cleared, only while the tests held drawing back | The tests let through clears of off-screen memory | The game clears it; the rig had swallowed the call |

## Lead: a picture lost while it is being made

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Lead | The random-input test lost the context before the first picture was finished; the curtain then asked the new context about a fence of the old one | On restore the curtain forgets its fence and asks for a new picture (unit test) | The canvas could have stayed hidden or shown nothing |
| 2026-12-28 | Lead | The same test asked for the context back after 60 ms, whether or not the game had been told of the loss | It now waits for the game to be told and to ask for it | A browser refuses anything else, on a slow machine at random |
| 2026-12-28 | Lead | "Nothing moves by itself" failed once in WebKit with 1.41 %: the first picture was taken while the light of the turn just played was still fading | The test lets a second of the scene's own time pass first; its limit is unchanged | What a turn sets in motion is not motion by itself |

## Round 3 — Worker A: danger, dusk and the Stations

Measured with `npm run balance`, seed `final`, on the committed rules: 300 learner and 100 lookahead descents at vigil 0, 80 lookahead descents each at vigils 4 and 8.

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker A | Deaths by the bell came from a dark lantern without oil, creatures jamming corridors, and slow floors | An empty lantern lights the tile you face; only a closed shutter hurries the bell; late tolls wake every creature for a turn, and only from the 20th on do they take hearts; at most 5 called creatures stand at once | The bell should send creatures, not be the killer. Learner: 26% of deaths (18.9% by the bell, 7.1% by those it called), under the target of 30%. Lookahead: 39.1%, over it |
| 2026-12-28 | Worker A | Endless stalls behind corner plugs, sleeping moths and stone in fire | A missed blow carries the creature into the tile, moths change places, stone left 10 turns in fixed light wakes for good instead of crumbling | No descent stalled in 640 |
| 2026-12-28 | Worker A | Second boons bought with ash made the expert nearly unbeatable | One boon a floor; keepers no longer heal; creatures in file, some awake, and every second husk a lurcher from floor 9 | Sharper combinations rather than more bodies. Lookahead still wins 77 of 100, target 50 to 60%; learner 20 of 300 (6.7%), target 8 to 15% |
| 2026-12-28 | Worker A | Less oil, shorter fires, fewer boons and weaker hearts hardly changed what the lookahead bot wins | Eight new vigils: earlier bell, open eyes, quick husks, wrathful keepers, a wraith on every floor, heavy hands, old wounds, the long night | Vigil 4: 55 of 80 (69%), target 25 to 30%. Vigil 8: 34 of 80 (43%), target 5 to 12%. The slope is there, but far too mild: open for round 4 |
| 2026-12-28 | Worker A | Dusk happened by accident to whoever fought in the dark | A keeper leaves a shade; wait on it in the dark to take it, any light burns it; the Sun leaves one only to who carries two | It needs intent three times and has a price: the bell comes 6 turns sooner for each. The bots never seek it: 0 of 97 won descents ended at dusk |
| 2026-12-28 | Worker A | Exact expected effort of a random and a greedy player, share of traps, tempting steps and number of shortest ways, for each station | Stations stand in the order of measured difficulty, with lasting ids and exposed solutions. The Overreach and Two Haloes replace Stepping Stones (60 shortest ways) and Three and a Moon; Let It Work lost a way round its idea | Difficulty rises from 3.7 to 47.6. The Overreach has one shortest way and six tempting wrong steps |
| 2026-12-28 | Worker A | A reader who does only what the tips say got stuck in lesson 5 (measured by Worker C) | Worker C's smaller room with two braziers | That reader wins it in 24 turns under the earlier rules |
| 2026-12-28 | Worker A | Unit tests of the core hit their 5 s limit on a busy machine | Large tests are split by seed, and each lesson is searched once; the speed test takes smaller samples | The same seeds and checks, and no limit was raised |

## Round 6 — Worker B: what is remembered, what a picture costs, and rest

| Date | Agent | Data | Decision | Reasoning |
| --- | --- | --- | --- | --- |
| 2026-12-28 | Worker B | Every boss moment and both endings seen as frames in sequence at 1366x768 and 390x844, both saints included. Common fault: a starburst over the very face that changes. Weakest: the Sexton's death, the turn of the tide, the last saint's death, the first seconds of both endings | The burst leaves the face free; the Sexton's graves give up green lights; the tide spreads over the floor in its own colour; the last saint rises in the colours of both; at dawn the sky comes first and then the ground from the tower towards us; at dusk the lamp gutters and goes out before night falls | All inside the old timing contracts. With reduced motion both endings start complete |
| 2026-12-28 | Worker B | `count.mjs`, 12 creatures with 4 braziers and 4 lights: 17 to 19 draw calls and 11 to 15 KB of vertices a frame, no texture sent once the sprites are painted. Area drawn: 1.6 screens at 390x844 at 3x, 3.4 at 2560x1440 (low quality 1.3 and 1.7). Bosses cost less | Nothing cut from the picture | No pass stood out as waste. These are counts; no real graphics card was measured |
| 2026-12-28 | Worker B | Under reduced motion an unchanged board, title or ending was still drawn 10 times a second | After 6 s without a change it is drawn once a second, and any change wakes it at once. Two more pictures are always drawn first | The lead measured that WebKit shows a picture only when later ones are drawn. A unit test holds the two. Not drawing at all was tried first: the browser tests, which wait for a picture, then waited for ever, and a picture lost by the browser itself would never have come back |
| 2026-12-28 | Worker B | In a hidden page the sound was suspended, but its timer ran on every 150 ms | The timer stops and starts with the page | Nothing at all should run there |
| 2026-12-28 | Worker B | Music, 60 s of each piece: bosses 6.5 to 7.4 dB over the quiet music of the cloister and the cistern, and over dusk; dawn came round after 64 s, bosses after 83 s, dusk after 77 s, death after 87 s | Each piece has a level: the step from a boss to dusk is now 4.2 dB settled where it was 7.8, to the cistern 3.7 where it was 6.9. New sections; no piece returns within 100 s, and a test asks for 90 | Bosses stay the loudest. Every important effect still stands at least 7.3 dB above the music |
| 2026-12-28 | Worker B | The rules of Worker A at 10314c9, run in a scratch copy with this renderer: types, render and audio tests pass; the lit outline and the drawn beam agree in all four directions | Nine rooms, a flame and a beam for the Turning Lamp, and a monstrance that shines whenever light falls on it, awake or not | The beam reads `floor.lamp` and does nothing until those rules are merged |

## Round 6 — Worker C: a warning one turn sooner, a hitch never costs a heart, the first floor made ready

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker C | A careless bot, 30 descents, floors 1 to 3: 74 wounds, 10 deaths. In 38 of the wounds staying hurt and a way out was open; in 33 the player was already cornered. No forecast was silent. Of the 33 corners 10 were the Gathering's share, 21 could have been avoided a turn earlier, 2 could not | The tips say one turn ahead that waiting or going somewhere corners you and what does not, and what the next bell takes. Rules unchanged | The screen spoke, but when it was too late to act on it |
| 2026-12-28 | Worker C | Of two equally good ways out, the tips could name one after the other and lead back and forth | The way that leads nearer to the next brazier or the stair comes first | Advice must lead somewhere |
| 2026-12-28 | Worker C | Two presses that a busy page hears of together could confirm a fatal move whose warning had not been shown yet (found by reading the code) | A press counts as an answer only if it was made after the warning was on the screen (browser test). A finger lifted in time is a tap even if the hold timer has run out by then (unit test) | The time of the press counts, not the time at which the page heard of it |
| 2026-12-28 | Worker C | With the picture lost, an action that waited could be overtaken by the next one: one failure in a test run | What waits always goes first | Order is part of the rules |
| 2026-12-28 | Worker C | On software GL, from "Descend" to the first floor: 1.5 to 2.3 s. Made ready on the title: 30 to 100 ms, but the longest gap between two pictures of the title grew from 233 to 433 ms at 1366x768 and from 133 to 250 ms at 390x844 | It is made ready behind the menus that cover the title, not on the title. After 2.5 s on the lantern screen the floor is there in 30 to 73 ms (6 runs); after 1 s in 0.9 to 2.7 s, against 1.6 to 2.6 s without | Nearly all of the gain for whoever reads that screen, and the title loses nothing |
| 2026-12-28 | Worker C | Under reduced motion 38 to 50 % of the title still changed by itself: the fade was counted from the first frame, not from the first finished picture | It is counted from the first finished picture. The board may now change by 0.05 % instead of 1 % in the test | A half-dark title must not be left standing |
| 2026-12-28 | Worker C | The newcomer, keyboard, gamepad, two-tab and full-disk tests ran in Chromium only | They are part of the selection for Firefox and WebKit | They are about how browsers differ. Not run in those engines here |

## Round 7 — Worker C: words for the new rules, help in the Stations, the last lesson by the words alone

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker C | In the new lesson 5 a reader who does only what the words say wins in 24 turns, unhurt. 59 readers who now and then take the second way named: 59 won, all unhurt | The browser test of the newcomer finishes lesson 5 by the words alone, at two sizes; the solver is gone from it | The last lesson is now one the words can teach |
| 2026-12-28 | Worker C | Awake creatures look alive in the light, and nothing on the screen said why | Their card says that no light holds them, a hint explains the open eye above them, and the tips say when the next bell wakes everything | A broken rule must be announced |
| 2026-12-28 | Worker C | What the next bell does depends on the toll, the floor and the relics | The tips ask the simulation by letting the bell ring in a copy of the state | No second copy of the rule that could be wrong |
| 2026-12-28 | Worker C | The careless bot again, 30 descents under the new rules: 73 wounds on floors 1 to 3, 24 of them cornered: 7 by the Gathering, 9 avoidable one turn earlier and all of these told, 8 not | No change of rules asked for: 4 of the 8 could still be avoided two turns earlier, 2 five and eight turns earlier; for 2, with three creatures awake, no way was found | They are the end of a longer mistake, not a surprise |
| 2026-12-28 | Worker C | Every station now has a lasting id and a solution; two stations are gone | Help is offered in all of them. Records of the two are kept but count for nothing (unit test) | Nobody loses anything, and "every station" means those that exist |
| 2026-12-28 | Worker C | There is one boon a floor and never a second for ash | The words for buying another are gone | They could not appear any more |
| 2026-12-28 | Worker C | With a bell about to ring, the longest tips no longer fitted at 360x640 | When a turn is about to hurt, only the way out is named; what the bell brings is said when there is time for it | One thing to do at a time |
| 2026-12-28 | Worker C | Ten descents written by the page of round 6 (floors 2 to 12, all three keepers, vigils 5 and 8, a second boon, the paths, a shrine), played on under the new rules in four ways for up to 150 actions each: no error, every preview exact. They are kept as test data | A descent goes on under the new rules, and the title says once that they have changed. A page still open in another tab can read the new file | Throwing a descent away for our change would be the worst answer |
| 2026-12-28 | Worker C | The vigils have changed: whoever had agreed to less oil would meet wrathful keepers halfway down | The rest of such a descent is free of vigil rules, and its end still counts for the vigil it was begun at | Nobody agreed to the new ones, and the old ones were borne until then |
| 2026-12-28 | Worker C | A second boon still on offer showed its price, and the new rules never took it | It is now shown as a gift | The screen must not lie, and the player should not lose by the change |
| 2026-12-28 | Worker C | Stations were never written to the disk | Nothing to carry over; a file that claims to be one is set aside, and that is said | Checked, not assumed |

## Round 7 — Worker B: the late floors in real play, and pictures for a release

| Date | Agent | Data | Decision | Reasoning |
| --- | --- | --- | --- | --- |
| 2026-12-28 | Worker B | Turns from 25 descents of the bot, played in the game itself at 1366x768 and 390x844: floors 9 to 11, all three keepers, high contrast, and simulated protanopia and deuteranopia. Awake creatures stay dark and edged beside pale stone in all of them. An awake creature about to strike showed only the sign of the blow | Both signs side by side; the open eye is larger | Light does not stop that blow, and the player has to know it |
| 2026-12-28 | Worker B | A shade lying in light looked like one lying in the dark, and nothing on the board told a shade that was taken from one that was burnt | In light it smoulders and throws sparks; a shade that was taken follows the lamplighter as one shadow too many, on every later floor | The first turn after a keeper falls is the only warning that light will burn it |
| 2026-12-28 | Worker B | A blow that misses and carries its creature into the tile looked like a step | Dust, chips and a short ring along the way it skids | It tells that stepping aside was right, and that the creature is now nearer |
| 2026-12-28 | Worker B | On floors 9 to 11 nothing but numbers told how often the bell had come | Each toll up to the seventh, from which on tolls wake stone, reddens what lies round the board, quickens the music by up to 18%, brings its low bell round every bar instead of every fourth, and keeps its drum going | The visual check `heat` finds 0.00 of 255 changed on the inner board and 3.7 round it. Every important effect still stands at least 7.2 dB above this music |
| 2026-12-28 | Worker B | Worker A's round 4 at 359d815, seen in play: the echo, the monstrance, the Drowned Choir, the Turning Lamp and the Field of Candles | The beam asks `lampDir`; the second rule and the string casts are gone. On the Long Night the flame ducks at every step | One rule in one place |
| 2026-12-28 | Worker B | `press.mjs` plays eight descents, finds the turns that best show stone and flesh, a shove, a shadow and a keeper, and photographs them, a title and an ending | Six pictures of 1600x900 and seven icons in `docs/press`, 916 KB; all of `docs` is 2.9 MB | After a change of rules one command makes them anew |

## Round 7 — Worker C: the end of a descent, the story in order, progress that can be carried

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker C | The end told the cause of death, but not what to do about it, nor what was new; at 390x844 the deeds and the hint after a victory lay below the edge; a new descent took two presses | One line on what to do next time for each killer; creatures met for the first time and a new depth beside the deeds; all of it above the numbers. "Try again" begins at once with the same lantern and vigil, "Lanterns" goes to the choice. A test at 390x844 and 1366x768 asks that it stands there without scrolling | The moment after a death decides whether there is another descent |
| 2026-12-28 | Worker C | A press still meant for the board could now begin a new descent | Presses in the first half second after the last screen appears are not taken | Nobody should miss their own end |
| 2026-12-28 | Worker C | Read in order over three descents: how to pick up a shade came on floor 6, after the first keeper, although all three are needed; the three carvings that explain the other ending came again in every descent | How it is done now comes on floor 2, how it is lost on floor 3, whom to bring and why on floor 6, the last word on floor 11. Each comes first when it is new, and again only when all else has been read | An attentive player can now do it on the first descent, and knows why before floor 8 |
| 2026-12-28 | Worker C | "Three hundred years" stood in three places, carvings were called inscriptions in one deed, the note after the first ending pointed at one carving only | Said twice; one word for carvings; the note points at the codex, where they are kept | One thing, one name |
| 2026-12-28 | Worker C | Browsers clear what a page has stored | Progress and the descent in progress can be copied as a text and brought in elsewhere. It carries a checksum, its form and every field are checked, and it is joined with what is here: the better of both, everywhere. Two descents are asked about; one that already stands in the ledger is not brought back | Joining cannot lose anything, so there is nothing to ask but which descent to go on with |
| 2026-12-28 | Worker C | The button of the settings showed through whatever was opened above them | Every screen is its own layer | Seen in a picture of the new screen |
| 2026-12-28 | Worker C | Drafts of two creatures and three kinds of floor (20dc01a), tried in a merge that was not kept | Hints, icons, lines of death and counsel are here; the rule of such a floor is told on arrival and stays on the screen, at four sizes. Words such as "held only by the light" now ask which way round the rule stands | Prepared, not switched on |
| 2026-12-28 | Worker C | The longest forecast was a few pixels too tall in one browser for the third time | A forecast that does not fit is set closer: first as one running text, then with less between its lines. Its letters stay at 12 px or more. The test speaks through the game's own code, and asks for room for a tenth more words than there have ever been | Letters differ between browsers, so no wording is short enough to rely on. Smaller letters would have gone below 12 px at 844x390 |
| 2026-12-28 | Worker C | A test that waited for a picture waited for ever when none was drawn (found by Worker B) | It fails after 10 s and says so | A test must end |

## Round 8 — Worker C: the rules of round 4 on the screen

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker C | Ash mends beside the boon, for a price that rises | One more card on the boon screen, with its price, and "too dear" when it is; the first line says that it comes before the boon. No new screen | Agreed with Worker A. Nobody has one more press on every floor |
| 2026-12-28 | Worker C | On The Long Night the board shows as stone what acts as soon as the player steps | The forecast of a step names all that it sets free, looking at a creature says "Any step sets it free.", and it is said once when such a vigil begins. A test compares both with the real outcome in twelve descents | The preview was right already, but nothing led the eye to it |
| 2026-12-28 | Worker C | A lit moth that cannot be pushed now changes places with the player; the game reports a push that is blocked and a step, so the forecast would have said "It will not budge." | "Change places with the lamp moth", before and after. Where an attack will fall is asked of the outcome, not of the kind of action | What is said must be what happens |
| 2026-12-28 | Worker C | From vigil 6 some floors leave no boon, and the way leads straight on | A floor counts for deeds however it is left, by the log of the floor that was left | "Untouched" and three others could not be earned there any more |
| 2026-12-28 | Worker C | Nine descents written by the page of round 7 are kept as test data, among them vigils 2, 4 and 8, a boon, a shrine and the Drowned Sun | RUN_RULES is 3. Such descents go on; vigils from the third on are lifted and still count, the first two stay | The third to eighth vigil ask for other things now, and nobody agreed to that halfway down |
| 2026-12-28 | Worker C | Runs p3, p5, p7 and p8 end after ten turns under the new rules, before anything can be shoved | p2 and p6 stay, eight others in which everything comes up replace the four | As many positions as before are asked about, and the list of words is the same |

## Round 4 — Worker A: lift the learner, new creatures, new rooms, vigils of the light

Vigil 0 measured on the committed rules, seed `fin4`: 300 learner and 100 lookahead descents. Vigils 2, 4, 6 and 8 at a price for mending of 15 ash and 10 more each time, before it became 20 and 15: 48, 80, 48 and 80 lookahead descents. From vigil 4 on nobody can buy mending, so only the figure of vigil 2 can have moved.

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker A | Ash lay unspent (66 at floor 10) while hearts ran out. Same 300 seeds with and without mending at 15 ash, 10 more each time: learner 20.0% against 7.3%; deaths of those who arrive 25.9 against 38.7% on floor 9, 10.7 against 26.0% on floor 10 | Ash buys a heart beside the boon after a floor, for 20 and 15 more each time | At that price: learner 15.7% (target 10 to 15), Hooded 20.0, Janus 18.7, Bullseye and Votive 12.0; floor 9 31.5% (target 30), floor 10 20.6% |
| 2026-12-28 | Worker A | The Bellringer dealt the last blow in about 41% of the learner's deaths, even alone on a floor | One at most, and it strikes for 1 | Now 24.9%, target 30% |
| 2026-12-28 | Worker A | Expert deaths by the bell were floors that could not be finished | From the 14th toll on the bell lights a cold brazier; it gives no relic its due | Lookahead now loses 7 of 100, 3 of them to the bell. 93% wins is above the 80% allowed: open |
| 2026-12-28 | Worker A | A lit moth with its back to a wall could be neither struck nor pushed and walled the player in (seed early0, found by Worker C) | It changes places with whoever pushes it | No plug may be without an answer |
| 2026-12-28 | Worker A | Two descents shared 3.4 of 9 rooms (200 seeds) and met 8.0 kinds of creature | Monstrance, echo, nine rooms, three set pieces of which three descents in four hold one | Now 2.3 shared rooms and 9.8 kinds |
| 2026-12-28 | Worker A | For the last vigil three rules about the light were tried, 48 lookahead descents each, against 60% with none: a cone shorter by one with each toll 58%, stone for at most 3 turns running 63%, a lantern that holds nothing while you step 40% | The last one. At most half of a floor is awake at any depth and vigil, with a test | The lantern decided as many turns as before (20% against 21%) and shoves rose from 5.9 to 6.8 per 100: the rule is under more pressure, not switched off |
| 2026-12-28 | Worker A | Weaker hearts, heavier blows, restless keepers and a quicker lurcher left the lookahead at 60 to 69% from vigil 4 to 7 | Fewer boons from vigil 6 on: every second floor, then keepers only | Vigil 2 85%, 4 66%, 6 35%, 8 19%. Targets: about 60% at 4 and at most 25% at 8 |
| 2026-12-28 | Worker A | Two tests that measure stations again came near 5 s on a busy machine; the state of a search told apart memories the rules read alike, and followed players up to 62 actions from a start 13 from its goal | Stations 0 to 5 are still each measured again. A search ends at one and a half pars from the start, and alike memories are one state. `npm run stations` measures all 24 and fails on a difference | The slowest of the six went from 5 s to 0.6 s. The bound changes the measure a little, so 13 weights were written anew and The Narrow Vestry now stands before The Ringer at the Door |

## Round 9 — Worker C: played by a newcomer, someone who comes back and someone who has won

Played by hand and by a script that follows only the words on the screen, at 390x844 and 1366x768.

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker C | The first descent asked for a lantern when only one was open, for a vigil when there was none, and for a seed | It begins at once. The choice comes from the second descent on, and vigils when the first is open | Nothing to choose, so nothing to ask |
| 2026-12-28 | Worker C | Whoever skipped the lessons was never told that light holds and darkness kills. On floor 2 the script stood for 50 turns before creatures held by its own light | One hint says so, the first time something stands in the light. Who has done the lessons does not get it | It is the one rule of the game |
| 2026-12-28 | Worker C | 23 hints, each in place of the forecast on a phone | Six are gone (pits, the open stair, the Lurcher, firelight, late bells, The Long Night): the board, the forecast, the log or the vigil itself says the same. Two are shorter | Fewer words, and the forecast is seen more often |
| 2026-12-28 | Worker C | "Go down" was said while the stair was shut; the warning of late bells stood there on every turn, as they come every third | The stair is named when it is open; the warning comes two turns before | Advice must be possible, and rare enough to be read |
| 2026-12-28 | Worker C | Two cards called "Mend", one free and one for ash | "Mend for ash" | One name, one thing |
| 2026-12-28 | Worker C | Coming back to a saved descent said nothing | The name of the floor and what is left to do on it stand there for a moment | After a week nobody remembers |
| 2026-12-28 | Worker C | After an ending nothing on the title said what is left | One line in place of the motto: the other ending, the next vigil, a lantern, a station or a deed, another after each descent; the end screen says the same | There is always a next goal |
| 2026-12-28 | Worker C | At 360x640 the fourth card of a boon began at the lower edge | On an upright phone the kind stands beside the name and the flavour is left out: six cards and "Take nothing" fit. Tested at every size with four | A choice is between things one can see |
| 2026-12-28 | Worker C | From vigil 6 floors without a boon showed no carving, floor 11 among them, which has the last word on the other ending | It is found on the way after such a floor. Where the stair leads straight to a keeper it goes into the codex, and that is said | Nobody is cut off |
| 2026-12-28 | Worker C | Vigils 6 and 7 changed | RUN_RULES is 4. Descents at vigil 6 and above go on free of their vigil; for all others nothing changed, so nothing is said and the last turns can still be looked at. Six saves of the page of today are kept as test data. The bell that takes the boon away is announced | A notice that is not true is worse than none |
| 2026-12-28 | Worker C | Drawing one picture in software takes 0.3 to 1.4 s at 1366x768, and the tests of the menus drew the scene again for every tab above it | They draw it once for each scene. The two largest: 97 s before, 78 s after | The same is checked, the same picture is not made twice |
## Round 8 — Worker B: the feel of a turn, slow machines, voices of the late floors

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker B | Ten deeds of real play filmed at 60 pictures a second. A struck creature flashed at 50 ms while the bearer leaned in and the blade was drawn at 100 to 133 ms: the hit-stop froze a blow that had not arrived | Blade and lean count from the moment the blow was due, not from the picture that came after it, and are there when it lands; a test holds this at 4, 17 and 33 ms a picture | Cause before effect. Strike, kill and shove were the weakest of the ten |
| 2026-12-28 | Worker B | A shoved stone left before the hands reached it | The push begins 45 ms further into its movement, so hands and stone go together | Weight comes from contact |
| 2026-12-28 | Worker B | The light moved at 30 ms, stone answered at 70 ms and took 217 ms to change | It answers at 40 ms and takes 167 ms | It is the rule the game is about. No turn became longer |
| 2026-12-28 | Worker B | Every hit-stop (28 to 50 ms) left the picture behind the sound for the rest of the turn | The scene runs half as fast again until the time is made up | Both meet again within 100 ms, and the turn ends when it did without a stop |
| 2026-12-28 | Worker B | Processor slowed 6 times, floors 1, 4, 7, 8, 11, 12: a picture costs 1.4 to 2.6 ms, the deed itself 15 to 31 ms. Building the sounds of a turn was 2.0 of its 6.9 ms at full speed | A sound that comes later in the turn is built 40 ms before it is heard | Press to answer, middle of the six floors: 26.2 to 21.9 ms at 6 times, 16.3 to 13.0 ms at 4 times. 11 of 12 pairs are better, floor 7 at 6 times is worse (15.4 to 24.8): the machine was shared and single rows are uncertain |
| 2026-12-28 | Worker B | Two ways of measuring were thrown away: wall time without repeats, and the time of the page's thread, which gave the same at 4 and 6 times | `slow.mjs` times each turn five times in the page and keeps the best | Whatever else runs can only add time |
| 2026-12-28 | Worker B | The turning lamp was silent; monstrance, candles and mending with ash sounded like other stone, a flare and any healing | A voice each. `ear.mjs apart` measures how far a sound is from the one most like it: the young ones 0.21 to 0.49, half of the others under 0.20. Lamp, candle of the dead, monstrance and mending stand 6.5 dB or more above any music | To be known by ear alone. The pivot is heard only when the beam turns |
| 2026-12-28 | Worker B | The list in the picture of the ending was cut off | Title, story and picture only. All pictures and `play.webp` made anew from the rules on main | The counts mean something only to whoever played |

## Round 5 — Worker A: vigils six and seven, what relics are worth, whom a run meets

Vigils on the final rules. Lookahead: 48 descents at vigils 0 to 3, 192 at 4 to 8 (three sets of seeds, the same for every vigil; those of 6 to 8 on the first set were played on a trial copy with the same two rules). Learner: 240 descents each.

| Vigil | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|---|
| Lookahead wins | 96% | 90% | 96% | 81% | 69% | 66% | 45% | 42% | 32% |
| Learner wins | 23% | 10% | 8% | 3% | 0% | 0% | 0% | 0% | 0% |
| Learner, mean floor | 8.6 | 8.0 | 7.4 | 5.8 | 4.9 | 4.4 | 3.9 | 3.6 | 2.6 |

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Worker A | Vigils 6 and 7 only took boons away. Rules tried on top of vigil 5 (71%), 48 lookahead descents each: light turned over for a turn at every toll 90%, smaller hearth light 83%, only the nearest creature held 75%, a toll with every brazier lit 73%, every toll wakes all 71%, shoved stone wakes 67%, no boon after the fifth toll 48%, that and two called by a toll 31% | Vigil 6: a floor leaves a boon only if its stair is taken before the fifth toll; keepers always leave theirs. Vigil 7: the bell calls two at a time | Both are rules about the bell that change what a player does. The others left the expert where it was, or helped it |
| 2026-12-28 | Worker A | The learner falls earlier at every vigil. The lookahead's steps from 4 to 5 and from 6 to 7 are within chance, and vigil 8 is 32%, above the target of 25% | No change; left open | With the altar cold at the fourth toll, 96 descents gave 28% at vigil 8 (against 32%) and 38% at 6 (against 49%): it moves the wrong vigil, and still misses |
| 2026-12-28 | Worker A | One gift at the start, 100 learner descents each on paired seeds, standard error 0.23 to 0.45 floors. Most: Follow Through +2.3 floors, Vesper Ward +1.8, Sacristan's Key +1.8, Paper Shroud +1.7. No gain seen: Snuffing Cap, Blessed Salt, Lidless Saint, Glass Heart, Far Lens, Grave Candle | No relic or tool was changed. `tools/relics.ts` now also takes tools and pairs joined by +, and shows each lantern | The bots choose boons at random, so what players would leave is not known. The learner looks two turns ahead and may use tools badly. Pairs were not measured |
| 2026-12-28 | Worker A | 200 learner descents at vigil 0. Met in: monstrance 96%, 2.0 each time, 85% of them held, 35% pushed; echo 86%, 3.5, 50% held, 15% pushed; wraith 54%; snuffer 58%. The two new kinds took 0.03 and 0.05 hearts and ended 0.5% of runs each. Special floors: lamp 18%, tide 13%, pyre 16% of runs | `npm run balance` prints these figures for every kind. No change | They are met often enough to be learned, but are hardly a danger. A special floor is seen once in several descents |

## Round 6 — Worker A and Lead, reproducible balance reports

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-28 | Lead | Round 4 lists 300 learner descents with prefix `fin4`. Round 5 lists 240 and no prefix. Between `45b2b80` and `5e19038` the changes to descent rules and bot decisions start at vigil 6. | Replay the original sample and a second sample on the same build. Print the seed prefix, lanterns and per-lantern counts in every report. | Even with the same rules, changing the seed changes the rooms, rewards and learner mistakes. A total alone cannot identify the sample. |
| 2026-12-28 | Worker A | At vigil 6 after five tolls, the stair from floor 2 leads to a path and the stair from 3 goes directly to a keeper. Both bypass the boon that used to trigger floor accounting. | Record both exits once, before any oil from the next floor, and count closed turns only when a turn elapsed. Five bot tests passed and a four-lantern vigil 7 report printed its inputs. | Skipping these exits distorted floor deaths and resource use at higher vigils. It could not change the win count at vigil 0. Bot choices stay the same. |

## Round 9 — Worker B, a cathedral with depth

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker B | The twelve floors already have a procedural stone atlas, light masks and illustrated figures. The first pass left the back columns buried in the wall. | Give the floor real height, with recessed pits, faceted pillars, low parapets and a raised arcade. Draw figures and warnings over the stone. | For a one-month game, a fixed 3D view adds depth to every room while reusing the existing art. The player can still read a shove or a strike without turning the camera. |
| 2026-12-29 | Lead | The projection test measured front to back target sizes of 1.45 at 960×600 and 1.17 at 390×680. The marked pixels mapped to the intended tiles before and after a switch to flat view. | Use a steeper camera on narrow screens and invert the same projection for aiming. Test all four corners of the inset square in each cell. | The far edge must stay playable. The flat view keeps equal tile sizes and uses the same simulation. |

## Round 10 — Worker C, changing the view during a descent

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker C | Chromium followed all five lessons by keyboard at 1366×768 without injury. The settings test reloaded the flat view and switched to 3D without changing the run. Earlier version 3 exports have no camera preference. | Keep Board view under Sight, default to 3D and read existing profiles and exports with the missing preference filled in. | Someone who prefers square cells can keep them. A change of view costs no action and needs no new save. |

## Round 7 — Worker A and Lead, paired vigils

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Lead | On the old rules, `fin4` gave the same 15, 9, 9 and 14 wins in 75 per lantern as round 4, or 47/300 (15.7%). Prefix `b` gave 40/240 (16.7%). | Keep both samples and record the first suffix. The 23% in round 5 remains unverified. | The recorded count changed and the seed is missing. Neither the vigil 0 rules nor the learner changed between the two revisions. Sample variation is plausible, but the original 240 runs cannot be identified from a percentage. |
| 2026-12-29 | Worker A | First pass with 30 ash then 25 more per mend gave 42/300 on `fin4`, but 47/240 on `b`. At 40 then 20 more the results were 39/300 and 43/240. Paper Shroud alone had added 1.7 floors in round 5. | Keep the first mend at 30. Offer free healing on 20% of eligible floors instead of 30%. Raise the Shroud threshold from 10 to 12. | Raising only the price can leave more ash for other protection. Healing should compete with other uses of ash. |
| 2026-12-29 | Worker A | At `a08e722`, lookahead wins out of 96 on `ascent` from vigil 0 through 8 were 87, 91, 85, 76, 63, 47, 37, 36, 23. The first bell penalty sometimes helped. The second arrival rarely separated 6 and 7. | Move the starting wound to vigil 1, retain the capacity loss at 4, wake a wraith within the existing budget at 5 and wake the second bell arrival at 7. At 8 gutter the flame before a monstrance can relay it. | Make the opening and the second arrival matter while keeping the same total starting penalty at vigil 4. A guttering lamp should not light another creature indirectly. |

## Round 8 — Worker A, relics and tools

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker A | Round 5 found no measurable gain from Snuffing Cap, Blessed Salt or Grave Candle alone. Tests cover an open shutter in darkness, one charged strike and light left by waiting. | Let darkness strengthen Blackened Knife, salt prepare Held Breath and a spent Grave Candle recover oil with Tallow Hands. Skip useless healing offers for Glass Heart. | Each tool now rewards a distinct choice of position or timing. Waiting cannot produce unlimited oil. |

## Round 11 — Worker C, saved descents and choices

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker C | A saved second mend can still say 35 ash. Applying the new starting wound again would cost a heart on resume. The fourth rules used different enemies or light on vigils 5–8. | Keep the current card and hearts. Tell players about changed prices and a carried Paper Shroud. Lift changed upper vigils while keeping credit. Validate each replay against its saved outcome. | Anything already offered stays at its displayed price. A replay that now ends differently would misrepresent the last turn. |
| 2026-12-29 | Worker C | Glass Heart blocks even the healing from Second Wick. Lidless Saint prevents Backdraft. | Give conflicts priority over combinations in an offer. In the codex, show a tip only when both entries are known. | Explain a lost ability before the player gives it up, without spoiling discoveries. |

## Round 9 — Worker A and Lead, a second sample

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Lead | At `76200c3`, lookahead wins out of 96 on `ascent` were 87, 87, 80, 71, 63, 46, 41, 25 and 14. Learner wins at vigil 0 were 47/300 on `fin4` and 49/240 on `b` (17.8% combined). | Move the loss of capacity to vigil 1 and the wound to 4. Charge 16 ash at shrines for two hearts and give one heart in a free healing boon. | An opening wound could be healed on floor 2. A lower ceiling separates early vigils without changing the total loss at vigil 4. A free heal must compete with the tool it replaces. |
| 2026-12-29 | Worker A | Fortify spent 26 ash on an empty heart when Glass Heart blocked the heal. Both new tests failed before the fix. | Filter Fortify from stock and boons for Glass Heart, including when bought in the same shrine. Reject old unusable cards. Retain old two-heart healing offers. | A player can still buy the other items and rely on the value of a posted offer. |

## Round 12 — Worker C, bringing in an older descent

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker C | The transfer screen discarded the warnings for changed rules. A disabled Backdraft still appeared in a Cracked Font tip. All 152 application tests passed after the changes. | Use the same notices when importing and resuming, including when a local descent is already open. Show tactics only for active equipment. | Players should know which vigil counts before accepting a transferred run and which tools their equipment still supports. |

## Round 10 — Worker A and Lead, the first awake creature

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Lead | At `1d69fd6`, learner wins at vigil 0 were 36/300 on `fin4` and 41/240 on `b`, or 77/540 (14.3%). Lookahead won 86, 90, 78, 75, 63, 46, 41, 25 and 14 out of 96 per vigil. On the original rules even shortening `fin4` to 60 per lantern only gave 36/240. | Keep the healing changes. Check both the original `ascent` suffixes 0–23 and a fresh sample 24–47 per lantern. | The early bell and a smaller heart limit still left the first two vigils in reverse order. More seeds help distinguish a rule change from the luck of a small set of rooms. |
| 2026-12-29 | Worker A | With seed `omen`, floor 1 has five creatures and floor 7 has eight, three already awake. | Phase in the two extra awake creatures at vigils 1 and 2. Test counts of 0/1/2 on floor 1, 2/3/4 on floor 5 and 3/4/4 on floor 7. | The first vigil teaches the player to identify a mobile foe inside a beam. At least half the room must still obey the lantern. |

## Round 13 — Worker C, the first vigil on older saves

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker C | Before the fifth rules, vigil 1 never added a creature that could walk through the beam. The two focused transfer and resume tests passed. | Lift the first vigil for earlier saves and retain credit for it. Keep vigils 2–4 in place with the original hearts. | A rule that changes future rooms would surprise a returning player. Changes to starting hearts alone do not affect an existing descent. |

## Round 11 — Worker A, Old Wounds

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker A | At `b308628` on the two matched sets of 96 lookahead runs, vigils 1–8 gave 164, 163, 153, 134, 106, 94, 61 and 33 wins out of 192. Vigil 4 was still at 69.8%. Just one win separated 1 and 2. | At 4 turn the initial wound into a second lost heart of capacity. Leave the starting health unchanged. Test that Fortify still takes a Hooded Lantern from three to four hearts of capacity. | The wound could disappear on a fog floor. A lower ceiling keeps the rule relevant in later fights and gives Fortify a reason to compete with a relic. A close result between two vigils needs checking on more rooms before drawing strong conclusions. |

## Round 12 — Worker A and Lead, separating capacity from starting health

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Lead | At `9321608` lookahead wins on `ascent` suffixes 0–47 per lantern were 174, 164, 163, 153, 128, 100, 76, 52 and 26 out of 192. Learner wins on `fin4` were 36, 18, 9, 11, 1, 0, 0, 0 and 0 out of 300. The second learner set `b` had 41/240 at vigil 0. | Keep vigils 0–3 and measure one opening wound from vigil 4 on. | The learner won 14.3% overall at vigil 0. Vigil 4 remained above the 60% aim at 66.7%. Reducing the ceiling alone took only six wins away. |
| 2026-12-29 | Worker A | The Votive Lantern has the smallest capacity, two hearts at vigil 4. | Check all four lanterns at every upper vigil for a single missing heart and at least one left. Existing saves retain their actual hearts. | Unlike another permanent loss, a wound rewards finding a heart in the fog or a healing relic. |

## Round 12 — Lead, upper vigils after the opening wound

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Lead | At `88c28ee` on the same two sets of `ascent` seeds, lookahead wins out of 192 at vigils 4 to 8 were 119, 96, 69, 46 and 29. The first set at vigil 8 gave 9/96, the second 20/96. | Keep the recoverable opening wound. Test the Votive Lantern with experienced players and use both sets of seeds in comparisons. | The middle vigil reached 62.0% and the last 15.1%. The two sets at the last vigil show how much a single set can vary. The Votive Lantern begins with only one heart. |

## Round 13 — Worker A, three tool pairs on matching seeds

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker A | `node tools/relics.ts 6 pairing knife_dark,snuff,knife_dark+snuff,held_breath,salt,held_breath+salt,tallow_hands,candle,tallow_hands+candle` played 24 descents per setup. Baseline mean floor 8.79. Knife with Cap gained 0.67 floors (standard error 0.75), Breath with Salt 0.92 (0.78), Hands with Candle 1.13 (0.65). | Explain the three tactics alongside the controls. Keep their strengths unchanged until players have tried the tradeoffs. | Each pair beat the unequipped baseline on average, but none beat its best single item. The sample is small. These scores cannot tell whether a player notices a tactic or chooses it over another. |

## Round 10 — Worker B and Lead, the cathedral in release pictures

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker B | A replay stopped at turn 154 of `press3` on floor 5 with the board painted and all seven programs still waiting for the driver. Waiting for a single pixel at submission fixed this in Chromium with software graphics. | Synchronize the driver only during untimed capture. Reuse the same replay clock for the film and draw the frames that will be seen. | The clock used for pictures can outrun the graphics driver. Ordinary play and time measurements must stay asynchronous. |
| 2026-12-29 | Lead | Press pictures and icons total 914 kB. The Undertow appears at 1600×900 and in a 390×844 emulated touch viewport on the same turn. | Show both views and list checks that need physical devices and people. | The two pictures allow comparison across layouts. They establish neither touch accuracy on a phone nor graphics card performance. |
| 2026-12-29 | Worker B | On `film5`, 18 turns after the first 144 actions include a shove, a collision, a brazier and a strike. Chromium decoded all 90 frames at 640×384 for a total of 8.55 seconds. | Replace the old overhead film with a 1,824,376-byte 3D recording. | It shows the new default view while staying below the two-million-byte limit. |

## Round 14 — Worker A, measuring the first two vigils in pairs

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker A | The previous comparison on `ascent` gave 164 and 163 wins out of 192. Workers write reports in completion order. | Match the bot, lantern and seed in the two files. Reject stalled runs, duplicates, different key sets, gaps in a lantern series and incorrect totals. | A pair can change in either direction. A shift in total wins alone hides how many runs changed their outcome. |
| 2026-12-29 | Lead | On `nave0` through `nave47` with lookahead depth 5, width 8 and four lanterns, 144 won both, 27 won only vigil 1, 15 won only vigil 2, and 6 lost both. The change from 171/192 to 159/192 was −6.25 percentage points (standard error 3.20 across seeds). | Keep the two steps and check Janus separately in playtests. | Wins went from 45 to 40 with Hooded, 42 to 36 with Bullseye, 42 to 39 with Votive and 42 to 44 with Janus. Both samples descend overall. Neither establishes that every lantern gets harder. |

## Round 14 — Worker C, the turn log and combat advice

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker C | The 1366×768 Chromium test resumed with 12 long entries, closed the shutter, kept the preceding row and read neither panel's scroll height. The newest line stayed visible. | Preserve the rows shared with the previous turn and let the flex column align them. Measure forecasts where packing can change their size and lessons where they scroll. | Measuring in the middle of the update forced layout of the whole page. The wide layout never uses smaller forecast text. |
| 2026-12-29 | Worker C | A brazier can sustain a Monstrance. An adjacent Echo can prepare or land a blow on a wait. All 152 application tests passed. | Explain the other light source, the shove and the danger of a marked tile. | The old advice to turn away or wait could leave the player exposed. |

## Round 13 — Lead, floor 7 response

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Lead | One pass each over the first 16 floor 7 actions of `press3` with Hooded, Chromium 153 at 1366×768, 1× CPU and drawing disabled. Layouts per action went from 2 to 1 at the middle observation and from 3 to 2 at worst. Response went from 17.5 to 14.0 ms at the middle and 56.5 to 114.2 ms at worst. | Keep the layout change. Count layouts and keep the action and first callback from the same trial in the timing script. Track the longest responses separately. | The slowest action cost more on this pass. CPU timings vary with load, and the replay omits input and graphics costs. The reduction in layout work is easier to reproduce. |

## Round 11 — Worker B, projected attack marks

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker B | Health diamonds overlapped the near edge of an attack mark. At 960×600 the least visible side went from 13/24 to 21/24 samples. At 390×680 the least visible side after the change was 20/24. | Stack health diamonds from the feet up. Inspect both rows on a keeper and test all four sides of eight occupied rim tiles in 3D and Flat at both sizes. | The centre square missed the sloped edges. Comparing marked and unmarked frames at projected points excludes red already on a creature. Checking each point against the pointer map also catches disagreement about the tile. |

## Round 14 — Lead, the learner at vigils 2 and 3

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Lead | At vigils 2 and 3 the learner won 9 and 11 of 300 on `fin4`. The extra local sample stopped after 16 complete seeds per lantern at vigil 2. On exactly `transept0` through `transept15` it won 4 and 3 of 64, with just one shared win and a change of −1.56 points (standard error 3.59). | Keep the damage step at 3 and collect more paired results before changing it. | The samples disagree on the direction. The earlier lookahead sample fell from 163 to 153 wins out of 192. A strict decline for learners remains unconfirmed. |

## Round 15 — Worker A, when a tool earns its paired bonus

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker A | A tool event alone cannot tell whether a strike needed the Cap, a wait already charged Held Breath, or a full lamp wasted the oil. Three focused tests passed. | Count open-shutter Knife strikes that would lose the darkness bonus without the Cap, new Salt charges and their use before a wait, and actual oil restored by Candles. | Ordinary tool use, braziers and other sources of darkness would overstate how often the pair helped. |
| 2026-12-29 | Lead | `node tools/relics.ts 6 pairing knife_dark+snuff,held_breath+salt,tallow_hands+candle` gave 24 learner runs per setup. The Cap aided 10 Knife strikes in 6 runs. Salt charged 46 times in 18 runs and 26 charges led to strikes before waiting. Candles restored 802 oil over 124 uses in all 24 runs. | Test whether players can set up an ambush and whether they feel a need to ration oil with the Candle. Keep the mechanics unchanged for this sample. | The learner received the items at the start. It rarely made use of the ambush, but that does not establish how people choose or use a pair. |

## Round 14 — Lead, completed learner comparison

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Lead | Extended `transept` with `--start 16 --learner 59 --runs 0 --naive 0` per vigil. The complete 300 pairs include the first 64. Looked at together, 1 won both, 11 only vigil 2, 3 only vigil 3 and 285 neither. The change was −2.67 percentage points (standard error 1.31 across 75 seeds). | Keep the rules. Retain both seed prefixes for future comparisons and the first 64 only as a progress measurement. | The full sample gave 12/300 wins at vigil 2 and 4/300 at 3. Together with `fin4` that is 21/600 and 15/600. Both bots now show fewer wins at 3 overall, though the learner wins so rarely that a single prefix can reverse the result. |

## Round 15 — Lead, Janus on a separate set of seeds

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Lead | On `arch0` through `arch191` with Janus, depth 5 and width 8, the lookahead bot won 166/192 at vigil 1 and 171/192 at 2. Of those pairs 153 won both, 13 only the first, 18 only the second and 8 neither. The increase was 2.60 percentage points with a paired standard error of 2.90. | Keep the existing rules and add a single-lantern option to the paired workflow. Flag Janus for player testing at 1 and 2. | This repeats the direction seen on `nave` for Janus. The estimate is imprecise. Per descent, shoves fell from about 12.5 to 11.6 and strike kills rose from 47.0 to 49.7. An awake creature can be struck inside either beam. The counts are consistent with that tradeoff but depend on how far the bot got. |

## Round 16 — Worker A, one reading of a resolved action

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker A | 68 focused tests passed. A fading flare can expose an older dark pool on the turn a Cap is used. A lamp with two spare units takes only two of the Candle's eight oil. | Use the combat rule for Knife damage. Check the result with only the new dark pool removed and read the oil event following Tallow Hands. Share these results with the equipment report. | A tool being used does not mean it granted a bonus. Movement, other lights and the lamp's capacity affect what a player will receive. |

## Round 15 — Worker C, aiming and striking with a pair

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker C | Five forecast tests cover a newly freed attacker, a combined strike, a repeated charge, a nearly full lamp and a fatal blow. | Give dangers priority, then show a short bonus when there is room. Announce the target and forecast as the player aims with keys. | The bearer can compare placements without spending a charge. A warning must stay readable even when two bonuses apply. |

## Round 12 — Worker B, Cistern reflections

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Worker B | Over 16 floor 7 actions on `press3`, high detail sent 24,576 bytes of standing figures in 16 uploads, down from 49,152 bytes in 32. Both versions made 112 instanced draws. | Upload the standing figures once per frame and reuse their buffer for the water and the figures above it. Keep reflected flames separate. Check reuse in the visual counter. | The shader already flips the figures. Running the animation and layout code twice produced the same geometry. Shadows and floor objects stay out of the reflected pass. |
| 2026-12-29 | Lead | Across 16 animated frames and two Flat frames with shades, all 154 instanced draws, 268,976 bytes of instance data and 2,112 uniform calls matched. At 390×415 the two comparisons differed in 712 and 610 channel values by one level at the north wall edge. Repeating the same builds gave 699 and 779 differences there. | Accept the change. Check the water on a real GPU before making any frame time claim. | The differences are within repeat variation in software rendering. Fewer uploads alone cannot establish performance on hardware. |

## Round 16 — Lead, equipment forecast verification

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-29 | Lead | With the shared Knife rule the vigil 0 learner again won 36/300 on `fin4` (75 seeds per lantern, no stalls). At 360×640 the aiming test checked all three pairs, the live region and cancellation. It passed in Chromium, Firefox and WebKit. | Keep the forecast and the shared calculation. Test actual speech and tool targeting with players. | The same sample reproduced the 12% result. A browser can verify the announcement text but cannot tell us whether a screen reader speaks it in time. |

## Round 17 — Player’s guide

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-30 | Worker A | The light before a move determines whether an adjacent husk can be struck. The light after it determines who acts. | Compare striking a husk on the flank with turning and shoving it. | The same direction can give two outcomes a turn apart. |
| 2026-12-30 | Worker B | The open eye marks an awake creature outside previews and a free creature during previews. A broken attack outline can become live again. | Explain the marks in context in the board key. | Turning away from a held blow can release it immediately. |
| 2026-12-30 | Worker C | Daily and ordinary runs share a save. Lessons and Stations leave it intact. | Include the save and transfer menus alongside the default controls. | Players can practise without losing a descent. |
| 2026-12-30 | Lead | Replayed both opening routes in 27 actions without harm. Waiting once more instead of striking in lesson two costs the last heart. All 568 unit tests and the Chromium keyboard test through all five lessons passed. | Link GUIDE.md from the README and put keeper tactics and endings in separate folded sections. | Players can follow the first turns and look up controls without seeing the final choice. |

## Round 18 — Illustrated quick guide and first release

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-30 | Worker A | At vigil 4, shrine healing, paid mending and healing boons disappear. At 6, keepers still give boons after the fifth toll. | List the eight cumulative changes in a folded table. | Players can check a newly opened vigil without reading ahead. |
| 2026-12-30 | Worker B | The Ivy Cloister image shows four held creatures, four free ones, two dashed flames and a sealed grate. | Use it as a first exercise in reading the board. | Players can find the objective and compare the two groups against the forecast. |
| 2026-12-30 | Worker C | The single HTML file runs from disk. The ZIP has separate scripts and styles. Browser storage holds the save. | Separate play and hosting instructions and point to Carry progress. | Players can choose the smaller standalone download and keep a copy of their run. |
| 2026-12-30 | Lead | Six 440 × 230 captures from the offline build cover three lessons. The 29 actions reached the shown stair, strike and pit kill without harm. The package version is 0.1.0 and there was no earlier release. | Pair each setup with its result or forecast. Prepare both release files for v0.1.0. | Use the actual board so players can recognise the same marks during play. |

## Round 19 — Attach builds to release drafts

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-30 | Lead | The local build and the reviewed files matched byte for byte. Chromium resumed turn one offline from the single file and the extracted web build. GitHub accepted a release draft but returned HTTP 401 for direct asset uploads. | Provide a manual workflow on main. Build with read access and attach the two files in a separate job only to a draft targeting that commit. | This keeps release credentials out of the build. The maintainer can compare checksums before publishing. The job never publishes or replaces an existing file. |

## Round 20 — Illustrated field notes

| Date | Agent | Data | Decision | Reasoning |
|---|---|---|---|---|
| 2026-12-30 | Lead | The game has ten ordinary creatures and four keepers. Both opening Stations take three moves. | Pair each portrait with health and a counter. Add two puzzle boards, a Twin Saints forecast and two ending scenes. | Players can recognise a threat from its silhouette or try a puzzle from a hint. Keep the bosses and endings folded to protect first runs. |
