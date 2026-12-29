/**
 * End to end: build, serve, and play the real page in Chromium with real keys, clicks, touches and a gamepad.
 * The simulation is imported here as well, so every input is checked against the exact state it must lead to:
 * an input that is lost, doubled or misread fails at once. Waits are on conditions, never on time.
 *   node tests/e2e/run.mjs [pattern]        everything whose name matches, shared out over the processor cores
 *     --jobs 1                              one after the other, in this process
 *     --shard 2/4                           one share of the tests, for running shares on separate machines
 *     --smoke                               the short selection for continuous integration
 *     --browser firefox                     or webkit, or chromium (the default). The others run what does not need Chromium's
 *                                           own tools: npx playwright-core install --with-deps firefox
 *   DETAIL=high photographs the screens at full detail (slow in software).
 *   The browser: CHROME_PATH if set, else Playwright's own Chromium, else the Chrome that is installed on the machine.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { inflateRawSync } from 'node:zlib';
import { build, createServer as createDevServer } from 'vite';
import { filesOf, onePage, zip } from '../../scripts/release.mjs';
import { playRun } from '../../tools/bots.ts';
import { explore } from '../../tools/solve.ts';
import { FLOOR_RULES, legalActions, MEND_HEARTS, newStation, previewAction, RELICS, STATIONS, step, threatenedTiles, toolTargets, TUTORIAL } from '../../src/core/index.ts';

const require = createRequire(import.meta.url);
/** `playwright` or `playwright-core`, from the project or installed globally. */
const load = () => {
  const global = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
  for (const at of ['playwright', 'playwright-core', join(global, 'playwright'), join(global, 'playwright-core')]) {
    try { return require(at); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
  }
  throw new Error('End-to-end tests need the npm package playwright-core (or playwright).');
};
const LAUNCH = {
  chromium: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  // Without a graphics card Firefox refuses WebGL unless it is told that software will do.
  // Without a display Firefox has no GL at all, so CI starts it on a virtual one: HEADED=1 xvfb-run -a npm run e2e.
  // A window that another one covers gets no animation frames at all, so shares that run side by side each start a display of their own.
  firefox: { headless: !process.env.HEADED, firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false } },
  webkit: {},
};
async function launch() {
  const type = load()[engine];
  const options = LAUNCH[engine];
  const have = existsSync(type.executablePath());
  let started;
  if (engine !== 'chromium') {
    if (!have) throw new Error(`${engine} is not installed. Get it with: npx playwright-core install --with-deps ${engine}`);
    started = await type.launch(options);
  } else if (process.env.CHROME_PATH) started = await type.launch({ ...options, executablePath: process.env.CHROME_PATH });
  else started = await type.launch(have ? options : { ...options, channel: 'chrome' });
  const page = await started.newPage();
  const gl = await page.evaluate(() => {
    const c = document.createElement('canvas').getContext('webgl2');
    return c && String(c.getParameter(c.getExtension('WEBGL_debug_renderer_info') ? 0x9246 : c.RENDERER));
  });
  await page.close();
  if (!gl) {
    const version = started.version();
    await started.close();
    throw new Error(`${engine} ${version} offers no WebGL2 on this machine, so the game cannot start in it. Nothing was tested.`);
  }
  if (!process.env.E2E_SITE || shard?.[0] === 1) console.log(`${engine} ${started.version()}, drawing with ${gl}`);
  return started;
}
const root = resolve(import.meta.dirname, '../..');
const shots = join(root, 'artifacts');
/** Its own copy of the build, so that other work in the folder cannot change it mid-run. */
const dist = process.env.E2E_SITE ?? join(shots, `site-${process.pid}`);
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
const flag = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const shard = option('--shard')?.split('/').map(Number) ?? null;
const jobs = Number(option('--jobs') ?? Math.min(4, availableParallelism()));
const smoke = flag('--smoke');
const engine = option('--browser') ?? 'chromium';
if (!(engine in LAUNCH)) { console.log(`--browser wants one of ${Object.keys(LAUNCH).join(', ')}`); process.exit(1); }
const filter = args[0] ?? '';

const assert = (ok, message) => { if (!ok) throw new Error(message); };
const equal = (a, b, message) => { if (!isDeepStrictEqual(a, b)) throw new Error(`${message}\n  got      ${JSON.stringify(a)?.slice(0, 1500)}\n  expected ${JSON.stringify(b)?.slice(0, 600)}`); };

// ------------------------------------------------------------------ server

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
let rewrite = (_path, body) => body;
let alias = (path) => path;
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  const file = join(dist, path.endsWith('/') ? `${path}index.html` : alias(path));
  try {
    const body = rewrite(path, readFileSync(file));
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
  } catch { res.writeHead(404).end(); }
});

// ------------------------------------------------------------------ a page under test

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640, touch: true },
  { name: '844x390', width: 844, height: 390, touch: true },
  { name: '1366x768', width: 1366, height: 768, touch: false },
  { name: '2560x1440', width: 2560, height: 1440, touch: false },
  // The commonest phone.
  { name: '390x844', width: 390, height: 844, touch: true },
];
let browser;
let url;

/**
 * Lets one whole frame reach the driver, and none after it: it stays on the page, and the photograph does not wait for
 * the next ones. A still scene is drawn only now and then, so this waits for a frame that was drawn, not for a frame.
 * WebKit always shows the frame before the last one, for as long as no other is drawn, so there it takes two.
 */
const drawOnce = (page) => page.evaluate(async (frames) => {
  const start = performance.now();
  window.__draw = true;
  for (let i = 0; i < frames; i++) {
    window.__drawn = false;
    while (!window.__drawn) {
      // A page that gets no frames at all must not wait for one either.
      await Promise.race([new Promise((r) => requestAnimationFrame(r)), new Promise((r) => setTimeout(r, 250))]);
      if (performance.now() - start > 10_000) { window.__draw = false; throw new Error('no picture was drawn in 10 s'); }
    }
  }
  window.__draw = false;
}, engine === 'webkit' ? 2 : 1);

/** What every page of a context gets before its own scripts run. */
async function prepare(context, options) {
  // Drawing in software is slow, so tests about rules run with little detail. Screens are photographed in full.
  // Computing pixels without a graphics card takes nearly all of the time, and most steps are not about the picture:
  // the game runs in full, but its draw calls only reach the driver while a picture is taken, or when a test asks for it.
  if (!options.drawn) await context.addInitScript(() => {
    window.__draw = false;
    const gl = WebGL2RenderingContext.prototype;
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'clear']) {
      const real = gl[name];
      // New texture memory is cleared through a framebuffer, once. Without that the browser has to do it, and says so.
      const always = name === 'clear' ? (c) => c.getParameter(c.FRAMEBUFFER_BINDING) : () => false;
      gl[name] = function (...a) { if (window.__draw || always(this)) { window.__drawn ||= window.__draw && name !== 'clear'; real.apply(this, a); } };
    }
  });
  if (options.init) await context.addInitScript(options.init);
  // Whoever has never played (`fresh`) is offered the lessons and has no lantern to choose. Everyone else has been down once.
  await context.addInitScript(({ fresh, detail }) => {
    try {
      const profile = JSON.parse(localStorage['vesperstone.profile'] ?? '{"version":2}');
      if (!fresh && !profile.totals) Object.assign(profile, { tutorialAsked: true, totals: { runs: 1 } });
      if (!detail) profile.settings ??= { quality: 'low', motion: 'reduced' };
      localStorage['vesperstone.profile'] = JSON.stringify(profile);
    } catch { /* storage is blocked or damaged on purpose */ }
  }, { fresh: !!options.fresh, detail: !!options.detail });
}

