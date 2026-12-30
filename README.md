# Vesperstone

*Light holds them. Only darkness lets you end them.*

**[Download the game](https://github.com/Monoid13/Freedom-Game/releases/latest/download/index.html)** · [Illustrated guide](GUIDE.md) · [All releases](https://github.com/Monoid13/Freedom-Game/releases)

A turn-based roguelite for the browser. Carry the last lantern through twelve floors of a drowned cathedral. Turn toward a creature to freeze it, shove it into a pit, or let it close in for a strike. Every move changes who can reach you.

![A lamplighter holds four creatures in a westward beam while four more wait in shadow](docs/press/3-shadow.jpg)

**Can you find both cold braziers and the stair?** Follow the dashed flames to the lower left and upper right. Lighting both opens the grate at the upper left. The four pale creatures are held. Check the forecast at the right before turning away.

## Play in a browser

1. Download **[index.html](https://github.com/Monoid13/Freedom-Game/releases/latest/download/index.html)** and open it in a WebGL2 browser. The file works offline.
2. Choose **Lessons** or **Descend**. Walk with **WASD** or the arrows. **Shift + direction** turns in place, **F** shutters the lantern and **Space** waits.
3. Light each brazier and take the stair. Every fourth floor has a keeper. Try the **Daily descent**, solve **24 Stations** or unlock the first of **eight vigils** with a victory.

Saves stay in your browser. Use **Settings → Carry progress** before switching devices or clearing storage. For an overhead board, choose **Settings → Sight → Board view → Flat**.

<details>
<summary>Watch 18 turns of play</summary>

![Eighteen turns of lantern movement and combat](docs/play.webp)

</details>

## Host the game

Download the **web ZIP** from the [latest release](https://github.com/Monoid13/Freedom-Game/releases/latest). Extract the contents together and serve the folder over HTTPS. After the first online visit, check **Settings → Saved progress** for offline availability.

## Developing

Node 22 or newer. Code creates the art and sound. There are no runtime dependencies.

```bash
npm ci
npm run dev       # play while you edit
npm run check     # types, lint, unit tests and the production build
npm run e2e       # play the build in a browser (add -- --smoke for a short run)
npm run release   # build an offline HTML file and a web ZIP in release/
npm run balance   # let bots play and print how they fare
```

| Folder | What it holds |
|---|---|
| `src/core` | A pure, deterministic simulation. The same seed gives the same descent |
| `src/render`, `src/audio` | WebGL2 pictures and synthesised sound. They only watch the state and its events |
| `src/ui`, `src/app` | Screens, input, saving, and everything the game says in words |
| `tools` | Bots, balance reports and the station solver |
| `tests` | Unit tests, browser tests, and pictures and sound for review |

<details>
<summary>Balance samples and browser test commands</summary>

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

Install Chromium with `npx playwright-core install --with-deps chromium`. Use `node tests/e2e/run.mjs "part of a name"` to select browser tests. `MONKEY=20000` lengthens the random play.

</details>

[Design](docs/DESIGN.md) · [Playtest checklist](docs/PLAYTEST.md) · [Decisions](DECISION.md) · [Contributing workflow](AGENTS.md)
