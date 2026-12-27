/**
 * What the picture must never do, measured on the real renderer in Chromium (software GL).
 *   node tests/visual/run.mjs [filter]
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const load = () => {
  try { return require('playwright'); } catch { return require(join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')); }
};
const { chromium } = load();
const root = resolve(import.meta.dirname, '../..');
const shots = join(root, 'artifacts/visual');
mkdirSync(shots, { recursive: true });
const filter = process.argv[2] ?? '';
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const percent = (v) => `${Math.round(v * 100)}%`;

let browser;
let url;

async function bench(query, { width = 640, height = 560, dpr = 1 } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e.stack)));
  await page.goto(`${url}render-lab.html?manual=1&${query}`);
  await page.waitForFunction('window.labReady', null, { timeout: 60_000 });
  return { page, problems };
}

/** Everyone who can be hidden, and everything that could hide them. */
const SMALL = ['husk', 'lurcher', 'moth', 'cantor', 'brute', 'eclipse', 'snuffer', 'wraith'];
const BOSSES = ['sexton', 'saintA', 'saintB', 'drownedSun'];
const LEAST = 0.7;

const tests = {
  /** Every figure behind (or inside) every tall thing keeps at least 70% of its silhouette. */
  async occlusion() {
    const { page, problems } = await bench('still=1', { width: 360, height: 320 });
    const rows = await page.evaluate(({ small, bosses }) => {
      const { room, visible } = window;
      const foe = (id, kind, x, y, wind) => ({ id, kind, x, y, hp: 1, maxHp: 1, dir: 1, data: {}, windup: wind ? { tiles: [], damage: 1 } : null });
      const board = (who, wind, dress) => {
        const s = room('cloister', 'hooded', 9, 8);
        s.player.x = 1; s.player.y = 6;
        if (who === 'player') { s.player.x = 4; s.player.y = 3; } else s.enemies.push(foe(100, who, 4, 3, wind));
        dress?.(s);
        return s;
      };
      const tile = (s, x, y, t) => { s.floor.tiles[y * 9 + x] = t; };
      const out = [];
      const test = (who, wind, name, dress) => out.push({ who: who + (wind ? ' striking' : ''), name, v: visible(board(who, wind, dress), board(who, wind), who === 'player' ? 0 : 100) });
      for (const who of ['player', ...small, ...bosses]) for (const wind of who === 'player' ? [false] : [false, true]) {
        for (const p of ['pillar', 'glass', 'shrine']) test(who, wind, `behind ${p}`, (s) => tile(s, 4, 4, p));
        for (const lit of [false, true]) test(who, wind, `behind brazier${lit ? ' lit' : ''}`, (s) => { tile(s, 4, 4, 'brazier'); s.floor.braziers.push({ id: 7, x: 4, y: 4, lit }); });
      }
      for (const p of ['pillar', 'glass']) for (const wind of [false, true]) test('wraith', wind, `inside ${p}`, (s) => tile(s, 4, 3, p));
      for (const who of ['player', ...small]) for (const big of ['brute', ...bosses]) for (const wind of [false, true]) {
        const near = (name, dx, dy) => test(who, false, `${name} ${big}${wind ? ' striking' : ''}`, (s) => s.enemies.push(foe(101, big, 4 + dx, 3 + dy, wind)));
        near('behind', 0, 1);
        near('west of', 1, 0);
        near('east of', -1, 0);
        near('north-west of', 1, 1);
        near('north-east of', -1, 1);
      }
      return out;
    }, { small: SMALL, bosses: BOSSES });
    await page.close();
    rows.sort((a, b) => a.v - b.v);
    for (const r of rows.slice(0, 12)) console.log(`    ${percent(r.v).padStart(4)}  ${r.who} ${r.name}`);
    console.log(`    ${rows.length} cases, mean ${percent(rows.reduce((n, r) => n + r.v, 0) / rows.length)}`);
    assert(problems.length === 0, problems.join('\n'));
    const bad = rows.filter((r) => r.v < LEAST);
    assert(bad.length === 0, `${bad.length} cases under ${percent(LEAST)}`);
  },
};

const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
url = server.resolvedUrls.local[0];
browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  if (!name.includes(filter)) continue;
  const t = performance.now();
  console.log(name);
  try { await run(); console.log(`  ok ${((performance.now() - t) / 1000).toFixed(1)}s`); } catch (e) { failed++; console.log(`  FAILED ${e.message}`); }
}
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
