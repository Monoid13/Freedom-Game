/**
 * What one picture costs, in counts and not in time, for the fullest boards on a phone and on a large screen.
 *   node tests/visual/count.mjs [part of a line's name, such as "phone", "2560" or "sun"]
 * `fill` is the area drawn per frame, in screens: how often every pixel of the canvas is worked on, by which program.
 * `board` is the size of the lit scene, before it is scaled to the canvas.
 */
import { launch, serve } from './browser.mjs';

const SPRITE = 32;
const EFFECT = 12;

function countWork() {
  const P = WebGL2RenderingContext.prototype;
  const w = window.work = { reused: 0, draws: 0, uploads: 0, uploadKB: 0, buffersKB: 0, uniforms: 0, fill: {} };
  // A reflected batch is drawn again after other buffers have been uploaded.
  let buffer, vao;
  const instances = new Map(), batches = new Map();
  let program = null;
  let view = [0, 0];
  const names = new Map();
  const wrap = (n, fn) => { const f = P[n]; P[n] = function (...a) { fn.call(this, ...a); return f.apply(this, a); }; };
  wrap('shaderSource', function (s, src) { s.src = src; });
  wrap('attachShader', (p, s) => {
    if (!s.src.includes('out vec4 o')) return;
    names.set(p, s.src.includes('uSurround') ? 'board' : s.src.includes('uSprites') ? 'figures' : s.src.includes('uHdr, uPx') ? 'effects' : s.src.includes('uVignette') ? 'lens' : s.src.includes('uBodyN') ? 'shadows' : 'bloom');
  });
  wrap('useProgram', (p) => { program = p; });
  wrap('viewport', (x, y, vw, vh) => { view = [vw, vh]; });
  wrap('bindVertexArray', (v) => { vao = v; });
  wrap('bindBuffer', (t, b) => { if (t === P.ARRAY_BUFFER) buffer = b; });
  wrap('vertexAttribPointer', (i) => { if (i === 1) instances.set(vao, buffer); });
  wrap('bufferData', (t, d, u, o, n) => {
    if (d instanceof Float32Array) {
      batches.set(buffer, { data: d, drawn: false });
      w.buffersKB += (n ?? d.length) * 4 / 1024;
    }
  });
  for (const n of ['texImage2D', 'texSubImage2D']) wrap(n, (...a) => { const d = a.at(-1); w.uploads++; w.uploadKB += (d?.byteLength ?? (d?.width ?? 0) * (d?.height ?? 0) * 4) / 1024; });
  for (const n of Object.getOwnPropertyNames(P).filter((k) => /^uniform\d/.test(k))) wrap(n, () => { w.uniforms++; });
  const add = (px) => { const k = names.get(program) ?? '?'; w.fill[k] = (w.fill[k] ?? 0) + px; w.draws++; };
  wrap('drawArrays', () => add(view[0] * view[1]));
  wrap('drawArraysInstanced', (mode, first, vertices, count) => {
    // Half sizes for effects, whole ones for figures, in tiles. The tile is told apart by the caller.
    const stride = names.get(program) === 'figures' ? window.strides[0] : window.strides[1];
    const batch = batches.get(instances.get(vao));
    if (batch.drawn && names.get(program) === 'figures') w.reused++;
    batch.drawn = true;
    const { data } = batch;
    let area = 0;
    for (let i = 0; i < count * stride; i += stride) area += Math.abs(data[i + 2] * data[i + 3]) * (stride === window.strides[1] ? 4 : 1);
    add(area * (window.tilePx * view[0] / document.querySelector('canvas').width) ** 2);
  });
}

