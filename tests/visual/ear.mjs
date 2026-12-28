/**
 * Listens to the music and the effects with numbers: how loud each piece is and how much that changes, how muddy it is,
 * whether a change of scene leaves a hole or a bump, and how far each important sound stands above the music around it.
 *   node tests/visual/ear.mjs [music|mix|joins|apart]
 */
import { launch, serve } from './browser.mjs';

const only = process.argv[2] ?? '';
const { url, close } = await serve();
const browser = await launch();
const page = await browser.newPage();
await page.goto(`${url}render-lab.html?page=none`);
await page.waitForFunction('window.labReady');
await page.evaluate(() => {
  const N = 2048;
  const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  /** Third-octave energies of each frame. */
  const edges = Array.from({ length: 25 }, (_, i) => 50 * 2 ** (i / 3));
  window.bands = (pcm, hop = 1024) => {
    const out = [];
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let s = 0; s + N <= pcm.length; s += hop) {
      for (let i = 0; i < N; i++) { re[i] = pcm[s + i] * win[i]; im[i] = 0; }
      for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
      for (let len = 2; len <= N; len <<= 1) {
        const a = (-2 * Math.PI) / len;
        for (let k = 0; k < len / 2; k++) {
          const c = Math.cos(a * k);
          const d = Math.sin(a * k);
          for (let i = k; i < N; i += len) {
            const q = i + len / 2;
            const x = re[q] * c - im[q] * d;
            const y = re[q] * d + im[q] * c;
            re[q] = re[i] - x; im[q] = im[i] - y; re[i] += x; im[i] += y;
          }
        }
      }
      const e = new Float64Array(edges.length - 1);
      for (let k = 1, b = 0; k < N / 2; k++) {
        const f = (k * 44100) / N;
        if (f < edges[0]) continue;
        while (b < e.length && f >= edges[b + 1]) b++;
        if (b >= e.length) break;
        e[b] += (re[k] ** 2 + im[k] ** 2) / (N * N);
      }
      out.push(e);
    }
    return out;
  };
  window.edges = edges;
  window.db = (x) => 10 * Math.log10(Math.max(1e-12, x));
  window.at = (list, q) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(q * list.length))];
});
const scenes = await page.evaluate(() => window.audio.scenes);
const f = (v) => v.toFixed(1).padStart(6);

if ('music'.includes(only)) {
  console.log('music, 60 s each: loudness of 3 s stretches (dB), its range, share of energy in 150-400 Hz and above 1 kHz');
  for (const scene of scenes) for (const level of ['title', 'dead', 'won', 'dusk'].includes(scene) ? [0] : [0, 0.5, 1]) {
    const r = await page.evaluate(async ([sc, lv]) => {
      const pcm = await window.audio.pcm(64, (m) => m.piece(sc, 0, lv).run(64, 0));
      const loud = [];
      for (let t = 3; t + 3 <= 64; t++) { let e = 0; for (let i = t * 44100; i < (t + 3) * 44100; i++) e += pcm[i] ** 2; loud.push(window.db(e / 132300)); }
      const b = window.bands(pcm, 4096);
      let all = 0; let mud = 0; let high = 0;
      for (const e of b) e.forEach((v, i) => { all += v; const hz = window.edges[i]; if (hz >= 150 && hz < 400) mud += v; if (hz >= 1000) high += v; });
      return { mean: window.at(loud, 0.5), range: window.at(loud, 0.95) - window.at(loud, 0.05), mud: mud / all, high: high / all };
    }, [scene, level]);
    console.log(`  ${scene.padEnd(9)} ${level.toFixed(1)}  ${f(r.mean)}  range ${f(r.range)}  150-400 Hz ${f(r.mud * 100)}%  over 1 kHz ${f(r.high * 100)}%`);
  }
}

let failed = 0;
if ('mix'.includes(only)) {
  /** Sounds that tell the player something they must act on. */
  const critical = ['hurt', 'windup', 'wake', 'freeze', 'spawn', 'gather', 'toll', 'chant', 'swing', 'cut', 'crash', 'ignite', 'snuff', 'stairs', 'lowOil', 'lampOut', 'pickup', 'heal', 'chime', 'deny', 'wrath', 'turning', 'near', 'crack', 'ui_doom', 'lamp', 'pyre', 'shine', 'mend'];
  const known = await page.evaluate(() => window.audio.sounds);
  console.log(`effects: ${known.join(' ')}`);
  console.log('margin of each important effect over the full music (its loudest tenth), in the effect\'s own strongest bands');
  const beds = ['cloister', 'cistern', 'undersun', 'boss', 'undersun hot'];
  await page.evaluate(async (list) => {
    window.beds = {};
    for (const sc of list) {
      const b = window.bands(await window.audio.pcm(64, (m) => { const p = m.piece(sc.split(' ')[0], 0, 1); p.setHeat(sc.includes('hot') ? 1 : 0, 0); p.run(64, 0); }), 2048);
      window.beds[sc] = Array.from(b[0], (_, i) => window.at(b.map((e) => e[i]), 0.9));
    }
  }, beds);
  for (const id of known.filter((n) => critical.includes(n))) {
    const r = await page.evaluate(async (s) => {
      const b = window.bands(await window.audio.pcm(3, (m) => m.play(s, 0.05)), 512);
      const peak = Array.from(b[0], (_, i) => Math.max(...b.map((e) => e[i])));
      const top = peak.map((v, i) => [v, i]).sort((x, y) => y[0] - x[0]).slice(0, 4).map(([, i]) => i);
      return Object.fromEntries(Object.entries(window.beds).map(([sc, bed]) => { const m = top.map((i) => [window.db(peak[i]) - window.db(bed[i]), window.edges[i]]).sort((x, y) => y[0] - x[0])[0]; return [sc, m]; }));
    }, id);
    const low = Math.min(...Object.values(r).map(([m]) => m));
    if (low < 6) failed++;
    console.log(`  ${id.padEnd(9)} ${Object.entries(r).map(([sc, [m, hz]]) => `${sc} ${f(m)} dB at ${Math.round(hz)} Hz`).join('  ')}${low < 6 ? '  TOO LOW' : ''}`);
  }
}

