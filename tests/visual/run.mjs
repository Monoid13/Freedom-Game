/**
 * What the picture must never do, measured on the real renderer in Chromium (software GL).
 *   node tests/visual/run.mjs [--quick] [filter]
 * --quick looks at a fixed sample of the cases and at shorter runs, for use after every change. The full run is for
 * the end of a piece of work.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, root, serve } from './browser.mjs';

const shots = join(root, 'artifacts/visual');
mkdirSync(shots, { recursive: true });
const quick = process.argv.includes('--quick');
const filter = process.argv.slice(2).find((a) => !a.startsWith('-')) ?? '';
/** Every how many cases one is looked at. A prime, so that the sample cuts across every way of listing them. */
const STRIDE = quick ? 29 : 1;
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const percent = (v) => `${Math.round(v * 100)}%`;

let browser;
let url;
const began = performance.now();

/** Runs in the page before anything else: how many GL objects are alive, and what each frame asks for. */
function countObjects() {
  const P = WebGL2RenderingContext.prototype;
  window.live = {};
  for (const k of ['Texture', 'Framebuffer', 'Renderbuffer', 'Buffer', 'VertexArray', 'Program', 'Shader']) {
    window.live[k] = 0;
    const make = P[`create${k}`];
    const kill = P[`delete${k}`];
    const alive = new WeakSet();
    P[`create${k}`] = function (...a) { const o = make.apply(this, a); alive.add(o); window.live[k]++; return o; };
    P[`delete${k}`] = function (o) { if (o && alive.delete(o)) window.live[k]--; return kill.call(this, o); };
  }
  const c = window.calls = { draws: 0, bufferKB: 0, textureUploads: 0, textureKB: 0, uniforms: 0, programs: 0 };
  const wrap = (name, fn) => { const f = P[name]; P[name] = function (...a) { fn(a); return f.apply(this, a); }; };
  for (const n of ['drawArrays', 'drawArraysInstanced']) wrap(n, () => c.draws++);
  wrap('bufferData', (a) => { c.bufferKB += (typeof a[4] === 'number' ? a[4] * 4 : a[1].byteLength ?? a[1]) / 1024; });
  for (const n of ['texImage2D', 'texSubImage2D']) wrap(n, (a) => { c.textureUploads++; const d = a.at(-1); c.textureKB += (d?.byteLength ?? (d?.width ?? 0) * (d?.height ?? 0) * 4) / 1024; });
  for (const n of ['uniform1f', 'uniform1i', 'uniform2f', 'uniform3f', 'uniform4f', 'uniform3fv', 'uniform4fv']) wrap(n, () => c.uniforms++);
  wrap('useProgram', () => c.programs++);
}

/**
 * Runs in the page before anything else: complains, as Firefox does, about every use of texture memory that nobody has
 * written to yet. Chromium clears it in silence.
 */
function watchTextures() {
  const P = WebGL2RenderingContext.prototype;
  const levels = new WeakMap();
  const at = new WeakMap();
  const units = new Map();
  let unit = 0;
  let drawTo = null;
  const said = new Set();
  const say = (what) => { if (!said.has(what)) { said.add(what); console.warn(`not initialised: ${what}`); } };
  const bound = () => levels.get(units.get(unit));
  const wrap = (name, before) => { const f = P[name]; P[name] = function (...a) { before.call(this, ...a); return f.apply(this, a); }; };
  const create = P.createTexture;
  P.createTexture = function () { const t = create.call(this); if (t) levels.set(t, new Map()); return t; };
  wrap('activeTexture', function (u) { unit = u - this.TEXTURE0; });
  wrap('bindTexture', (_, t) => { units.set(unit, t); });
  wrap('texStorage2D', (_, n) => { for (let i = 0; i < n; i++) bound()?.set(i, false); });
  wrap('texImage2D', (...a) => { bound()?.set(a[1], a.at(-1) !== null); });
  wrap('texSubImage2D', () => { if (bound()?.get(0) === false) say('texSubImage2D'); });
  wrap('generateMipmap', () => { const l = bound(); if (l?.get(0) === false) say('generateMipmap'); for (const k of l?.keys() ?? []) l.set(k, true); });
  wrap('bindFramebuffer', (_, f) => { drawTo = f; });
  wrap('framebufferTexture2D', (_, __, ___, t, level) => { at.set(drawTo, { t, level }); });
  const own = () => (drawTo ? at.get(drawTo) : null);
  wrap('clear', () => { const o = own(); if (o?.t) levels.get(o.t)?.set(o.level, true); });
  for (const name of ['drawArrays', 'drawArraysInstanced']) wrap(name, () => {
    const o = own();
    if (o?.t && levels.get(o.t)?.get(o.level) === false) say(`${name} into a target`);
    for (const t of units.values()) if ([...(levels.get(t)?.values() ?? [])].includes(false)) say(`${name} with a texture`);
  });
}