async function visit(view, options = {}) {
  const context = options.context ?? await browser.newContext({
    viewport: { width: view.width, height: view.height }, deviceScaleFactor: view.dpr ?? 1, hasTouch: view.touch, ...(engine === 'firefox' ? {} : { isMobile: view.touch }), reducedMotion: options.reducedMotion ?? 'no-preference', permissions: options.permissions ?? [],
  });
  const problems = [];
  if (!options.context) await prepare(context, options);
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  page.on('pageerror', (e) => problems.push(`page error: ${e.stack}`));
  page.on('console', (m) => {
    if (/GL Driver Message.*ReadPixels/.test(m.text())) return; // the headless compositor copying the canvas, not the game
    if (/WebGL: CONTEXT_LOST_WEBGL: loseContext/.test(m.text())) return; // a test took the picture away
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`console ${m.type()}: ${m.text()}`);
  });
  page.on('request', (r) => { if (!r.url().startsWith(url) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) problems.push(`outside request: ${r.url()}`); });
  const t = {
    page, view, context,
    state: () => page.evaluate(() => window.__vesper.state),
    screen: () => page.evaluate(() => window.__vesper.screen),
    settled: () => page.waitForFunction(() => window.__vesper?.settled),
    on: (name) => page.waitForFunction((n) => window.__vesper?.screen === n && window.__vesper.settled, name),
    press: (key) => page.keyboard.press(key),
    async click(name) {
      // Playwright does not know about inert, so look only at what is on top.
      const layer = (await page.evaluate(() => window.__vesper.screen === 'play')) ? '.hud' : '.layers > :last-child';
      const el = page.locator(layer).getByRole('button', { name }).first();
      if (view.touch) await el.tap(); else await el.click();
    },
    async point(v) {
      const p = await page.evaluate((q) => window.__vesper.tile(q.x, q.y), v);
      // Browser input rounds to whole pixels. A projected tile's corner can round into its neighbour.
      return { x: p.x + p.size / 2, y: p.y + p.size / 2, size: p.size };
    },
    /** `behind`: only what lies above the scene has changed, so the picture of it that was drawn last still stands. */
    async shot(name, behind = false) {
      await page.waitForFunction(() => window.__vesper.ready);
      if (!options.drawn && !behind) await drawOnce(page);
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => !(a.effect?.target?.closest?.('.banner'))).map((a) => a.finished.catch(() => 0))));
      await page.screenshot({ path: join(shots, `${view.name}-${name}.png`) });
      await t.fits(name);
    },
    /** Nothing scrolls the page, nothing is cut off, and everything meant for a finger is big enough for one. */
    async fits(name) {
      const bad = await page.evaluate((touch) => {
        const out = [];
        const d = document.documentElement;
        if (d.scrollWidth > innerWidth || d.scrollHeight > innerHeight) out.push(`page is ${d.scrollWidth}x${d.scrollHeight}`);
        const visible = (e) => e.offsetParent !== null && !e.closest('[inert]') && getComputedStyle(e).visibility !== 'hidden';
        for (const e of document.querySelectorAll('.btn, .act, .offer-card, .lantern, .station, .keycap, .place, .vitals, .tutor, .card, .tip, .banner, .forecast, .sheet-body, .panel, .boss')) {
          if (!visible(e)) continue;
          if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.className} is cut off sideways: "${e.textContent.slice(0, 40)}"`);
          if (!e.matches('.sheet-body, .panel') && e.scrollHeight > e.clientHeight + 1) out.push(`${e.className} is cut off below: "${e.textContent.slice(0, 60)}"`);
        }
        const box = (e) => e.getBoundingClientRect();
        for (const e of document.querySelectorAll('.rail > *, .pad, .card, .tip')) {
          if (!visible(e) || e.matches('.log') || !box(e).width) continue;
          const r = box(e);
          if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`${e.className} is off the page`);
        }
        const pad = document.querySelector('.pad');
        if (pad && visible(pad)) {
          for (const e of document.querySelectorAll('.tutor, .rail.left .relics, .vitals, .boss')) {
            if (!visible(e) || !e.childElementCount) continue;
            const a = box(e), b = box(pad);
            if (a.bottom > b.top + 1 && a.top < b.bottom && a.right > b.left && a.left < b.right) out.push(`${e.className} is under the direction pad`);
          }
        }
        if (touch) for (const e of document.querySelectorAll('button, input')) {
          if (!visible(e) || e.matches('.relic, .omen')) continue;
          const r = box(e);
          if (r.width && (r.width < 43.5 || r.height < 43.5)) out.push(`${e.className || e.id} "${e.textContent}" is ${r.width.toFixed()}x${r.height.toFixed()}`);
        }
        return out;
      }, view.touch);
      equal(bad, [], `${view.name} ${name}`);
    },
    /**
     * Contrast of every text (4.5, or 3 when large) and icon (3) against the pixels that are really behind it: the page
     * is photographed with its letters and icons gone, and the worst tenth of the ground under each one must still do.
     */
    async readable(name, behind = false) {
      await page.waitForFunction(() => window.__vesper.ready);
      await page.evaluate(() => Promise.all(document.getAnimations().filter((x) => !x.effect?.target?.closest?.('.banner')).map((x) => x.finished.catch(() => 0))));
      const items = await page.evaluate(() => {
        const out = [];
        const rgb = (c) => c.match(/[\d.]+/g).map(Number);
        const add = (el, rects, need, what) => {
          if (el.closest('[inert], :disabled, [hidden], .sr, .banner, .step[aria-disabled]') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
          let alpha = 1;
          let clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
          for (let e = el; e; e = e.parentElement) {
            const s = getComputedStyle(e);
            alpha *= Number(s.opacity);
            if (s.overflowY !== 'visible' || s.overflowX !== 'visible') { const b = e.getBoundingClientRect(); clip = { left: Math.max(clip.left, b.left), top: Math.max(clip.top, b.top), right: Math.min(clip.right, b.right), bottom: Math.min(clip.bottom, b.bottom) }; }
          }
          const [r, g, b, a = 1] = rgb(getComputedStyle(el).color);
          for (const q of rects) {
            const box = [Math.max(q.left, clip.left), Math.max(q.top, clip.top), Math.min(q.right, clip.right), Math.min(q.bottom, clip.bottom)].map(Math.round);
            // Under the row of buttons that stays in sight, scrolled text is covered and not read.
            const over = document.elementFromPoint((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)?.closest('.sheet-body > .row');
            if (over && !over.contains(el)) continue;
            if (box[2] - box[0] > 2 && box[3] - box[1] > 2) out.push({ what, box, ink: [r, g, b], alpha: alpha * a, need });
          }
        };
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          const el = n.parentElement;
          if (!n.data.trim() || el.closest('script, style, noscript')) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          const size = parseFloat(getComputedStyle(el).fontSize);
          add(el, range.getClientRects(), size >= 24 ? 3 : 4.5, `${el.className || el.tagName} in ${el.closest('[class]')?.parentElement?.className ?? ''}: "${n.data.trim().slice(0, 30)}"`);
        }
        for (const svg of document.querySelectorAll('svg.icon')) add(svg, [svg.getBoundingClientRect()], 3, `icon in ${svg.parentElement.className || svg.parentElement.tagName}`);
        return out;
      });
      const style = await page.addStyleTag({ content: '*, *::placeholder { color: transparent !important; transition: none !important; animation: none !important; } svg.icon, .banner { visibility: hidden !important; }' });
      if (!options.drawn && !behind) await drawOnce(page);
      const picture = (await page.screenshot({ scale: 'css' })).toString('base64');
      await style.evaluate((e) => e.remove());
      const bad = await page.evaluate(async ([b64, list]) => {
        const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d', { willReadFrequently: true });
        c.drawImage(img, 0, 0);
        const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
        return list.flatMap(({ what, box: [x0, y0, x1, y1], ink, alpha, need }) => {
          const { data } = c.getImageData(x0, y0, x1 - x0, y1 - y0);
          const all = [];
          for (let i = 0; i < data.length; i += 4) {
            const [r, g, b] = [0, 1, 2].map((k) => ink[k] * alpha + data[i + k] * (1 - alpha));
            const [p, q] = [lum(r, g, b), lum(data[i], data[i + 1], data[i + 2])];
            all.push((Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05));
          }
          const worst = all.sort((a, b) => a - b)[Math.floor(all.length / 10)];
          return worst < need ? [`${worst.toFixed(2)} < ${need}: ${what}`] : [];
        });
      }, [picture, items]);
      assert(items.length > 3, `${name}: something was measured`);
      equal([...new Set(bad)], [], `${view.name} ${name}: contrast`);
    },
    /** What assistive technology is told, from the browser's own accessibility tree. */
    async spoken(name) {
      const cdp = await context.newCDPSession(page);
      const { nodes } = await cdp.send('Accessibility.getFullAXTree');
      await cdp.detach();
      const seen = nodes.filter((n) => !n.ignored).map((n) => ({ role: n.role?.value, name: n.name?.value?.trim() ?? '', props: Object.fromEntries((n.properties ?? []).map((p) => [p.name, p.value.value])) }));
      const of = (...roles) => seen.filter((n) => roles.includes(n.role));
      const bad = [];
      for (const n of of('button', 'radio', 'switch', 'slider', 'textbox', 'tab', 'tabpanel', 'radiogroup', 'group', 'image', 'application', 'dialog', 'region', 'log')) if (!n.name && n.role !== 'log') bad.push(`${n.role} without a name`);
      for (const n of of('radio', 'switch')) if (n.props.checked === undefined) bad.push(`${n.role} "${n.name}" does not say whether it is on`);
      const screen = await page.evaluate(() => window.__vesper.screen);
      if (screen === 'play') {
        if (of('application').length !== 1) bad.push('the board is not one thing');
        if (of('log').length !== 1) bad.push('there is not one log');
      } else if (of('dialog').length + of('main').length !== 1) bad.push(`${of('dialog').length} dialogs, ${of('main').length} main regions`);
      if (!of('heading').length) bad.push('no heading');
      const names = of('button').map((n) => n.name);
      const twice = names.filter((n, i) => names.indexOf(n) !== i);
      if (twice.length) bad.push(`two buttons are called "${twice[0]}"`);
      equal(bad, [], `${view.name} ${name}: accessibility tree`);
    },
    /** Do something and insist on the exact state that the action must produce. */
    async expectAction(action, how) {
      const want = step(await t.state(), action).state;
      await page.evaluate(() => { window.__before = window.__vesper.state; });
      await how();
      const got = await page.waitForFunction(() => window.__vesper.settled && window.__vesper.state !== window.__before && { state: window.__vesper.state }).catch((e) => { throw new Error(`nothing came of ${JSON.stringify(action)}: ${e.message}`); });
      equal((await got.jsonValue()).state, want, `after ${JSON.stringify(action)}`);
      return want;
    },
    async done() {
      equal(problems, [], 'the browser console must stay clean');
      await (options.context ? page : context).close();
    },
    /** The same game in another tab of the same browser. */
    also: () => visit(view, { ...options, context }),
  };
  await page.goto(url);
  await t.on('title');
  return t;
}

const DIR_KEYS = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
const WASD = ['w', 'd', 's', 'a'];

/** Skip the lessons and stand on floor 1. */
async function descend(t, seed) {
  await t.click(/^Descend/);
  if ((await t.screen()) === 'offer') await t.click('Skip them');
  if ((await t.screen()) === 'lantern') {
    if (seed) await t.page.fill('#seed', seed);
    await t.click('Descend');
  } else assert(!seed, 'the very first descent begins at once, and has no seed to choose');
  await t.on('play');
}

/** A careful, dull player: never takes damage when it can avoid it, prefers progress. Deterministic. */
function sensible(state, turn) {
  let best = null;
  let bestScore = -Infinity;
  for (const a of legalActions(state)) {
    if (a.type === 'tool') continue;
    const { state: s, events } = step(state, a);
    let v = ((turn * 31 + JSON.stringify(a).length * 17 + (a.dir ?? 5) * 7) % 11) / 11;
    for (const e of events) {
      if (e.type === 'playerHurt') v -= 100;
      if (e.type === 'enemyDeath') v += 6;
      if (e.type === 'brazier' && e.lit) v += 9;
      if (e.type === 'phase' && e.phase === 'boon') v += 50;
    }
    const goals = s.floor.stairsOpen ? [s.floor.stairs] : s.floor.braziers.filter((b) => !b.lit);
    if (s.phase === 'play' && goals.length) v -= Math.min(...goals.map((g) => Math.abs(g.x - s.player.x) + Math.abs(g.y - s.player.y))) * 0.8;
    if (threatenedTiles(s).some((q) => q.x === s.player.x && q.y === s.player.y)) v -= 20;
    if (a.type !== 'move') v -= 1.5;
    if (v > bestScore) { bestScore = v; best = a; }
  }
  return best;
}

async function pressAction(t, a, turn) {
  if (a.type === 'move') await t.press(turn % 3 ? DIR_KEYS[a.dir] : WASD[a.dir]);
  else if (a.type === 'face') await t.press(`Shift+${DIR_KEYS[a.dir]}`);
  else if (a.type === 'shutter') await t.press('f');
  else await t.press('Space');
}

/** Best-first search for the end of a lesson. */
function solve(state) {
  const key = (s) => JSON.stringify([s.player.x, s.player.y, s.player.dir, s.player.hp, s.player.shutterOpen, s.enemies.map((e) => [e.x, e.y, e.hp, e.dir, e.windup, e.data]), s.floor.braziers.map((b) => b.lit)]);
  const cost = (s, turns) => {
    const cold = s.floor.braziers.filter((b) => !b.lit);
    const goals = cold.length ? cold : [s.floor.stairs];
    return turns + cold.length * 12 + 2 * Math.min(...goals.map((g) => Math.abs(g.x - s.player.x) + Math.abs(g.y - s.player.y)));
  };
  const seen = new Set([key(state)]);
  const buckets = [[{ s: state, path: [] }]];
  for (let c = 0; c < buckets.length; c++) {
    for (let node = buckets[c]?.pop(); node; node = buckets[c].pop()) {
      for (const a of legalActions(node.s)) {
        const r = step(node.s, a);
        if (r.events.some((e) => e.type === 'playerHurt')) continue;
        const path = [...node.path, a];
        if (r.state.phase === 'won' || r.state.floor.index > state.floor.index) return path;
        const k = key(r.state);
        if (seen.has(k)) continue;
        seen.add(k);
        (buckets[Math.max(c, cost(r.state, path.length))] ??= []).push({ s: r.state, path });
      }
    }
  }
  throw new Error(`lesson ${state.floor.index} has no solution`);
}

const edit = (t, change) => t.page.evaluate((src) => {
  const run = JSON.parse(localStorage['vesperstone.run']);
  new Function('s', 'run', src)(run.state, run);
  localStorage['vesperstone.run'] = JSON.stringify(run);
}, change);
const reload = async (t) => { await t.page.reload(); await t.on('title'); };
const resume = async (t, screen = 'play') => { await t.click(/^Continue/); await t.on(screen); };

// ------------------------------------------------------------------ tests

const tests = [];
/** `cost` is a rough number of seconds, for sharing the work out evenly. */
const test = (name, cost, run) => tests.push({ name, cost, run });
/** Every way of playing once, saving, and one whole descent: about a minute and a half of work, shared over the cores. */
const SMOKE = /^(keyboard: presses|mouse: a far|touch at 360|gamepad|keys|stations|a fatal.*1366|a whole|keyboard focus|the operating|offline|release)/;
/**
 * What the other engines run: every way of playing, and the layouts at two sizes. Left out: what drives the browser through
 * Chromium's protocol (raw touches, the accessibility tree) or depends on its frame clock and its worker for offline play.
 */
const ELSEWHERE = /^(lessons: offered|lessons at (360|1280)|lessons at 390x844: a newcomer|robust: (two|a disk)|the end at 390|progress is taken|a descent begun|keyboard|mouse|touch|gamepad|stations|keys|a fatal|a keeper|tools|hints at 360|forecast|choices and endings at (360|1366)|menus at (360|1366)|later floors and bosses at (360|1366)|floors with a light of their own at (360|1366)|a whole|settings|damaged|the operating|browser zoom of 200% on a 1366|release)/;
const DESK = VIEWPORTS[2];
/** For rules rather than looks: small, because every pixel is drawn in software here. */
const SMALL = { name: 'small', width: 640, height: 480, touch: false };

test('lessons: offered once, playable to the end with the keyboard', 45, async () => {
  const t = await visit(SMALL, { fresh: true });
  await t.press('Enter');
  await t.on('offer');
  await t.press('Enter');
  await t.on('play');
  for (let floor = 1; floor <= TUTORIAL.length; floor++) {
    const s = await t.state();
    equal(s.floor.index, floor, 'lesson number');
    const plan = solve(s);
    for (const [i, a] of plan.entries()) {
      if (floor === TUTORIAL.length && i === plan.length - 1) await pressAction(t, a, i);
      else await t.expectAction(a, () => pressAction(t, a, i));
    }
  }
  await t.on('title');
  assert(await t.page.getByText('The lessons are done').isVisible(), 'a word on finishing');
  await t.press('Enter');
  await t.on('play');
  equal((await t.state()).floor.index, 1, 'the first descent begins at once');
  await t.press('Escape');
  await t.click('Abandon this descent');
  await t.click('Abandon');
  await t.on('summary');
  await t.click('Title');
  await t.click(/^Descend/);
  await t.on('lantern');
  await t.done();
});

/** The first step of the shortest way to the nearest thing that is still to be done: a cold brazier, then the stair. */
function toward(s) {
  const goals = s.floor.stairsOpen ? [s.floor.stairs] : s.floor.braziers.filter((b) => !b.lit);
  const { width } = s.floor;
  const key = (v) => v.y * width + v.x;
  const seen = new Set([key(s.player)]);
  const queue = [{ x: s.player.x, y: s.player.y, first: null }];
  for (let at = queue.shift(); at; at = queue.shift()) {
    for (const [dir, [dx, dy]] of [[0, -1], [1, 0], [0, 1], [-1, 0]].entries()) {
      const next = { x: at.x + dx, y: at.y + dy, first: at.first ?? dir };
      if (seen.has(key(next))) continue;
      seen.add(key(next));
      if (goals.some((g) => g.x === next.x && g.y === next.y)) return next.first;
      if (s.floor.tiles[key(next)] === 'floor' && !s.enemies.some((e) => e.x === next.x && e.y === next.y)) queue.push(next);
    }
  }
  return null;
}
/** To the brazier and down the stair, in plain sight and with nothing in the way. */
async function walkTo(act, t) {
  const { index } = (await t.state()).floor;
  for (let s = await t.state(); s.floor.index === index; s = await t.state()) await act({ type: 'move', dir: toward(s) });
}

/**
 * Someone who has never played: reads what is on the screen, does what it says and nothing clever. If the words change,
 * so does what this reader does, and if following them is not enough, this fails.
 */
for (const view of [{ name: '1280x720', width: 1280, height: 720, touch: false }, DESK, VIEWPORTS[4]]) {
  test(`lessons at ${view.name}: a newcomer who only follows the words on the screen gets through, unhurt`, 35, async () => {
    const t = await visit(view, { fresh: true });
    const { page } = t;
    if (view === DESK) await t.press('Enter'); else await t.click(/^Descend/);
    await t.on('offer');
    if (view === DESK) await t.press('Enter'); else await t.click('Take the lessons');
    await t.on('play');
    const DIRS = ['north', 'east', 'south', 'west'];
    const read = async () => page.evaluate(() => {
      const text = (q) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility()).map((e) => e.innerText.replace(/\s+/g, ' ')).join(' ');
      return { lesson: text('.place-no'), panel: text('.tutor'), will: text('.fc-list'), tip: text('.fc-hint') };
    });
    const act = async (a) => {
      const before = await t.state();
      const r = step(before, a);
      assert(r.ok, `${JSON.stringify(a)} can be done`);
      assert(!r.events.some((e) => e.type === 'playerHurt'), `lesson ${before.floor.index}: hurt by ${JSON.stringify(a)}, having read ${JSON.stringify(await read())}`);
      const over = r.state.phase === 'won';
      const how = async () => {
        if (!view.touch) await pressAction(t, a, 1);
        else if (a.type === 'move') await page.getByRole('button', { name: `Move ${DIRS[a.dir]}` }).tap();
        else if (a.type === 'face') { await t.click('Turn'); await page.getByRole('button', { name: `Move ${DIRS[a.dir]}` }).tap(); }
        else if (a.type === 'shutter') await page.locator('.verbs').getByText('Shutter').tap();
        else await page.locator('.verbs').getByText('Wait').tap();
      };
      if (over) await how(); else await t.expectAction(a, how);
      return r;
    };
    const go = (dir) => act({ type: 'move', dir });
    /** Do what a tip says: "Not hurt if you strike the husk to the east or turn to face south." */
    const obey = async (tip) => {
      const first = /(?:(?:Not hurt|Clear of the attack) if|cornered unless) you (.*?)( or |\.|, )/.exec(tip)?.[1];
      const dir = DIRS.findIndex((d) => first?.includes(d));
      assert(first, `the tip says what to do: ${tip}`);
      await act(/shutter/.test(first) ? { type: 'shutter' } : /turn to face/.test(first) ? { type: 'face', dir } : { type: 'move', dir });
    };
    const says = async (n, ...words) => {
      const { lesson, panel } = await read();
      assert(lesson.startsWith(`Lesson ${n} `), `this is lesson ${n}: ${lesson}`);
      for (const w of words) assert(panel.includes(w), `lesson ${n} says "${w}": ${panel}`);
    };
    const me = async () => (await t.state()).player;
    const [N, E, S, W] = [0, 1, 2, 3];

    await says(1, 'Walk towards the husk', 'Step up into the alcove', 'walk into the brazier', 'take the stair');
    await t.shot('newcomer-1');
    const fire = (await t.state()).floor.braziers[0];
    while ((await me()).x < fire.x) await go(E);
    await go(N);
    await go(N);
    await says(1, 'The stair is open');
    await go(E);

    await says(2, 'close the shutter', 'when it comes to you in the dark, step into it', 'light the brazier', 'go back to the stair');
    await t.shot('newcomer-2');
    await act({ type: 'shutter' });
    for (let i = 0; i < 12 && !/strike/i.test((await read()).tip); i++) await act({ type: 'wait' });
    await go(E);
    await says(2, 'Now light the brazier');
    while (!(await t.state()).floor.stairsOpen) await go(E);
    await says(2, 'The stair is open');
    while ((await me()).x > (await t.state()).floor.stairs.x) await go(W);
    await go(S);

    await says(3, 'Walk into stone to shove it', 'Shove the husk into the pit');
    await t.shot('newcomer-3');
    while ((await t.state()).enemies.length) await go(E);
    await says(3, 'Now light the brazier');
    await walkTo(act, t);

    await says(4, 'Shove the first husk between the moonlight and the second', 'strike the second in its shadow');
    await t.shot('newcomer-4');
    const [first, second] = (await t.state()).enemies.map((e) => e.id);
    await go(E);
    await go(E);
    assert((await t.state()).enemies.some((e) => e.id === first), 'the first husk was shoved, not lost');
    for (let i = 0; i < 12 && (await t.state()).enemies.some((e) => e.id === second); i++) {
      const s = await t.state();
      const goal = s.enemies.find((e) => e.id === second);
      const { tip } = await read();
      if (/Not hurt if/.test(tip)) await obey(tip);
      else await go(Math.abs(goal.x - s.player.x) > 1 || goal.y === s.player.y ? (goal.x > s.player.x ? E : W) : goal.y > s.player.y ? S : N);
    }
    await says(4, 'Now light the brazier');
    await walkTo(act, t);

    await says(5, 'marks the tiles it will strike one turn before', 'Be elsewhere', 'Light both braziers and take the stair');
    await t.shot('newcomer-5');
    // A small fight, won by the words alone: do what the tip says, strike when it says so, and else go on to the next brazier.
    let over = false;
    for (let i = 0; !over && i < 60; i++) {
      const { tip } = await read();
      if (/((Not hurt|Clear of the attack) if|cornered unless) you/.test(tip)) { await obey(tip); continue; }
      const s = await t.state();
      const strike = /You can strike [^.]* (north|east|south|west)\./.exec(tip)?.[1];
      const dir = strike ? DIRS.indexOf(strike) : /Ahead of you: strike/.test(tip) ? s.player.dir : toward(s);
      if (dir === null || tip.includes('Every way you can go hurts') || (!strike && new RegExp(`(Going|going) [^.]*${DIRS[dir]}`).test(tip))) over = (await act({ type: 'wait' })).state.phase === 'won';
      else over = (await go(dir)).state.phase === 'won';
    }
    assert(over, 'the words lead out of the last lesson');
    await t.on('title');
    assert(await page.getByText('The lessons are done').isVisible(), 'a word on finishing');
    await t.done();
  });
}

test('keyboard: sixty turns match the simulation, then reload and resume exactly', 50, async () => {
  const t = await visit(SMALL);
  await descend(t, 'e2e keys');
  let turns = 0;
  for (; turns < 60 && (await t.screen()) === 'play'; turns++) {
    const s = await t.state();
    const a = sensible(s, turns);
    if (step(s, a).state.phase !== 'play') break;
    await t.expectAction(a, () => pressAction(t, a, turns));
      }
  assert(turns >= 24, `only ${turns} turns were played`);
  const before = await t.state();
  await t.press('Escape');
  await t.click('Save and leave');
  await t.click('Lessons');
  await t.on('play');
  await t.press('Space');
  await t.press('Escape');
  await t.click('End the lessons');
  await t.on('title'); // the lessons do not touch the descent in progress
  await reload(t);
  await t.shot('title-continue');
  await resume(t);
  equal(await t.state(), before, 'a resumed run must be identical');
  await t.done();
});

test('keyboard: presses keep the latest line of a full log in view without measuring the wide panels', 10, async () => {
  const t = await visit(VIEWPORTS[2]);
  await descend(t, 'e2e log');
  await edit(t, `s.enemies = []; run.log = Array.from({ length: 12 }, (_, i) => i + '. The bell wakes whatever stands here. For a turn nothing will hold it. The lantern lights only the tile you face.');`);
  await reload(t);
  await resume(t);
  await t.page.evaluate(() => {
    window.__lastLine = document.querySelector('.log li:last-child');
    window.__measured = [];
    for (const el of document.querySelectorAll('.log, .forecast')) {
      Object.defineProperty(el, 'scrollHeight', { get() {
        window.__measured.push(this.className);
        return Reflect.get(Element.prototype, 'scrollHeight', this);
      } });
    }
    window.__vesper.say({ title: 'Close the shutter', phrases: [] }, null);
  });
  await t.expectAction({ type: 'shutter' }, () => t.press('f'));
  const result = await t.page.evaluate(() => {
    const log = document.querySelector('.log');
    const box = log.getBoundingClientRect();
    const last = log.lastElementChild.getBoundingClientRect();
    return {
      lines: Array.from(log.children, (li) => li.textContent),
      saved: JSON.parse(localStorage['vesperstone.run']).log.slice(-12),
      kept: log.lastElementChild.previousElementSibling === window.__lastLine,
      clipped: log.firstElementChild.getBoundingClientRect().top < box.top,
      visible: last.top >= box.top && Math.abs(last.bottom - box.bottom) < 1,
      reads: window.__measured,
    };
  });
  equal(result.lines, result.saved, 'the last twelve entries stay in order');
  assert(result.clipped, 'the saved lines are long enough to overflow the panel');
  assert(result.visible, 'the newest line sits at the bottom');
  equal(result.reads, [], 'no forced measurements on a wide screen');
  assert(result.kept, 'the previous line stayed in the log');
  await t.done();
});

test('keyboard: presses during animation are neither lost nor doubled', 7, async () => {
  const t = await visit(SMALL);
  await descend(t, 'e2e burst');
  const before = await t.state();
  const plan = [];
  let s = before;
  for (let i = 0; i < 9; i++) {
    const a = i % 3 === 2 ? { type: 'wait' } : { type: 'shutter' };
    s = step(s, a).state;
    plan.push(a);
  }
  for (const [i, a] of plan.entries()) await pressAction(t, a, i); // no waiting in between
  await t.page.waitForFunction((n) => window.__vesper.settled && window.__vesper.state.stats.turns >= n, plan.length);
  equal(await t.state(), s, 'nine quick presses are nine turns');
  await t.done();
});

test('mouse: click to act, right click to turn, click far to walk, hover to read', 15, async () => {
  const t = await visit(SMALL, { drawn: true }); // the one long test with every frame drawn
  await descend(t, 'e2e mouse');
  const { mouse } = t.page;
  const first = await t.state();
  const e = await t.point(first.enemies[0]);
  await mouse.move(e.x, e.y);
  await t.page.locator('.card', { hasText: 'If you wait' }).waitFor({ state: 'attached' });
  const D = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let i = 0; i < 25; i++) {
    const s = await t.state();
    const a = sensible(s, i);
    if (step(s, a).state.phase !== 'play') break;
    if (a.type !== 'move' && a.type !== 'face') { await t.expectAction(a, () => pressAction(t, a, i)); continue; }
    const p = await t.point({ x: s.player.x + D[a.dir][0], y: s.player.y + D[a.dir][1] });
    await t.expectAction(a, () => mouse.click(p.x, p.y, { button: a.type === 'face' ? 'right' : 'left' }));
  }
  await t.done();
});

test('mouse: a far click walks one exact step at a time and stops for danger', 10, async () => {
  const t = await visit(SMALL);
  await descend(t, 'e2e walk');
  await edit(t, 's.enemies = [];');
  await reload(t);
  await resume(t);
  const before = await t.state();
  const { width } = before.floor;
  const free = before.floor.tiles.flatMap((k, i) => (k === 'floor' ? [{ x: i % width, y: Math.floor(i / width) }] : []));
  const far = free.map((v) => ({ v, d: Math.abs(v.x - before.player.x) + Math.abs(v.y - before.player.y) })).filter((o) => o.d >= 4 && o.d <= 6)[0].v;
  const p = await t.point(far);
  await t.page.mouse.click(p.x, p.y);
  await t.page.waitForFunction((v) => window.__vesper.settled && window.__vesper.state.player.x === v.x && window.__vesper.state.player.y === v.y, far);
  const after = await t.state();
  assert(after.stats.turns >= 4 && after.player.hp === before.player.hp, 'walked there a turn at a time');
  await t.done();
});

for (const view of VIEWPORTS.slice(0, 2)) {
  test(`touch at ${view.name}: buttons, taps and swipes match the simulation`, 25, async () => {
    const t = await visit(view);
    await descend(t, 'e2e touch');
    const D = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const names = ['north', 'east', 'south', 'west'];
    const raw = engine === 'chromium'; // only there can a finger be put down, moved and lifted
    const cdp = raw && await t.context.newCDPSession(t.page);
    const touch = async (from, to) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
      if (to) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    let turns = 0;
    for (; turns < 24; turns++) {
      const s = await t.state();
      const a = sensible(s, turns);
      if (step(s, a).state.phase !== 'play') break;
      await t.expectAction(a, async () => {
        if (a.type === 'wait') return t.page.getByRole('button', { name: 'Wait' }).tap();
        if (a.type === 'shutter') return t.page.getByRole('button', { name: /shutter/ }).tap();
        const at = await t.point(s.player);
        const go = await t.point({ x: s.player.x + D[a.dir][0], y: s.player.y + D[a.dir][1] });
        if (a.type === 'face') { await t.page.getByRole('button', { name: 'Turn' }).tap(); return t.page.touchscreen.tap(go.x, go.y); }
        if (turns % 3 === 0) return t.page.getByRole('button', { name: `Move ${names[a.dir]}` }).tap();
        if (turns % 3 === 1 || !raw) return t.page.touchscreen.tap(go.x, go.y);
        return touch({ x: at.x, y: at.y }, { x: at.x + D[a.dir][0] * 60, y: at.y + D[a.dir][1] * 60 });
      });
    }
    assert(turns >= 12, `only ${turns} touch turns were played`);
    await t.shot('touch-play');
    if (!raw) { await t.done(); return; }
    // press and hold reads a tile without taking a turn
    const s = await t.state();
    const p = await t.point(s.enemies[0] ?? s.player);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    await t.page.locator('.card.floating').waitFor();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await t.shot('touch-inspect');
    assert(await t.page.locator('.card.floating').isVisible(), 'the card stays until the next touch');
    equal(await t.state(), s, 'inspecting costs nothing');
    await t.done();
  });
}

test('gamepad: menus and turns', 8, async () => {
  const t = await visit(SMALL, { init: () => {
    const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    window.__pad = pad;
    navigator.getGamepads = () => [pad];
  } });
  const push = async (...buttons) => {
    const set = (on) => t.page.evaluate(([list, v]) => new Promise((done) => {
      for (const b of list) window.__pad.buttons[b].pressed = v;
      requestAnimationFrame(() => requestAnimationFrame(done));
    }), [buttons, on]);
    await set(true);
    await set(false);
  };
  await push(0);
  await t.on('lantern');
  await push(1);
  await t.on('title');
  await descend(t, 'e2e pad');
  await t.expectAction({ type: 'shutter' }, () => push(2));
  await t.expectAction({ type: 'wait' }, () => push(0));
  const s = await t.state();
  const turn = [0, 1, 2, 3].find((d) => d !== s.player.dir);
  await t.expectAction({ type: 'face', dir: turn }, () => push(4, [12, 15, 13, 14][turn]));
  await push(9);
  await t.on('pause');
  await push(1);
  await t.on('play');
  await t.done();
});

/** Take a tool action the way a player does: pick the tool, bring the marker to the target, confirm. */
async function useTool(t, a) {
  await t.press(String(a.slot + 1));
  if (!a.target) return;
  const p = await t.point(a.target);
  await t.page.mouse.move(p.x, p.y);
  await t.page.mouse.click(p.x, p.y);
}

test('stations: solved with known answers, taken back to the exact earlier state, never recorded', 25, async () => {
  const t = await visit(SMALL);
  await descend(t, 'e2e parked');
  await t.expectAction({ type: 'wait' }, () => t.press('Space'));
  const parked = await t.state();
  await t.press('Escape');
  await t.click('Save and leave');
  const ledger = () => t.page.evaluate(() => { const p = JSON.parse(localStorage['vesperstone.profile']); return [p.totals, p.history, p.killsByKind, localStorage['vesperstone.run']]; });
  const before = await ledger();
  await t.click('Stations');
  await t.on('stations');
  await t.page.getByRole('button', { name: /^1\. / }).click();
  await t.on('play');
  for (const index of [0, 1, 9]) {
    if (index === 9) {
      await t.click('All stations');
      await t.on('stations');
      await t.page.getByRole('button', { name: /^10\. / }).click();
      await t.on('play');
    }
    const start = newStation(index).state;
    equal(await t.state(), start, `station ${index + 1} begins as the simulation says`);
    const { solution } = explore(start, undefined, 400_000, true);
    // Wander off first, then take every step back.
    const seen = [start];
    for (let n = 0; n < 3; n++) {
      const now = await t.state();
      const tries = legalActions(now).filter((x) => x.type !== 'tool').map((x) => [x, step(now, x)]);
      const [a, r] = tries.find(([, x]) => x.ok && x.state.phase === 'play' && !seen.some((b) => JSON.stringify(b) === JSON.stringify(x.state))) ?? [];
      if (!r) break;
      await t.expectAction(a, () => pressAction(t, a, 0));
      seen.push(r.state);
    }
    assert(seen.length > 2, 'something was done that can be taken back');
    for (const earlier of seen.slice(0, -1).reverse()) {
      await t.press('z');
      equal(await t.state(), earlier, 'undo gives back the exact earlier state');
    }
    for (const [i, a] of solution.entries()) {
      const take = () => (a.type === 'tool' ? useTool(t, a) : pressAction(t, a, i));
      if (i < solution.length - 1) await t.expectAction(a, take); else await take();
    }
    await t.on('solved');
    assert((await t.page.locator('.solved .lead').innerText()).includes('cannot be done in fewer'), 'par is recognised');
    if (index === 0) await t.press('Enter'); // the next station
    if (index === 0) await t.on('play');
  }
  await t.click('Again');
  await t.on('play');
  equal(await t.state(), newStation(9).state, 'again means from the start');
  // Fall, and take it back: in the first station where whoever only waits is struck down.
  const falls = STATIONS.findIndex((_, i) => {
    let s = newStation(i).state;
    for (let n = 0; n < 12 && s.phase === 'play'; n++) s = step(s, { type: 'wait' }).state;
    return s.phase === 'dead';
  });
  assert(falls >= 0, 'waiting is deadly somewhere');
  await t.press('Escape');
  await t.click('All stations');
  await t.page.getByRole('button', { name: new RegExp(`^${falls + 1}\\. `) }).click();
  await t.on('play');
  let last;
  for (let i = 0; i < 12; i++) {
    await t.settled();
    last = await t.state();
    const { phase } = step(last, { type: 'wait' }).state;
    await t.press('Space');
    if (phase === 'dead') break;
  }
  await t.on('fallen');
  await t.click('Undo');
  await t.on('play');
  equal(await t.state(), last, 'the last action before the fall is taken back');
  await t.press('Escape');
  await t.click('All stations');
  await t.press('Escape');
  await t.on('title');
  equal(await ledger(), before, 'stations leave no trace in the ledger or in the saved descent');
  equal(await t.page.evaluate(() => Object.values(JSON.parse(localStorage['vesperstone.profile']).stations)), [STATIONS[0].par, STATIONS[1].par, STATIONS[9].par], 'the best results are kept');
  await resume(t);
  equal(await t.state(), parked, 'the descent waited');
  await t.done();
});

test('keys: any command can move to another key, and nothing is ever without one', 12, async () => {
  const t = await visit(SMALL);
  await t.click('Settings');
  await t.click('Change keys');
  await t.on('keys');
  await t.page.getByRole('button', { name: /^Shutter:/ }).click();
  await t.press('Space'); // belonged to waiting, which gets F in exchange
  await t.page.getByRole('button', { name: 'Wait: F' }).waitFor();
  await t.page.getByRole('button', { name: /^Look around:/ }).click();
  await t.press('Enter');
  await t.page.getByRole('status').filter({ hasText: 'taken by the game' }).waitFor();
  await t.press('Escape');
  await t.on('keys');
  await t.press('Escape');
  await t.press('Escape');
  await reload(t);
  await descend(t, 'e2e rebound');
  await t.expectAction({ type: 'shutter' }, () => t.press('Space'));
  await t.expectAction({ type: 'wait' }, () => t.press('f'));
  assert(await t.page.locator('.act.wait kbd', { hasText: 'F' }).count(), 'the button shows the new key');
  await t.done();
});

for (const view of VIEWPORTS.slice(0, 3)) test(`a fatal move needs a second press, and the end can be seen again, at ${view.name}`, 16, async () => {
  const t = await visit(view);
  await descend(t, 'e2e fatal');
  const doom = `const p = s.player; p.hp = 1; p.relics = [];
    const D = [[0,-1],[1,0],[0,1],[-1,0]];
    const spot = D.map(([x, y]) => ({ x: p.x + x, y: p.y + y })).find((v) => s.floor.tiles[v.y * s.floor.width + v.x] === 'floor');
    s.enemies = [{ id: s.nextId++, kind: 'husk', x: spot.x, y: spot.y, hp: 1, maxHp: 1, dir: 0, data: {}, windup: { tiles: [{ x: p.x, y: p.y }], damage: 1 } }];
    p.shutterOpen = false; s.floor.lights = [];`;
  await edit(t, doom);
  await reload(t);
  await resume(t);
  const s = await t.state();
  // Two presses that a busy page hears of together: the second was made before the warning could be read.
  await t.page.evaluate(() => { for (let i = 0; i < 2; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true })); });
  await t.page.locator('.fc-hint', { hasText: 'This costs your last heart' }).waitFor();
  equal(await t.state(), s, 'two presses at once only warn');
  await t.press('Escape');
  await t.page.locator('.fc-hint', { hasText: 'This costs your last heart' }).waitFor({ state: 'detached' });
  await t.press('Space');
  await t.page.locator('.fc-hint', { hasText: 'This costs your last heart' }).waitFor();
  equal(await t.state(), s, 'the first press only warns');
  await t.shot('fatal-warning');
  await t.press('Space');
  await t.on('summary');
  await t.shot('death');
  await t.click('See how it ended');
  await t.on('replay');
  await t.page.getByRole('status').filter({ hasText: '1 turn before the end' }).waitFor();
  assert(await t.page.locator('.fc-list', { hasText: 'You die' }).isVisible(), 'the forecast that was given');
  await t.shot('replay');
  await t.press('ArrowRight');
  await t.page.locator('.fc-title', { hasText: 'Here it ended' }).waitFor();
  await t.press('ArrowRight'); // nothing after the end
  await t.press('ArrowLeft');
  await t.page.getByRole('status').filter({ hasText: '1 turn before the end' }).waitFor();
  await t.press('Escape');
  await t.on('summary');
  await t.click('Copy result');
  await t.page.getByRole('status').filter({ hasText: /Copied|refused/ }).waitFor();
  assert((await t.page.evaluate(() => localStorage['vesperstone.run'])) === undefined, 'a finished run is gone from storage');
  await t.done();
});

test('stations: a step is offered only after a while, leads back to the way, and is marked as help', 20, async () => {
  const t = await visit(SMALL);
  const { page } = t;
  const start = newStation(0).state;
  const { id, par, solution } = STATIONS[0];
  await t.click('Stations');
  await t.on('stations');
  await page.getByRole('button', { name: /^1\. / }).click();
  await t.on('play');
  const help = page.locator('.act.help');
  assert(!(await help.isVisible()), 'nobody is helped who has not asked for time');
  await t.press('h');
  equal(await t.state(), start, 'nor by the key');
  // The first right step, then a good deal of going astray.
  const right = step(start, solution[0]).state;
  await t.expectAction(solution[0], () => pressAction(t, solution[0], 0));
  let strayed = 0;
  for (; strayed < Math.max(15, 3 * par) + 2 && !(await help.isVisible()); strayed++) {
    const s = await t.state();
    const a = [{ type: 'shutter' }, { type: 'wait' }].find((x) => step(s, x).state.phase === 'play');
    if (!a) { await t.press('z'); continue; }
    await t.expectAction(a, () => t.press(a.type === 'wait' ? 'Space' : 'f'));
  }
  assert(await help.isVisible(), 'after a while it is offered');
  await t.shot('station-help');
  await help.click();
  await t.settled();
  equal(await t.state(), right, 'everything that led astray is taken back, and nothing else');
  assert(/^Next: /.test(await page.locator('.fc-title').innerText()), 'the step is shown before it is done');
  for (const a of solution.slice(1)) {
    const want = step(await t.state(), a).state;
    await help.click();
    if (want.phase === 'won') break;
    await page.waitForFunction((n) => window.__vesper.settled && window.__vesper.state.stats.turns === n, want.stats.turns);
    equal(await t.state(), want, 'the second press does what was shown');
    await help.click();
  }
  await t.on('solved');
  assert(/with help/.test(await page.locator('.solved .lead').innerText()), 'it says so');
  equal(await page.evaluate(() => { const p = JSON.parse(localStorage['vesperstone.profile']); return [Object.keys(p.stations), p.helped]; }), [[id], [id]], 'and keeps it so');
  await t.done();
});

test('the inscriptions are true: what the keepers leave can be taken, and the last one can be sat with or burnt', 30, async () => {
  const t = await visit(SMALL);
  await t.page.evaluate(() => { const p = JSON.parse(localStorage['vesperstone.profile']); p.settings.motion = 'full'; localStorage['vesperstone.profile'] = JSON.stringify(p); });
  await reload(t);
  await descend(t, 'e2e shade');
  const banner = (text) => t.page.locator('.banner', { hasText: text });
  const act = async (action, key) => { const want = step(await t.state(), action); assert(want.ok, 'the action is allowed'); await t.press(key); await t.page.waitForFunction((n) => window.__vesper.state?.stats.turns === n || !window.__vesper.state, want.state.stats.turns); return want.state; };
  for (const [index, shades] of [[4, 1], [8, 2], [12, 3]]) {
    await edit(t, `s.phase = 'boon'; s.floor.index = ${index - 1}; s.floor.boss = false; s.offers = [{ id: 'moonlit', type: 'omen', cost: 0 }]; s.player.relics = []; s.player.hp = s.player.maxHp;`);
    await reload(t);
    await resume(t, 'boon');
    await t.press('Enter');
    await t.page.waitForFunction((n) => window.__vesper.state.floor.index === n, index);
    await t.on('play');
    // The keeper stands beside the player at its last breath, and the lamp is shut, as the chalk on the stair says.
    await edit(t, `const p = s.player, D = [[0,-1],[1,0],[0,1],[-1,0]];
      const spot = D.map(([x, y]) => ({ x: p.x + x, y: p.y + y })).find((v) => s.floor.tiles[v.y * s.floor.width + v.x] === 'floor');
      const boss = s.enemies.find((e) => ['sexton', 'saintB', 'drownedSun'].includes(e.kind)); boss.x = spot.x; boss.y = spot.y; boss.hp = 1; boss.windup = null; s.enemies = [boss]; s.floor.lights = []; s.floor.graves = []; p.shutterOpen = false;`);
    await reload(t);
    await resume(t);
    const s = await t.state();
    const boss = s.enemies[0];
    const dir = [[0, -1], [1, 0], [0, 1], [-1, 0]].findIndex(([x, y]) => s.player.x + x === boss.x && s.player.y + y === boss.y);
    const fallen = await act({ type: 'move', dir }, DIR_KEYS[dir]);
    assert(fallen.floor.marks.some((m) => m.kind === 'shade' && m.x === boss.x && m.y === boss.y), `floor ${index}: something is left where the keeper fell`);
    equal(await t.state(), fallen, 'as the simulation says');
    if (index === 12) {
      equal(fallen.phase, 'play', 'the descent is not over');
      assert(!(await banner('The fires go out').isVisible()), 'the death is not covered');
      await banner('The fires go out').waitFor();
      await t.shot('last-shade');
      // The other choice, tried first and taken back: light burns it, and that is the dawn.
      const kept = await t.page.evaluate(() => localStorage['vesperstone.run']);
      equal(step(step(fallen, { type: 'wait' }).state, { type: 'shutter' }).state.ending, 'dawn', 'light on it ends in dawn');
      await t.page.evaluate((run) => { localStorage['vesperstone.run'] = run; }, kept);
    }
    await t.settled();
    await act({ type: 'move', dir }, DIR_KEYS[dir]);
    await t.settled();
    const { log } = await t.page.evaluate(() => ({ log: document.querySelector('.log').textContent }));
    if (index < 12) assert(/left something lying/.test(log), `the log told of it: ${log}`);
    const taken = await act({ type: 'wait' }, 'Space');
    equal(taken.shades, shades, `floor ${index}: it gets up`);
    if (index < 12) await banner('A shade follows you').waitFor();
    else equal(taken.ending, 'dusk', 'and that is the evening');
  }
  await t.on('summary');
  assert(await t.page.getByRole('heading', { name: 'Evening' }).isVisible(), 'the other ending is told');
  await t.done();
});

test('detail follows a slow clock down and back up, and a quiet board is drawn less often', 14, async () => {
  // A device in a bottle: the page is told that each frame took as long as this one would have taken.
  const t = await visit(SMALL, { detail: true, init: () => {
    localStorage['vesperstone.profile'] ??= JSON.stringify({ version: 2, tutorialAsked: true, settings: { motion: 'full' } });
    const raf = window.requestAnimationFrame.bind(window);
    let clock = 0;
    let real = -1;
    window.__cost = { 'high 1': 16.7, 'low 1': 16.7 };
    window.__frames = 0;
    performance.now = () => clock;
    window.requestAnimationFrame = (f) => raf((at) => {
      if (at !== real) { real = at; clock += window.__cost[document.documentElement.dataset.detail]; window.__frames++; }
      f(clock);
    });
    const { drawArrays } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.drawArrays = function (...a) { window.__pictures ??= new Set(); window.__pictures.add(clock); return drawArrays.apply(this, a); };
  } });
  const detail = () => t.page.evaluate(() => document.documentElement.dataset.detail);
  /** Looking about with the mouse takes no turns, and keeps the picture moving. */
  const busy = async (until) => {
    const { player } = await t.state();
    const p = await t.point(player);
    for (let i = 0; i < 900 && (await detail()) !== until; i++) { await t.page.mouse.move(p.x + (i % 2) * p.size, p.y); await t.page.waitForTimeout(40); }
  };
  await descend(t, 'e2e pace');
  equal(await detail(), 'high 1', 'everybody begins with full detail');
  await t.page.evaluate(() => { window.__cost = { 'high 1': 60, 'low 1': 17 }; });
  await busy('low 1');
  equal(await detail(), 'low 1', 'frames that come late cost detail');
  await t.page.evaluate(() => { window.__cost = { 'high 1': 16.7, 'low 1': 23 }; });
  await busy('high 1');
  equal(await detail(), 'high 1', 'twenty smooth seconds bring it back');
  const count = () => t.page.evaluate(async () => {
    window.__pictures = new Set();
    const from = window.__frames;
    while (window.__frames < from + 60) await new Promise((r) => requestAnimationFrame(r));
    return window.__pictures.size;
  });
  await t.press('f');
  const lively = await count();
  await t.page.waitForTimeout(200);
  for (let i = 0; i < 4; i++) await count();
  const calm = await count();
  assert(lively >= 50 && calm <= 32, `sixty frames gave ${lively} pictures after an action and ${calm} at rest`);
  await t.done();
});

test('tools: aiming previews the actual pair bonus and announces changes without spending a turn', 15, async () => {
  const t = await visit(VIEWPORTS[0]);
  await descend(t, 'e2e ambush');
  await edit(t, `
    s.enemies = [];
    s.player.relics = ['knife_dark', 'held_breath', 'tallow_hands'];
    s.player.tools = ['snuff', 'salt', 'candle'].map(id => ({ id, charges: 2, maxCharges: 2 }));
    s.player.oil = s.player.maxOil - 2;
  `);
  await reload(t);
  await resume(t);
  const before = await t.state();
  const preview = async (text) => {
    const box = t.page.locator('.forecast');
    assert(await box.isVisible() && (await box.innerText()).includes(text), `visible forecast: ${text}`);
    assert(await box.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), 'the bonus fits above the controls');
    const last = await t.page.locator('[role=log] p').last().textContent();
    assert(last.includes(text), `announced forecast: ${text}`);
  };
  await t.press('1');
  await preview('Knife adds 1 damage here.');
  // The first target lies one tile west. Move a tile farther so the Cap no longer covers the bearer.
  await t.press('ArrowLeft');
  await preview('Nothing stirs.');
  assert(!(await t.page.locator('.fc-list').innerText()).includes('Knife'), 'no bonus outside the darkness');
  await t.press('Escape');
  await t.press('2');
  await preview('Held Breath charges.');
  await t.press('Escape');
  await t.press('3');
  await preview('Tallow Hands give 2 oil.');
  equal(await t.state(), before, 'aiming and cancelling spent no charges or turns');
  const target = { x: before.player.x - 1, y: before.player.y };
  await t.expectAction({ type: 'tool', slot: 2, target }, () => t.press('Enter'));
  await t.done();
});

test('tools: aim with keys, use, cancel', 20, async () => {
  const t = await visit(DESK);
  await descend(t, 'e2e tools');
  await edit(t, `s.player.tools = [{ id: 'candle', charges: 2, maxCharges: 2 }, { id: 'bell', charges: 1, maxCharges: 2 }, { id: 'lens', charges: 0, maxCharges: 1 }]; s.player.relics = ['mirror_shard', 'far_lens', 'second_wick'];`);
  await reload(t);
  await resume(t);
  const s = await t.state();
  await t.press('1');
  await t.shot('aim');
  await t.press('Escape');
  equal(await t.screen(), 'play', 'escape puts the tool away first');
  equal(await t.state(), s, 'aiming is free');
  await t.press('1');
  await t.press('Enter');
  await t.page.waitForFunction(() => window.__vesper.settled && window.__vesper.state.player.tools[0].charges === 1);
  const after = await t.state();
  assert(toolTargets(s, 0).some((target) => isDeepStrictEqual(step(s, { type: 'tool', slot: 0, target }).state, after)), 'the candle went to a legal tile');
  await t.expectAction({ type: 'tool', slot: 1 }, () => t.press('2'));
  await t.press('x');
  await t.press('ArrowUp');
  await t.shot('look');
  await t.press('Escape');
  const creature = await t.point((await t.state()).enemies[0]);
  await t.page.mouse.move(creature.x, creature.y);
  await t.page.locator('.card', { hasText: 'If you wait' }).waitFor();
  await t.shot('hover');
  await t.done();
});

for (const view of [...VIEWPORTS.slice(0, 3), VIEWPORTS[4]]) {
  test(`hints at ${view.name}: every one can be read and none covers the board`, 12, async () => {
    const t = await visit(view, { init: () => { localStorage['vesperstone.profile'] ??= JSON.stringify({ version: 2, tutorialAsked: true, settings: { quality: 'low', motion: 'reduced' } }); } });
    await descend(t, 'e2e hints');
    await edit(t, "s.player.oil = 15; s.player.tools = [{ id: 'candle', charges: 2, maxCharges: 2 }];");
    await reload(t);
    await resume(t);
    const tip = t.page.locator('.tip');
    await t.press('f');
    await tip.waitFor();
    const texts = [...readFileSync(join(root, 'src/app/hints.ts'), 'utf8').matchAll(/text: [`'](.+?)[`'] ?}/g)].map((m) => m[1]);
    assert(texts.length >= 17, 'the hints are found in the source');
    for (const text of texts) {
      equal(await t.page.evaluate((said) => {
        const el = document.querySelector('.tip');
        el.lastElementChild.textContent = said;
        const a = el.getBoundingClientRect(), b = document.querySelector('.board').getBoundingClientRect();
        const box = el.parentElement.getBoundingClientRect();
        return { over: a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1, cut: el.scrollHeight > el.clientHeight + 1 || (box.height > 0 && a.bottom > box.bottom + 1) };
      }, text), { over: false, cut: false }, `"${text}"`);
    }
    await t.shot('hint');
    // Where it stands in for the forecast, it gives way as soon as the player is choosing something.
    await t.press('1');
    assert(await t.page.locator('.fc-title').isVisible(), 'aiming shows what will happen');
    if (view.touch) assert(!(await tip.isVisible()), 'and the hint steps aside');
    await t.press('Escape');
    if (view.touch) await tip.tap(); else await tip.click();
    assert(!(await tip.isVisible()) && await t.page.locator('.fc-title').isVisible(), 'a touch puts it away');
    await t.done();
  });
}

