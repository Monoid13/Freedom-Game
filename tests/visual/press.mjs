/**
 * Makes the pictures for a release page from real play: a title, five screenshots that each show one idea, and the icons.
 *   node tests/visual/press.mjs [directory] [portrait.jpg]
 * A bot plays until every idea has turned up. The game is then played up to that turn and photographed.
 */
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { computeLight, creatureStates, step } from '../../src/core/index.ts';
import { playRun } from '../../tools/bots.ts';
import { launch, root, serve } from './browser.mjs';
import { replay } from './real.mjs';

const out = resolve(process.argv[2] ?? join(root, 'docs/press'));
const VIEW = { width: 1600, height: 900 };
const LIMIT = 1_000_000;
const RUNS = 8;

/** What each picture has to show, and how well a turn shows it. Zero is not at all. `ms` is when in the turn to look. */
const IDEAS = {
  'stone-and-flesh': { ms: 0, worth: ({ s, held, free }) => (s.floor.index <= 7 && !s.floor.boss && s.player.shutterOpen && held.length >= 2 && free.length >= 2 ? held.length * 2 + free.length - far(s) : 0) },
  shove: { ms: 50, worth: ({ s, events }) => {
    const e = events.find((x) => x.type === 'shove' && x.result === 'collide');
    return e && s.floor.index <= 8 && events.some((x) => x.type === 'enemyDeath' && x.cause === 'collide') ? 4 + Math.abs(e.to.x - e.from.x) + Math.abs(e.to.y - e.from.y) : 0;
  } },
  shadow: { ms: 0, worth: ({ s, held, lit }) => {
    // Only the lantern shines, so that there is one shadow and it is plain whose.
    if (s.floor.boss || !s.player.shutterOpen || s.floor.index > 3 || s.floor.lights.length || s.floor.braziers.some((b) => b.lit && near(b, s.player) < 7)) return 0;
    // Whoever would be lit if the stone in front were not there is saved, or freed, by its shadow.
    return s.enemies.filter((e) => !lit(s, e) && held.some((h) => near(h, e) <= 2 && near(h, s.player) <= 3 && lit({ ...s, enemies: s.enemies.filter((o) => o !== h) }, e))).length * 5 - far(s);
  } },
  keeper: { ms: 0, worth: ({ s, held, free }) => (s.floor.boss && s.floor.index === 8 && free.some((e) => e.windup) && s.enemies.length === 2 ? 12 + held.length * 2 + (s.player.shutterOpen ? 2 : 0) - free.reduce((n, e) => n + (e.windup?.tiles.length ?? 0), 0) : 0) },
};
const near = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
/** Pictures live from what is close. */
const far = (s) => s.enemies.reduce((n, e) => n + near(e, s.player), 0) / s.enemies.length / 3;
const lit = (s, e) => computeLight(s).lit[e.y * s.floor.width + e.x];

/** The best turns for each idea, one for each floor of each run. */
const found = Object.fromEntries(Object.keys(IDEAS).map((name) => [name, new Map()]));
let won = null;
for (let i = 0; i < RUNS || (!won && i < 3 * RUNS); i++) {
  const seed = `press${i}`;
  const acts = [];
  const log = playRun('lookahead', 'hooded', seed, 0, { depth: 4, width: 7 }, (s, a) => {
    acts.push(a);
    if (s.phase !== 'play') return;
    const states = creatureStates(s);
    const now = { s, events: step(s, a).events, lit, held: s.enemies.filter((e) => states[e.id].stone), free: s.enemies.filter((e) => !states[e.id].held) };
    for (const [name, { worth }] of Object.entries(IDEAS)) {
      const score = worth(now);
      const key = `${seed}/${s.floor.name}`;
      if (score > (found[name].get(key)?.score ?? 0)) found[name].set(key, { score, seed, acts, at: acts.length - 1, floor: s.floor.name });
    }
  });
  if (log.won) won ??= { seed, acts };
}
const best = {};
// The rarest idea chooses first, and no two pictures show the same room.
for (const [name, all] of Object.entries(found).sort((a, b) => a[1].size - b[1].size)) {
  const taken = new Set(Object.values(best).map((b) => b.floor));
  best[name] = [...all.values()].filter((b) => !taken.has(b.floor)).sort((a, b) => b.score - a.score)[0];
  if (!best[name]) throw new Error(`the bot never came to show: ${name}`);
}
if (!won) throw new Error('the bot never won');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const { url, close } = await serve();
const browser = await launch();
const jpeg = (run, name) => run.shot(join(out, `${name}.jpg`), { type: 'jpeg', quality: 66 });
try {
  const lab = await browser.newPage();
  await lab.goto(`${url}render-lab.html?page=none`);
  await lab.waitForFunction('window.labReady');
  for (const px of [16, 32, 48, 64, 128, 256, 512]) {
    const data = await lab.evaluate((s) => window.icon(s, false), px);
    writeFileSync(join(out, `icon-${px}.png`), Buffer.from(data.split(',')[1], 'base64'));
  }
  await lab.close();

  const settings = { hints: false };
  const title = await replay(browser, url, { view: VIEW, settings });
  await title.wait(8500);
  await jpeg(title, 'title');
  await title.close();
  for (const [i, [name, { ms }]] of Object.entries(IDEAS).entries()) {
    const { seed, acts, at, floor } = best[name];
    console.log(`${name}: ${seed}, turn ${at}, ${floor}`);
    const run = await replay(browser, url, { seed, acts: acts.slice(0, at), view: VIEW, settings });
    await run.settle();
    await run.wait(9000);
    if (ms) { await run.press(acts[at]); await run.wait(ms); }
    await jpeg(run, `${i + 1}-${name}`);
    await run.close();
  }
  if (process.argv[3]) {
    // The same turn as the first picture, seen through a narrow touch viewport.
    const { seed, acts, at } = best['stone-and-flesh'];
    const portrait = await replay(browser, url, {
      seed, acts: acts.slice(0, at), view: { width: 390, height: 844 }, settings, scale: 1.5, touch: true,
    });
    await portrait.settle();
    await portrait.wait(9000);
    await portrait.shot(resolve(process.argv[3]), { type: 'jpeg', quality: 84 });
    await portrait.close();
  }
  const end = await replay(browser, url, { seed: won.seed, acts: won.acts, view: VIEW, settings });
  await end.until("window.__vesper.screen === 'summary' && window.__vesper.ready");
  // The story and the picture. What was counted and won on the way is for whoever played.
  await end.page.addStyleTag({ content: '.summary .sheet-body > :not(.ending) { display: none !important; }' });
  await end.wait(9000);
  await jpeg(end, '5-ending');
  await end.close();
} finally {
  await browser.close();
  await close();
}
const size = readdirSync(out).reduce((n, f) => n + statSync(join(out, f)).size, 0);
console.log(`${out}: ${(size / 1000).toFixed(0)} KB`);
if (size > LIMIT) throw new Error('too large for a page');
