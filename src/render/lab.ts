/** Dev-only bench for the renderer and the audio engine. Not part of the production build. */
import type { Action, Enemy, EnemyKind, GameState, LanternId, Stratum } from '../core/index';
import { ENEMIES, computeLight, legalActions, newRun, previewAction, step } from '../core/index';
import { Mixer } from '../audio/engine';
import { SOUNDS, type SoundId } from '../audio/sfx';
import { SCORES } from '../audio/theory';
import type { MusicScene } from '../audio/index';
import { paintCell, planSheet } from './art/atlas';
import { isBoss } from './art/creatures';
import { paintIcon } from './art/icon';
import { createRenderer, createTitleScene } from './index';
import { hash2 } from './noise';
import { BEARER_SEED } from './renderer';
import { SPRITE_STRIDE } from './shaders';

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
  const all = Object.keys(ENEMIES) as EnemyKind[];
  const small = all.filter((k) => !isBoss(k) && (k !== 'eclipse' || !lit));
  s.enemies = [...small, ...all.filter(isBoss)].map((kind, i) => {
    const n = i - small.length;
    const x = n >= 0 ? [2, 5, 7, 10][n]! : i < 8 ? 2 + (i % 4) * 3 - (i > 3 ? 1 : 0) : 3 + (i - 8) * 6;
    const y = n >= 0 ? 6 : 2 + Math.floor(i / 4) * 1.5;
    return { id: 100 + i, kind, x, y: Math.floor(y), hp: ENEMIES[kind].hp, maxHp: ENEMIES[kind].hp, dir: 1, data: {}, windup: wind ? { tiles: [{ x: x + 1, y: Math.floor(y) }], damage: 1 } : null } as Enemy;
  });
  return s;
}

/** An empty walled room, for boards built by hand. */
export function room(stratum: Stratum, lantern: LanternId, w: number, h: number): GameState {
  const s = fixture(stratum, lantern, 'room');
  s.floor = {
    ...s.floor, width: w, height: h, braziers: [], pickups: [], marks: [], lights: [], darks: [], boss: false, stairs: { x: w - 2, y: h - 2 },
    tiles: Array.from({ length: w * h }, (_, i) => (i % w === 0 || i % w === w - 1 || i < w || i >= w * (h - 1) ? 'wall' : 'floor')),
  };
  s.floor.tiles[(h - 2) * w + w - 2] = 'stairs';
  s.enemies = [];
  s.player.x = s.player.y = 1;
  s.player.dir = 2;
  s.player.shutterOpen = false;
  return s;
}

/**
 * How much of one figure can be seen. Its sprite is drawn once in white and once in black, by rewriting its instance
 * on the way to the GPU: whatever changes on screen is that figure, whatever does not is covered.
 */
const PLAYER = 0;
/** Out of 255: half of what a fully uncovered figure swings. */
const SHOWS = 90;
let uploads = 0;
let probe: { seed: number; v: number } | null = null;
const upload = WebGL2RenderingContext.prototype.bufferData as unknown as (...a: unknown[]) => void;
WebGL2RenderingContext.prototype.bufferData = function (this: WebGL2RenderingContext, ...a: unknown[]): void {
  const [, data, , , n] = a;
  uploads++;
  if (probe && data instanceof Float32Array && typeof n === 'number' && data.length % SPRITE_STRIDE === 0) {
    for (let o = 0; o < n; o += SPRITE_STRIDE) if (Math.abs(data[o + 30]! - probe.seed) < 1e-4) { data[o + 16] = data[o + 17] = data[o + 18] = probe.v; data[o + 19] = 1; data[o + 21] = 0; }
  }
  upload.apply(this, a);
} as typeof WebGL2RenderingContext.prototype.bufferData;

