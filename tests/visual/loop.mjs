/**
 * Films a few turns of real play for the README, on a clock of its own, and writes them as an animated WebP.
 *   node tests/visual/loop.mjs [file]
 * A bot looks for a stretch in which much happens. The game is then played with real keys, frame by frame.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { step } from '../../src/core/index.ts';
import { playRun } from '../../tools/bots.ts';
import { launch, root, serve } from './browser.mjs';

const out = resolve(process.argv[2] ?? join(root, 'docs/play.webp'));
const VIEW = { width: 1000, height: 600 };
const SIZE = { width: 640, height: 384 };
const FRAME_MS = 95;
const TURN_FRAMES = 4;
const TURNS = 18;
const LIMIT = 2_000_000;
const KEYS = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];

/** The most eventful stretch that ends when the stair opens, all of it playable with keys. */
function scout() {
  let best = null;
  for (let i = 0; i < 6; i++) {
    const states = [];
    const acts = [];
    const { seed } = playRun('lookahead', 'hooded', `film${i}`, 0, { depth: 4, width: 7 }, (s, a) => { states.push(s); acts.push(a); });
    states.forEach((s, at) => {
      const from = at - TURNS + 1;
      if (s.floor.index > 4 || from < 0 || states[from].floor.index !== s.floor.index) return;
      if (!step(s, acts[at]).events.some((e) => e.type === 'stairsOpen')) return;
      const stretch = acts.slice(from, at + 1);
      if (stretch.some((a) => a.type === 'choose' || a.type === 'tool')) return;
      const kinds = new Set();
      let n = 0;
      stretch.forEach((a, k) => step(states[from + k], a).events.forEach((e) => {
        const name = e.type === 'enemyDeath' ? `death by ${e.cause}` : ['shove', 'strike', 'brazier'].includes(e.type) ? e.type : null;
        if (name) { kinds.add(name); n++; }
      }));
      const score = kinds.size * 5 + n;
      if (!best || score > best.score) best = { score, seed, before: acts.slice(0, from), acts: stretch, kinds: [...kinds] };
    });
  }
  return best;
}

/** The compressed picture inside a still WebP, without the colour profile and header browsers put round it. */
function pictureOf(file) {
  const parts = [];
  for (let at = 12; at < file.length;) {
    const end = at + 8 + file.readUInt32LE(at + 4);
    if (['VP8 ', 'VP8L', 'ALPH'].includes(file.toString('latin1', at, at + 4))) parts.push(file.subarray(at, end + (end - at) % 2));
    at = end + (end - at) % 2;
  }
  return Buffer.concat(parts);
}

/** Animated WebP: a header, and every frame's own picture data in an ANMF chunk. */
function webp(frames, { width, height }) {
  const chunk = (id, ...data) => {
    const body = Buffer.concat(data);
    const head = Buffer.alloc(8);
    head.write(id, 'latin1');
    head.writeUInt32LE(body.length, 4);
    return Buffer.concat([head, body, Buffer.alloc(body.length % 2)]);
  };
  const bytes = (...pairs) => Buffer.concat(pairs.map(([v, n]) => { const b = Buffer.alloc(n); b.writeUIntLE(v, 0, n); return b; }));
  const body = Buffer.concat([
    Buffer.from('WEBP', 'latin1'),
    chunk('VP8X', bytes([2, 4], [width - 1, 3], [height - 1, 3])),
    chunk('ANIM', bytes([0xff000000, 4], [0, 2])),
    // Each frame covers the whole picture, so it is neither blended nor cleared.
    ...frames.map(({ data, ms }) => chunk('ANMF', bytes([0, 3], [0, 3], [width - 1, 3], [height - 1, 3], [ms, 3], [2, 1]), pictureOf(data))),
  ]);
  return Buffer.concat([Buffer.from('RIFF', 'latin1'), bytes([body.length, 4]), body]);
}

const film = scout();
if (!film) throw new Error('no stretch worth filming');
console.log(`seed ${film.seed}, after ${film.before.length} actions: ${film.kinds.join(', ')}`);
const { url, close } = await serve();
const browser = await launch();
try {
  const context = await browser.newContext({ viewport: VIEW });
  // The bot plays with everything unlocked, and so must the player.
  await context.addInitScript(() => {
    localStorage['vesperstone.profile'] = JSON.stringify({ version: 2, tutorialAsked: true, feats: ['pair', 'untouched'], totals: { runs: 1, deepest: 12, pitKills: 8 }, settings: { quality: 'high', motion: 'full' } });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.clock.install({ time: 0 });
  await page.goto(url);
  const until = async (what) => {
    for (let i = 0; i < 400; i++) { if (await page.evaluate(what)) return; await page.clock.runFor(50); }
    throw new Error(`never: ${what}`);
  };
  const button = (name) => page.locator('.layers > :last-child').getByRole('button', { name }).first();
  await until("window.__vesper?.screen === 'title' && window.__vesper.ready");
  await button(/^Descend/).click();
  await until("window.__vesper.screen === 'lantern'");
  await page.fill('#seed', film.seed);
  await button('Descend').click();
  await until("window.__vesper.screen === 'play'");
  for (const a of film.before) {
    if (!await page.evaluate((x) => window.__vesper.dispatch(x), a)) throw new Error('the game refused a move of the bot');
    await page.clock.runFor(20);
  }
  await until('window.__vesper.settled && window.__vesper.ready');
  // Hints have had their say.
  await page.clock.runFor(9000);
  const shots = [];
  const shoot = async (n) => {
    for (let i = 0; i < n; i++) { await page.clock.runFor(FRAME_MS); shots.push((await page.screenshot({ type: 'png' })).toString('base64')); }
  };
  await shoot(4);
  for (const a of film.acts) {
    await page.keyboard.press(a.type === 'move' ? KEYS[a.dir] : a.type === 'face' ? `Shift+${KEYS[a.dir]}` : a.type === 'shutter' ? 'f' : 'Space');
    await shoot(TURN_FRAMES);
  }
  await shoot(14);
  const studio = await browser.newPage();
  for (const quality of [0.8, 0.7, 0.6, 0.5, 0.4]) {
    const frames = [];
    for (const shot of shots) {
      const data = Buffer.from(await studio.evaluate(async ({ shot, size, quality }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${shot}`;
        await img.decode();
        const c = Object.assign(document.createElement('canvas'), size);
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, size.width, size.height);
        return c.toDataURL('image/webp', quality).split(',')[1];
      }, { shot, size: SIZE, quality }), 'base64');
      const last = frames.at(-1);
      if (last?.data.equals(data)) last.ms += FRAME_MS; else frames.push({ data, ms: FRAME_MS });
    }
    const file = webp(frames, SIZE);
    console.log(`quality ${quality}: ${frames.length} frames, ${(file.length / 1000).toFixed(0)} KB`);
    if (file.length > LIMIT) continue;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, file);
    break;
  }
} finally {
  await browser.close();
  await close();
}
