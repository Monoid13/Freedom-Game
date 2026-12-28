/**
 * Where the time goes until the title and the first floor can be seen, on software GL.
 *   node tests/visual/load.mjs [title|floor] [width] [height] [runs]
 * `compile` is what the first drawing takes longer than the second: drivers put it off until then.
 * Every kind of work is waited for before the next begins, so the parts add up but overlap less than in real play.
 */
import { launch, serve } from './browser.mjs';

const [only = '', width = '1366', height = '768', runs = '3'] = process.argv.slice(2);

/** Runs in the page before anything else. */
function stopwatch() {
  const spent = window.spent = { paint: 0, raster: 0, upload: 0, compile: 0, draw: 0 };
  const now = () => performance.now();
  const P = WebGL2RenderingContext.prototype;
  const px = new Uint8Array(4);
  const finish = (gl) => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const time = (name, kind, sync) => {
    const f = P[name];
    P[name] = function (...a) {
      const src = a.at(-1);
      if (kind === 'upload' && src instanceof HTMLCanvasElement) { const t = now(); src.getContext('2d').getImageData(0, 0, 1, 1); spent.raster += now() - t; }
      const t = now();
      const out = f.apply(this, a);
      if (sync) finish(this);
      spent[kind] += now() - t;
      return out;
    };
  };
  for (const n of ['texImage2D', 'texSubImage2D', 'generateMipmap']) time(n, 'upload', true);
  for (const n of ['compileShader', 'linkProgram', 'getProgramParameter', 'getShaderParameter']) time(n, 'compile', false);
  for (const n of ['drawArrays', 'drawArraysInstanced', 'clear']) time(n, 'draw', false);
  window.finish = finish;
}

const server = await serve();
const browser = await launch();
for (const [name, query] of [['title', 'page=title'], ['floor', 'raw=1']]) {
  if (!name.includes(only)) continue;
  for (const low of ['', '&low=1']) {
    let best = null;
    for (let run = 0; run < Number(runs); run++) {
      const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) } });
      await page.addInitScript(stopwatch);
      await page.goto(`${server.url}render-lab.html?manual=1&${query}${low}`);
      await page.waitForFunction('window.labReady', null, { timeout: 60_000 });
      const r = await page.evaluate(async () => {
        const { spent, r: scene, finish } = window;
        const canvas = document.querySelector('canvas');
        const gl = canvas.getContext('webgl2');
        const f = WebGL2RenderingContext.prototype;
        let shown = 0;
        // A picture is there once something has been drawn on to the canvas itself.
        let target = null;
        const bind = f.bindFramebuffer;
        f.bindFramebuffer = function (t, b) { target = b; return bind.call(this, t, b); };
        const draw = f.drawArrays;
        f.drawArrays = function (...a) { if (!target) shown++; return draw.apply(this, a); };
        let t = 0;
        let frames = 0;
        let busy = 0;
        const boot = spent.compile;
        const steps = [];
        for (; frames < 4000 && !shown; frames++) {
          const a = performance.now();
          scene.frame(t += 16);
          const d = performance.now();
          if (shown) finish(gl);
          const e = performance.now();
          spent.draw += e - d;
          busy += e - a;
          steps.push(e - a);
          await new Promise((k) => setTimeout(k));
        }
        const { raster, upload, draw: drawn } = spent;
        let again = Infinity;
        for (let i = 0; i < 3; i++) { const a = performance.now(); scene.frame(t += 100); finish(gl); again = Math.min(again, performance.now() - a); }
        const first = steps.at(-1);
        return { frames, total: busy + boot, paint: busy - raster - upload - drawn, raster, upload, compile: boot + drawn - Math.min(drawn, again), draw: Math.min(drawn, again), first, longestBefore: Math.max(...steps.slice(0, -1)) };
      });
      await page.close();
      if (!best || r.total < best.total) best = r;
    }
    console.log(`${name}${low ? ' low' : ''}: ${Object.entries(best).map(([k, v]) => `${k} ${v.toFixed(0)}`).join('  ')}`);
  }
}
await browser.close();
await server.close();
