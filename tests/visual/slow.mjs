/**
 * What a slow processor makes of real play: milliseconds from a press until its first picture is made, and for a picture after that.
 *   node tests/visual/slow.mjs <file with the acts of a run> <seed> [slowdown ...]
 * There is no graphics card here to be measured, so nothing is drawn: this is the work of the processor alone, layout of the page included.
 * Every turn is played several times and its best time counts, as whatever else this machine does can only add to it.
 */
import { readFileSync } from 'node:fs';
import { newRun, step } from '../../src/core/index.ts';
import { launch, serve } from './browser.mjs';
import { replay } from './real.mjs';

const [file, seed, ...rates] = process.argv.slice(2);
const acts = JSON.parse(readFileSync(file, 'utf8'));
const FLOORS = [1, 4, 7, 8, 11, 12];
const TURNS = 16;
const REPEATS = 5;

/** Where every floor begins in the run. */
const starts = new Map();
let state = newRun({ seed, lantern: 'hooded' }).state;
acts.forEach((a, i) => {
  if (state.phase === 'play' && !starts.has(state.floor.index)) starts.set(state.floor.index, i);
  state = step(state, a).state;
});

const mid = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
const say = (list) => `${mid(list).toFixed(1)} (most ${Math.max(0, ...list).toFixed(1)})`;
const server = await serve();
const browser = await launch();
for (const rate of rates.length ? rates.map(Number) : [1, 4, 6]) {
  for (const floor of FLOORS) {
    const from = starts.get(floor);
    if (from === undefined) continue;
    const best = [];
    for (let n = 0; n < REPEATS; n++) {
      const game = await replay(browser, server.url, { seed, acts: acts.slice(0, from), view: { width: 1366, height: 768 }, settings: { hints: false }, timed: true });
      const { page } = game;
      await game.settle();
      await game.wait(4000);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      for (const [i, a] of acts.slice(from, from + TURNS).entries()) {
        if (await page.evaluate(() => window.__vesper.state?.phase !== 'play')) break;
        const deed = await page.evaluate((x) => {
          const t = window.__now();
          window.__vesper.dispatch(x);
          void document.body.offsetWidth;
          window.__frames.length = 0;
          return window.__now() - t;
        }, a);
        await page.clock.runFor(17);
        const [first = 0] = await page.evaluate(() => window.__frames.splice(0));
        await page.clock.runFor(400);
        const then = mid(await page.evaluate(() => window.__frames.splice(0)));
        const b = best[i] ??= { deed: Infinity, first: Infinity, then: Infinity };
        Object.assign(b, { deed: Math.min(b.deed, deed), first: Math.min(b.first, first), then: Math.min(b.then, then) });
      }
      await game.close();
    }
    console.log(`${rate}x floor ${floor}: press to answer ${say(best.map((b) => b.deed + b.first))}, of it the deed ${say(best.map((b) => b.deed))}; a picture after that ${say(best.map((b) => b.then))} ms`);
  }
}
await browser.close();
await server.close();
