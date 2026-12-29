/** Real play for pictures: runs of a bot, replayed in the game itself on a clock of our own. */
import { step } from '../../src/core/index.ts';

const KEYS = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
const keyOf = (a) => (a.type === 'move' ? KEYS[a.dir] : a.type === 'face' ? `Shift+${KEYS[a.dir]}` : a.type === 'shutter' ? 'f' : a.type === 'wait' ? 'Space' : null);

/** The shortest way to an event, walking, turning the lantern off and on, and waiting. Null when there is none within `limit` turns. */
export function wayTo(state, wanted, limit = 16) {
  const acts = [0, 1, 2, 3].flatMap((dir) => [{ type: 'move', dir }, { type: 'face', dir }]).concat({ type: 'shutter' }, { type: 'wait' });
  const seen = new Set();
  let edge = [{ s: state, way: [] }];
  for (let n = 0; n < limit; n++) {
    const next = [];
    for (const { s, way } of edge) for (const a of acts) {
      const r = step(s, a);
      if (!r.ok) continue;
      if (r.events.some(wanted)) return [...way, a];
      const { player: p, floor: f, enemies } = r.state;
      const key = `${p.x},${p.y},${p.dir},${p.shutterOpen},${f.marks.length},${f.braziers.map((b) => b.lit)},${enemies.map((e) => [e.x, e.y, e.hp])}`;
      if (r.state.phase !== 'play' || seen.has(key)) continue;
      seen.add(key);
      next.push({ s: r.state, way: [...way, a] });
    }
    edge = next;
  }
  return null;
}

/** Opens the game and plays `acts` from the start of the run with this seed. `timed`: the page keeps the true clock in `__now`, and in `__frames` how long each picture took. */
export async function replay(browser, url, { seed, acts, view, scale = 1, touch = false, settings = {}, timed = false }) {
  const context = await browser.newContext({ viewport: view, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
  // The bot plays with everything unlocked, and so must the player.
  await context.addInitScript((own) => {
    localStorage['vesperstone.profile'] = JSON.stringify({ version: 2, tutorialAsked: true, feats: ['pair', 'untouched'], totals: { runs: 1, deepest: 12, pitKills: 8 }, settings: { quality: 'high', motion: 'full', ...own } });
  }, settings);
  // Drawn without a graphics card, a picture takes half a second. Only those that are looked at are drawn.
  await context.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype;
    for (const name of ['drawArrays', 'drawArraysInstanced', 'clear']) {
      const real = gl[name];
      gl[name] = function (...a) { if (window.__show || (name === 'clear' && this.getParameter(this.FRAMEBUFFER_BINDING))) real.apply(this, a); };
    }
  });
  // A paused page can run through the replay before the driver has finished linking.
  // Drain each submitted batch for stills, leaving timed measurements asynchronous.
  if (!timed) await context.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype, flush = gl.flush;
    gl.flush = function () {
      flush.call(this);
      this.readPixels(0, 0, 1, 1, this.RGBA, this.UNSIGNED_BYTE, new Uint8Array(4));
    };
  });
  // The true clock, kept from before ours takes its place.
  if (timed) await context.addInitScript(() => { window.__now = performance.now.bind(performance); window.__frames = []; });
  const page = await context.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.clock.install({ time: Date.now() });
  if (timed) await page.addInitScript(() => {
    const real = window.requestAnimationFrame;
    window.requestAnimationFrame = (fn) => real.call(window, (at) => { const t = window.__now(); fn(at); void document.body.offsetWidth; window.__frames.push(window.__now() - t); });
  });
  await page.goto(url);
  const until = async (what) => {
    for (let i = 0; i < 400; i++) { if (await page.evaluate(what)) return; await page.clock.runFor(50); }
    throw new Error(`never: ${what}`);
  };
  const button = (name) => page.locator('.layers > :last-child').getByRole('button', { name }).first();
  const settle = async () => { await until('window.__vesper.settled && window.__vesper.ready'); };
  const run = {
    page, until, button, settle,
    wait: (ms) => page.clock.runFor(ms),
    /** Turns nobody looks at. */
    async skip(list) {
      const refused = await page.evaluate((all) => all.findIndex((a) => !window.__vesper.dispatch(a)), list);
      if (refused >= 0) throw new Error(`the game refused move ${refused} of the bot`);
      await page.clock.runFor(100);
    },
    /** One turn, by its key where it has one. The clock does not move. */
    async press(a) { if (keyOf(a)) await page.keyboard.press(keyOf(a)); else await page.evaluate((x) => window.__vesper.dispatch(x), a); },
    async shot(path, more = {}, duration = 70) {
      await page.evaluate(() => { window.__show = true; });
      // Twice, as some browsers show a picture only when the next one comes.
      await page.clock.runFor(duration);
      const shot = await page.screenshot({ path, timeout: 90_000, ...more });
      await page.evaluate(() => { window.__show = false; });
      return shot;
    },
    /** Every picture of the next `ms`, one for each frame of 60 a second. */
    async film(ms, more = {}) {
      await page.evaluate(() => { window.__show = true; });
      const shots = [];
      for (let t = 0; t < ms; t += 1000 / 60) { await page.clock.runFor(Math.round(t + 1000 / 60) - Math.round(t)); shots.push(await page.screenshot({ timeout: 90_000, ...more })); }
      await page.evaluate(() => { window.__show = false; });
      return shots;
    },
    close: () => context.close(),
  };
  await until("window.__vesper?.screen === 'title' && window.__vesper.ready");
  // From here on time stands still unless it is told to go on, however long a photograph takes.
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
  if (seed === undefined) return run;
  await button(/^Descend/).click();
  await until("window.__vesper.screen === 'lantern'");
  await page.fill('#seed', seed);
  await button('Descend').click();
  await until("window.__vesper.screen === 'play'");
  await run.skip(acts);
  return run;
}
