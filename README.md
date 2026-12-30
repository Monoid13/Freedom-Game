# Vesperstone

*Light holds them. Only darkness lets you end them.*

![The title screen: a lamplighter before the window of a drowned cathedral](docs/title.jpg)

A turn-based tactical roguelite for the browser. Whatever your lantern falls on turns to stone: it cannot act, and your blade cannot hurt it. Whatever you turn your back on comes for you, and can be killed. Twelve floors lie between you and a sun that never sets.

## Playing

[Read the player’s guide](GUIDE.md) for a first descent, combat tactics and optional ending spoilers.

![Eighteen turns of play](docs/play.webp)

- Light every brazier to open the stair. Every fourth floor has a keeper instead.
- You face the way you walk, and your light shines the way you face. Turning in place and working the shutter each take a turn.
- Stone can be shoved. It slides until something stops it, and a pit is as good as a blade.
- Every attack is marked a turn before it falls. The words beside the board say exactly what your next action will do.
- Four lanterns, eight vigils, a daily descent, two endings, and 24 puzzles called the Stations, each with one shortest answer.

| | Keyboard | Mouse | Touch | Gamepad |
|---|---|---|---|---|
| Step, strike, shove, light | Arrows or W A S D | Click | Swipe, tap or the direction pad | Direction pad |
| Turn in place | Shift and a direction | Right click | Turn, then a direction | LB and a direction |
| Shutter, wait | F, Space | Buttons | Buttons | X, A |
| Tools, look around | 1 2 3, X | Buttons, hover | Buttons, hold | RB, Y |

The board opens in 3D. Choose **Settings → Sight → Board view → Flat** for square tiles seen from above. You can switch during a descent without spending a turn.

Three equipment pairings reward different tactics.

| Style | Relic and tool | Try it |
|---|---|---|
| Ambush | Blackened Knife and Snuffing Cap | Snuff the tile under your feet for a stronger strike with the shutter open. Check which enemies the darkness frees. |
| Hold a doorway | Held Breath and Blessed Salt | Pour salt across the approach. The line blocks footsteps for eight turns and your next strike gains one damage. |
| Save oil | Tallow Hands and Grave Candle | Set down a candle to hold a passage and recover eight oil. Wait until the lantern has room for it. |

Keys can be changed under Settings. There you also find text size, contrast, reduced motion and hints. Detail follows what your device can draw.

<img src="docs/phone.jpg" width="240" alt="The Undertow in a portrait touch viewport emulated in Chromium" />

The game needs a browser with WebGL2. Progress is kept in that browser. It makes no network requests of its own, and once opened from a web host it can be played offline.

## Developing

Node 22 or newer. There are no runtime dependencies; art and sound are made by code.

```bash
npm ci
npm run dev       # play while you edit
npm run check     # types, lint, unit tests and the production build
npm run e2e       # play the build in a real browser; add -- --smoke for the short selection
npm run release   # release/: the whole game in one index.html, and a zip for a web host
npm run balance   # let bots play and print how they fare
```

| Folder | What it holds |
|---|---|
| `src/core` | The rules: a pure, deterministic simulation. The same seed gives the same descent |
| `src/render`, `src/audio` | WebGL2 pictures and synthesised sound. They only watch the state and its events |
| `src/ui`, `src/app` | Screens, input, saving, and everything the game says in words |
| `tools` | Bots, balance reports and the station solver |
| `tests` | Unit tests, browser tests, and pictures and sound for review |

For paired difficulty measurements, use the same seed prefix and suffix range on each revision. Counts are **per lantern**.
For example, `npm run balance -- --learner 75 --runs 0 --naive 0 --seed fin4` plays 300 learner descents at vigil 0.
Use `--start 25` to begin at suffix 25. The Vigil samples workflow runs on demand or when simulation files change on a
`balance/` branch. It measures every vigil with 192 lookahead descents (prefix `ascent`, suffixes 0–23 and 24–47) and 300 learner descents (prefix `fin4`).
At vigil 0 it also plays 240 learner descents with prefix `b` to check how much the result depends on the seed.

The Paired vigil sample workflow checks the close step from vigil 1 to 2 on a separate set of seeds.
The default compares all four lanterns. Selecting one lantern in the manual workflow plays 192 different seeds
with it. For that comparison, replace `--seed nave --runs 48` below with `--seed arch --runs 192 --lantern janus`
or substitute the lantern of your choice. To repeat the default sample locally, run

```sh
for vigil in 1 2; do
  npm run balance -- --seed nave --runs 48 --learner 0 --naive 0 --vigil "$vigil" --json "$vigil.json"
done
node tools/compare.ts 1.json 2.json 192
```

The last argument is the expected total per file across all lanterns. Pairs match on bot, lantern and seed.
Positive differences mean more wins on the right. The standard error groups lanterns that share a seed.
Keep a record of the settings for each file. The logs themselves omit the vigil and search settings.

To count bonuses earned by each pair in 24 learner runs, use
`node tools/relics.ts 6 pairing knife_dark+snuff,held_breath+salt,tallow_hands+candle`.
The learner starts with the listed equipment. Ordinary item events are reported separately.

The browser tests need `playwright-core` and a Chromium; `node tests/e2e/run.mjs "part of a name"` runs some of them. `MONKEY=20000` lengthens the random play.

`release/index.html` opens from disk and inside an iframe, also a sandboxed one. Without storage it plays, but forgets.

The [playtest checklist](docs/PLAYTEST.md) covers hardware and first-time players.

More: [design](docs/DESIGN.md), [decisions](DECISION.md), [how we work](AGENTS.md).