if ('apart'.includes(only)) {
  /** The sounds of the late floors, which must be known without looking. */
  const young = ['chest', 'glass', 'shine', 'lamp', 'candle', 'pyre', 'mend'];
  const known = (await page.evaluate(() => window.audio.sounds)).filter((id) => !id.startsWith('ui_'));
  console.log('how far each sound is from the one most like it, by pitch and by course (0 the same, 1 nothing in common)');
  const prints = {};
  for (const id of known) prints[id] = await page.evaluate(async (s) => {
    // Ears hear steps of loudness, and the beginning of a sound better than its end.
    const b = window.bands(await window.audio.pcm(2, (m) => m.play(s, 0.05)), 512);
    const cuts = [0.03, 0.08, 0.13, 0.21, 0.35, 0.6, 1.1];
    const v = cuts.slice(1).flatMap((to, i) => { const part = b.slice(Math.floor(cuts[i] * 44100 / 512), Math.ceil(to * 44100 / 512)); return Array.from(b[0], (_, k) => (part.reduce((sum, e) => sum + e[k], 0) / part.length) ** 0.3); });
    // The voices of the tail that every sound has in this church tell nothing.
    const mean = v.reduce((x, y) => x + y, 0) / v.length;
    const c = v.map((x) => x - mean);
    const len = Math.hypot(...c);
    return c.map((x) => x / len);
  }, id);
  const far = (a, b) => 1 - prints[a].reduce((sum, x, i) => sum + x * prints[b][i], 0);
  const next = Object.fromEntries(known.map((a) => [a, known.filter((b) => b !== a).map((b) => [b, far(a, b)]).sort((x, y) => x[1] - y[1])]));
  const usual = known.filter((id) => !young.includes(id)).map((id) => next[id][0][1]).sort((a, b) => a - b);
  const typical = usual[usual.length >> 1];
  console.log(`  half of the other sounds are nearer than ${typical.toFixed(2)} to their neighbour; the nearest pair is ${usual[0].toFixed(2)}`);
  for (const id of young) {
    const [[a, d], ...rest] = next[id];
    if (d < typical) failed++;
    console.log(`  ${id.padEnd(9)} ${a} ${d.toFixed(2)}, then ${rest.slice(0, 3).map(([b, e]) => `${b} ${e.toFixed(2)}`).join(', ')}${d < typical ? '  TOO ALIKE' : ''}`);
  }
}

if ('joins'.includes(only)) {
  console.log('changes of scene and of intensity: quietest and loudest half second in the 5 s after it, against the seconds before');
  for (const [a, la, b, lb] of [['title', 0, 'cloister', 0], ['cloister', 0.2, 'boss', 0], ['boss', 1, 'cistern', 0], ['cistern', 0, 'dead', 0], ['boss', 1, 'won', 0], ['boss', 1, 'dusk', 0], ['cloister', 0, 'cloister', 1], ['undersun', 1, 'undersun', 0]]) {
    const r = await page.evaluate(async ([s0, l0, s1, l1]) => {
      const pcm = await window.audio.pcm(26, (m) => {
        const p = m.piece(s0, 0, l0);
        if (s0 === s1) { p.run(12, 0); p.setIntensity(l1, 12); p.run(26, 12); return; }
        p.run(12.6, 0);
        p.end(12, s1 === 'boss' ? 0.9 : 3);
        m.piece(s1, 12.1, l1).run(26, 12.1);
      });
      const rms = (t, d) => { let e = 0; for (let i = Math.floor(t * 44100); i < (t + d) * 44100; i++) e += pcm[i] ** 2; return window.db(e / (d * 44100)); };
      const after = Array.from({ length: 10 }, (_, i) => rms(12 + i / 2, 0.5));
      return { before: rms(6, 6), low: Math.min(...after), high: Math.max(...after), settled: rms(18, 7) };
    }, [a, la, b, lb]);
    console.log(`  ${`${a} ${la} to ${b} ${lb}`.padEnd(26)} before ${f(r.before)}  quietest ${f(r.low)}  loudest ${f(r.high)}  settled ${f(r.settled)}`);
  }
}
await browser.close();
await close();
process.exit(failed ? 1 : 0);