/** Runs in the page before anything else: makes the board shader return how many texels it read. */
function countReads() {
  const P = WebGL2RenderingContext.prototype;
  const source = P.shaderSource;
  const boards = new WeakSet();
  const attach = P.attachShader;
  P.shaderSource = function (sh, src) {
    if (!src.includes('uSurround')) return source.call(this, sh, src);
    boards.add(sh);
    const body = src.slice(src.indexOf('precision highp int;') + 20)
      .replace(/\btexelFetch\(/g, 'cFetch(').replace(/\btexture\(/g, 'cTex(').replace('void main(){', 'void body(){');
    return source.call(this, sh, `#version 300 es\nprecision highp float;\nprecision highp int;\nfloat gN = 0.;
      vec4 cFetch(sampler2D s, ivec2 p, int l){ gN++; return texelFetch(s, p, l); } vec4 cTex(sampler2D s, vec2 p){ gN++; return texture(s, p); }
      ${body}\nvoid main(){ body(); o = vec4(gN, 0., 0., 1.); }`);
  };
  const programs = new WeakSet();
  P.attachShader = function (p, sh) { if (boards.has(sh)) programs.add(p); return attach.call(this, p, sh); };
  const draw = P.drawArrays;
  P.drawArrays = function (...a) {
    draw.apply(this, a);
    if (!programs.has(this.getParameter(this.CURRENT_PROGRAM))) return;
    const [, , w, h] = this.getParameter(this.VIEWPORT);
    const px = new Float32Array(w * h * 4);
    this.readPixels(0, 0, w, h, this.RGBA, this.FLOAT, px);
    let sum = 0;
    let max = 0;
    for (let i = 0; i < px.length; i += 4) { sum += px[i]; max = Math.max(max, px[i]); }
    window.reads = { mean: sum / (w * h), max, edge: px[(Math.floor(h / 2) * w + 3) * 4] };
  };
}

async function bench(query, { width = 640, height = 560, dpr = 1, init } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e.stack)));
  if (init) await page.addInitScript(init);
  await page.goto(`${url}render-lab.html?manual=1&${query}`);
  await page.waitForFunction('window.labReady', null, { timeout: 60_000 });
  return { page, problems };
}

/** Everyone who can be hidden, and everything that could hide them. */
const SMALL = ['husk', 'lurcher', 'moth', 'cantor', 'brute', 'eclipse', 'snuffer', 'wraith'];
const BOSSES = ['sexton', 'saintA', 'saintB', 'drownedSun'];
const LEAST = 0.7;
/** Turns between two weighings in the search for leaks. */
const TURNS = quick ? 40 : 500;