test('forecast: the longest that real descents produce fits on every small screen', 25, async () => {
  // The game's own words for every step and every pointed-at neighbour, over whole descents of the search bot.
  const vite = await createDevServer({ root, logLevel: 'error', server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  const said = new Map();
  try {
    const { aroundYou, ifYouWait, meaning } = await vite.ssrLoadModule('/src/app/point.ts');
    const keep = (f, hint) => {
      const key = JSON.stringify([f.title, f.phrases.map((p) => [p.tone, p.text]), hint]);
      said.set(key, f.title.length + f.phrases.reduce((n, p) => n + p.text.length + 4, 0) + (hint?.length ?? 0));
    };
    // The careless bot sees more of the first floors' long warnings than the one that searches.
    for (let i = 0; i < 12; i++) playRun('naive', 'hooded', `early${i}`, 0, { depth: 1, width: 1 }, (_before, _action, { state: s }) => { if (s.phase === 'play' && s.floor.index <= 3) keep(ifYouWait(s), aroundYou(s, true)); });
    for (const [i, lantern] of ['hooded', 'votive', 'janus', 'bullseye', 'hooded', 'votive', 'hooded'].entries()) {
      playRun('lookahead', lantern, `words${i}`, [4, 0, 4, 0, 4, 0, 8][i], { depth: 2, width: 4 }, (_before, _action, { state: s }) => {
        if (s.phase !== 'play') return;
        keep(ifYouWait(s), aroundYou(s, s.floor.index <= 3));
        for (const [x, y] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) { const m = meaning(s, { x: s.player.x + x, y: s.player.y + y }, false); keep(m.say, m.hint); }
      });
    }
  } finally { await vite.close(); }
  const longest = [...said].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([key]) => JSON.parse(key));
  assert(said.size > 500, `only ${said.size} different forecasts were seen`);
  for (const view of [...VIEWPORTS.slice(0, 2), VIEWPORTS[4]]) {
    const t = await visit(view);
    await descend(t, 'e2e words');
    await edit(t, "s.player.tools = [{ id: 'candle', charges: 2, maxCharges: 2 }];"); // the row that takes the most room
    await reload(t);
    await resume(t);
    const { cut, small, set } = await t.page.evaluate((list) => {
      const box = document.querySelector('.forecast');
      const out = { cut: [], small: Infinity, set: 0 };
      for (const [title, phrases, hint] of list) {
        window.__vesper.say({ title, phrases: phrases.map(([tone, text]) => ({ tone, text })) }, hint);
        if (box.scrollHeight > box.clientHeight + 1) out.cut.push(`${box.scrollHeight} in ${box.clientHeight}: ${box.textContent}`);
        out.small = Math.min(out.small, ...[...box.querySelectorAll('.fc-title, .fc-list span, .fc-hint')].filter((e) => e.textContent).map((e) => parseFloat(getComputedStyle(e).fontSize)));
        if (box.dataset.set) out.set++;
      }
      return out;
    }, longest);
    // Another browser's letters may be wider. A tenth more words than there have ever been still has to fit, set closer.
    const spare = await t.page.evaluate(([title, phrases, hint]) => {
      const box = document.querySelector('.forecast');
      const words = `${hint} `.repeat(9).split(' ');
      let fits = 0;
      let first = 0;
      for (let n = 0; n < words.length; n++) {
        window.__vesper.say({ title, phrases: phrases.map(([tone, text]) => ({ tone, text })) }, `${hint} ${words.slice(0, n).join(' ')}`);
        if (!box.dataset.set) first = n;
        if (box.scrollHeight <= box.clientHeight + 1) fits = n;
      }
      const said = [title, ...phrases.map((x) => x[1]), hint].join(' ').split(' ').length;
      return { gained: fits - first, share: fits / said };
    }, longest.find(([, , hint]) => hint));
    assert(spare.gained > 0 && spare.share > 0.1, `${view.name}: room for longer letters: ${JSON.stringify(spare)}`);
    assert(small >= 12, `${view.name}: letters of ${small} px cannot be read`);
    if (set) console.log(`      ${view.name}: ${set} of ${longest.length} set closer, letters of ${small.toFixed(1)} px and more`);
    await t.page.screenshot({ path: join(shots, `${view.name}-long-forecast.png`) });
    equal(cut, [], `${view.name}: forecasts that are cut off`);
    await t.done();
  }
});

/** Someone who has played before, so that every page has something on it. */
const veteran = () => {
  if (localStorage['vesperstone.profile']) return;
  const names = ['husk', 'lurcher', 'moth', 'cantor', 'brute'];
  localStorage['vesperstone.profile'] = JSON.stringify({
    version: 2, tutorialAsked: true, seenEnemies: names, seenRelics: ['mirror_shard', 'pike', 'glass_heart'], seenTools: ['flare'], readInscriptions: ['c1', 'c2'], feats: ['pair', 'quarrel', 'softly', 'late'],
    totals: { runs: 3, wins: 1, kills: 41, braziers: 26, deepest: 12, pitKills: 5, turns: 900, shoved: 9 }, vigilWon: 2, winsByLantern: { hooded: 1 }, vigilByLantern: { hooded: 2, votive: 0 }, bestByLantern: { hooded: 12 }, killsByKind: { husk: 20, sexton: 1 }, daily: { '2026-01-01': { score: 640, floor: 5, won: false, tries: 2 } },
    history: [{ at: '2026-01-02T10:00:00Z', kind: 'normal', seed: 'bellmoor-duskivy-12', lantern: 'hooded', vigil: 0, won: true, left: false, ending: 'dawn', floor: 12, turns: 400, kills: 30, ash: 40, score: 3000, killedBy: null },
      { at: '2026-01-01T10:00:00Z', kind: 'daily', seed: 'daily-2026-01-01', lantern: 'janus', vigil: 0, won: false, left: false, ending: null, floor: 5, turns: 150, kills: 11, ash: 14, score: 640, killedBy: 'cantor' }],
  });
};
for (const view of VIEWPORTS) {
  test(`menus at ${view.name}: all open, fit and close`, view.width > 2000 ? 90 : 35, async () => {
    const t = await visit(view, { detail: process.env.DETAIL === 'high', init: veteran });
    const { page } = t;
    const closed = async () => { await t.press('Escape'); await t.on('title'); };
    await t.shot('title');
    for (const [name, screen] of [['Codex', 'codex'], ['Ledger', 'records']]) {
      await t.click(name);
      await t.on(screen);
      for (const tab of await page.getByRole('tab').all()) {
        await (view.touch ? tab.tap() : tab.click());
        await t.shot(`${screen}-${(await tab.innerText()).toLowerCase()}`, true);
      }
      await closed();
    }
    await t.click('Settings');
    await t.shot('settings', true);
    await t.click('Change keys');
    await t.shot('keys', true);
    await t.press('Escape');
    await t.click('Carry progress');
    await t.shot('carry', true);
    await t.press('Escape');
    await closed();
    await t.click('Stations');
    await t.shot('stations');
    await t.page.getByRole('button', { name: /^10\. / }).click();
    await t.on('play');
    await t.press('Shift+ArrowUp');
    await t.shot('station');
    await t.click('Menu');
    await t.shot('station-pause');
    await t.click('All stations');
    await t.page.getByRole('button', { name: /^1\. / }).click();
    await t.on('play');
    for (const a of explore(await t.state(), undefined, 400_000, true).solution) await page.evaluate((x) => window.__vesper.dispatch(x), a);
    await t.on('solved');
    await t.shot('station-solved');
    await t.click('All stations');
    await t.press('Escape');
    await t.on('title');
    await t.click('Credits');
    await t.shot('credits', true);
    await t.click('Back');
    await t.on('title');
    await t.done();
  });
  test(`choices and endings at ${view.name}: all open, fit and close`, view.width > 2000 ? 110 : 40, async () => {
    const t = await visit(view, { detail: process.env.DETAIL === 'high', init: veteran });
    const { page } = t;
    await t.click(/^Descend/);
    await t.on('lantern');
    await t.shot('lantern');
    await page.fill('#seed', 'e2e screens');
    await t.click('Descend');
    await t.on('play');
    await t.shot('banner');
    await t.click('Menu');
    await t.on('pause');
    await t.shot('pause');
    await t.click('Settings');
    await t.on('settings');
    await t.press('Escape');
    await t.on('pause');
    await t.click('Codex');
    await t.on('codex');
    await t.press('Escape');
    await t.press('Escape');
    await t.on('play');

    const items = `s.player.relics = ['mirror_shard', 'far_lens', 'glass_heart', 'tallow_hands', 'pike', 'second_wick']; s.player.tools = [{ id: 'flare', charges: 2, maxCharges: 2 }, { id: 'hook', charges: 0, maxCharges: 2 }, { id: 'mirror', charges: 1, maxCharges: 2 }];`;
    await edit(t, `${items} s.phase = 'boon'; s.player.ash = 20; s.player.hp = 2; s.floor.stairsOpen = true; s.offers = [{ id: 'reapers_arc', type: 'relic', cost: 0 }, { id: 'blind_saint', type: 'relic', cost: 0 }, { id: 'flare', type: 'tool', cost: 0 }];`);
    await reload(t);
    await resume(t, 'boon');
    const lens = page.locator('.offer-card', { hasText: 'Lidless Saint' }).locator('.pair');
    assert(await lens.isVisible() && (await lens.innerText()).includes('Far Lens'), 'the offered relic explains the gap in your light');
    await t.shot('boon');
    // Ash mends beside the boon: once for the price that is shown, and then it is too dear.
    await edit(t, "s.player.relics = s.player.relics.filter((id) => id !== 'glass_heart'); s.offers.push({ id: 'mend', type: 'heal', cost: 15 });");
    await reload(t);
    await resume(t, 'boon');
    const mend = page.locator('.offer-card', { hasText: 'Mend' });
    assert((await mend.innerText()).includes('15 ash'), 'the price is shown');
    await t.shot('boon-mend');
    const hidden = await page.evaluate(() => { const b = document.querySelector('.sheet-body').getBoundingClientRect(); return [...document.querySelectorAll('.offer-card, .choice .row button')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < b.top - 1 || r.bottom > b.bottom + 1; }).map((e) => e.innerText); });
    equal(hidden, [], `${view.name}: every card and "Take nothing" are seen without scrolling`);
    await t.expectAction({ type: 'choose', index: 3 }, () => (view.touch ? mend.tap() : mend.click()));
    await t.on('boon');
    equal((await t.state()).player.hp, 2 + MEND_HEARTS, 'mended');
    assert(/too dear/.test(await mend.innerText()) && await mend.getAttribute('aria-disabled') === 'true', 'the next is too dear');
    await t.shot('boon-mended');
    await t.expectAction({ type: 'choose', index: 1 }, () => (view.touch ? page.locator('.offer-card').nth(1).tap() : page.locator('.offer-card').nth(1).click()));
    await t.on('path');
    await t.shot('path');
    await t.expectAction({ type: 'choose', index: 0 }, () => t.press('Enter'));
    await t.on('play');
    equal((await t.state()).floor.index, 2, 'one floor down');
    await t.press('f');
    await t.press('f');
    await t.shot('floor-2');

    const stock = `[{ id: 'heal', type: 'heal', cost: 5 }, { id: 'oil', type: 'oil', cost: 4 }, { id: 'salt', type: 'tool', cost: 7 }, { id: 'pike', type: 'relic', cost: 12 }, { id: 'maxhp', type: 'maxhp', cost: 14 }]`;
    await edit(t, `s.phase = 'shrine'; s.player.ash = 9; s.player.hp = 2; s.player.relics = []; s.offers = ${stock}; s.floor.shrineStock = ${stock};`);
    await reload(t);
    await resume(t, 'shrine');
    await t.shot('shrine');
    await t.expectAction({ type: 'choose', index: 0 }, () => t.press('Enter'));
    await t.on('shrine');
    await t.expectAction({ type: 'choose', index: -1 }, () => t.click('Leave'));
    await t.on('play');
    for (const [name, change] of [['ending-dawn', "s.ending = 'dawn';"], ['ending-dusk', "s.ending = 'dusk'; s.shades = 3;"]]) {
      await edit(t, `s.phase = 'won'; s.enemies = []; s.floor.index = 12; ${change}`);
      await reload(t);
      await resume(t, 'summary');
      await t.shot(name);
      await t.click('Title');
      await t.on('title');
      await t.click(/^Descend/);
      await t.click('Descend');
      await t.on('play');
    }
    await t.click('Menu');
    await t.click('Abandon this descent');
    await t.on('confirm');
    await t.shot('confirm');
    await t.click('Abandon');
    await t.on('summary');
    await t.press('Escape');
    await t.on('title');
    await t.done();
  });
}

