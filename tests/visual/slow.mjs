/**
 * What a slow processor makes of real play: milliseconds of work from a press to the first picture that answers it, and for every picture after that.
 *   node tests/visual/slow.mjs <file with the acts of a run> <seed> [slowdown ...]
 * Nothing is drawn, as there is no graphics card here to be measured: this is the work of the processor alone.
 */
import { readFileSync } from 'node:fs';
import { newRun, step } from '../../src/core/index.ts';
import { launch, serve } from './browser.mjs';
import { replay } from './real.mjs';

const [file, seed, ...rates] = process.argv.slice(2);
const acts = JSON.parse(readFileSync(file, 'utf8'));
const FLOORS = [1, 4, 7, 8, 11, 12];
/** What the page itself does. The rest of a task belongs to the clock of the test. */
const COUNTED = new Set(['ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration']);
/** Turns that are timed on every floor. */
const TURNS = 24;

/** Where every floor begins in the run, and which of its turns are timed. */
const starts = new Map();
let state = newRun({ seed, lantern: 'hooded' }).state;
acts.forEach((a, i) => {
  const r = step(state, a);
  if (state.phase === 'play' && !starts.has(state.floor.index)) starts.set(state.floor.index, i);
  state = r.state;
});

const mid = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
const most = (list) => Math.max(0, ...list);
const server = await serve();
const browser = await launch();
for (const rate of rates.length ? rates.map(Number) : [1, 4, 6]) {
  for (const floor of FLOORS) {
    const from = starts.get(floor);
    if (from === undefined) continue;
    const context = await replay(browser, server.url, { seed, acts: acts.slice(0, from), view: { width: 1366, height: 768 }, settings: { hints: false } });
    const { page } = context;
    await context.settle();
    await context.wait(4000);
    const cdp = await page.context().newCDPSession(page);
    // Time the page's own thread was at work, so that other programs on this machine do not count.
    await cdp.send('Performance.setTimeDomain', { timeDomain: 'threadTicks' });
    await cdp.send('Performance.enable');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    const spent = async () => (await cdp.send('Performance.getMetrics')).metrics.reduce((sum, m) => sum + (COUNTED.has(m.name) ? m.value * 1000 : 0), 0);
    const work = async (fn) => { const t = await spent(); await fn(); return await spent() - t; };
    const idle = mid(await Promise.all([await work(() => page.evaluate(() => 0)), await work(() => page.evaluate(() => 0)), await work(() => page.evaluate(() => 0))]));
    const deed = [];
    const first = [];
    const later = [];
    for (const a of acts.slice(from, from + TURNS)) {
      if (await page.evaluate(() => window.__vesper.state?.phase !== 'play')) break;
      deed.push(Math.max(0, await work(() => page.evaluate((x) => { window.__vesper.dispatch(x); }, a)) - idle));
      first.push(Math.max(0, await work(() => page.clock.runFor(17)) - idle));
      later.push(Math.max(0, await work(() => page.clock.runFor(400)) - idle) / 24);
    }
    const say = (list) => `${mid(list).toFixed(1)} (most ${most(list).toFixed(1)})`;
    console.log(`${rate}x floor ${floor}: press to answer ${say(deed.map((d, i) => d + first[i]))}, of it the deed ${say(deed)}; a picture after that ${say(later)} ms`);
    await context.close();
  }
}
await browser.close();
await server.close();