const tests = {
  /** Compare the shader's actual aiming marks with pointer coordinates in both views. */
  async projection() {
    for (const [width, height] of [[960, 600], [390, 680]]) {
      const { page, problems } = await bench('still=1&it=42&ib=62', { width, height });
      const result = await page.evaluate(() => {
        const r = window.r, s = window.room('cloister', 'hooded', 13, 9);
        const before = JSON.stringify(s);
        window.settle(s);
        const canvas = document.querySelector('canvas');
        const bad = [];
        const sizes = [];
        for (const flat of [false, true, false]) {
          r.setOptions({ flat });
          r.setOverlay(null);
          const bare = window.pixels();
          const size = (y) => r.tileToScreen({ x: 6, y }).size;
          sizes.push(size(7) / size(1));
          for (const v of [{ x: 11, y: 1 }, { x: 6, y: 4 }, { x: 1, y: 7 }]) {
            r.setOverlay({ targets: [v] });
            const marked = window.pixels();
            let pixels = 0, x = 0, y = 0;
            for (let i = 0; i < marked.length; i += 4) {
              if (Math.max(Math.abs(marked[i] - bare[i]), Math.abs(marked[i + 1] - bare[i + 1]), Math.abs(marked[i + 2] - bare[i + 2])) < 32) continue;
              x += (i / 4) % canvas.width + 0.5;
              y += canvas.height - Math.floor(i / 4 / canvas.width) - 0.5;
              pixels++;
            }
            const hit = pixels && r.screenToTile(x * innerWidth / (pixels * canvas.width), y * innerHeight / (pixels * canvas.height));
            if (hit?.x !== v.x || hit?.y !== v.y) bad.push({ flat, v, hit, pixels });
          }
        }
        return { sizes, bad, unchanged: before === JSON.stringify(s) };
      });
      await page.close();
      const [first, flat, last] = result.sizes;
      console.log(`    ${width}x${height} front/back ratios ${result.sizes.map((s) => s.toFixed(2))}`);
      assert(problems.length === 0, problems.join('\n'));
      assert(result.unchanged, 'the camera changed the run');
      assert(first > 1 && first === last && flat === 1, 'the camera did not change and return');
      assert(result.bad.length === 0, JSON.stringify(result.bad));
    }
  },

  /** Every figure behind (or inside) every tall thing keeps at least 70% of its silhouette. */
  async occlusion() {
    const { page, problems } = await bench('still=1', { width: 360, height: 320 });
    const rows = await page.evaluate(({ small, bosses, stride }) => {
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
      let n = 0;
      const test = (who, wind, name, dress) => n++ % stride || out.push({ who: who + (wind ? ' striking' : ''), name, v: visible(board(who, wind, dress), board(who, wind), who === 'player' ? 0 : 100) });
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
    }, { small: SMALL, bosses: BOSSES, stride: STRIDE });
    await page.close();
    rows.sort((a, b) => a.v - b.v);
    for (const r of rows.slice(0, 12)) console.log(`    ${percent(r.v).padStart(4)}  ${r.who} ${r.name}`);
    console.log(`    ${rows.length} cases, mean ${percent(rows.reduce((n, r) => n + r.v, 0) / rows.length)}`);
    assert(problems.length === 0, problems.join('\n'));
    const bad = rows.filter((r) => r.v < LEAST);
    assert(bad.length === 0, `${bad.length} cases under ${percent(LEAST)}`);
  },
  /** A struck tile keeps its frame however many things crowd it. */
  async telegraphs() {
    const { page, problems } = await bench('still=1', { width: 360, height: 320 });
    const rows = await page.evaluate(({ small, bosses, stride }) => {
      const { room, settle, pixels, r } = window;
      const foe = (id, kind, x, y, tiles) => ({ id, kind, x, y, hp: 3, maxHp: 3, dir: 1, data: {}, windup: tiles ? { tiles, damage: 1 } : null });
      const hot = (s) => {
        settle(s);
        const px = pixels();
        const t = r.tileToScreen({ x: 4, y: 3 });
        const out = [];
        // Only the band along the border: the middle may be stood on.
        for (let v = 0; v < t.size; v++) for (let u = 0; u < t.size; u++) {
          if (Math.min(u, v, t.size - 1 - u, t.size - 1 - v) > t.size * 0.18) continue;
          const i = ((innerHeight - 1 - Math.floor(t.y + v)) * innerWidth + Math.floor(t.x + u)) * 4;
          out.push(px[i] > 120 && px[i] - Math.max(px[i + 1], px[i + 2]) > 60);
        }
        return out;
      };
      const board = (dress) => { const s = room('cloister', 'hooded', 9, 8); s.player.y = 6; s.enemies.push(foe(1, 'cantor', 7, 1, [{ x: 4, y: 3 }])); dress?.(s); return s; };
      // The marks repeated over everything are the promise; the painted floor below them is a bonus.
      const crowd = (on, south, side, held) => board((s) => {
        if (on === 'player') { s.player.x = 4; s.player.y = 3; } else if (on) s.enemies.push(foe(2, on, 4, 3));
        if (south === 'brazier') { s.floor.tiles[4 * 9 + 4] = 'brazier'; s.floor.braziers.push({ id: 5, x: 4, y: 4, lit: true }); } else if (south) s.enemies.push(foe(3, south, 4, 4));
        if (side) s.enemies.push(foe(4, side, 3, 3), foe(5, side, 5, 3));
        if (!on) s.floor.pickups.push({ id: 9, kind: 'oil', x: 4, y: 3, amount: 5 });
        if (held) { s.enemies.push(foe(6, 'cantor', 7, 6, [{ x: 4, y: 3 }])); s.floor.lights.push({ id: 8, x: 7, y: 6, kind: 'candle', radius: 1, ttl: null }); }
      });
      const bare = hot(board());
      const total = bare.filter(Boolean).length;
      const out = [];
      let n = 0;
      for (const on of ['player', null, ...small]) for (const south of [null, 'brazier', 'brute', ...bosses]) for (const side of [null, 'husk', 'lurcher', 'brute', 'saintB']) {
        if (n++ % stride) continue;
        const h = hot(crowd(on, south, side, side === 'husk'));
        out.push({ name: `${on ?? 'pickup'} on it, ${south ?? 'nothing'} in front, ${side ?? 'nobody'} beside`, v: h.filter((x, i) => x && bare[i]).length / total });
      }
      return out;
    }, { small: SMALL, bosses: BOSSES, stride: STRIDE });
    await page.close();
    rows.sort((a, b) => a.v - b.v);
    for (const r of rows.slice(0, 6)) console.log(`    ${percent(r.v).padStart(4)}  ${r.name}`);
    console.log(`    ${rows.length} boards, mean ${percent(rows.reduce((n, r) => n + r.v, 0) / rows.length)}`);
    assert(problems.length === 0, problems.join('\n'));
    assert(rows[0].v >= 0.6, 'a struck tile loses too much of its frame');
  },
  /** Check each side separately, including the sloping sides outside the centred aiming square. */
  async telegraphsAtEdges() {
    for (const [width, height] of [[960, 600], [390, 680]]) {
      const { page, problems } = await bench('still=1&it=42&ib=62', { width, height });
      const sides = await page.evaluate(() => {
        const { room, settle, pixels, r } = window;
        const canvas = document.querySelector('canvas');
        const s = room('cloister', 'hooded', 13, 9);
        const tiles = [1, 4, 7].flatMap((y) => [1, 6, 11].map((x) => ({ x, y }))).filter(({ x, y }) => x !== 6 || y !== 4);
        // The bearer occupies the far left corner. Crowd every other mark with a broad figure.
        const foe = { hp: 3, maxHp: 3, dir: 1, data: {}, windup: null };
        const singer = { ...foe, id: 1, kind: 'cantor', x: 6, y: 4 };
        s.enemies.push(singer, ...tiles.slice(1).map((v, i) => ({ ...foe, ...v, id: i + 2, kind: 'brute' })));
        const picture = (targets) => {
          singer.windup = { tiles: targets, damage: 1 };
          settle(s);
          return pixels();
        };
        const out = [];
        for (const flat of [false, true]) {
          r.setOptions({ flat });
          const bare = picture([]), marked = picture(tiles);
          const red = (px, i) => px[i] > 120 && px[i] - Math.max(px[i + 1], px[i + 2]) > 60;
          for (const { x, y } of tiles) {
            const struck = (u, v) => {
              // A fractional cell's centre projects the requested point on the floor.
              const t = r.tileToScreen({ x: x + u - 0.5, y: y + v - 0.5 });
              const col = Math.floor((t.x + t.size / 2) * canvas.width / innerWidth);
              const row = Math.floor((t.y + t.size / 2) * canvas.height / innerHeight);
              const hit = r.screenToTile((col + 0.5) * innerWidth / canvas.width, (row + 0.5) * innerHeight / canvas.height);
              if (hit?.x !== x || hit?.y !== y || col < 0 || col >= canvas.width || row < 0 || row >= canvas.height) return false;
              const i = ((canvas.height - row - 1) * canvas.width + col) * 4;
              return red(marked, i) && !red(bare, i);
            };
            const edges = {
              north: (a, d) => struck(a, d), south: (a, d) => struck(a, 1 - d),
              west: (a, d) => struck(d, a), east: (a, d) => struck(1 - d, a),
            };
            for (const [side, at] of Object.entries(edges)) {
              let seen = 0;
              const samples = 24;
              for (let i = 0; i < samples; i++) {
                const along = (i + 0.5) / samples;
                // Sample across the narrow stroke so pixel rounding cannot hide a side.
                if ([0.02, 0.04, 0.06, 0.08].some((d) => at(along, d))) seen++;
              }
              out.push({ x, y, flat, side, v: seen / samples });
            }
          }
        }
        return out;
      });
      await page.close();
      sides.sort((a, b) => a.v - b.v);
      console.log(`    ${width}x${height}: ${sides.length} sides, least ${percent(sides[0].v)}`);
      assert(problems.length === 0, problems.join('\n'));
      assert(sides[0].v >= 0.6, JSON.stringify(sides.filter((s) => s.v < 0.6)));
    }
  },
  /** A blow that reaches over a wall or a pillar is marked only where somebody can stand. */
  async walls() {
    const { page, problems } = await bench('still=1', { width: 360, height: 320 });
    const red = await page.evaluate(() => {
      const { room, settle, pixels, r } = window;
      const spots = [{ x: 4, y: 3 }, { x: 5, y: 3 }, { x: 3, y: 0 }];
      const look = (tiles) => {
        const s = room('cloister', 'hooded', 9, 8);
        s.player.y = 6;
        s.floor.tiles[3 * 9 + 5] = 'pillar';
        s.floor.tiles[3] = 'wall';
        s.enemies.push({ id: 1, kind: 'cantor', x: 7, y: 1, hp: 3, maxHp: 3, dir: 1, data: {}, windup: { tiles, damage: 1 } });
        settle(s);
        const px = pixels();
        return spots.map((v) => {
          const t = r.tileToScreen(v);
          let n = 0;
          for (let b = 1; b < t.size - 1; b++) for (let a = 1; a < t.size - 1; a++) {
            const i = ((innerHeight - 1 - Math.floor(t.y + b)) * innerWidth + Math.floor(t.x + a)) * 4;
            if (px[i] > 120 && px[i] - Math.max(px[i + 1], px[i + 2]) > 60) n++;
          }
          return n;
        });
      };
      const none = look([]);
      return look(spots).map((n, i) => n - none[i]);
    });
    await page.close();
    console.log(`    red pixels on floor ${red[0]}, pillar ${red[1]}, wall ${red[2]}`);
    assert(problems.length === 0, problems.join('\n'));
    assert(red[0] > 40, 'the floor is not marked');
    assert(red[1] < red[0] / 10 && red[2] < red[0] / 10, 'a mark lies where nobody can stand');
  },
  /** Fifty floors and two thousand turns leave no more behind than the first few did. */
  async leaks() {
    const { page, problems } = await bench('still=1&low=1', { width: 300, height: 260, init: countObjects });
    const cdp = await page.context().newCDPSession(page);
    const weigh = async () => {
      for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
      const { usedSize } = await cdp.send('Runtime.getHeapUsage');
      return { mb: usedSize / 1048576, gl: await page.evaluate(() => ({ ...window.live })) };
    };
    const line = (name, w) => console.log(`    ${name.padEnd(16)} heap ${w.mb.toFixed(2)} MB  ${Object.entries(w.gl).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    // Let every sprite be painted first: that growth is meant.
    await page.evaluate(() => { let t = 1e6; window.tick = (n) => { for (let i = 0; i < n; i++) window.r.frame(t += 60); }; for (let i = 0; i < 200; i++) { window.tick(1); } });
    const marks = [];
    for (let block = 0; block <= (quick ? 1 : 5); block++) {
      if (block) await page.evaluate((b) => { for (let i = 0; i < 10; i++) { window.setState(window.fix(['cloister', 'cistern', 'undersun'][i % 3], ['hooded', 'votive', 'janus', 'bullseye'][i % 4], `f${b}-${i}`)); window.tick(4); } }, block);
      marks.push(await weigh());
      line(`${block * 10} floors`, marks.at(-1));
    }
    const turns = [];
    let seed = 7;
    for (let block = 0; block <= (quick ? 2 : 6); block++) {
      if (block) seed = await page.evaluate(([n0, count]) => {
        let n = n0;
        const { legalActions, act, tick, setState, fix } = window;
        for (let i = 0; i < count; i++) {
          n = (n * 16807) % 2147483647;
          const l = window.s.phase === 'play' ? legalActions(window.s).filter((a) => a.type !== 'choose') : [];
          if (!l.length) { setState(fix(['cloister', 'cistern', 'undersun'][n % 3], 'hooded', `t${n}`)); tick(3); continue; }
          act(l[n % l.length]);
          tick(2);
        }
        return n;
      }, [seed, TURNS]);
      turns.push(await weigh());
      line(`${block * TURNS} turns`, turns.at(-1));
    }
    await page.close();
    assert(problems.length === 0, problems.join('\n'));
    // The heap settles once every kind of floor and turn has been seen and compiled.
    for (const [run, from] of quick ? [[marks, 0], [turns, 0]] : [[marks, 1], [turns, 3]]) {
      const a = run[from];
      const b = run.at(-1);
      for (const k of Object.keys(a.gl)) assert(b.gl[k] <= a.gl[k], `${k} grew from ${a.gl[k]} to ${b.gl[k]}`);
      assert(b.mb - a.mb < (quick ? 1.5 : 0.5), `heap grew from ${a.mb.toFixed(2)} to ${b.mb.toFixed(2)} MB`);
    }
  },

  /** No frame blocks the page for long while things are painted, and a frame of play asks little of the driver. */
  async budget() {
    const pages = [['title', 'page=title', { width: 1366, height: 768 }], ['first floor', 'raw=1', { width: 1366, height: 768 }], ['phone', 'raw=1&low=1', { width: 390, height: 844, dpr: 2 }]];
    for (const [name, query, view] of quick ? pages.slice(1, 2) : pages) {
      const { page, problems } = await bench(query, { ...view, init: countObjects });
      // The machine may be busy with other things, so a cold start gets three chances to show its own speed.
      const coldStart = (p) => p.evaluate(async () => {
        let t = 0;
        let worst = 0;
        for (let i = 0; i < 60; i++) { const a = performance.now(); window.r.frame(t += 16); worst = Math.max(worst, performance.now() - a); await new Promise((k) => setTimeout(k)); }
        return worst;
      });
      // The title uploads pictures as large as the window, which software GL does slowly. A quick check is run on busy machines.
      const limit = quick || name === 'title' ? 90 : 50;
      const tries = [await coldStart(page)];
      while (Math.min(...tries) >= limit && tries.length < (quick ? 2 : 3)) { const again = await bench(query, view); tries.push(await coldStart(again.page)); await again.page.close(); }
      const slow = Math.min(...tries);
      console.log(`    ${name}: longest frame script ${tries.map((v) => v.toFixed(1)).join(', ')} ms`);
      if (name !== 'title') {
        const use = await page.evaluate(() => {
          let t = 1e5;
          for (let i = 0; i < 20; i++) window.r.frame(t += 100);
          const c = window.calls;
          for (const k of Object.keys(c)) c[k] = 0;
          const n = 40;
          for (let i = 0; i < n; i++) { if (i % 20 === 0) window.act({ type: i % 40 ? 'wait' : 'shutter' }); window.r.frame(t += 16); }
          // Let software GL catch up, or the next page has to wait for it.
          window.pixels();
          return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, +(v / n).toFixed(2)]));
        });
        console.log(`    ${name}: per frame ${Object.entries(use).map(([k, v]) => `${k} ${v}`).join(', ')}`);
        assert(use.draws <= 30, 'too many draw calls');
      }
      await page.close();
      assert(problems.length === 0, problems.join('\n'));
      assert(slow < limit, 'a frame blocked the page for too long');
    }
  },

  /** With reduced motion nothing breathes, flickers or sways by itself. */
  async stillness() {
    for (const st of quick ? ['cistern'] : ['cloister', 'cistern', 'undersun']) {
      const { page } = await bench(`still=1&s=${st}`, { width: 700, height: 560 });
      const moved = await page.evaluate((stratum) => {
        const s = window.room(stratum, 'hooded', 11, 9);
        s.player.y = 5;
        s.player.shutterOpen = true;
        s.floor.braziers = [{ id: 50, x: 5, y: 4, lit: true }];
        ['husk', 'moth', 'eclipse', 'wraith', 'brute', 'cantor', 'snuffer', 'sexton', 'moth'].forEach((kind, i) => s.enemies.push({ id: i + 1, kind, x: 1 + i, y: i % 3 + 1, hp: 2, maxHp: 2, dir: 1, data: {}, windup: i % 2 ? { tiles: [{ x: 1 + i, y: i % 3 + 2 }], damage: 1 } : null }));
        window.settle(s);
        let t = 1e5;
        for (let i = 0; i < 60; i++) window.r.frame(t += 50);
        const a = window.pixels();
        for (let i = 0; i < 37; i++) window.r.frame(t += 17);
        const b = window.pixels();
        let n = 0;
        // One step of 255 is a last bit of easing, not motion.
        for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1) n++;
        return n;
      }, st);
      console.log(`    ${st}: ${moved} values changed in 0.6 s`);
      await page.close();
      assert(moved === 0, 'something moves by itself');
    }
  },

  /** A scene that stands still is drawn once a second, a change is drawn at once, and a hidden page writes no music. */
  async rest() {
    const { page } = await bench('still=1&s=cistern', { width: 700, height: 560 });
    const r = await page.evaluate(async () => {
      const P = WebGL2RenderingContext.prototype;
      let n = 0;
      for (const k of ['drawArrays', 'drawArraysInstanced']) { const f = P[k]; P[k] = function (...a) { n++; return f.apply(this, a); }; }
      const s = window.room('cistern', 'hooded', 11, 9);
      s.player.shutterOpen = true;
      window.settle(s);
      let t = 1e5;
      const run = (frames) => { let shown = 0; for (let i = 0; i < frames; i++) { n = 0; window.r.frame(t += 100); if (n) shown++; } return shown; };
      for (let i = 0; i < 400 && run(1); i++);
      const still = run(100); // ten seconds
      window.r.setOverlay({ hover: { x: 5, y: 4 } });
      const woken = run(3);
      const timers = new Set();
      const [on, off] = [window.setInterval, window.clearInterval];
      window.setInterval = (...a) => { const id = on(...a); timers.add(id); return id; };
      window.clearInterval = (id) => { timers.delete(id); off(id); };
      const { buildAudio } = await import('/src/audio/engine.ts');
      const audio = buildAudio();
      audio.unlock();
      const playing = timers.size;
      audio.suspend();
      const hidden = timers.size;
      audio.setMusic('boss', 1);
      const asked = timers.size;
      audio.resume();
      return { still, woken, playing, hidden, asked, back: timers.size };
    });
    await page.close();
    console.log(`    ${JSON.stringify(r)}`);
    assert(r.still === 10, 'a still scene is not drawn once a second');
    assert(r.woken === 3, 'a change is not drawn');
    assert(r.playing === 1 && r.hidden === 0 && r.asked === 0 && r.back === 1, 'the music timer does not follow the page');
  },

  /** The bell of the last floors heats what lies round the board, and leaves the board itself alone. */
  async heat() {
    const { page } = await bench('still=1&s=undersun', { width: 900, height: 700 });
    const r = await page.evaluate(() => {
      const s = window.room('undersun', 'hooded', 11, 9);
      s.floor.index = 11;
      s.floor.boss = false;
      s.player.shutterOpen = true;
      s.enemies.push({ id: 1, kind: 'husk', x: 3, y: 3, hp: 1, maxHp: 1, dir: 1, data: { loose: 2 }, windup: null });
      let t = 1e5;
      const look = (gatherings) => { s.floor.gatherings = gatherings; window.settle(structuredClone(s)); for (let i = 0; i < 60; i++) window.r.frame(t += 100); return window.pixels(); };
      const cold = look(0);
      const hot = look(7);
      const { width, height } = document.querySelector('canvas');
      const a = window.r.tileToScreen({ x: 0, y: 0 });
      const b = window.r.tileToScreen({ x: 11, y: 9 });
      const k = width / innerWidth;
      const sum = { board: [0, 0, 0], round: [0, 0, 0] };
      for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
        // Read from the bottom up.
        const py = height - 1 - y;
        const near = x > (a.x + a.size) * k && x < (b.x - a.size) * k && py > (a.y + a.size) * k && py < (b.y - a.size) * k;
        const to = near ? sum.board : sum.round;
        const i = (y * width + x) * 4;
        to[0]++;
        for (let c = 0; c < 3; c++) { to[1] += cold[i + c] / 3; to[2] += Math.abs(hot[i + c] - cold[i + c]) / 3; }
      }
      return Object.fromEntries(Object.entries(sum).map(([where, [n, was, changed]]) => [where, { was: +(was / n).toFixed(2), changed: +(changed / n).toFixed(2) }]));
    });
    await page.close();
    console.log(`    ${JSON.stringify(r)}`);
    assert(r.board.changed < 1.5, 'the heat reaches the board');
    assert(r.round.changed > 2, 'the heat cannot be seen');
  },

  /** Texture reads per pixel of the lit board, the dearest shader, counted by the shader itself. */
  async cost() {
    for (const low of quick ? [''] : ['', '&low=1']) for (const st of quick ? ['cistern'] : ['cloister', 'cistern', 'undersun']) {
      const { page } = await bench(`still=1&s=${st}${low}&patch=${encodeURIComponent('s.floor.braziers.forEach(b=>{b.lit=true})')}`, { width: 900, height: 700, init: countReads });
      const v = await page.evaluate(() => { let t = 0; /* The floor is painted for a few ms a frame, so a busy machine needs more frames before it shows. */ for (let i = 0; i < 2000 && !window.reads; i++) window.r.frame(t += 100); for (let i = 0; i < 24; i++) window.r.frame(t += 100); return window.reads; });
      console.log(`    ${st}${low ? ' low' : ''}: mean ${v.mean.toFixed(1)}, dearest ${v.max}, of which outside the board ${v.edge.toFixed(1)}`);
      await page.close();
      assert(v.mean < 60, 'the board shader reads too much');
    }
  },

  /** Title and endings draw frame after frame without a complaint from the driver, and are not black. */
  async scenes() {
    for (const scene of ['title', 'dawn', 'dusk']) {
      const { page, problems } = await bench(`page=title&low=1&scene=${scene}&from=3`, { width: 480, height: 300, init: watchTextures });
      const light = await page.evaluate(() => {
        const canvas = document.querySelector('canvas');
        // The canvas gets its size once everything is painted.
        for (let i = 0; canvas.width === 300; i++) window.r.frame(i / 1000);
        for (let i = 1; i < 7; i++) window.r.frame(i * 50);
        const gl = canvas.getContext('webgl2');
        const px = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return px.reduce((n, v, i) => (i % 4 === 3 ? n : n + v), 0) / ((px.length * 3) / 4);
      });
      await page.waitForTimeout(100);
      await page.close();
      console.log(`    ${scene}: mean level ${light.toFixed(0)} of 255`);
      assert(problems.length === 0, problems.slice(0, 2).join('\n'));
      assert(light > 12, 'the scene is black');
    }
  },

  /** After the GPU is taken away and given back, the same picture returns. */
  async recovery() {
    const { page, problems } = await bench('still=1', { width: 480, height: 400, init: watchTextures });
    const off = await page.evaluate(async () => {
      const gl = document.querySelector('canvas').getContext('webgl2');
      window.settle(window.s);
      const a = window.pixels();
      const ext = gl.getExtension('WEBGL_lose_context');
      ext.loseContext();
      await new Promise((k) => setTimeout(k, 50));
      window.r.frame(5e6);
      ext.restoreContext();
      await new Promise((k) => setTimeout(k, 200));
      window.settle(window.s);
      const b = window.pixels();
      // Changing the quality makes every target anew.
      for (const quality of ['low', 'high']) { window.r.setOptions({ quality }); window.settle(window.s); }
      let sum = 0;
      for (let k = 0; k < a.length; k++) sum += Math.abs(a[k] - b[k]);
      return { diff: sum / a.length, light: a.reduce((n, v) => n + v, 0) / a.length };
    });
    await page.close();
    console.log(`    mean difference ${off.diff.toFixed(2)} of 255 at mean level ${off.light.toFixed(0)}`);
    assert(problems.every((p) => /context/i.test(p) && !/not initialised/.test(p)), problems.join('\n'));
    assert(off.diff < 3 && off.light > 60, 'the picture did not come back');
  },
};

const server = await serve();
url = server.url;
browser = await launch();
let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  if (!name.includes(filter)) continue;
  const t = performance.now();
  console.log(name);
  try { await run(); console.log(`  ok ${((performance.now() - t) / 1000).toFixed(1)}s`); } catch (e) { failed++; console.log(`  FAILED ${e.message}`); }
}
console.log(`${quick ? 'quick check' : 'full check'}: ${((performance.now() - began) / 1000).toFixed(0)}s${failed ? `, ${failed} failed` : ''}`);
await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