for (const view of VIEWPORTS) {
  test(`later floors and bosses at ${view.name}`, view.width > 2000 ? 85 : 60, async () => {
    const t = await visit(view, { detail: process.env.DETAIL === 'high' });
    await descend(t, 'e2e deep');
    for (const floor of [4, 5, 8, 9, 12]) {
      // Reach the floor through the game's own door: a boon declined on the floor above.
      await edit(t, `s.phase = '${[4, 8, 12].includes(floor) ? 'boon' : 'path'}'; s.floor.index = ${floor - 1}; s.offers = [{ id: 'moonlit', type: 'omen', cost: 0 }]; s.player.hp = 5; s.player.relics = ${JSON.stringify(Object.keys(RELICS).filter((id) => !['glass_heart', 'blind_saint'].includes(id)).slice(0, floor + 2))};`);
      await reload(t);
      await resume(t, [4, 8, 12].includes(floor) ? 'boon' : 'path');
      await t.press('Enter');
      if ([4, 8, 12].includes(floor)) await t.page.waitForFunction((f) => window.__vesper.state.floor.index === f, floor);
      await t.on('play');
      await t.press('Space');
      await t.shot(`floor-${floor}`);
    }
    await t.done();
  });
}

test('a whole descent, from the first floor to the ending', 18, async () => {
  // The search bot from tools/ plays a run it wins. The page replays it and must show the same states and the right screens.
  const seed = ['whole0', 'whole1', 'whole3', 'whole4', 'whole6', 'whole7', 'whole8'];
  let log;
  let actions;
  for (const s of seed) {
    actions = [];
    log = playRun('lookahead', 'hooded', s, 0, { depth: 5, width: 8 }, (_before, action) => actions.push(action));
    if (log.won) break;
  }
  equal(actions.length, log.steps, 'every step of the bot was recorded');
  assert(log.won, 'the bot found no win: the balance has changed, choose other seeds');
  const t = await visit(SMALL, { init: () => {
    localStorage['vesperstone.profile'] ??= JSON.stringify({ version: 2, tutorialAsked: true, feats: ['pair', 'untouched'], totals: { runs: 1, deepest: 12, pitKills: 8 } });
  } });
  await descend(t, log.seed);
  const seen = await t.page.evaluate(async (list) => {
    const v = window.__vesper;
    const screens = new Set();
    for (const [i, a] of list.entries()) {
      const phase = v.state.phase;
      if (!v.dispatch(a)) throw new Error(`action ${i} was refused: ${JSON.stringify(a)}`);
      if (v.state?.phase !== phase) while (!v.settled) await new Promise((r) => requestAnimationFrame(r));
      screens.add(v.screen);
    }
    return [...screens];
  }, actions);
  await t.on('summary');
  for (const s of ['boon', 'path', 'play', 'summary']) assert(seen.includes(s), `the ${s} screen was never shown`);
  const profile = await t.page.evaluate(() => JSON.parse(localStorage['vesperstone.profile']));
  equal([profile.history[0].won, profile.history[0].turns, profile.history[0].kills, profile.vigilWon], [true, log.turns, log.stats.kills, 0], 'the ledger');
  assert(/afternoon|evening/i.test(await t.page.locator('.summary h1').innerText()), 'an ending is told');
  await t.shot('won');
  await t.done();
});

