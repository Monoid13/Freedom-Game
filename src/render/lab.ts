/** Dev-only bench for the renderer and the audio engine. Not part of the production build. */
import type { Action, Enemy, EnemyKind, GameState, LanternId, Stratum } from '../core/index';
import { ENEMIES, computeLight, legalActions, newRun, previewAction, step } from '../core/index';
import { Mixer } from '../audio/engine';
import { SOUNDS, type SoundId } from '../audio/sfx';
import { SCORES } from '../audio/theory';
import type { MusicScene } from '../audio/index';
import { buildAtlas } from './art/atlas';
import { createRenderer, createTitleScene } from './index';

const q = new URLSearchParams(location.search);
const page = q.get('page') ?? 'board';
const lab = window as unknown as Record<string, unknown>;
const num = (k: string, d: number): number => Number(q.get(k) ?? d);

/** A state from the real generator, then bent into the shape we want to look at. */
export function fixture(stratum: Stratum, lantern: LanternId, seed: string): GameState {
  const depth = { cloister: 1, cistern: 5, undersun: 9 }[stratum];
  let s = newRun({ seed, lantern }).state;
  s = structuredClone(s);
  // Walk the run forward without playing it: jump through the path screen.
  let guard = 0;
  while (s.floor.index < depth && guard++ < 60) {
    s.phase = 'play';
    s.enemies = [];
    s.floor.boss = false;
    s.floor.stairsOpen = true;
    const st = s.floor.stairs;
    const near = [[0, 1, 0], [0, -1, 2], [1, 0, 3], [-1, 0, 1]].find(([dx, dy]) => s.floor.tiles[(st.y + dy!) * s.floor.width + st.x + dx!] === 'floor');
    if (!near) break;
    s.player.x = st.x + near[0]!;
    s.player.y = st.y + near[1]!;
    s.player.hp = s.player.maxHp;
    s = structuredClone(step(s, { type: 'move', dir: near[2] as 0 }).state);
    for (let i = 0; i < 4 && s.phase !== 'play'; i++) s = structuredClone(step(s, { type: 'choose', index: 0 }).state);
  }
  return s;
}

function gallery(stratum: Stratum, lantern: LanternId, lit: boolean, wind: boolean): GameState {
  const s = fixture(stratum, lantern, 'gallery');
  const W = 13;
  const H = 9;
  s.floor.width = W;
  s.floor.height = H;
  s.floor.tiles = Array.from({ length: W * H }, (_, i) => (i % W === 0 || i % W === W - 1 || i < W || i >= W * (H - 1) ? 'wall' : 'floor'));
  s.floor.braziers = [];
  s.floor.pickups = [];
  s.floor.marks = [];
  s.floor.stairs = { x: 11, y: 7 };
  s.floor.tiles[7 * W + 11] = 'stairs';
  s.player.x = 6;
  s.player.y = 7;
  s.player.dir = 2;
  s.player.shutterOpen = false;
  s.floor.lights = lit ? [{ id: 900, x: 3, y: 4, kind: 'flare', radius: 6, ttl: 9 }, { id: 901, x: 9, y: 4, kind: 'flare', radius: 6, ttl: 9 }] : [];
  const kinds = Object.keys(ENEMIES) as EnemyKind[];
  s.enemies = kinds.filter((k) => k !== 'eclipse' || !lit).map((kind, i) => {
    const boss = i >= 8;
    const x = boss ? [2, 5, 7, 10][i - 8]! : 2 + (i % 4) * 3 - (i > 3 ? 1 : 0);
    const y = boss ? 6 : 2 + Math.floor(i / 4) * 1.5;
    return { id: 100 + i, kind, x, y: Math.floor(y), hp: ENEMIES[kind].hp, maxHp: ENEMIES[kind].hp, dir: 1, data: {}, windup: wind ? { tiles: [{ x: x + 1, y: Math.floor(y) }], damage: 1 } : null } as Enemy;
  });
  return s;
}