if (page === 'atlas') {
  const t = performance.now();
  const plan = planSheet(1);
  const c = document.createElement('canvas');
  c.width = plan.w;
  c.height = plan.h;
  const g = c.getContext('2d')!;
  for (const slot of plan.slots.values()) {
    const art = paintCell(slot);
    const src = q.get('emissive') ? art.emissive : art.albedo;
    if (src) g.drawImage(src, slot.x, slot.y);
  }
  document.title = `atlas ${(performance.now() - t).toFixed(0)}ms ${c.width}x${c.height}`;
  c.style.background = q.get('bg') ?? '#4a4a55';
  document.body.append(c);
  document.body.style.overflow = 'auto';
} else if (page === 'title') {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100vw;height:100vh';
  document.body.append(canvas);
  const t = createTitleScene(canvas, { quality: q.get('low') ? 'low' : 'high', reducedMotion: !!q.get('still'), scene: (q.get('scene') ?? 'title') as 'title', from: num('from', 0) });
  t.resize(innerWidth, innerHeight, devicePixelRatio);
  Object.assign(lab, { r: t });
  if (!q.get('manual')) { const loop = (ms: number): void => { t.frame(ms); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
} else if (page === 'board') {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100vw;height:100vh';
  document.body.append(canvas);
  const r = createRenderer(canvas, { flat: !!q.get('flat'), quality: q.get('low') ? 'low' : 'high', reducedMotion: !!q.get('still') });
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
  let clock = 0;
  const settle = (state: GameState): void => {
    s = state;
    r.reset(s);
    // Frames that only paint sprites draw nothing and do not count.
    for (let shown = 0; shown < 4;) { const n = uploads; r.frame(clock += 100); if (uploads > n) shown++; }
  };
  const pixels = (): Uint8Array => {
    const gl = canvas.getContext('webgl2')!;
    const px = new Uint8Array(canvas.width * canvas.height * 4);
    r.frame(clock);
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  };
  /** Brightness swing of one figure at every pixel. id 0 is the bearer. */
  const swing = (state: GameState, id: number): Int16Array => {
    settle(state);
    const seed = id === PLAYER ? BEARER_SEED : hash2(id, 17) * 50;
    probe = { seed, v: 1 };
    const a = pixels();
    probe = { seed, v: 0 };
    const b = pixels();
    probe = null;
    const out = new Int16Array(a.length / 4);
    for (let i = 0; i < out.length; i++) out[i] = a[i * 4 + 1]! - b[i * 4 + 1]!;
    return out;
  };
  let known: { key: string; whole: Int16Array } | null = null;
  /** Share of a figure's silhouette that stays visible in `crowded` compared with `alone`. */
  const visible = (crowded: GameState, alone: GameState, id: number): number => {
    const key = `${id} ${JSON.stringify(alone)}`;
    const whole = known?.key === key ? known.whole : swing(alone, id);
    known = { key, whole };
    const seen = swing(crowded, id);
    // Areas, not pixel pairs: figures breathe between the two pictures.
    let n = 0;
    let k = 0;
    for (let i = 0; i < whole.length; i++) { if (whole[i]! > SHOWS) n++; if (seen[i]! > SHOWS) k++; }
    return n ? k / n : -1;
  };
  Object.assign(lab, { room, settle, visible, pixels, r, bench, act, step, legalActions, previewAction, computeLight, setState(x: GameState) { s = x; r.reset(s); } });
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
lab.fix = fixture;
lab.audio = {
  /** Mono samples of whatever `fill` plays, for scripts that analyse. */
  pcm: async (seconds: number, fill: (m: Mixer) => void): Promise<Float32Array> => {
    const ctx = new OfflineAudioContext(1, seconds * 44100, 44100);
    const m = new Mixer(ctx);
    m.setVolumes({ master: 0.8, music: 0.7, sfx: 0.85 }, false);
    fill(m);
    return (await ctx.startRendering()).getChannelData(0);
  },
  sounds: Object.keys(SOUNDS), scenes: Object.keys(SCORES),
  sound: (id: SoundId, count = 1) => measure(/(Rise|Descend|Death|mourn)/.test(id) || id === 'death' || id === 'victory' || id === 'toll' ? 10 : 6, (m) => m.play(id, 0.05, 0, count)),
  music: (scene: MusicScene, level: number, seconds = 40) => measure(seconds, (m) => m.piece(scene, 0, level).run(seconds, 0)),
  storm: () => measure(8, (m) => {
    m.piece('boss', 0, 1).run(8, 0);
    ['hurt', 'crash', 'sunDeath', 'toll', 'wrath', 'swing', 'ignite', 'stairs', 'crumble'].forEach((id) => m.play(id as SoundId, 3, 0, 3));
  }, { master: 1, music: 1, sfx: 1 }),
};
lab.icon = (px: number, bleed: boolean): string => paintIcon(px, bleed).toDataURL('image/png');
lab.labReady = true;