for (const view of VIEWPORTS) {
  test(`lessons at ${view.name}: every page fits`, view.width > 2000 ? 60 : 20, async () => {
    const t = await visit(view, { detail: process.env.DETAIL === 'high' });
    await t.click('Lessons');
    await t.on('play');
    if (view.height < 500) {
      // A longer text, as a later change may bring, is set smaller and then scrolls: it never goes under the pad.
      await t.page.evaluate(() => { const p = document.querySelector('.tutor p'); p.textContent += ' It is longer than it was, to see what happens then. '.repeat(4); });
      await t.press('Shift+ArrowUp');
      await t.settled();
      const box = await t.page.evaluate(() => { const [a, b] = ['.tutor', '.pad'].map((q) => document.querySelector(q).getBoundingClientRect()); const e = document.querySelector('.tutor'); e.scrollTop = 9999; return { gap: b.top - a.bottom, end: e.scrollTop + e.clientHeight >= e.scrollHeight - 1, size: parseFloat(getComputedStyle(e).fontSize) }; });
      assert(box.gap >= 0 && box.end && box.size > 10, `a long lesson stays above the pad and can be read to its end: ${JSON.stringify(box)}`);
      await reload(t); // away with the words that were added
      await t.click('Lessons');
      await t.on('play');
    }
    for (let floor = 1; floor <= TUTORIAL.length; floor++) {
      await t.shot(`lesson-${floor}`);
      if (floor < TUTORIAL.length) {
        const plan = solve(await t.state());
        await t.page.evaluate((acts) => acts.forEach((a) => window.__vesper.dispatch(a)), plan);
      }
    }
    await t.done();
  });
}

for (const view of [DESK, VIEWPORTS[0], VIEWPORTS[1]]) {
  test(`readable at ${view.name}: contrast, names and roles on every screen`, 80, async () => {
    const t = await visit(view, { init: veteran });
    const { page } = t;
    const faults = [];
    const look = async (name, behind) => { for (const check of ['spoken', 'readable']) await t[check](name, behind).catch((e) => faults.push(e.message)); };
    const leave = async (to) => { await t.press('Escape'); await t.on(to); };
    await look('title');
    for (const [name, screen] of [['Codex', 'codex'], ['Ledger', 'records']]) {
      await t.click(name);
      await t.on(screen);
      for (const tab of await page.getByRole('tab').all()) { await (view.touch ? tab.tap() : tab.click()); await look(`${screen} ${await tab.innerText()}`, true); }
      await leave('title');
    }
    await t.click('Settings');
    await look('settings', true);
    await t.click('Change keys');
    await look('keys', true);
    await leave('settings');
    await t.click('Carry progress');
    await look('carry', true);
    await leave('settings');
    await leave('title');
    await t.click('Credits');
    await look('credits', true);
    await leave('title');
    await t.click('Stations');
    await look('stations', true);
    await page.getByRole('button', { name: /^10\. / }).click();
    await t.on('play');
    await look('station');
    await t.click('Menu');
    await t.click('All stations');
    await t.press('Escape');
    await t.click('Lessons');
    await t.on('play');
    await look('lesson');
    await t.press('Escape');
    await t.click('End the lessons');
    await t.on('title');
    await t.click(/^Descend/);
    await look('lantern');
    await page.fill('#seed', 'e2e readable');
    await t.click('Descend');
    await t.on('play');
    const kit = `s.player.relics = ['mirror_shard', 'far_lens', 'glass_heart', 'tallow_hands', 'pike']; s.player.tools = [{ id: 'flare', charges: 2, maxCharges: 2 }, { id: 'hook', charges: 0, maxCharges: 2 }, { id: 'mirror', charges: 1, maxCharges: 2 }]; s.player.ash = 9; s.player.oil = 6;`;
    const stage = async (change, screen) => { await edit(t, kit + change); await reload(t); await resume(t, screen); };
    const stock = "[{ id: 'heal', type: 'heal', cost: 5 }, { id: 'salt', type: 'tool', cost: 7 }, { id: 'pike', type: 'relic', cost: 12 }]";
    await stage("s.phase = 'path'; s.offers = [{ id: 'moonlit', type: 'omen', cost: 0 }, { id: 'dry', type: 'omen', cost: 0 }].slice(0, 1);", 'path');
    await look('path');
    for (const floor of [2, 5, 9]) { // one of each part of the descent, whose colours differ
      await stage(`s.phase = 'path'; s.floor.index = ${floor - 1}; s.offers = [{ id: 'moonlit', type: 'omen', cost: 0 }];`, 'path');
      await t.press('Enter');
      await t.on('play');
      await t.press('Shift+ArrowUp');
      await t.settled();
      await look(`floor ${floor}`);
      if (floor === 2) { await t.press('x'); await t.press('ArrowUp'); await look('look'); await t.press('Escape'); await t.press('Escape'); await look('pause'); await leave('play'); }
    }
    await stage("s.phase = 'boon'; s.offers = [{ id: 'reapers_arc', type: 'relic', cost: 0 }, { id: 'blind_saint', type: 'relic', cost: 0 }, { id: 'flare', type: 'tool', cost: 0 }];", 'boon');
    await look('boon');
    await stage(`s.phase = 'shrine'; s.offers = ${stock}; s.floor.shrineStock = ${stock};`, 'shrine');
    await look('shrine');
    for (const ending of ['dawn', 'dusk']) {
      await stage(`s.phase = 'won'; s.enemies = []; s.floor.index = 12; s.ending = '${ending}';`, 'summary');
      await look(`ending ${ending}`);
      await t.click('Title');
      await t.click(/^Descend/);
      await t.click('Descend');
      await t.on('play');
    }
    await t.click('Menu');
    await t.click('Abandon this descent');
    await look('confirm');
    await t.click('Abandon');
    await look('summary');
    assert(!faults.length, faults.join('\n'));
    await t.done();
  });
}

test('spoken: a real fight is told completely, in order, once, and before any advice', 25, async () => {
  const t = await visit(SMALL);
  await descend(t, 'e2e spoken');
  // Everything the live region ever says, as a screen reader is handed it: in the order of insertion.
  await t.page.evaluate(() => {
    window.__heard = [];
    new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) window.__heard.push(n.textContent); }).observe(document.querySelector('[role="log"]'), { childList: true });
  });
  const vite = await createDevServer({ root, logLevel: 'error', server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  let hits = 0;
  let warned = 0;
  let turns = 0;
  try {
    const { narrate } = await vite.ssrLoadModule('/src/app/telling.ts');
    for (; turns < 45; turns++) {
      const s = await t.state();
      if (s.phase !== 'play') break;
      // Fight rather than flee: strike when possible, else as usual.
      const a = legalActions(s).find((x) => x.type === 'move' && step(s, x).events.some((e) => e.type === 'strike')) ?? sensible(s, turns);
      const r = step(s, a);
      if (r.state.phase !== 'play' || r.state.floor.index !== s.floor.index) break;
      await t.page.evaluate(() => { window.__heard = []; });
      await t.press('Escape'); await t.press('Escape'); // opening and closing the menu says nothing by itself
      // A warned action needs its second press.
      await t.expectAction(a, async () => { await pressAction(t, a, turns); if (r.state.player.hp < 1) await pressAction(t, a, turns); });
      const heard = await t.page.evaluate(() => window.__heard);
      const lines = narrate(s, r.events, r.state).join(' ');
      if (r.events.some((e) => e.type === 'playerHurt')) hits++;
      const { damage } = previewAction(r.state, { type: 'wait' });
      if (lines) assert(heard[0]?.startsWith(lines), `turn ${turns} is told first and in full: ${JSON.stringify([lines, heard])}`);
      if (damage) assert(/If you wait: You (lose|die)/.test(heard[0]), `turn ${turns}: a blow about to fall is told: ${JSON.stringify(heard)}`);
      else assert(!/If you wait: You (lose|die)/.test(heard.join()), `turn ${turns}: no false alarm`);
      if (damage && r.state.floor.index <= 3) assert(/(Not hurt if you .+|hurts now|A tool may help)\.$/.test(heard[0]), `turn ${turns}: and the way out of it: ${heard[0]}`);
      assert(heard.length <= (lines || /^If you wait/.test(heard[0]) ? 2 : 1), `turn ${turns}: at most the turn and one hint are said, not ${JSON.stringify(heard)}`);
      if (damage) warned++;
    }
  } finally { await vite.close(); }
  assert(turns >= 15 && hits > 0 && warned > 0, `a fight worth the name: ${turns} turns, ${hits} hits, ${warned} warnings`);
  equal(await t.page.evaluate(() => { const e = document.querySelector('[role="log"]'); return [e.getAttribute('aria-live'), e.closest('[inert]') === null, e.childElementCount <= 6]; }), ['polite', true, true], 'the log is live, reachable and short');
  await t.done();
});

for (const zoom of [{ name: 'zoom200-1366', width: 683, height: 384, touch: false, dpr: 2 }, { name: 'zoom200-1280', width: 640, height: 360, touch: false, dpr: 2 }]) {
  test(`browser zoom of 200% on a ${zoom.name.slice(8)} wide screen: everything can still be reached and read`, 40, async () => {
    const t = await visit(zoom, { init: veteran });
    const { page } = t;
    await t.shot('title');
    for (const [name, screen] of [['Codex', 'codex'], ['Ledger', 'records'], ['Settings', 'settings'], ['Stations', 'stations']]) { await t.click(name); await t.on(screen); await t.shot(screen); await t.press('Escape'); await t.on('title'); }
    await t.click('Lessons');
    await t.on('play');
    await t.shot('lesson');
    await t.press('Escape');
    await t.click('End the lessons');
    await t.click(/^Descend/);
    await t.on('lantern');
    await t.shot('lantern');
    await page.fill('#seed', 'e2e zoom');
    await t.click('Descend');
    await t.on('play');
    for (const phase of ['play', 'boon', 'shrine']) {
      await edit(t, `s.phase = '${phase}'; s.floor.index = 9; s.player.ash = 15; s.player.relics = ['mirror_shard', 'far_lens', 'tallow_hands', 'pike', 'second_wick']; s.player.tools = ['flare', 'hook', 'mirror'].map((id) => ({ id, charges: 2, maxCharges: 2 }));
        s.offers = s.phase === 'play' ? [] : ['reapers_arc', 'blind_saint', 'kindling'].map((id) => ({ id, type: 'relic', cost: s.phase === 'shrine' ? 12 : 0 })); if (s.phase === 'shrine') s.floor.shrineStock = s.offers;`);
      await reload(t);
      await resume(t, phase);
      await t.shot(phase);
      if (phase === 'play') { await t.press('Shift+ArrowLeft'); await t.shot('turned'); }
    }
    await t.done();
  });
}