if (page === 'atlas') {
  const t = performance.now();
  const atlas = buildAtlas(1);
  document.title = `atlas ${(performance.now() - t).toFixed(0)}ms ${atlas.albedo.width}x${atlas.albedo.height}`;
  const c = q.get('emissive') ? atlas.emissive : atlas.albedo;
  c.style.background = q.get('bg') ?? '#4a4a55';
  document.body.append(c);
  document.body.style.overflow = 'auto';
} else if (page === 'title') {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100vw;height:100vh';
  document.body.append(canvas);
  const t = createTitleScene(canvas, { quality: q.get('low') ? 'low' : 'high' });
  t.resize(innerWidth, innerHeight, devicePixelRatio);
  Object.assign(lab, { r: t });
  if (!q.get('manual')) { const loop = (ms: number): void => { t.frame(ms); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
} else if (page === 'board') {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100vw;height:100vh';
  document.body.append(canvas);
  const r = createRenderer(canvas, { quality: q.get('low') ? 'low' : 'high', reducedMotion: !!q.get('still') });
  if (q.get('hc')) r.setOptions({ highContrast: true });
  const size = (): void => r.resize(innerWidth, innerHeight, devicePixelRatio, { top: num('it', 0), right: 0, bottom: num('ib', 0), left: 0 });
  size();
  addEventListener('resize', size);
  const stratum = (q.get('s') ?? 'cloister') as Stratum;
  const lantern = (q.get('l') ?? 'hooded') as LanternId;
  let s = q.get('gallery') ? gallery(stratum, lantern, !!q.get('lit'), !!q.get('wind')) : fixture(stratum, lantern, q.get('seed') ?? 'lab');
  const patch = q.get('patch');
  if (patch) Object.assign(s, (new Function('s', `${patch};return s`) as (s: GameState) => GameState)(s));
  r.reset(s);
  const act = (a: Action): void => { const n = step(s, a); s = n.state; r.apply(s, n.events); };
  let auto = num('auto', 0);
  let k = 0;
  while (auto-- > 0) { const l = legalActions(s).filter((a) => a.type !== 'choose'); if (!l.length) break; act(l[(k++ * 7919 + 13) % l.length]!); }
  if (q.get('fast')) for (let i = 0; i < 40; i++) r.frame(i * 100);
  let n = q.get('fast') ? 40 : 0;
  const loop = (t: number): void => { r.frame(n * 100 + t); n = n + 0; requestAnimationFrame(loop); };
  if (!q.get('manual')) requestAnimationFrame(loop);
  /** Mean cost of a frame in ms, waiting for the GPU each time. */
  const bench = (frames: number): number => {
    const gl = canvas.getContext('webgl2')!;
    const px = new Uint8Array(4);
    r.frame(1e6);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let i = 1; i <= frames; i++) { r.frame(1e6 + i * 16); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    return (performance.now() - t0) / frames;
  };
  Object.assign(lab, { r, bench, act, step, legalActions, previewAction, computeLight, setState(x: GameState) { s = x; r.reset(s); } });
  Object.defineProperty(lab, 's', { get: () => s });
  addEventListener('keydown', (e) => {
    const d = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 }[e.key];
    if (d !== undefined) act({ type: e.shiftKey ? 'face' : 'move', dir: d as 0 });
    else if (e.key === ' ') act({ type: 'shutter' });
    else if (e.key === '.') act({ type: 'wait' });
  });
  canvas.addEventListener('pointermove', (e) => {
    const v = r.screenToTile(e.clientX, e.clientY);
    const dx = (v?.x ?? 0) - s.player.x;
    const dy = (v?.y ?? 0) - s.player.y;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
    r.setOverlay(v ? { hover: v, preview: previewAction(s, { type: 'move', dir }) } : null);
  });
}

/** Render offline and measure, because the bench cannot listen. */
async function measure(seconds: number, fill: (m: Mixer) => void, volumes = { master: 0.8, music: 0.7, sfx: 0.85 }): Promise<Record<string, number>> {
  const sr = 44100;
  const ctx = new OfflineAudioContext(2, seconds * sr, sr);
  const m = new Mixer(ctx);
  m.setVolumes(volumes, false);
  fill(m);
  const buf = await ctx.startRendering();
  let peak = 0;
  let sum = 0;
  let bad = 0;
  let dc = 0;
  let jump = 0;
  let loud = 0;
  let clipped = 0;
  const win = Math.floor(sr * 0.4);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let w = 0;
    for (let i = 0; i < d.length; i++) {
      const v = d[i]!;
      if (!Number.isFinite(v)) { bad++; continue; }
      peak = Math.max(peak, Math.abs(v));
      if (Math.abs(v) > 0.97) clipped++;
      sum += v * v;
      dc += v;
      w += v * v;
      if (i >= win) w -= d[i - win]! ** 2;
      loud = Math.max(loud, w / win);
      if (i) jump = Math.max(jump, Math.abs(v - d[i - 1]!));
    }
  }
  const n = buf.length * 2;
  let tail = 0;
  for (let i = buf.length - 200; i < buf.length; i++) tail = Math.max(tail, Math.abs(buf.getChannelData(0)[i]!));
  const db = (x: number): number => Math.round(20 * Math.log10(Math.max(1e-6, x)) * 10) / 10;
  return { peak: db(peak), rms: db(Math.sqrt(sum / n)), loudest: db(Math.sqrt(Math.max(0, loud))), dc: Math.abs(dc / n), jump, bad, clipped, tail: db(tail) };
}
lab.audio = {
  sounds: Object.keys(SOUNDS), scenes: Object.keys(SCORES),
  sound: (id: SoundId, count = 1) => measure(id === 'bossDeath' || id === 'death' || id === 'victory' || id === 'toll' ? 10 : 6, (m) => m.play(id, 0.05, 0, count)),
  music: (scene: MusicScene, level: number, seconds = 40) => measure(seconds, (m) => m.piece(scene, 0, level).run(seconds, 0)),
  storm: () => measure(8, (m) => {
    m.piece('boss', 0, 1).run(8, 0);
    ['hurt', 'crash', 'bossDeath', 'toll', 'wrath', 'swing', 'ignite', 'stairs', 'crumble'].forEach((id) => m.play(id as SoundId, 3, 0, 3));
  }, { master: 1, music: 1, sfx: 1 }),
};
lab.labReady = true;