const only = process.argv[2] ?? '';
const server = await serve();
const browser = await launch();
for (const [name, width, height, dpr, insets] of [['phone 390x844 at 3x', 390, 844, 3, '&it=120&ib=300'], ['2560x1440', 2560, 1440, 1, '&it=40&ib=40']]) {
  for (const [scene, stratum] of [['crowd', 'cloister'], ['crowd', 'cistern'], ['crowd', 'undersun'], ['sexton', 'cloister'], ['saints', 'cistern'], ['sun', 'undersun']]) {
    for (const low of ['', '&low=1']) {
      if (!`${name} ${scene} ${stratum}${low ? ' low' : ''}`.includes(only)) continue;
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
      await page.addInitScript(countWork);
      await page.addInitScript((s) => { window.strides = s; }, [SPRITE, EFFECT]);
      await page.goto(`${server.url}render-lab.html?manual=1&s=${stratum}${insets}${low}`, { waitUntil: 'commit' });
      await page.waitForFunction('window.labReady', null, { timeout: 60_000 });
      const r = await page.evaluate(([scene, stratum, low]) => {
        const s = window.room(stratum, 'hooded', 13, 11);
        s.player.x = 6;
        s.player.y = 9;
        s.player.dir = 0;
        s.player.shutterOpen = true;
        const foe = (kind, x, y, n) => s.enemies.push({ id: n + 1, kind, x, y, hp: 6, maxHp: 6, dir: 1, data: {}, windup: n % 2 ? { tiles: [{ x: x + 1, y }], damage: 1 } : null });
        const fire = (x, y, n) => { s.floor.tiles[y * 13 + x] = 'brazier'; s.floor.braziers.push({ id: 50 + n, x, y, lit: true }); };
        [[2, 2], [10, 2], [2, 8], [10, 8]].forEach(([x, y], i) => fire(x, y, i));
        if (scene === 'crowd') {
          ['husk', 'lurcher', 'moth', 'cantor', 'brute', 'eclipse', 'snuffer', 'wraith', 'husk', 'moth', 'cantor', 'brute'].forEach((k, i) => foe(k, 2 + (i % 4) * 3 - (i > 7 ? 1 : 0), 3 + (i >> 2) * 2, i));
          for (let i = 0; i < 4; i++) s.floor.lights.push({ id: 80 + i, x: 3 + i * 2, y: 1, kind: i % 2 ? 'candle' : 'flare', radius: 2, ttl: 5 });
        } else ({ sexton: ['sexton'], saints: ['saintA', 'saintB'], sun: ['drownedSun'] })[scene].forEach((k, i) => foe(k, 5 + i * 3, 4, i));
        window.tilePx = window.r.tileToScreen({ x: 1, y: 1 }).size * devicePixelRatio;
        window.settle(s);
        window.tilePx = window.r.tileToScreen({ x: 1, y: 1 }).size * devicePixelRatio;
        let t = 1e5;
        // The sprites are painted and sent once, a few per frame: count what is left when that is over.
        const w = window.work;
        for (let quiet = 0, seen = -1, i = 0; quiet < 12 && i < 2000; i++) {
          window.r.frame(t += 50);
          quiet = w.uploads === seen ? quiet + 1 : 0;
          seen = w.uploads;
        }
        Object.assign(w, { draws: 0, uploads: 0, uploadKB: 0, buffersKB: 0, uniforms: 0, reused: 0, fill: {} });
        const n = 10;
        for (let i = 0; i < n; i++) window.r.frame(t += 16);
        if (w.reused !== (stratum === 'cistern' && !low ? n : 0)) throw new Error(`unexpected figure batch reuse: ${w.reused}`);
        const c = document.querySelector('canvas');
        const px = c.width * c.height;
        return { canvas: `${c.width}x${c.height}`, draws: w.draws / n, reused: w.reused / n, uploads: w.uploads / n, uploadKB: w.uploadKB / n, buffersKB: w.buffersKB / n, uniforms: w.uniforms / n, fill: Object.fromEntries(Object.entries(w.fill).map(([k, v]) => [k, v / n / px])) };
      }, [scene, stratum, low]);
      const { fill, canvas, ...rest } = r;
      const total = Object.values(fill).reduce((a, b) => a + b, 0);
      console.log(`${name} ${canvas} ${scene} ${stratum}${low ? ' low' : ''}: ${Object.entries(rest).map(([k, v]) => `${k} ${+v.toFixed(1)}`).join(', ')}; fill ${total.toFixed(2)} (${Object.entries(fill).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')})`);
      await page.close();
    }
  }
}
await browser.close();
await server.close();