/** How many random events each monkey makes. MONKEY=20000 for a long night. */
const EVENTS = Number(process.env.MONKEY ?? 1200);
const MONKEYS = [{ ...SMALL, seed: 11 }, { ...VIEWPORTS[0], seed: 23 }, { ...VIEWPORTS[1], seed: 37 }, { ...DESK, seed: 53 }];
for (const view of MONKEYS) {
  test(`monkey ${view.seed} at ${view.width}x${view.height}: random keys, touches, resizes, hiding, lost pictures and reloads`, 75, async () => {
    const t = await visit(view, { init: () => {
      // A lost picture, on demand.
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...a) { const gl = real.call(this, kind, ...a); if (kind === 'webgl2' && gl) window.__gl = gl; return gl; };
      let hidden = false;
      Object.defineProperty(document, 'hidden', { get: () => hidden });
      Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible') });
      window.__hide = (v) => { hidden = v; document.dispatchEvent(new Event('visibilitychange')); };
    } });
    const { page } = t;
    let at = view.seed;
    const random = () => { at = (at * 1664525 + 1013904223) >>> 0; return at / 2 ** 32; };
    const any = (list) => list[Math.floor(random() * list.length)];
    const cdp = await t.context.newCDPSession(page);
    const point = () => { const { width, height } = page.viewportSize(); return { x: Math.floor(random() * width), y: Math.floor(random() * height) }; };
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const KEYS = [...DIR_KEYS, ...DIR_KEYS, ...DIR_KEYS, ...WASD, 'f', 'f', 'Space', 'Space', 'Enter', 'Enter', '1', '2', '3', 'x', 't', 'z', 'r', 'Tab', 'Escape', 'Shift+ArrowLeft', 'Shift+ArrowUp', 'q', 'Backspace'];
    const trail = [];
    const does = {
      key: async () => { const k = any(KEYS); trail.push(k); await t.press(k); },
      burst: async () => { for (let i = 0; i < 4; i++) { const k = any(KEYS); trail.push(k); await t.press(k); } },
      click: async () => { const p = point(); const button = random() < 0.2 ? 'right' : 'left'; trail.push(`${button} ${p.x},${p.y}`); await page.mouse.click(p.x, p.y, { button }); },
      // Aimed at something that can be pressed, or the monkey would hardly ever leave a menu.
      press: async () => {
        const list = await page.evaluate(() => [...document.querySelectorAll('button:not(:disabled), summary, [role=switch]')].filter((e) => !e.closest('[inert]') && e.checkVisibility()).map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, name: e.textContent.slice(0, 20) }; }).filter((p) => p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight));
        if (!list.length) return;
        const p = any(list);
        trail.push(`press ${p.name}`);
        if (view.touch) { await touch('touchStart', { x: p.x, y: p.y }); await touch('touchEnd'); } else await page.mouse.click(p.x, p.y);
      },
      swipe: async () => {
        const a = point(), b = random() < 0.5 ? point() : a;
        trail.push(`touch ${a.x},${a.y} to ${b.x},${b.y}`);
        await touch('touchStart', a);
        await touch('touchMove', b);
        if (random() < 0.15) await touch('touchCancel'); else await touch('touchEnd');
      },
      move: async () => { const p = point(); await page.mouse.move(p.x, p.y); },
      resize: async () => { const [width, height] = any([[360, 640], [640, 360], [844, 390], [1024, 600], [700, 700], [320, 480], [view.width, view.height]]); trail.push(`resize ${width}x${height}`); await page.setViewportSize({ width, height }); },
      hide: async () => { trail.push('hide'); await page.evaluate(() => window.__hide(true)); if (random() < 0.5) await t.press(any(KEYS)); await page.evaluate(() => window.__hide(false)); },
      lose: async () => {
        trail.push('lose the picture');
        await page.evaluate(() => { const gl = window.__gl; if (!gl || gl.isContextLost()) return; const ext = gl.getExtension('WEBGL_lose_context');
          // It can only come back after the game was told of the loss and asked for it. A scene that has just ended does not ask.
          gl.canvas.addEventListener('webglcontextlost', (e) => { if (e.defaultPrevented) setTimeout(() => ext.restoreContext(), 60); }, { once: true });
          ext.loseContext();
        });
        await t.press(any(KEYS));
        await page.waitForTimeout(90);
      },
      reload: async () => {
        trail.push('reload');
        // Looked at in the moment the page goes: a key pressed just before may still have been waiting for its turn.
        await page.evaluate(() => window.addEventListener('pagehide', () => { const { state } = window.__vesper; const run = localStorage['vesperstone.run']; sessionStorage.kept = JSON.stringify({ state, run: run ? JSON.parse(run).state : null }); }));
        await reload(t);
        const kept = await page.evaluate(() => JSON.parse(sessionStorage.kept));
        if (kept.state && !kept.state.tutorial && kept.state.station === null) equal(kept.run, kept.state, 'what is on the screen is what is on the disk');
        // A descent that had just ended may have been entered in the ledger in the meantime.
        const now = await t.state();
        if (now || !['dead', 'won'].includes(kept.run?.phase)) equal(now, kept.run, 'a reload keeps the descent exactly');
      },
    };
    const deck = [...Array(34).fill('key'), ...Array(6).fill('burst'), ...Array(12).fill('click'), ...Array(22).fill('press'), ...Array(8).fill('swipe'), ...Array(6).fill('move'), 'resize', 'resize', 'hide', 'lose', 'reload'];
    const vite = await createDevServer({ root, logLevel: 'error', server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
    const seen = new Set();
    let turns = 0;
    try {
      const { validState } = await vite.ssrLoadModule('/src/app/runsave.ts');
      const HOME = { play: 'play', boon: 'boon', path: 'path', shrine: 'shrine' };
      for (let i = 0; i < EVENTS; i++) {
        await does[any(deck)]();
        // A state is an object of its own, so one that was checked before need not cross over again.
        const now = await page.evaluate(() => { const { state } = window.__vesper; const fresh = state !== window.__checked; window.__checked = state; return { screen: window.__vesper.screen, phase: state?.phase, state: fresh ? state : null, settled: window.__vesper.settled, layers: document.querySelectorAll('.layers > *').length, dead: !!document.querySelector('.failure') }; });
        seen.add(now.screen);
        assert(!now.dead, 'the game gave up');
        const { state: s } = now;
        if (s) {
          turns = Math.max(turns, s.stats.turns);
          assert(validState({ ...s, station: null, goal: null }), 'the state is valid');
          assert(s.player.hp >= 0 && s.player.hp <= s.player.maxHp && s.player.oil >= 0 && s.player.oil <= s.player.maxOil && s.player.ash >= 0, 'hearts, oil and ash are within bounds');
        }
        if (now.phase && now.settled && now.screen in HOME) equal(now.screen, now.phase, 'the screen belongs to the phase');
        assert(now.screen === 'play' ? now.layers === 0 : now.layers >= 1, `${now.screen} with ${now.layers} layers`);
      }
      // From wherever it is now, a player can get out and play.
      await page.setViewportSize({ width: view.width, height: view.height });
      await page.waitForFunction(() => window.__vesper.settled);
      for (let i = 0; i < 14 && (await t.screen()) !== 'title'; i++) {
        const screen = await t.screen();
        if (screen === 'pause') await t.click(/^(Save and leave|End the lessons|All stations)$/); else await t.press('Escape');
        await page.waitForFunction(() => window.__vesper.settled);
      }
      equal(await t.screen(), 'title', 'there is always a way back to the title');
      await page.evaluate(() => { delete localStorage['vesperstone.run']; const p = JSON.parse(localStorage['vesperstone.profile']); p.settings = { quality: 'low', motion: 'reduced' }; localStorage['vesperstone.profile'] = JSON.stringify(p); });
      await reload(t);
      await descend(t, 'e2e after the monkey');
      await t.expectAction({ type: 'shutter' }, () => t.press('f'));
      assert(seen.size >= 8, `the monkey saw only ${[...seen]}`);
      await t.done();
    } catch (e) {
      throw new Error(`${e.message}\n  the last events: ${trail.slice(-25).join(' | ')}`, { cause: e });
    } finally { await vite.close(); }
  });
}

test('settings persist and take effect', 21, async () => {
  const t = await visit(DESK);
  await t.click('Settings');
  const board = t.page.getByRole('radiogroup', { name: 'Board view' });
  const flat = board.getByRole('radio', { name: 'Flat' });
  equal(await board.getByRole('radio', { name: '3D' }).isChecked(), true, 'new profiles see the cathedral in 3D');
  await flat.click();
  await t.page.locator('#set-music').fill('0.25');
  await t.page.locator('#set-textScale').fill('1.5');
  await t.page.locator('#set-contrast').click();
  await t.page.getByRole('radio', { name: 'Reduced' }).click();
  await t.page.getByRole('radio', { name: 'Always' }).click();
  await reload(t);
  const read = () => t.page.evaluate(() => ({ cls: document.documentElement.className, scale: getComputedStyle(document.documentElement).getPropertyValue('--scale') }));
  const now = await read();
  assert(/contrast/.test(now.cls) && /still/.test(now.cls) && /with-pad/.test(now.cls) && now.scale === '1.5', `settings were lost: ${JSON.stringify(now)}`);
  await t.click('Settings');
  equal(await t.page.locator('#set-music').inputValue(), '0.25', 'music volume');
  equal(await flat.isChecked(), true, 'flat view survives a reload');
  await t.shot('large-settings');
  await t.press('Escape');
  await descend(t, 'e2e large');
  await t.shot('large-play');
  const before = await t.state();
  const tileSizes = async () => [await t.point({ x: 1, y: 1 }), await t.point({ x: 1, y: before.floor.height - 2 })].map((p) => p.size);
  const [back, front] = await tileSizes();
  equal(back, front, 'the saved flat board keeps square tiles of equal size');
  await t.press('Escape');
  await t.click('Settings');
  await board.getByRole('radio', { name: '3D' }).click();
  await t.press('Escape');
  await t.press('Escape');
  await t.on('play');
  const [far, near] = await tileSizes();
  assert(near > far, 'the current board switches to perspective');
  equal(await t.state(), before, 'changing the view takes no turn');
  await t.done();
});

test('settings on a small touch screen at large text size', 18, async () => {
  const small = await visit(VIEWPORTS[0], { init: () => { localStorage['vesperstone.profile'] = JSON.stringify({ version: 2, tutorialAsked: true, settings: { textScale: 1.5, contrast: true } }); } });
  await small.shot('large-title');
  await small.click('Settings');
  const view = small.page.getByRole('radio', { name: 'Flat' });
  await view.tap();
  equal(await view.isChecked(), true, 'flat view can be selected on a small touch screen');
  await small.shot('large-settings', true);
  await small.page.getByRole('radio', { name: '3D' }).tap();
  await small.click('Done');
  await descend(small, 'e2e large');
  await small.press('Shift+ArrowLeft');
  await small.shot('large-play');
  await small.done();
});

test('the operating system can ask for reduced motion, and then nothing moves by itself', 15, async () => {
  const t = await visit(DESK, { reducedMotion: 'reduce' });
  assert(await t.page.evaluate(() => document.documentElement.classList.contains('still')), 'reduced motion is respected');
  /** Nothing on the page moves by itself, and two pictures of the scene taken at different times are the same. */
  const still = async (where, most = 0.0005) => {
    const moving = await t.page.evaluate(() => document.getAnimations().filter((a) => !a.effect.target.closest('.banner') && a.effect.getComputedTiming().activeDuration > 20).map((a) => a.effect.target.className));
    equal(moving, [], `${where}: moves by itself`);
    const shots = [];
    await t.page.waitForFunction(() => window.__vesper.ready);
    // The next turn can be played before the light of the last one has quite faded. That is the turn's doing and may end
    // first. The scene counts at most a tenth of a second for a frame, however long it took, and so does this.
    await t.page.evaluate(async () => {
      let last = performance.now();
      for (let faded = 0; faded < 1000;) {
        const now = await new Promise((r) => requestAnimationFrame(r));
        faded += Math.min(100, Math.max(0, now - last));
        last = now;
      }
    });
    for (let i = 0; i < 2; i++) {
      await t.page.waitForFunction(() => window.__vesper.ready);
      await drawOnce(t.page);
      shots.push((await t.page.screenshot({ scale: 'css', style: '.banner { visibility: hidden !important; }' })).toString('base64'));
      await t.page.waitForTimeout(600);
    }
    const apart = await t.page.evaluate(async (list) => {
      const [a, b] = await Promise.all(list.map(async (b64) => {
        const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
        const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
        c.drawImage(img, 0, 0);
        return c.getImageData(0, 0, img.width, img.height).data;
      }));
      let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
      return n / (a.length / 4);
    }, shots);
    assert(apart < most, `${where}: ${(apart * 100).toFixed(2)}% of the picture changed by itself`);
  };
  await still('title');
  await t.click('Settings');
  await still('settings');
  await t.press('Escape');
  await descend(t, 'e2e still');
  // On the board the living still breathe, a third as deep as usual.
  await still('board', 0.0005);
  await t.expectAction({ type: 'shutter' }, () => t.press('f'));
  await still('board after a turn', 0.0005);
  await edit(t, "s.phase = 'won'; s.enemies = []; s.floor.index = 12; s.ending = 'dawn';");
  await reload(t);
  await resume(t, 'summary');
  await still('ending');
  await t.done();
});

test('damaged saves are explained, set aside and survived', 25, async () => {
  const t = await visit(DESK);
  await t.page.evaluate(() => { localStorage['vesperstone.run'] = '{"version":1,"state":{"phase":'; localStorage['vesperstone.profile'] = '\u0000garbage'; });
  await reload(t);
  assert(await t.page.getByRole('status').isVisible(), 'the player is told');
  await t.shot('damaged');
  equal(await t.page.evaluate(() => localStorage['vesperstone.profile.unreadable']), '\u0000garbage', 'the old text is kept');
  await descend(t);
  await edit(t, 's.player.x = 900;');
  await reload(t);
  assert((await t.page.getByRole('button', { name: /^Continue/ }).count()) === 0, 'an impossible run is not offered');
  await t.done();
  const blocked = await visit(DESK, { init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } }); } });
  await descend(blocked);
  await blocked.expectAction({ type: 'shutter' }, () => blocked.press('f'));
  await blocked.done();
});

for (const view of [VIEWPORTS[4], VIEWPORTS[2]]) test(`the end at ${view.name}: what killed, what was new and what to try stand there without scrolling, and one press goes down again`, 25, async () => {
  const t = await visit(view);
  const whole = async (where, ...parts) => {
    const cut = await t.page.evaluate((list) => {
      const body = document.querySelector('.summary .sheet-body');
      const row = document.querySelector('.summary .row').getBoundingClientRect();
      const { top } = body.getBoundingClientRect();
      return list.filter((q) => { const r = document.querySelector(`.summary ${q}`)?.getBoundingClientRect(); return !r || r.top < top - 1 || r.bottom > (q.startsWith('.btn') ? innerHeight : row.top + 4); });
    }, parts);
    equal(cut, [], `${where}: cannot be seen without scrolling`);
  };
  // The first death: everything is new, and the next deed is far.
  await descend(t, 'e2e first end');
  await edit(t, `const p = s.player; p.hp = 1; p.relics = ['pike', 'lever', 'afterglow', 'backdraft', 'held_breath'];
    s.floor.index = 3; s.stats.turns = 214; s.stats.kills = 17;
    s.enemies = [{ id: s.nextId++, kind: 'saintB', x: p.x + 1, y: p.y, hp: 1, maxHp: 1, dir: 0, data: {}, windup: { tiles: [{ x: p.x, y: p.y }], damage: 1 } }]; p.shutterOpen = false; s.floor.lights = [];`);
  await t.page.evaluate(() => { const run = JSON.parse(localStorage['vesperstone.run']); run.met = ['husk', 'lurcher', 'cantor', 'saintB']; run.deepest = 2; localStorage['vesperstone.run'] = JSON.stringify(run); });
  await reload(t);
  await resume(t);
  const { player } = await t.state();
  await t.press('Space');
  await t.page.locator('.fc-hint', { hasText: 'This costs your last heart' }).waitFor();
  await drawOnce(t.page); // a press made before the warning could be seen does not count
  await t.press('Space');
  await t.on('summary');
  await t.shot('end-death');
  await whole('death', '.fate', '.counsel', '.unlocked', '.to-try', '.btn.primary');
  assert(/Next time/.test(await t.page.locator('.counsel').innerText()), 'it says what to do');
  assert(/deepest floor yet/.test(await t.page.locator('.unlocked').innerText()), 'and what was new');
  await t.page.waitForTimeout(600);
  await t.press('Enter');
  await t.on('play');
  const again = await t.state();
  equal([again.floor.index, again.player.lantern, again.player.relics, again.vigil], [1, player.lantern, [], 0], 'one press, and a new descent has begun');
  assert(again.seed !== 'e2e first end', 'in other rooms');
  for (const ending of ['dawn', 'dusk']) {
    await edit(t, `s.phase = 'won'; s.enemies = []; s.floor.index = 12; s.stats.turns = 1480; s.stats.kills = 90; s.ending = '${ending}';`);
    await t.page.evaluate(() => {
      const p = JSON.parse(localStorage['vesperstone.profile']);
      p.told = ['descent', 'lamplighter', 'sexton', 'drop', 'waterline', 'pair', 'untouched', 'farside', 'dusk'];
      localStorage['vesperstone.profile'] = JSON.stringify(p);
      const run = JSON.parse(localStorage['vesperstone.run']); run.met = ['drownedSun']; run.deepest = 11; localStorage['vesperstone.run'] = JSON.stringify(run);
    });
    await reload(t);
    await resume(t, 'summary');
    await t.page.waitForTimeout(600);
    await t.shot(`end-${ending}`);
    await whole(ending, '.ending', '.fate', '.unlocked', '.btn.primary');
    if (ending === 'dawn') await whole(ending, '.to-try');
    await t.press('Enter');
    await t.on('play');
  }
  await t.done();
});

test('progress is taken out as a text on one device and joined with what is on another', 20, async () => {
  const a = await visit(VIEWPORTS[4]);
  await descend(a, 'e2e carried');
  await a.expectAction({ type: 'shutter' }, () => a.page.locator('.verbs').getByText('Shutter').tap());
  const far = await a.state();
  await a.page.evaluate(() => { const p = JSON.parse(localStorage['vesperstone.profile']); p.totals.braziers = 40; p.stations = { rest: 7 }; p.killsByKind = { husk: 12 }; localStorage['vesperstone.profile'] = JSON.stringify(p); });
  await reload(a);
  await a.click('Settings');
  await a.click('Carry progress');
  await a.on('carry');
  const text = await a.page.getByLabel('Your progress as a text').inputValue();
  assert(/^VESPERSTONE-1\./.test(text), 'a text that says what it is');
  await a.done();

  const b = await visit(DESK);
  await descend(b, 'e2e at home');
  await b.expectAction({ type: 'wait' }, () => b.press('Space'));
  const home = await b.state();
  // In the middle of a descent it can be taken out, but not brought in.
  await b.press('Escape');
  await b.click('Settings');
  await b.click('Carry progress');
  equal(await b.page.getByLabel('Text to bring in').count(), 0, 'not while playing');
  await b.press('Escape');
  await b.press('Escape');
  await b.click('Save and leave');
  await b.page.evaluate(() => { const p = JSON.parse(localStorage['vesperstone.profile']); p.totals.braziers = 3; p.stations = { rest: 5 }; p.settings.music = 0.2; localStorage['vesperstone.profile'] = JSON.stringify(p); });
  await reload(b);
  const bring = async (what) => {
    await b.click('Settings');
    await b.click('Carry progress');
    await b.page.getByLabel('Text to bring in').fill(what);
    await b.click('Bring it in');
  };
  const kept = () => b.page.evaluate(() => { const p = JSON.parse(localStorage['vesperstone.profile']); return [p.totals.braziers, p.stations, p.killsByKind, p.settings.music]; });
  await bring(text.slice(0, -40));
  await b.page.getByText('This text is not whole').waitFor();
  equal(await kept(), [3, { rest: 5 }, {}, 0.2], 'nothing came of it');
  await b.press('Escape');
  await b.press('Escape');
  await bring(text);
  await b.on('confirm');
  await b.click('Keep mine');
  await b.page.getByText('the better one was kept').waitFor();
  equal(await kept(), [40, { rest: 5 }, { husk: 12 }, 0.2], 'the better of both, and the settings of this device');
  await b.shot('carry-joined');
  await b.press('Escape');
  await b.press('Escape');
  await b.on('title');
  await resume(b);
  equal(await b.state(), home, 'the descent here was kept');
  await b.press('Escape');
  await b.click('Save and leave');
  await bring(text);
  await b.on('confirm');
  await b.click('Take the other');
  await b.press('Escape');
  await b.press('Escape');
  await b.on('title');
  await resume(b);
  equal(await b.state(), far, 'the other one goes on here');
  equal(await b.page.evaluate(() => JSON.parse(localStorage['vesperstone.profile']).history.map((r) => [r.seed, r.left])), [['e2e-at-home', true]], 'and the one that was here is in the ledger');
  await b.done();
});

/** The stair above the first floor with this rule that a descent of the game itself leads to. */
function aboveRule(s, rule) {
  for (let n = 0; n < 400; n++) {
    for (let index = 4; index < 11; index++) {
      const at = { ...s, seed: `strange${n}`, phase: 'path', floor: { ...s.floor, index, boss: false }, offers: [{ id: 'moths', type: 'omen', cost: 0 }] };
      if (step(at, { type: 'choose', index: 0 }).state.floor.rule === rule) return at;
    }
  }
  throw new Error(`no descent leads to a floor of ${rule}`);
}
for (const view of [VIEWPORTS[2], VIEWPORTS[4], VIEWPORTS[1], VIEWPORTS[0]]) test(`floors with a light of their own at ${view.name}: the rule is told on arrival and stays readable`, 20, async () => {
  const t = await visit(view);
  await descend(t, 'e2e rule');
  const s = await t.state();
  for (const [id, { name, text }] of Object.entries(FLOOR_RULES)) {
    await edit(t, `Object.assign(s, ${JSON.stringify(aboveRule(s, id))});`);
    await reload(t);
    await resume(t, 'path');
    await t.expectAction({ type: 'choose', index: 0 }, () => t.press('Enter'));
    await t.on('play');
    const banner = t.page.locator('.banner', { hasText: name });
    await banner.waitFor();
    assert((await banner.innerText()).includes(text), `${name}: the rule is told on arrival`);
    const line = t.page.locator('.tide', { hasText: text });
    await line.waitFor();
    const seen = () => line.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const top = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)[0];
      const rest = [...document.querySelectorAll('.pad, .verbs, .forecast')].filter((x) => x.checkVisibility()).map((x) => x.getBoundingClientRect());
      return { inside: r.width > 40 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && e.scrollWidth <= e.clientWidth + 1, over: rest.some((x) => x.left < r.right && x.right > r.left && x.top < r.bottom && x.bottom > r.top), top: !!top };
    });
    const { inside, over, top } = await seen();
    assert(inside && !over && top, `${name}: the rule can be read: ${JSON.stringify({ inside, over, top })}`);
    await t.shot(`rule-${id}`);
  }
  await t.done();
});

test('a descent begun under the rules of before is taken up, and what has changed is said', 20, async () => {
  const read = (name) => JSON.parse(readFileSync(new URL(`../unit/fixtures/${name}.json`, import.meta.url), 'utf8'));
  const saves = { ...read('old-saves-3'), ...read('old-saves-2'), ...read('old-saves') };
  const t = await visit(VIEWPORTS[4]);
  for (const [name, said, screen] of [
    ['the Sexton, hurt', /The rules have changed since you left your descent\. It goes on under the new ones\.$/, 'play'],
    ['vigil 5, floor 5', /free of its vigil\. An ending still counts for vigil 5\.$/, 'play'],
    ['vigil 2, floor 3', /under the new ones\.$/, 'play'],
    ['vigil 4, the Sexton', /free of its vigil\. An ending still counts for vigil 4\.$/, 'play'],
    ['vigil 6, floor 2', /free of its vigil\. An ending still counts for vigil 6\.$/, 'play'],
    ['a second boon on offer', /under the new ones\.$/, 'boon'],
  ]) {
    await t.page.evaluate((text) => { localStorage['vesperstone.run'] = text; }, JSON.stringify(saves[name]));
    await reload(t);
    const word = t.page.getByRole('status').filter({ hasText: 'The rules have changed' });
    assert(said.test((await word.innerText()).trim()), `${name}: ${await word.innerText()}`);
    if (screen === 'play') await t.shot(`old-rules-${saves[name].state.floor.index}`);
    await resume(t, screen);
    equal((await t.state()).player, saves[name].state.player, `${name}: the player is where they were`);
    if (screen === 'boon') {
      equal(await t.page.locator('.offer-card .cost').count(), 0, 'no price is shown');
      const next = step(await t.state(), { type: 'choose', index: 0 }).state;
      equal(next.player.ash, saves[name].state.player.ash, 'none is to be taken');
      await t.page.locator('.offer-card').first().click();
      await t.on(next.phase);
      equal(await t.state(), next, 'and none is');
    } else {
      // Whichever does not cost the last heart: that would ask first.
      const s = await t.state();
      const type = ['wait', 'shutter'].find((k) => step(s, { type: k }).state.phase === 'play');
      await t.expectAction({ type }, () => t.page.locator('.verbs').getByText(type === 'wait' ? 'Wait' : 'Shutter').tap());
    }
    await reload(t);
    equal(await word.count(), 0, `${name}: said once`);
  }
  await t.done();
});

/** How much there is to see on the board or behind the title: the spread of brightness over the middle of the page. */
async function picture(t) {
  await t.page.waitForFunction(() => window.__vesper.ready);
  await drawOnce(t.page);
  const shot = (await t.page.screenshot({ scale: 'css' })).toString('base64');
  return t.page.evaluate(async (b64) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
    const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
    c.drawImage(img, 0, 0);
    const { data } = c.getImageData(img.width * 0.3, img.height * 0.3, img.width * 0.4, img.height * 0.4);
    const light = [];
    for (let i = 0; i < data.length; i += 4) light.push(data[i] + data[i + 1] + data[i + 2]);
    const mean = light.reduce((a, b) => a + b, 0) / light.length;
    return Math.sqrt(light.reduce((a, b) => a + (b - mean) ** 2, 0) / light.length);
  }, shot);
}

test('robust: the picture is lost and comes back, on the title, in the middle of a turn and at the end', 20, async () => {
  const t = await visit(SMALL, { init: () => {
    localStorage['vesperstone.profile'] ??= JSON.stringify({ version: 2, tutorialAsked: true, settings: { quality: 'low', motion: 'full' } });
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...a) { const gl = real.call(this, kind, ...a); if (kind === 'webgl2' && gl) window.__gl = gl; return gl; };
  } });
  const lose = () => t.page.evaluate(() => { window.__lost = window.__gl.getExtension('WEBGL_lose_context'); window.__lost.loseContext(); });
  const restore = () => t.page.evaluate(() => new Promise((done) => { window.__gl.canvas.addEventListener('webglcontextrestored', () => setTimeout(done), { once: true }); window.__lost.restoreContext(); }));
  const again = async (where, before) => {
    const after = await picture(t);
    assert(after > before / 2, `${where}: the picture came back: ${after.toFixed(1)}, before ${before.toFixed(1)}`);
  };
  let before = await picture(t);
  await lose();
  await restore();
  await again('title', before);
  await descend(t, 'e2e lost');
  before = await picture(t);
  let s = await t.state();
  // Turns are played while there is no picture at all.
  await t.press('f');
  await lose();
  for (const key of ['Space', 'f', 'Space']) await t.press(key);
  for (const a of [{ type: 'shutter' }, { type: 'wait' }, { type: 'shutter' }, { type: 'wait' }]) s = step(s, a).state;
  await t.page.waitForFunction((n) => window.__vesper.settled && window.__vesper.state.stats.turns >= n, s.stats.turns);
  equal(await t.state(), s, 'turns without a picture count');
  await restore();
  await again('board', before);
  await t.expectAction({ type: 'wait' }, () => t.press('Space'));
  await edit(t, "s.phase = 'won'; s.enemies = []; s.floor.index = 12; s.ending = 'dawn';");
  await reload(t);
  await resume(t, 'summary');
  before = await picture(t);
  await lose();
  await restore();
  await again('ending', before);
  await t.click('Title');
  await t.on('title');
  await t.done();
});

test('robust: a page hidden in the middle of an animation goes on where it was', 10, async () => {
  const t = await visit(SMALL, { init: () => {
    localStorage['vesperstone.profile'] ??= JSON.stringify({ version: 2, tutorialAsked: true, settings: { quality: 'low', motion: 'full' } });
    // A hidden page gets no frames, as in a real browser.
    let hidden = false;
    const waiting = [];
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => (hidden ? waiting.push(f) : real((now) => (hidden ? waiting.push(f) : f(now))));
    Object.defineProperty(document, 'hidden', { get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { get: () => (hidden ? 'hidden' : 'visible') });
    window.__hide = (v) => { hidden = v; document.dispatchEvent(new Event('visibilitychange')); if (!v) waiting.splice(0).forEach((f) => real(f)); };
  } });
  await descend(t, 'e2e hidden');
  let s = await t.state();
  await t.page.evaluate(() => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f', bubbles: true })); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true })); window.__hide(true); });
  s = step(s, { type: 'shutter' }).state;
  assert(!(await t.page.evaluate(() => window.__vesper.settled)), 'hidden while something moved and a key waited');
  equal(await t.page.evaluate(() => JSON.parse(localStorage['vesperstone.run']).state), s, 'what was done is on the disk already');
  await t.page.waitForTimeout(1500); // the clock goes on without the page
  await t.page.evaluate(() => window.__hide(false));
  s = step(s, { type: 'wait' }).state;
  await t.page.waitForFunction((n) => window.__vesper.settled && window.__vesper.state.stats.turns >= n, s.stats.turns);
  equal(await t.state(), s, 'the key that waited counts once');
  await t.expectAction({ type: 'shutter' }, () => t.press('f'));
  await t.done();
});

test('robust: two tabs on one descent, which belongs to the tab that played last', 15, async () => {
  const a = await visit(SMALL);
  await descend(a, 'e2e tabs');
  await a.expectAction({ type: 'shutter' }, () => a.press('f'));
  const b = await a.also();
  await resume(b);
  // A browser gives no frames to a window that is covered, so the one that is used or waited for comes to the front.
  const front = (which) => which.page.bringToFront();
  equal(await a.screen(), 'play', 'looking at it elsewhere disturbs nobody');
  const s = await b.expectAction({ type: 'wait' }, () => b.press('Space'));
  await front(a);
  await a.on('title');
  assert(await a.page.getByText('went on in another tab').isVisible(), 'the first tab says why it stepped back');
  await resume(a);
  equal(await a.state(), s, 'and takes the descent up as it stands');
  await a.expectAction({ type: 'shutter' }, () => a.press('f'));
  await front(b);
  await b.on('title');
  // What one tab wins the other does not lose, and an ended descent stays ended.
  await b.click('Settings');
  await b.page.locator('#set-contrast').click();
  await b.press('Escape');
  await front(a);
  await a.click('Menu');
  await a.click('Abandon this descent');
  await a.click('Abandon');
  await a.on('summary');
  await front(b);
  await b.page.waitForFunction(() => ![...document.querySelectorAll('.title button')].some((e) => /^Continue/.test(e.textContent)));
  await b.click('Settings');
  // Browsers tell the other tab a moment later, and a covered one gets no frames to look with.
  for (const on of [false, true]) {
    await b.page.locator('#set-contrast').click();
    await a.page.waitForFunction((want) => document.documentElement.classList.contains('contrast') === want, on, { polling: 50 });
  }
  const kept = await a.page.evaluate(() => { const p = JSON.parse(localStorage['vesperstone.profile']); return [p.history.length, p.settings.contrast, localStorage['vesperstone.run'] ?? null, document.documentElement.classList.contains('contrast')]; });
  equal(kept, [1, true, null, true], 'one entry in the ledger, the setting kept in both, no descent left');
  await b.done();
  await a.done();
});

test('robust: a disk that fills up is told once, and what was on it is still read', 12, async () => {
  const t = await visit(SMALL, { init: () => {
    const real = Storage.prototype.setItem;
    window.__full = sessionStorage.full === 'yes';
    Storage.prototype.setItem = function (k, v) { if (window.__full && this === localStorage) throw new DOMException('full', 'QuotaExceededError'); real.call(this, k, v); };
  } });
  await descend(t, 'e2e full');
  const kept = await t.expectAction({ type: 'shutter' }, () => t.press('f'));
  await t.page.evaluate(() => { sessionStorage.full = 'yes'; window.__full = true; });
  await t.expectAction({ type: 'wait' }, () => t.press('Space'));
  assert(/no longer lets the game save/.test(await t.page.locator('.tip').innerText()), 'the player is told');
  await t.expectAction({ type: 'shutter' }, () => t.press('f'));
  await t.press('Escape');
  await t.click('Save and leave');
  await resume(t);
  equal((await t.state()).stats.turns, kept.stats.turns + 2, 'this page still knows it all');
  await reload(t);
  assert(await t.page.getByText('may not save anything here').isVisible(), 'told at the start as well');
  await resume(t);
  equal(await t.state(), kept, 'the last turn that was saved');
  await t.expectAction({ type: 'wait' }, () => t.press('Space'));
  await t.done();
});

/** Two ways to play without pointing. Both only have directions, a yes, a no and a menu. */
const HANDS = {
  keyboard: { dir: (t, d) => t.press(DIR_KEYS[d]), yes: (t) => t.press('Enter'), no: (t) => t.press('Escape'), menu: (t) => t.press('Escape') },
  gamepad: {
    async push(t, ...buttons) {
      const set = (on) => t.page.evaluate(([list, v]) => new Promise((done) => {
        for (const b of list) window.__pad.buttons[b].pressed = v;
        requestAnimationFrame(() => requestAnimationFrame(done));
      }), [buttons, on]);
      await set(true);
      await set(false);
    },
    dir: (t, d) => HANDS.gamepad.push(t, [12, 15, 13, 14][d]), yes: (t) => HANDS.gamepad.push(t, 0), no: (t) => HANDS.gamepad.push(t, 1), menu: (t) => HANDS.gamepad.push(t, 9),
  },
};
for (const [name, hand] of Object.entries(HANDS)) {
  test(`${name} alone: every screen can be reached, used and left, and the focus is always seen`, 45, async () => {
    const t = await visit(SMALL, { init: () => {
      if (!localStorage['vesperstone.profile']) localStorage['vesperstone.profile'] = JSON.stringify({ version: 2, tutorialAsked: true, seenEnemies: ['husk', 'moth'], readInscriptions: ['c1'], totals: { deepest: 12, runs: 2 }, settings: { quality: 'low', motion: 'reduced' } });
      const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
      window.__pad = pad;
      navigator.getGamepads = () => [pad];
    } });
    const { page } = t;
    /** The ring is drawn, on the page, and not under something else. */
    const seen = async (where) => {
      const fault = await page.evaluate(() => {
        const e = document.activeElement;
        if (window.__vesper.screen === 'play' && e.matches('.board')) return null; // the board has its own marks, and is where the focus is when nothing else shows it
        if (!e || e === document.body) return 'nothing has the focus';
        const s = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        const what = `"${e.textContent.trim().slice(0, 30) || e.id}"`;
        if (s.outlineStyle === 'none' || parseFloat(s.outlineWidth) < 2) return `${what} has no ring`;
        if (r.bottom < 1 || r.top > innerHeight - 1 || r.right < 1 || r.left > innerWidth - 1) return `${what} is off the page`;
        const x = Math.min(innerWidth - 1, Math.max(0, r.x + r.width / 2));
        const y = Math.min(innerHeight - 1, Math.max(0, r.y + Math.min(r.height, 60) / 2));
        const top = document.elementFromPoint(x, y);
        return e.contains(top) || top?.contains(e) ? null : `${what} is under ${top?.className}`;
      });
      assert(!fault, `${where}: ${fault}`);
    };
    /** Bring the focus to a button by its words, a direction at a time, the way it lies. */
    const pick = async (words) => {
      const tried = [];
      for (let i = 0; i < 90; i++) {
        const way = await page.evaluate((src) => {
          const is = new RegExp(src);
          const words = (e) => (e.getAttribute('aria-label') ?? e.textContent).trim();
          const at = document.activeElement;
          if (at.matches('button, input, summary, [role=switch], [role=radio]') && is.test(words(at))) return 'there';
          const goal = [...document.querySelectorAll('.layers > :last-child :is(button, input, summary)')].find((e) => is.test(words(e)) && !e.disabled && e.checkVisibility());
          if (!goal) return null;
          const a = at.getBoundingClientRect(), b = goal.getBoundingClientRect();
          return { dx: b.x + b.width / 2 - a.x - a.width / 2, dy: b.y + b.height / 2 - a.y - a.height / 2, was: words(at).slice(0, 25) };
        }, words.source);
        if (way === 'there') { await seen(`${words}`); return; }
        assert(way, `there is no ${words} on ${await t.screen()}`);
        tried.push(way.was);
        // Mostly towards it, down or up first; now and then the other way round, for whatever lies askew.
        const upright = Math.abs(way.dy) > 8 && (i % 3 !== 2 || Math.abs(way.dx) < 8);
        await hand.dir(t, upright ? (way.dy > 0 ? 2 : 0) : way.dx > 0 ? 1 : 3);
        await seen(`on the way to ${words}`);
      }
      throw new Error(`${words} cannot be reached: ${tried.slice(-12).join(' > ')}`);
    };
    const choose = async (words, screen) => { await pick(words); await hand.yes(t); if (screen) await t.on(screen); };
    const leave = async (to) => { await hand.no(t); await t.on(to); await seen(`back on ${to}`); };

    await hand.dir(t, 2);
    await choose(/^Codex/, 'codex');
    for (const tab of [/^Tools/, /^Relics/]) await choose(tab);
    await leave('title');
    await choose(/^Ledger/, 'records');
    await choose(/^Daily/);
    await leave('title');
    await choose(/^Credits/, 'credits');
    await leave('title');
    await choose(/^Settings/, 'settings');
    const volume = () => page.locator('#set-music').inputValue();
    for (let i = 0; i < 20 && !(await page.evaluate(() => document.activeElement.id === 'set-music')); i++) { await hand.dir(t, 2); await seen('settings'); }
    equal(await page.evaluate(() => document.activeElement.id), 'set-music', 'the slider was reached');
    const loud = Number(await volume());
    await hand.dir(t, 3);
    assert(Number(await volume()) < loud, 'a slider moves');
    await hand.dir(t, 1);
    equal(Number(await volume()), loud, 'and moves back');
    await choose(/^Reduced/);
    equal(await page.evaluate(() => JSON.parse(localStorage['vesperstone.profile']).settings.motion), 'reduced', 'a choice is made');
    await choose(/^Change keys/, 'keys');
    await leave('settings');
    await leave('title');
    await choose(/^Stations/, 'stations');
    await choose(/^2\. /, 'play');
    await hand.menu(t);
    await t.on('pause');
    await choose(/^All stations/, 'stations');
    await leave('title');
    await choose(/^Lessons/, 'play');
    await hand.menu(t);
    await t.on('pause');
    await choose(/^End the lessons/, 'title');
    await choose(/^Descend/, 'lantern');
    await choose(/^Descend/, 'play');
    await hand.menu(t);
    await t.on('pause');
    await choose(/^Codex/, 'codex');
    await leave('pause');
    await leave('play');

    const stage = async (change, screen) => { await edit(t, change); await reload(t); await hand.dir(t, 2); await choose(/^Continue/, screen); await seen(screen); };
    await stage("s.phase = 'boon'; s.player.ash = 0; s.offers = [{ id: 'pike', type: 'relic', cost: 0 }, { id: 'flare', type: 'tool', cost: 0 }];", 'boon');
    await choose(/Flare/, 'path');
    await seen('path');
    await hand.yes(t);
    await t.on('play');
    equal((await t.state()).player.tools[0].id, 'flare', 'the second offer was taken, not the first');
    const stock = "[{ id: 'heal', type: 'heal', cost: 5 }, { id: 'salt', type: 'tool', cost: 7 }]";
    await stage(`s.phase = 'shrine'; s.player.ash = 9; s.player.hp = 2; s.offers = ${stock}; s.floor.shrineStock = ${stock};`, 'shrine');
    await choose(/Mend/);
    await t.on('shrine');
    await choose(/^Leave/, 'play');
    await stage("s.phase = 'won'; s.enemies = []; s.floor.index = 12; s.ending = 'dawn';", 'summary');
    await choose(/^Title/, 'title');
    await choose(/^Descend/, 'lantern');
    await choose(/^Descend/, 'play');
    await hand.menu(t);
    await choose(/^Abandon this descent/, 'confirm');
    await leave('pause');
    await choose(/^Abandon this descent/, 'confirm');
    await choose(/^Abandon/, 'summary');
    await leave('title');
    await t.done();
  });
}

test('keyboard focus: never lost, never trapped', 10, async () => {
  const t = await visit(DESK);
  for (let i = 0; i < 12; i++) {
    await t.press('ArrowDown');
    assert(await t.page.evaluate(() => document.activeElement?.tagName === 'BUTTON'), 'arrows keep a button focused');
  }
  await t.click('Settings');
  const inside = new Set();
  for (let i = 0; i < 30; i++) {
    await t.press('Tab');
    inside.add(await t.page.evaluate(() => (document.activeElement === document.body ? 'body' : document.activeElement?.closest('.screen')?.className ?? 'elsewhere')));
  }
  assert(![...inside].some((c) => /title|elsewhere/.test(c)), `focus went behind the dialog: ${[...inside]}`);
  await t.press('Escape');
  equal(await t.page.evaluate(() => document.activeElement?.textContent), 'Settings', 'focus returns to where it was');
  await t.done();
});

const offlineReady = (t) => t.page.waitForFunction(() => document.documentElement.dataset.offline === 'ready');
test('offline: plays without a network, and an update is never hidden', 9, async () => {
  const t = await visit(DESK);
  await offlineReady(t);
  await t.context.setOffline(true);
  await reload(t);
  await descend(t, 'e2e offline');
  await t.context.setOffline(false);
  rewrite = (path, body) => (path.endsWith('/') ? Buffer.from(String(body).replace('<title>Vesperstone', '<title>Vesperstone (updated)')) : body);
  try {
    await reload(t);
    equal(await t.page.title(), 'Vesperstone (updated)', 'the newest page wins as soon as there is a network');
  } finally { rewrite = (_path, body) => body; }
  await t.context.close();
});

test('offline: a copy that is not whole is never used, and an old one stays until the new one is', 14, async () => {
  const t = await visit(DESK);
  await offlineReady(t);
  const keys = () => t.page.evaluate(() => caches.keys());
  const [first] = await keys();
  equal((await keys()).length, 1, 'one copy is kept');
  // The next build: other names, and at first one of its files cannot be had.
  const renamed = (text) => String(text).replace(/(assets\/index-)[\w-]{8}(\.(?:js|css))/g, '$1NEWBUILD$2');
  let missing = true;
  rewrite = (path, body) => (path.endsWith('/') ? Buffer.from(renamed(body).replace('<title>Vesperstone', '<title>Vesperstone (updated)')) : body);
  alias = (path) => {
    if (!path.includes('NEWBUILD')) return path;
    if (missing && path.endsWith('.css')) return '/none';
    return readdirSync(join(dist, 'assets')).map((f) => `/assets/${f}`).find((f) => f.endsWith(path.slice(path.lastIndexOf('.'))));
  };
  try {
    const css = t.page.waitForResponse((r) => r.url().endsWith('NEWBUILD.css') && r.status() === 404);
    await t.page.reload();
    await css;
    await t.page.waitForFunction(() => window.__vesper?.screen === 'title');
    // Ask for the copy again and wait for the worker's answer to a second question, so that the first is surely done.
    await t.page.evaluate(async () => { const reg = await navigator.serviceWorker.ready; const files = [...document.querySelectorAll('script[src], link[href]')].map((e) => e.src || e.href); reg.active.postMessage({ files: [location.href, ...files] }); });
    await t.page.evaluate(async () => {
      for (;;) {
        const names = (await caches.keys()).filter((n) => n.startsWith('vesperstone:'));
        const marked = [];
        for (const n of names) if (await (await caches.open(n)).match('./whole')) marked.push(n);
        if (names.length > 1 && marked.length === 1) return;
        await new Promise((r) => { setTimeout(r, 20); });
      }
    });
    assert(!(await t.page.evaluate(() => document.documentElement.dataset.offline)), 'nothing is promised');
    await t.context.setOffline(true);
    await reload(t);
    assert(!(await t.page.title()).includes('updated'), 'the old build opens, whole');
    assert(await t.page.evaluate(() => getComputedStyle(document.body).overflow === 'hidden'), 'with its style');
    await t.context.setOffline(false);
    missing = false;
    await reload(t);
    await offlineReady(t);
    const after = await keys();
    assert(after.length === 1 && after[0] !== first, 'the new copy has replaced the old one');
    await t.context.setOffline(true);
    await reload(t);
    assert((await t.page.title()).includes('updated'), 'the new build opens without a network');
  } finally { rewrite = (_path, body) => body; alias = (path) => path; }
  await t.context.close();
});

test('a sideways swipe never leaves the page', 20, async () => {
  const t = await visit({ width: 700, height: 700, touch: true });
  const { page } = t;
  const cdp = await t.context.newCDPSession(page);
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  // The browser decides before any script runs, so this has to hold for every element.
  const loose = () => page.evaluate(() => [...document.querySelectorAll('body, body *')].filter((e) => e.checkVisibility() && !e.closest('.relics.long') && !/^(none|pan-y|pan-y pinch-zoom)$/.test(getComputedStyle(e).touchAction)).map((e) => `${e.tagName}.${e.className}: ${getComputedStyle(e).touchAction}`));
  const swipe = async (name) => {
    equal(await loose(), [], `${name}: nothing lets a sideways swipe begin`);
    for (let i = 0; i < 8; i++) {
      await touch('touchStart', { x: 255, y: 356 });
      await touch('touchMove', { x: 627, y: 467 });
      await touch('touchEnd');
      await page.waitForTimeout(60);
    }
    assert(page.url() === url && (await page.evaluate(() => !!window.__vesper)), `${name}: still here`);
    // Flung this fast, the browser takes the next touch as a hand laid on what is still sliding. Give it that touch.
    await touch('touchStart', { x: 4, y: 4 });
    await touch('touchEnd');
  };
  await swipe('title');
  for (const [name, screen] of [['Settings', 'settings'], ['Codex', 'codex'], ['Ledger', 'records']]) { await t.click(name); await t.on(screen); await swipe(name); await t.press('Escape'); await t.on('title'); }
  await descend(t, 'e2e swipe');
  await edit(t, "s.player.relics = ['mirror_shard'];");
  await reload(t);
  await resume(t);
  await t.press('Escape');
  await t.on('pause');
  await swipe('pause');
  await t.press('Escape');
  await t.on('play');
  equal(await loose(), [], 'play: nothing lets a sideways swipe begin');
  await t.done();
});

/** The release as it is handed out: made from the same build as the pages under test. */
const oneFile = join(shots, `one-page-${process.pid}.html`);
test('release: one file plays from disk, and in a sandbox without storage', 14, async () => {
  writeFileSync(oneFile, onePage(dist));
  try {
    const listen = (page, problems) => {
      page.on('pageerror', (e) => problems.push(e.stack));
      page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message/.test(m.text())) problems.push(m.text()); });
      page.on('request', (r) => { if (!/^(data|blob|about):/.test(r.url()) && r.url() !== `file://${oneFile}` && r.url() !== `${url}frame`) problems.push(`request: ${r.url()}`); });
    };
    const play = async (page, frame) => {
      const state = () => frame.evaluate(() => window.__vesper.state);
      const on = (name) => frame.waitForFunction((n) => window.__vesper?.screen === n && window.__vesper.settled, name);
      await on('title');
      await frame.getByRole('button', { name: /^Descend/ }).click();
      await on('offer');
      await frame.getByRole('button', { name: 'Skip them' }).click();
      await on('play');
      const want = step(await state(), { type: 'shutter' }).state;
      await page.keyboard.press('f');
      await frame.waitForFunction(() => window.__vesper.settled && window.__vesper.state.stats.turns === 1);
      equal(await state(), want, 'a key reaches the game');
    };
    const disk = await browser.newPage({ viewport: { width: 900, height: 600 } });
    let problems = [];
    listen(disk, problems);
    await disk.goto(`file://${oneFile}`);
    await play(disk, disk.mainFrame());
    await disk.reload();
    await disk.getByRole('button', { name: /^Continue/ }).waitFor();
    equal(problems, [], 'from disk: the console stays clean and nothing else is asked for');
    await disk.close();

    const host = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    problems = [];
    listen(host, problems);
    const html = readFileSync(oneFile, 'utf8');
    await host.route('**/frame', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>host</title><iframe sandbox="allow-scripts" width="960" height="640"></iframe>' }));
    await host.goto(`${url}frame`);
    await host.evaluate((text) => { document.querySelector('iframe').srcdoc = text; }, html);
    await host.waitForFunction(() => frames.length === 1);
    const frame = host.frames()[1];
    await frame.waitForFunction(() => window.__vesper?.screen === 'title');
    assert(await frame.getByRole('status').filter({ hasText: 'nothing is kept' }).isVisible(), 'the player is told that nothing is saved');
    equal(await host.evaluate(() => document.activeElement.tagName), 'BODY', 'the page around it keeps its focus');
    await play(host, frame);
    equal(problems, [], 'in a sandbox: the console stays clean and nothing else is asked for');
    await host.close();
    // Every file comes back out of the zip.
    const files = filesOf(dist);
    const packed = zip(files);
    assert(files.some((f) => f.name === 'index.html') && files.some((f) => f.name === 'sw.js'), 'the zip holds the whole site');
    let at = 0;
    for (const f of files) {
      const [size, name] = [packed.readUInt32LE(at + 18), packed.readUInt16LE(at + 26)];
      equal(packed.toString('utf8', at + 30, at + 30 + name), f.name, 'names in the zip');
      assert(inflateRawSync(packed.subarray(at + 30 + name, at + 30 + name + size)).equals(f.data), `${f.name} comes out of the zip as it went in`);
      at += 30 + name + size;
    }
  } finally { rmSync(oneFile, { force: true }); }
});

// ------------------------------------------------------------------ run

const chosen = tests.filter((t) => (!smoke || SMOKE.test(t.name)) && (engine === 'chromium' || ELSEWHERE.test(t.name)) && new RegExp(filter).test(t.name));
/** Longest first, each to the share with the least to do. The same everywhere, so shares never overlap or miss a test. */
function shares(n) {
  const out = Array.from({ length: n }, () => ({ cost: 0, tests: [] }));
  for (const t of [...chosen].sort((a, b) => b.cost - a.cost || (a.name < b.name ? -1 : 1))) {
    const to = out.reduce((a, b) => (b.cost < a.cost ? b : a));
    to.cost += t.cost;
    to.tests.push(t);
  }
  return out.map((o) => o.tests);
}

/** Run a list of tests in one browser. Returns how many failed. */
async function perform(list) {
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  url = `http://localhost:${server.address().port}/`;
  browser = await launch().catch((e) => { console.log(e.message); process.exit(1); });
  let failed = 0;
  for (const { name, run } of list) {
    const from = performance.now();
    try {
      await run();
      console.log(`ok    ${name} (${((performance.now() - from) / 1000).toFixed(1)} s)`);
    } catch (e) {
      failed++;
      console.log(`FAIL  ${name}\n${e.stack ?? e}`);
    }
    for (const c of browser.contexts()) await c.close();
  }
  await browser.close();
  server.close();
  return failed;
}

const from = performance.now();
if (!chosen.length) { console.log(`no test matches "${filter}"`); process.exit(1); }
if (shard && !(shard.length === 2 && shard[0] >= 1 && shard[0] <= shard[1])) { console.log('--shard wants something like 2/4'); process.exit(1); }
const child = !!process.env.E2E_SITE;
if (!child) {
  if (!shard) rmSync(shots, { recursive: true, force: true });
  mkdirSync(shots, { recursive: true });
  await build({ root, logLevel: 'warn', build: { outDir: dist } });
}
let failed = 0;
const parts = Math.min(jobs, chosen.length);
if (shard) failed = await perform(shares(shard[1])[shard[0] - 1]);
else if (parts <= 1) failed = await perform(chosen);
else {
  const passOn = [...(filter ? [filter] : []), ...(smoke ? ['--smoke'] : []), '--browser', engine];
  const codes = await Promise.all(Array.from({ length: parts }, (_, i) => new Promise((done) => {
    const [command, ...rest] = [...(process.env.HEADED ? ['xvfb-run', '-n', `${100 + i}`] : []), process.execPath, import.meta.filename, ...passOn, '--shard', `${i + 1}/${parts}`];
    const p = spawn(command, rest, { env: { ...process.env, E2E_SITE: dist }, stdio: ['ignore', 'pipe', 'inherit'] });
    let text = '';
    p.stdout.setEncoding('utf8');
    // Whole lines only, so that the shares do not write into each other.
    p.stdout.on('data', (d) => { text += d; const end = text.lastIndexOf('\n') + 1; process.stdout.write(text.slice(0, end)); text = text.slice(end); });
    // The exit code is the number of failures; anything else that ends a share counts as one.
    p.on('close', (code) => { process.stdout.write(text); done(code ?? 1); });
  })));
  failed = codes.reduce((a, b) => a + b, 0);
}
if (!child) {
  rmSync(dist, { recursive: true, force: true });
  const total = shard ? shares(shard[1])[shard[0] - 1].length : chosen.length;
  console.log(`${failed ? `${failed} of ${total} failed` : `all ${total} passed`} in ${((performance.now() - from) / 1000).toFixed(0)} s`);
}
process.exit(child ? failed : failed ? 1 : 0);
