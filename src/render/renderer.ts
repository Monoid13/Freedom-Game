import type { GameEvent, GameState } from '../core/index';
import { ECLIPSE_REACH_SQ, ENEMIES } from '../core/index';
import { type Frame, bearerKey, creatureKey, pillarKey } from './art/atlas';
import { FLAME_AT, VIEWS } from './art/bearers';
import { type BoardArt, paintBoard } from './art/board';
import { roomOf } from './art/rooms';
import { isBoss } from './art/creatures';
import { REACH, clamp01, lerp, outBack, outCubic, recoil } from './easing';
import { Curtain, collect, type GL, type Program, QuadBatch, type Target, type TargetFormat, freeTarget, getContext, pickHdr, program, target, texture, uploadCanvas } from './gl';
import { type Layout, NO_INSETS, computeLayout, pickTile, tileRect } from './layout';
import { Masonry } from './masonry';
import { hash2 } from './noise';
import { PALETTES, type RGB, type StratumPalette } from './palette';
import { type Actor, FOOT, Scene } from './scene';
import {
  BOARD_FS, BOARD_VS, DOWN_FS, FINAL_FS, FX, FX_FS, FX_LAYOUT, FX_STRIDE, FX_VS, MAX_BODIES, MAX_LIGHTS, POST_VS,
  SHADOW_FS, SHADOW_RES, SHADOW_VS, SPRITE_FS, SPRITE_LAYOUT, SPRITE_STRIDE, SPRITE_VS, UP_FS,
} from './shaders';
import { Sheet } from './sheet';
import { paintSurround } from './art/surround';
import { Rest } from './pace';
import { BOSS, soulAt, ENEMY_IMPACT, IMPACT } from './timeline';
import type { Insets, Overlay, Quality, Renderer, RendererOptions } from './types';

/** Everything that lives on the GPU. Rebuilt whole after a context loss. */
interface Gpu {
  shadow: Program; board: Program; sprite: Program; fx: Program; down: Program; up: Program; final: Program;
  layers: Layers;
  masonry: Masonry;
  tri: WebGLVertexArrayObject; triBuf: WebGLBuffer;
  texAlbedo: WebGLTexture; texMaterial: WebGLTexture; texMask: WebGLTexture; texGrid: WebGLTexture; texSurround: WebGLTexture;
  /** next is a finer sheet being painted while the present one is in use. */
  sheet: Sheet | null; next: Sheet | null;
  shadowRt: Target; hdr: TargetFormat;
  main: Target | null; reflect: Target | null; mips: Target[]; ups: Target[];
}

/**
 * One batch per layer, each drawn with a single call. Figures never interleave with effects: ground shadows go under
 * every figure, flames and sparks over them, and marks over the finished picture.
 */
interface Layers { flat: QuadBatch; under: QuadBatch; figures: QuadBatch; over: QuadBatch; marks: QuadBatch; mirrored: QuadBatch; mirroredFx: QuadBatch }

type ItemType = 'actor' | 'ghost' | 'player' | 'brazier' | 'prop' | 'pickup' | 'light';
interface Item { y: number; type: ItemType; ref: unknown; key: string; x: number; seed: number }

/** How long the light of the last brazier takes to run through the room. */
const WAVE_MS = 1250;
const WARM: RGB = [1.15, 0.68, 0.3];
const RED: RGB = [0.92, 0.12, 0.05];
const HELD: RGB = [0.62, 0.68, 0.78];
const RIM_FLESH: RGB = [0.4, 0.04, 0.025];
const BLOOM_LEVELS = { high: 5, low: 2 } as const;
/** The cheap path draws the lit scene at this share of CSS resolution; marks stay at full sharpness. */
const LOW_SCALE = 0.62;
/** But never so few pixels a tile that figures stop being readable. */
const LOW_TILE = 38;
/** Milliseconds of sprite painting per frame while a floor is being prepared, and in quiet moments of play. */
const STAGE_MS = 10;
const IDLE_MS = 5;

/** One texel per device pixel at the size creatures are actually shown. */
export const sheetScale = (quality: Quality, tile: number, dpr: number): number => (quality === 'low' ? 0.5 : tile * dpr > 96 ? 1 : 0.75);
/** How a sprite treats what it stands in front of. Matches SPRITE_FS. */
/** Marks the bearer's sprite in the instance data, where creatures carry a seed of 0 to 50. */
export const BEARER_SEED = -1;
const FLAT = 1; // a plate on the floor
const YIELDS = 2; // furniture: thins out over anyone behind it or inside it
const YIELDS_BIG = 3; // wide creatures: thin out over their neighbours, never over their own tile
const BURIED = 4; // the same, and cut off at the ground

export function buildRenderer(canvas: HTMLCanvasElement, opts: RendererOptions = {}): Renderer {
  const gl: GL = getContext(canvas);
  const scene = new Scene(opts.quality === 'low' ? 260 : 700);
  let quality: Quality = opts.quality ?? 'high';
  let flat = opts.flat ?? false;
  let shakeScale = opts.screenShake ?? 1;
  let contrast = opts.highContrast ?? false;
  let gpu: Gpu | null = null;
  let overlay: Overlay | null = null;
  let css = { w: 1, h: 1, dpr: 1 };
  let insets: Insets = NO_INSETS;
  let layout: Layout = computeLayout(1, 1, 1, insets, 11, 9, { x: 5, y: 4 });
  let last = -1;
  let time = 0;
  let predictMix = 0;
  let disposed = false;
  let sizeDirty = true;
  scene.reducedMotion = opts.reducedMotion ?? false;

  const items: Item[] = [];
  let itemN = 0;
  const l0 = new Float32Array(MAX_LIGHTS * 4);
  const l1 = new Float32Array(MAX_LIGHTS * 4);
  const l2 = new Float32Array(MAX_LIGHTS * 4);
  let lightN = 0;
  const bodies = new Float32Array(MAX_BODIES * 4);
  let bodyN = 0;
  const view = new Float32Array(4);

  const applyDensity = (): void => { scene.fx.density = (quality === 'low' ? 0.45 : 1) * (scene.reducedMotion ? 0.5 : 1); };
  applyDensity();

  /* ---------- resources ---------- */

  /** The driver compiles while the floor is painted. True once its programs can be used. */
  let linked = (): boolean => false;
  const link = (g: Gpu): void => { linked = collect(gl, [g.shadow, g.board, g.sprite, g.fx, g.down, g.up, g.final]); };
  let compiled = false;
  const rest = new Rest();
  const curtain = new Curtain(gl, canvas);
  const defines = (): string => (quality === 'low' ? '#define LOW 1\n' : '');

  function build(): Gpu {
    const hdr = pickHdr(gl);
    const sprites = (n: number): QuadBatch => new QuadBatch(gl, SPRITE_STRIDE, SPRITE_LAYOUT, n);
    const effects = (n: number): QuadBatch => new QuadBatch(gl, FX_STRIDE, FX_LAYOUT, n);
    const layers: Layers = {
      flat: sprites(40), under: effects(700), figures: sprites(160), over: effects(1000), marks: effects(700),
      mirrored: sprites(160), mirroredFx: effects(160),
    };
    const tri = gl.createVertexArray()!;
    const triBuf = gl.createBuffer()!;
    gl.bindVertexArray(tri);
    gl.bindBuffer(gl.ARRAY_BUFFER, triBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    const def = defines();
    const small: TargetFormat = { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, hdr: false };
    const g: Gpu = {
      shadow: program(gl, SHADOW_VS, SHADOW_FS), board: program(gl, BOARD_VS, def + BOARD_FS), sprite: program(gl, SPRITE_VS, def + SPRITE_FS),
      fx: program(gl, FX_VS, FX_FS), down: program(gl, POST_VS, DOWN_FS), up: program(gl, POST_VS, UP_FS), final: program(gl, POST_VS, FINAL_FS),
      layers, tri, triBuf, masonry: new Masonry(gl),
      texAlbedo: texture(gl, gl.LINEAR_MIPMAP_LINEAR), texMaterial: texture(gl, gl.LINEAR), texMask: texture(gl, gl.LINEAR),
      texGrid: texture(gl, gl.NEAREST), texSurround: texture(gl, gl.LINEAR_MIPMAP_LINEAR), sheet: null, next: null,
      shadowRt: target(gl, SHADOW_RES, MAX_LIGHTS, small, gl.NEAREST), hdr,
      main: null, reflect: null, mips: [], ups: [],
    };
    link(g);
    return g;
  }

  function freeTargets(g: Gpu): void {
    freeTarget(gl, g.main);
    freeTarget(gl, g.reflect);
    g.mips.forEach((t) => freeTarget(gl, t));
    g.ups.forEach((t) => freeTarget(gl, t));
    g.main = g.reflect = null;
    g.mips = [];
    g.ups = [];
  }

  function ensureTargets(g: Gpu): void {
    if (!sizeDirty) return;
    sizeDirty = false;
    // Above 1.5 the lit scene gains nothing visible from more pixels, only heat.
    const scale = quality === 'low' ? Math.min(1, Math.max(LOW_SCALE / Math.max(1, css.dpr), LOW_TILE / (layout.tile * css.dpr))) : Math.min(1, 1.5 / css.dpr);
    const cut = quality === 'low' ? 4 : 2;
    const w = Math.max(1, Math.round(css.w * css.dpr));
    const h = Math.max(1, Math.round(css.h * css.dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    freeTargets(g);
    g.main = target(gl, w * scale, h * scale, g.hdr, gl.LINEAR, true);
    if (quality === 'high') g.reflect = target(gl, w * 0.5, h * 0.5, g.hdr);
    let mw = g.main.w;
    let mh = g.main.h;
    for (let i = 0; i < BLOOM_LEVELS[quality] && Math.min(mw, mh) > 8; i++) {
      mw = Math.ceil(mw / cut);
      mh = Math.ceil(mh / cut);
      g.mips.push(target(gl, mw, mh, g.hdr));
      g.ups.push(target(gl, mw, mh, g.hdr));
    }
  }

  /** Every sprite this floor can show in its first moments. */
  function* wanted(s: GameState): Generator<string> {
    const f = s.floor;
    for (const v of VIEWS) for (const open of [true, false]) yield bearerKey(s.player.lantern, v, open);
    yield 'stairsOpen';
    yield 'stairsClosed';
    if (f.braziers.length) { yield 'brazier'; yield 'brazierLit'; }
    if (flat && f.tiles.includes('pillar')) yield pillarKey(f.stratum);
    for (const t of ['glass', 'shrine'] as const) if (f.tiles.includes(t)) yield t;
    if (f.marks.some((m) => m.kind === 'grave')) yield 'grave';
    // Any keeper may leave one, and the last blow is no moment to paint it.
    if (f.boss || s.shades) yield 'shade';
    for (const p of f.pickups) yield p.kind;
    for (const l of f.lights) if (l.kind !== 'moon') yield l.kind === 'sun' ? 'sunDisc' : l.kind;
    for (const e of s.enemies) for (const pose of ['idle', 'windup'] as const) for (const st of [false, true]) yield creatureKey(e.kind, pose, st);
  }

  /** Painted once for each part of the descent, and uploaded a frame later. True when either was done now. */
  function ensureSurround(g: Gpu, s: GameState): boolean {
    if (around !== s.floor.stratum) {
      around = s.floor.stratum;
      surroundArt = paintSurround(s.floor.stratum);
      return true;
    }
    if (!surroundArt) return false;
    uploadCanvas(gl, g.texSurround, surroundArt, false, true);
    surroundArt.width = surroundArt.height = 0;
    surroundArt = null;
    return true;
  }
  let around = '';
  let surroundArt: HTMLCanvasElement | null = null;

  /** False while something this floor needs is still being painted. */
  function ensureSheet(g: Gpu, s: GameState): boolean {
    const scale = sheetScale(quality, layout.tile, css.dpr);
    g.sheet ??= new Sheet(gl, scale);
    if (!staged) {
      if (ensureSurround(g, s) || !g.sheet.work(wanted(s), STAGE_MS)) return false;
      staged = true;
      return true;
    }
    if (!g.sheet.complete) g.sheet.idle(IDLE_MS);
    // Never coarser while playing: spare texels cost nothing.
    else if (g.next || g.sheet.scale < scale) {
      g.next ??= new Sheet(gl, scale);
      g.next.idle(IDLE_MS);
      if (g.next.complete) {
        g.sheet.dispose();
        g.sheet = g.next;
        g.next = null;
        clearFrames();
      }
    }
    return true;
  }
  /** Has the current floor got everything it needs to be shown? */
  let staged = false;

  /** Paints in one frame and uploads in the next, so that neither makes a long task. False while there is nothing to show. */
  function ensureBoard(g: Gpu, s: GameState): boolean {
    const f = s.floor;
    if (scene.boardDirty) {
      scene.boardDirty = false;
      const px = Math.min(quality === 'low' ? 56 : 112, Math.max(48, Math.ceil(layout.tile * css.dpr)));
      painting = paintBoard(f, px);
      const same = shown === boardKey(s);
      canvasPx = px;
      return same;
    }
    if (painting) {
      const until = performance.now() + STAGE_MS;
      do {
        const { done, value } = painting.next();
        if (done) { canvasArt = value; painting = null; }
      } while (painting && performance.now() < until);
      return shown === boardKey(s);
    }
    if (!canvasArt) return true;
    shown = boardKey(s);
    g.masonry.upload(f, flat);
    boardPx = canvasPx;
    uploadCanvas(gl, g.texAlbedo, canvasArt.albedo, false, true);
    uploadCanvas(gl, g.texMaterial, canvasArt.material, false, false);
    for (const c of [canvasArt.albedo, canvasArt.material]) c.width = c.height = 0;
    canvasArt = null;
    const grid = new Uint8Array(f.tiles.length);
    f.tiles.forEach((t, i) => { grid[i] = t === 'wall' ? 255 : t === 'pillar' ? 128 : 0; });
    gl.bindTexture(gl.TEXTURE_2D, g.texGrid);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, f.width, f.height, 0, gl.RED, gl.UNSIGNED_BYTE, grid);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    scene.maskDirty = true;
    return true;
  }
  let painting: ReturnType<typeof paintBoard> | null = null;
  let canvasArt: BoardArt | null = null;
  let canvasPx = 64;
  /** The floor whose picture is on the GPU. */
  let shown = '';
  const boardKey = (s: GameState): string => `${s.seed}/${s.floor.index}/${s.floor.width}x${s.floor.height}`;
  let boardPx = 64;

  function uploadMask(g: Gpu): void {
    if (!scene.maskDirty || !scene.state) return;
    scene.maskDirty = false;
    const f = scene.state.floor;
    gl.bindTexture(gl.TEXTURE_2D, g.texMask);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, f.width, f.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, scene.mask);
  }

  function relayout(): void {
    const s = scene.state;
    const cols = s?.floor.width ?? 11;
    const rows = s?.floor.height ?? 9;
    focus.x = scene.player.x + 0.5;
    focus.y = scene.player.y + 0.5;
    layout = computeLayout(css.w, css.h, css.dpr, insets, cols, rows, focus, !flat);
  }
  const focus = { x: 5, y: 4 };

  /* ---------- light list ---------- */

  function addLight(x: number, y: number, z: number, radius: number, c: RGB, power: number, shape: number, dx = 1, dy = 0, cos = 0, soft = 0.1): void {
    if (lightN >= MAX_LIGHTS || power < 0.004) return;
    const i = lightN++ * 4;
    l0[i] = x; l0[i + 1] = y; l0[i + 2] = z; l0[i + 3] = radius;
    l1[i] = c[0] * power; l1[i + 1] = c[1] * power; l1[i + 2] = c[2] * power; l1[i + 3] = shape;
    l2[i] = dx; l2[i + 1] = dy; l2[i + 2] = cos; l2[i + 3] = soft;
  }

  const TIDE: RGB = [0.35, 1.0, 0.9];
  const lanternColor: [number, number, number] = [1, 1, 1];

  function gatherLights(s: GameState, p: StratumPalette): void {
    lightN = 0;
    const pl = scene.player;
    const calm = scene.reducedMotion ? 0 : 1;
    const t = time;
    // A lamp low on oil gutters: the warning is in the light itself.
    const thirst = s.player.oil < 8 && s.player.oil > 0 ? (8 - s.player.oil) / 8 : 0;
    const flick = 1 + calm * (0.035 * Math.sin(t * 9.1) + 0.03 * Math.sin(t * 14.7 + 1) + thirst * 0.16 * Math.sin(t * 23) * Math.sin(t * 5.3));
    for (let i = 0; i < 3; i++) lanternColor[i] = lerp(p.lantern[i]!, TIDE[i]!, scene.inverted * 0.85);
    const lx = pl.x + 0.5;
    const ly = pl.y + 0.5;
    const dx = Math.cos(pl.angle);
    const dy = Math.sin(pl.angle);
    const r = (scene.lanternReach + 1.25) * (0.75 + 0.25 * pl.flame);
    const power = 3.1 * pl.flame * flick;
    const mirrored = (s.player.flags.mirror ?? 0) > 0;
    switch (s.player.lantern) {
      case 'votive': addLight(lx, ly, 0.9, r, lanternColor, power * 0.95, 8); break;
      case 'bullseye': addLight(lx, ly, 0.6, r, lanternColor, power * 1.35, 11, dx, dy); break;
      case 'janus': addLight(lx, ly, 0.7, r, lanternColor, power * 1.05, 10, dx, dy, 0.66, 0.07); break;
      default: addLight(lx, ly, 0.7, r, lanternColor, power, mirrored ? 10 : 9, dx, dy, 0.66, 0.07);
    }
    const hearth = Math.sqrt(6.25) + 0.95;
    for (const b of s.floor.braziers) {
      const at = scene.brazierAt.get(b.id);
      if (at === undefined) continue;
      const age = (scene.now - at) / 420;
      const rise = age >= 1 ? 1 : outBack(clamp01(age));
      const f = 1 + calm * (0.05 * Math.sin(t * 7.3 + b.id * 2.1) + 0.04 * Math.sin(t * 11.9 + b.id));
      addLight(b.x + 0.5, b.y + 0.5, 0.95, hearth * Math.min(1, rise + 0.1), p.brazier, 2.6 * rise * f, 0);
    }
    for (const l of s.floor.lights) {
      const c: RGB = l.kind === 'moon' ? [0.52, 0.72, 1.15] : l.kind === 'sun' ? [1.3, 0.55, 0.2] : l.kind === 'flare' ? [1.25, 0.95, 0.7] : p.brazier;
      const f = l.kind === 'moon' ? 1 : 1 + calm * (l.kind === 'flare' ? 0.12 : 0.05) * Math.sin(t * 17 + l.id);
      const dying = l.ttl !== null && l.ttl <= 2 ? 0.7 : 1;
      addLight(l.x + 0.5, l.y + 0.5, l.kind === 'moon' ? 2.4 : 0.6, l.radius + 1.2, c, (l.kind === 'moon' ? 1.5 : 2.3) * f * dying, 0);
    }
    if (scene.lamp) addLight(scene.lamp.x + 0.5, scene.lamp.y + 0.5, 0.8, 6.4, p.brazier, 3, 1, Math.cos(scene.lamp.angle), Math.sin(scene.lamp.angle), 0.66, 0.07);
    // A shining reliquary: light falls on it, and it passes that on.
    for (const a of scene.actors.values()) {
      if (a.lit > 0.02 && a.kind === 'monstrance') addLight(a.x + 0.5, a.y + 0.5, 0.9, 3.2, p.brazier, 2 * a.lit * (1 + calm * 0.05 * Math.sin(t * 6.1 + a.seed)), 0);
    }
    bodyN = 0;
    for (const a of scene.actors.values()) {
      if (bodyN >= MAX_BODIES || !ENEMIES[a.kind].opaque) continue;
      const i = bodyN++ * 4;
      bodies[i] = a.x + 0.5;
      bodies[i + 1] = a.y + 0.5;
      bodies[i + 2] = 0.36;
    }
  }

  /* ---------- draw helpers ---------- */

  /** True while the list is being laid out upside down for the water. */
  let mirror = false;
  /** Seen from everywhere, so that the draw helpers stay short. */
  let figureLayer!: QuadBatch;
  let fxLayer!: QuadBatch;

  function put(b: QuadBatch, mode: number, x: number, y: number, hw: number, hh: number, c: RGB, a: number, p0: number, p1: number, rot: number): void {
    // Marks and glows appear with the ground they belong to, not before it.
    const front = scene.reveal * 26 - Math.hypot(x - scene.player.x - 0.5, y - scene.player.y - 0.5) - 1;
    if (front <= 0) return;
    const o = b.next();
    if (o < 0) return;
    const d = b.data;
    d[o] = x; d[o + 1] = y; d[o + 2] = hw; d[o + 3] = hh;
    d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = a * Math.min(1, front / 2.4);
    d[o + 8] = mode; d[o + 9] = rot; d[o + 10] = p0; d[o + 11] = p1;
  }
  /** Over the figures. */
  const fx = (mode: number, x: number, y: number, hw: number, hh: number, c: RGB, a: number, p0 = 0, p1 = 0, rot = 0): void =>
    put(fxLayer, mode, x, y, hw, hh, c, a, p0, p1, rot);
  /** On the ground, below every figure. */
  const under = (mode: number, x: number, y: number, hw: number, hh: number, c: RGB, a: number, p0 = 0, p1 = 0, rot = 0): void =>
    put(gpu!.layers.under, mode, x, y, hw, hh, c, a, p0, p1, rot);

  // Sprite parameters live in one reused record: no garbage per creature per frame.
  const sp = {
    x: 0, y: 0, stone: 0, flip: 1, lean: 0, squash: 1, tr: 0, tg: 0, tb: 0, ta: 0, gate: -1, glow: 1, dissolve: 0, alpha: 1,
    rr: 0, rg: 0, rb: 0, lift: 0, flat: 0, seed: 0, tall: 1, scale: 1,
  };
  function freshSprite(x: number, y: number): typeof sp {
    sp.x = x; sp.y = y; sp.stone = 0; sp.flip = 1; sp.lean = 0; sp.squash = 1; sp.tr = sp.tg = sp.tb = sp.ta = 0; sp.gate = -1; sp.glow = 1;
    sp.dissolve = 0; sp.alpha = 1; sp.rr = pal.rim[0] * 0.05; sp.rg = pal.rim[1] * 0.05; sp.rb = pal.rim[2] * 0.05;
    sp.lift = 0; sp.flat = 0; sp.seed = 0; sp.tall = 1; sp.scale = 1;
    return sp;
  }
  function putSprite(g: Gpu, a: Frame, b: Frame): void {
    const batch = sp.flat === FLAT ? g.layers.flat : figureLayer;
    const o = batch.next();
    if (o < 0) return;
    const d = batch.data;
    d[o] = sp.x; d[o + 1] = sp.y; d[o + 2] = a.w * sp.scale; d[o + 3] = a.h * sp.scale;
    d[o + 4] = a.u; d[o + 5] = a.v; d[o + 6] = a.du; d[o + 7] = a.dv;
    d[o + 8] = b.u; d[o + 9] = b.v; d[o + 10] = b.du; d[o + 11] = b.dv;
    d[o + 12] = sp.stone; d[o + 13] = sp.flip; d[o + 14] = sp.lean; d[o + 15] = sp.squash;
    d[o + 16] = sp.tr; d[o + 17] = sp.tg; d[o + 18] = sp.tb; d[o + 19] = sp.ta;
    d[o + 20] = sp.gate; d[o + 21] = sp.glow; d[o + 22] = sp.dissolve; d[o + 23] = sp.alpha;
    d[o + 24] = sp.rr; d[o + 25] = sp.rg; d[o + 26] = sp.rb; d[o + 27] = sp.lift;
    d[o + 28] = a.foot * sp.scale; d[o + 29] = sp.flat; d[o + 30] = sp.seed; d[o + 31] = sp.tall;
  }
  const frame = (key: string): Frame => gpu!.sheet!.frame(key);
  // Keys are joined once, not every frame.
  const keyCache = new Map<string, Frame>();
  const creatureFrames = new Map<string, [Frame, Frame, Frame, Frame]>();
  function framesOf(kind: Actor['kind']): [Frame, Frame, Frame, Frame] {
    let f = creatureFrames.get(kind);
    if (!f) creatureFrames.set(kind, f = [frame(creatureKey(kind, 'idle', false)), frame(creatureKey(kind, 'idle', true)), frame(creatureKey(kind, 'windup', false)), frame(creatureKey(kind, 'windup', true))]);
    return f;
  }
  const prop = (key: string): Frame => {
    let f = keyCache.get(key);
    if (!f) keyCache.set(key, f = frame(key));
    return f;
  };

  let pal: StratumPalette = PALETTES.cloister;
  /** 0..1: how near the Gathering is, and how near death. */
  let dread = 0;
  let pain = 0;
  /** Tint of the room's cold light. */
  let air: RGB = [1, 1, 1];

  /* ---------- stage list ---------- */

  function item(type: ItemType, x: number, y: number, ref: unknown, key = '', seed = 0): void {
    let it = items[itemN];
    if (!it) items.push(it = { y: 0, type, ref, key, x: 0, seed: 0 });
    it.y = y; it.x = x; it.type = type; it.ref = ref; it.key = key; it.seed = seed;
    itemN++;
  }

  function stage(s: GameState): void {
    itemN = 0;
    const f = s.floor;
    for (let i = 0; i < f.tiles.length; i++) {
      const t = f.tiles[i];
      const x = (i % f.width) + 0.5;
      const y = Math.floor(i / f.width);
      if (t === 'pillar') item('prop', x, y + 0.93, null, pillarKey(f.stratum), i);
      else if (t === 'glass') item('prop', x, y + 0.9, null, 'glass', i);
      else if (t === 'shrine') item('prop', x, y + 0.9, null, 'shrine', i);
    }
    for (const b of f.braziers) item('brazier', b.x + 0.5, b.y + 0.84, b, '', b.id);
    for (const p of f.pickups) item('pickup', p.x + 0.5, p.y + 0.74, p, p.kind, p.id);
    for (const l of f.lights) item('light', l.x + 0.5, l.y + 0.62, l, '', l.id);
    for (const a of scene.actors.values()) item('actor', a.x + 0.5, a.y + FOOT + (isBoss(a.kind) ? 0.06 : 0), a, '', a.seed);
    for (const gh of scene.ghosts) item('ghost', gh.x + 0.5, gh.y + FOOT - 0.01, gh, '', gh.seed);
    item('player', scene.player.x + 0.5, scene.player.y + FOOT + 0.01, null);
    // Insertion sort: the list is short and nearly sorted, and it allocates nothing.
    for (let i = 1; i < itemN; i++) {
      const it = items[i]!;
      let j = i - 1;
      while (j >= 0 && items[j]!.y > it.y) { items[j + 1] = items[j]!; j--; }
      items[j + 1] = it;
    }
  }

  function flame(x: number, y: number, size: number, c: RGB, power: number, seed: number, ground: number): void {
    if (power < 0.03) return;
    const h = size * (0.55 + 0.45 * power);
    fx(FX.pool, x, y - h * 0.4, size * 2.6, size * 2.6, c, 0.3 * power, 0, ground);
    fx(FX.flame, x, y - h * 0.72, size * 0.62, h, c, Math.min(1, power * 1.5), seed, ground);
  }

  /** Bends the sprite record to an entrance: the Sexton and the Sun come up through the floor, the saints come down. */
  function entrance(a: Actor): void {
    let t = scene.showing(a.id, 'enter');
    if (t < 0) t = scene.showing(a.id, 'emerge');
    if (t >= 0 && t < 1) {
      if (scene.reducedMotion) sp.alpha = t;
      else if (a.kind === 'sexton' || a.kind === 'drownedSun') {
        // Three heaves, as if hauled up by hand.
        const q = clamp01(t / 0.82) * 3;
        const h = (Math.floor(q) + outCubic(q % 1)) / 3;
        sp.flat = BURIED;
        sp.lift -= (1 - Math.min(1, h)) * 2.5;
        sp.lean += 0.05 * Math.sin(t * 40) * (1 - t);
        sp.glow *= t < 0.82 ? 0.25 : 1 + 2.5 * (1 - t) / 0.18;
      } else {
        const h = clamp01(t / 0.62);
        sp.lift += 2.6 * (1 - h * h);
        sp.alpha = clamp01(t * 5);
        sp.dissolve = 0.5 * (1 - h);
        sp.glow *= 1 + 2 * (1 - t);
        if (h >= 1) sp.squash *= 1 - 0.13 * Math.sin(clamp01((t - 0.62) / 0.2) * Math.PI);
      }
    }
    const c = Math.max(scene.showing(a.id, 'change'), scene.showing(a.id, 'mourn'));
    if (c >= 0 && c < 1) {
      const swell = Math.sin(c * Math.PI);
      sp.glow *= 1 + 1.8 * swell;
      if (!scene.reducedMotion) { sp.scale = 1 + 0.07 * swell; sp.lean += 0.03 * Math.sin(time * 38) * swell; }
    }
    if ((a.data.wrath ?? 0) >= 2 && a.stone < 0.5) { sp.rr += 0.55; sp.rg += 0.2; sp.rb += 0.03; }
  }

  /** Light that belongs to a boss sequence: shafts, spokes and coronas, all additive and above the figures. */
  function drawShows(): void {
    for (const w of scene.shows) {
      const t = (scene.now - w.at) / w.dur;
      if (t < 0 || t >= 1) continue;
      const x = w.x + 0.5;
      const y = w.y + 0.5;
      const calm = scene.reducedMotion ? 0.35 : 1;
      /** `off` leaves room for a face in the middle. */
      const spokes = (n: number, cy: number, len: number, a: number, spin: number, off = 0): void => {
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2 + spin;
          const l = len * (i % 2 ? 0.7 : 1);
          fx(FX.streak, x + Math.cos(ang) * (off + l * 0.55), cy + Math.sin(ang) * (off + l * 0.55), l * 0.6, 0.09 + 0.05 * len, w.color, a, 0, 0, ang);
        }
      };
      const saint = w.kind === 'saintA' || w.kind === 'saintB';
      if (w.what === 'enter' && saint) {
        const a = Math.sin(Math.min(1, t * 1.25) * Math.PI) * 0.5 * calm;
        fx(FX.streak, x, y - 1.9, 2.9, 0.62, w.color, a, 0, 0, Math.PI / 2);
        fx(FX.pool, x, y + 0.3, 1.1, 0.6, w.color, a);
      } else if (w.what === 'enter') {
        const a = clamp01((t - 0.8) / 0.06) * (1 - t) * 4;
        if (a > 0) { fx(FX.pool, x, y - 0.5, 2.4, 2.2, w.color, a * 0.5 * calm); if (w.kind === 'drownedSun') spokes(12, y - 0.65, 1.5 + (t - 0.8) * 7, a * 0.6 * calm, time * 0.4); }
      } else if (w.what === 'change' || w.what === 'mourn') {
        const k = Math.sin(clamp01(w.what === 'mourn' ? (t - 0.6) / 0.4 : t) * Math.PI);
        const cy = w.kind === 'drownedSun' ? y - 0.75 : y - 1.2;
        fx(FX.pool, x, cy, 1.7, 1.6, w.color, 0.2 * k * calm);
        spokes(w.kind === 'drownedSun' ? 14 : 8, cy, 0.9 + 1.1 * t, 0.5 * k * calm, time * (w.kind === 'drownedSun' ? 0.7 : 0.3), w.kind === 'drownedSun' ? 0.62 : 0.42);
      } else if (w.what === 'death') {
        if (w.kind === 'drownedSun') {
          const b = BOSS.blast;
          if (t < b) {
            // Light finds its way out through more and more cracks.
            const q = t / b;
            const n = 3 + Math.floor(q * 11);
            for (let i = 0; i < n; i++) {
              const ang = hash2(i, w.id) * 6.283 + time * 0.12 * (i % 2 ? 1 : -1);
              const l = (0.8 + hash2(w.id, i) * 1.4) * (0.4 + q);
              fx(FX.streak, x + Math.cos(ang) * l * 0.6, y - 0.62 + Math.sin(ang) * l * 0.6, l * 0.65, 0.12 + 0.1 * q, w.color, (0.35 + 0.5 * q) * calm, 0, 0, ang);
            }
            fx(FX.pool, x, y - 0.62, 1 + q * 1.4, 1 + q * 1.4, HOT, q * q * 0.8 * calm);
          } else {
            const q = (t - b) / (1 - b);
            fx(FX.pool, x, y - 0.4, 3.4 + q * 3, 3 + q * 2.6, w.color, (1 - q) * (1 - q) * 0.8 * calm);
            spokes(16, y - 0.6, 2 + q * 5, (1 - q) * (1 - q) * 0.8 * calm, 0.2);
          }
        } else if (saint) {
          const a = Math.sin(t * Math.PI) * 0.55 * calm;
          fx(FX.streak, x, y - 1.7, 3.2, 0.4 + 0.5 * t, w.color, a, 0, 0, Math.PI / 2);
          fx(FX.pool, x, y + 0.2, 1.3, 0.7, w.color, a * 0.8);
        } else {
          fx(FX.pool, x, y - 0.4, 1.4, 1.4, w.color, 0.35 * (1 - t) * calm);
          // Every grave he dug gives back what lay in it.
          scene.graves((gx, gy, i) => {
            const q = clamp01((t - soulAt(i)) / 0.34);
            const a = Math.sin(q * Math.PI) * 0.75 * calm;
            if (a <= 0) return;
            fx(FX.streak, gx, gy - 0.9 - q * 0.7, 1.5, 0.26, SOUL, a, 0, 0, Math.PI / 2);
            fx(FX.pool, gx, gy, 0.6, 0.4, SOUL, a);
          });
        }
      }
    }
  }
  const SOUL: RGB = [0.45, 1.1, 0.62];
  const HOT: RGB = [1.8, 1.4, 0.9];

  function drawActor(g: Gpu, a: Actor): void {
    const now = scene.now;
    const calm = scene.reducedMotion ? 0 : 1;
    const y = a.y + FOOT + (isBoss(a.kind) ? 0.06 : 0);
    const floats = a.kind === 'eclipse' || a.kind === 'wraith' || a.kind === 'moth' || a.kind === 'drownedSun';
    const live = a.held ? 0.12 : 1;
    const flesh = 1 - a.stone;
    const alive = Math.max(flesh, a.held ? 0 : 1) * live;
    const m = a.moveDur > 0 ? clamp01((now - a.moveAt) / a.moveDur) : 1;
    const born = clamp01((now - a.spawnAt) / 420);
    const breath = Math.sin(time * (a.kind === 'moth' ? 9 : a.kind === 'brute' || isBoss(a.kind) ? 1.7 : 2.6) + a.seed);
    const windT = clamp01((now - a.windAt) / 150);
    const lunge = scene.lungeOf(a.lungeAt, ENEMY_IMPACT / REACH);
    const hit = clamp01(1 - (now - a.hitAt) / 200);
    const knock = 0.24 * recoil((now - a.hitAt) / 220) * calm;
    freshSprite(a.x + 0.5 + a.lungeX * lunge + a.hitX * knock, y + a.lungeY * lunge + a.hitY * knock);
    sp.seed = a.seed;
    sp.flip = a.flip;
    sp.stone = a.stone;
    sp.gate = a.lit;
    // Breath, anticipation and recoil all go through one squash value, so they blend.
    sp.squash = 1 + breath * (a.kind === 'moth' ? 0.09 : 0.02) * alive * calm - hit * 0.16 + (a.wind && !a.held ? Math.sin(time * 26 + a.seed) * 0.008 * calm : 0);
    if (windT < 1) sp.squash *= 1 - 0.2 * Math.sin(windT * Math.PI) * (a.wind ? 1 : -0.5);
    sp.lean = (a.toX - a.fromX) * -0.13 * Math.sin(m * Math.PI) + (a.hitX ? 0.26 * a.hitX : 0.12 * -a.flip) * hit * hit;
    sp.lift = Math.sin(m * Math.PI) * a.hop;
    if (floats) sp.lift += (0.07 + 0.045 * calm * Math.sin(time * 1.9 + a.seed)) * (a.held ? 0.3 : 1) + (a.kind === 'moth' && !a.held ? 0.12 : 0);
    if (a.kind === 'wraith') { sp.alpha = 0.9; sp.lean += 0.05 * Math.sin(time * 1.4 + a.seed) * alive * calm; }
    if (born < 1) { sp.tall = outBack(born); sp.dissolve = (1 - born) * 0.8; }
    const sink = clamp01((now - a.sinkAt) / 200);
    if (sink < 1) sp.tall = 1 - sink;
    const blink = calm && Math.sin(time * 0.9 + a.seed * 3) > 0.985 ? 0.15 : 1;
    // Stone that still moves (a moth in the light) keeps its eyes: that is the tell.
    sp.glow = (a.held && a.stone < 0.5 ? 0.25 : 1) * blink * (a.wind ? 1.35 + 0.35 * Math.sin(time * 7) : 1) + (!a.held && a.stone > 0.5 ? 1 : 0);
    const dark = 1 - a.lit;
    // Red edges mean one thing: this can hurt you now. What rests has none, and what flies as stone keeps them.
    const awake = a.held ? 0.12 * flesh : Math.max(flesh, 1.4 * a.stone);
    const strike = a.wind && !a.held ? 0.85 + 0.25 * Math.sin(time * 7) : 0;
    const rim = awake * (0.55 + dark * 0.75) + strike + (contrast ? 0.35 : 0);
    sp.rr = RIM_FLESH[0] * rim + pal.rim[0] * 0.13 * dark;
    sp.rg = RIM_FLESH[1] * rim + pal.rim[1] * 0.13 * dark;
    sp.rb = RIM_FLESH[2] * rim + pal.rim[2] * 0.13 * dark;
    if (strike) sp.rg += 0.22 * strike;
    if (a.stone > 0.5) { const q = (contrast ? 0.3 : 0.1) * a.stone; sp.rr += q; sp.rg += q; sp.rb += q; }
    if (a.data.loose) {
      // Light has no hold on it: it burns along its edges.
      const q = 0.75 + 0.25 * Math.sin(time * 4.3 + a.seed);
      sp.rr += 1.1 * q; sp.rg += 0.42 * q; sp.rb += 0.06 * q;
    }
    if (hit > 0 && !scene.reducedMotion) { sp.tr = 0.95; sp.tg = 0.55; sp.tb = 0.32; sp.ta = 0.55 * clamp01((hit - 0.72) / 0.2); }
    if (!mirror) {
      const r = isBoss(a.kind) ? 0.62 : a.kind === 'brute' ? 0.5 : 0.36;
      under(FX.shadow, sp.x, y + 0.01, r * (1 - sp.lift * 0.5), r * 0.42, BLACK, 0.62 * born);
      if (a.stone > 0.02 && !floats) under(FX.plinth, sp.x, y, r * 1.02 * a.stone, r * 0.4 * a.stone, STONE, lerp(0.35, 0.8, a.lit), a.seed);
      if (a.kind === 'eclipse') {
        const gr = Math.sqrt(ECLIPSE_REACH_SQ) + 0.72;
        under(FX.gloom, a.x + 0.5, a.y + 0.5, gr, gr, VIOLET, 0.9);
      }
    }
    if (a.kind === 'brute' || isBoss(a.kind)) sp.flat = YIELDS_BIG;
    if (isBoss(a.kind)) entrance(a);
    const fr = framesOf(a.kind);
    const w = a.wind ? 2 : 0;
    putSprite(g, fr[w]!, fr[w + 1]!);
    if (!mirror && a.kind === 'monstrance' && a.lit > 0.02) fx(FX.pool, sp.x, y - 0.8, 0.7, 0.7, HOT, 0.45 * a.lit, 0, y);
  }
  const BLACK: RGB = [0, 0, 0];
  const STONE: RGB = [0.34, 0.33, 0.31];
  const VIOLET: RGB = [0.42, 0.24, 0.85];

  function drawPlayer(g: Gpu, s: GameState): void {
    const p = scene.player;
    const now = scene.now;
    const m = p.moveDur > 0 ? clamp01((now - p.moveAt) / p.moveDur) : 1;
    const lunge = scene.lungeOf(p.lungeAt, IMPACT / REACH);
    const hurt = clamp01(1 - (now - p.hurtAt) / 260);
    const calm = scene.reducedMotion ? 0 : 1;
    const knock = 0.26 * recoil((now - p.hurtAt) / 260) * calm;
    // The cloak arrives a moment after its bearer.
    const after = clamp01((now - p.moveAt - p.moveDur) / 200);
    const dead = p.deadAt > 0 || scene.state!.phase === 'dead' ? clamp01((now - p.deadAt) / 1300) : 0;
    const y = p.y + FOOT + 0.01;
    // Each shade that was taken goes along as one shadow too many.
    if (!mirror) for (let i = 0; i < s.shades; i++) {
      const side = i ? -p.flip : p.flip;
      freshSprite(p.x + 0.5 - side * 0.44, p.y + 0.84 + 0.02 * Math.sin(time * 1.3 + i * 2));
      sp.flat = FLAT;
      sp.flip = side;
      sp.scale = 0.62;
      sp.alpha = 0.9 * (1 - dead);
      sp.rr = sp.rg = sp.rb = 0;
      const shadow = prop('shade');
      putSprite(g, shadow, shadow);
    }
    freshSprite(p.x + 0.5 + p.lungeX * lunge + p.hurtX * knock, y + p.lungeY * lunge + p.hurtY * knock);
    sp.seed = BEARER_SEED;
    sp.flip = p.flip;
    sp.lift = p.blink ? 0 : Math.sin(m * Math.PI) * 0.09;
    sp.lean = p.blink ? 0 : (p.toX - p.fromX) * (-0.16 * Math.sin(m * Math.PI) + (after > 0 && after < 1 ? 0.07 * Math.sin(after * Math.PI) * (1 - after) : 0)) * calm + p.lungeX * 0.4 * lunge + p.hurtX * 0.3 * hurt * hurt * calm;
    sp.squash = 1 + 0.014 * Math.sin(time * 2.3) - hurt * 0.18 + 0.09 * Math.sin(m * Math.PI);
    sp.gate = Math.max(p.flame, scene.litAt(p.toX, p.toY));
    if (dead > 0) { sp.tall = 1 - 0.42 * outCubic(clamp01(dead * 1.3)); sp.lean = 0.16 * outCubic(dead); sp.dissolve = dead > 0.45 ? (dead - 0.45) * 1.25 : 0; }
    if (hurt > 0 && !scene.reducedMotion) { sp.tr = 0.9; sp.tg = 0.06; sp.tb = 0.04; sp.ta = 0.55 * clamp01((hurt - 0.55) / 0.3); }
    // The bearer always carries a warm rim, so the eye finds them first.
    const keep = 1 - dead;
    const shut = 1 - Math.min(1, p.flame);
    sp.rr = (0.5 + 0.55 * shut) * keep; sp.rg = (0.24 + 0.2 * shut) * keep; sp.rb = 0.07 * keep;
    // With the shutter closed only the room's own light is left, and the cloak must not take its colour.
    if (hurt <= 0.55 && shut > 0) { sp.tr = 0.2; sp.tg = 0.062; sp.tb = 0.022; sp.ta = 0.32 * shut * keep; }
    sp.glow = p.flame;
    if (!mirror) {
      under(FX.shadow, sp.x, y + 0.01, 0.34, 0.15, BLACK, 0.6);
      under(FX.ring, p.x + 0.5, p.y + 0.72, 0.45, 0.24, GOLD, (0.45 + 0.12 * Math.sin(time * 2.4)) * keep, 0.09, 0);
    }
    const id = s.player.lantern;
    const f = prop(bearerKey(id, p.view, p.flame > 0.4));
    putSprite(g, f, f);
    const power = p.flame * (1 + 0.12 * Math.sin(time * 17));
    const spots = FLAME_AT[id][p.view];
    for (let i = 0; i < spots.length; i++) {
      const q = spots[i]!;
      const fy = sp.y + q[1] * sp.squash - sp.lift;
      flame(sp.x + q[0] * p.flip, fy + (id === 'votive' ? 0.03 : 0.1), id === 'votive' ? 0.095 : id === 'bullseye' ? 0.11 : 0.1, lanternColor, power, i * 3.1 + 1, sp.y);
    }
  }
  const GOLD: RGB = [1.15, 0.72, 0.3];

  function drawItem(g: Gpu, it: Item, s: GameState): void {
    switch (it.type) {
      case 'actor': drawActor(g, it.ref as Actor); break;
      case 'player': drawPlayer(g, s); break;
      case 'ghost': {
        const gh = it.ref as Scene['ghosts'][number];
        const t = clamp01((scene.now - gh.at) / gh.dur);
        freshSprite(it.x, it.y);
        sp.flip = gh.flip;
        sp.seed = gh.seed;
        sp.stone = gh.stone ? 1 : 0;
        sp.gate = gh.lit;
        if (isBoss(gh.kind)) sp.flat = YIELDS_BIG;
        if (gh.bury) {
          const boss = gh.dur > 1000;
          const q = boss ? clamp01((t - 0.28) / 0.66) : t;
          sp.flat = BURIED;
          sp.lift = -2.4 * q * q;
          if (boss) { sp.rr += 0.9 * (1 - q); sp.rg += 0.5 * (1 - q); sp.rb += 0.18 * (1 - q); }
          sp.lean = 0.05 * Math.sin(time * 34) * (1 - q);
          sp.glow = Math.max(0, 1 - t * 2.4) * (0.6 + 0.6 * Math.sin(time * 21));
          if (t < 0.1 && boss) { sp.tr = 0.95; sp.tg = 0.55; sp.tb = 0.32; sp.ta = (0.1 - t) * 6; }
        } else if (gh.kind === 'drownedSun') {
          // It holds together, shaking and brightening, until the blast.
          const b = BOSS.blast;
          const q = clamp01(t / b);
          sp.lean = 0.06 * Math.sin(time * 46) * q;
          sp.scale = 1 + 0.1 * q * q;
          sp.glow = 1 + 5 * q * q;
          sp.tr = 1.6; sp.tg = 1; sp.tb = 0.5; sp.ta = q * q * 0.7;
          sp.dissolve = t < b ? 0 : 0.05 + clamp01((t - b) / 0.22) * 1.05;
        } else if (isBoss(gh.kind)) {
          sp.lift = 1.3 * t * t;
          sp.glow = 1 + 3 * Math.sin(Math.min(1, t * 1.6) * Math.PI);
          sp.dissolve = clamp01((t - 0.25) / 0.7) * 1.1;
          if (t < 0.1) { sp.tr = 0.95; sp.tg = 0.75; sp.tb = 0.5; sp.ta = (0.1 - t) * 6; }
        } else if (gh.pit) {
          // It tips over the edge, hangs for a breath, and drops behind the near rim.
          const tip = clamp01(t / 0.3);
          const q = clamp01((t - 0.22) / 0.78);
          sp.flat = BURIED;
          sp.lean = gh.dx * (0.34 * outCubic(tip) * (1 - q) + 0.08 * q);
          sp.lift = 0.05 * Math.sin(tip * Math.PI) - 1.75 * q * q;
          sp.scale = 1 - 0.22 * q;
          sp.tr = pal.pit[0]; sp.tg = pal.pit[1]; sp.tb = pal.pit[2]; sp.ta = 0.75 * q;
        } else {
          sp.dissolve = 0.05 + t * 1.05;
          sp.squash = gh.stone ? 1 - 0.35 * t : 1 + 0.12 * t;
          sp.glow = (1 - t) * 1.6;
          if (t < 0.12) { sp.tr = 0.95; sp.tg = 0.55; sp.tb = 0.32; sp.ta = (0.12 - t) * 6; }
        }
        const fr = framesOf(gh.kind);
        const w = gh.wind ? 2 : 0;
        putSprite(g, fr[w]!, fr[w + 1]!);
        break;
      }
      case 'brazier': {
        const at = scene.brazierAt.get(it.seed);
        const lit = at !== undefined;
        freshSprite(it.x, it.y);
        sp.flat = YIELDS;
        if (!mirror) under(FX.shadow, it.x, it.y, 0.4, 0.16, BLACK, 0.6);
        sp.rr += pal.rim[0] * 0.09; sp.rg += pal.rim[1] * 0.09; sp.rb += pal.rim[2] * 0.09;
        const f = prop(lit ? 'brazierLit' : 'brazier');
        putSprite(g, f, f);
        if (lit) {
          const age = (scene.now - at) / 420;
          // A fire burns low in front of a face.
          const k = (age >= 1 ? 1 : outBack(clamp01(age))) * (1 - 0.3 * scene.crowd(it.x - 0.5, Math.floor(it.y) - 1));
          flame(it.x - 0.13, it.y - 0.46, 0.17 * k, pal.brazier, k, it.seed + 0.3, it.y);
          flame(it.x + 0.14, it.y - 0.46, 0.16 * k, pal.brazier, k, it.seed + 1.7, it.y);
          flame(it.x, it.y - 0.45, 0.27 * k, pal.brazier, k, it.seed + 2.9, it.y);
        } else if (!mirror) {
          // An unlit bowl shows its want: a slow outline where the fire should be.
          const q = 0.5 + 0.5 * Math.sin(time * 1.8 + it.seed);
          fx(FX.want, it.x, it.y - 0.7, 0.19, 0.24, GOLD, (0.4 + 0.3 * q) * (1 - 0.7 * scene.crowd(it.x - 0.5, Math.floor(it.y) - 1)), 0, it.y);
        }
        break;
      }
      case 'prop': {
        if (!flat && it.key === pillarKey(s.floor.stratum)) {
          if (!mirror) under(FX.shadow, it.x, it.y, 0.46, 0.13, BLACK, 0.38);
          if (scene.lamp && it.x === scene.lamp.x + 0.5 && Math.floor(it.y) === scene.lamp.y) flame(it.x, it.y - 1.55, 0.3, pal.brazier, 1, it.seed, it.y);
          break;
        }
        freshSprite(it.x, it.y);
        if (it.key === 'glass') sp.glow = 0.6;
        sp.flat = YIELDS;
        if (!mirror) under(FX.shadow, it.x, it.y - 0.02, 0.5, 0.17, BLACK, 0.6);
        const f = prop(it.key);
        putSprite(g, f, f);
        if (scene.lamp && it.x === scene.lamp.x + 0.5 && Math.floor(it.y) === scene.lamp.y) flame(it.x, it.y - 1.05, 0.3, pal.brazier, 1, it.seed, it.y);
        break;
      }
      case 'pickup': {
        const bob = Math.sin(time * 2.2 + it.seed * 1.7);
        const heavy = it.key === 'tool' || it.key === 'ash';
        const c: RGB = it.key === 'heart' ? HEARTC : it.key === 'oil' ? GOLD : it.key === 'ash' ? ASHC : TOOLC;
        if (!mirror) {
          under(FX.shadow, it.x, it.y, 0.2, 0.08, BLACK, 0.55);
          under(FX.pool, it.x, it.y - 0.2, 0.55, 0.55, c, 0.13 + 0.04 * bob);
        }
        freshSprite(it.x, it.y);
        sp.lift = heavy ? 0 : 0.07 + 0.035 * bob;
        sp.rr = c[0] * 0.22; sp.rg = c[1] * 0.22; sp.rb = c[2] * 0.22;
        putSprite(g, prop(it.key), prop(it.key));
        break;
      }
      case 'light': {
        const l = it.ref as GameState['floor']['lights'][number];
        if (l.kind === 'moon') {
          if (!mirror) {
            const r = l.radius + 0.35;
            under(FX.pool, it.x, l.y + 0.5, r, r * 0.8, MOON, 0.12);
            fx(FX.streak, it.x + 0.35, l.y - 0.7, 1.5, r * 0.55, MOON, 0.09, 0, 0, 1.95);
          }
        } else if (l.kind === 'sun') {
          freshSprite(it.x, it.y);
          putSprite(g, prop('sunDisc'), prop('sunDisc'));
          fx(FX.pool, it.x, it.y - 0.05, 0.9, 0.6, pal.brazier, 0.35);
        } else {
          freshSprite(it.x, it.y);
          const f = prop(l.kind);
          putSprite(g, f, f);
          if (l.kind === 'flare') {
            flame(it.x + 0.18, it.y - 0.05, 0.2, FLARE, 1, it.seed, it.y);
          } else flame(it.x, it.y - 0.29, 0.1, pal.brazier, 1, it.seed, it.y);
        }
      }
    }
  }
  const HEARTC: RGB = [1.4, 0.35, 0.2];
  const ASHC: RGB = [0.8, 0.65, 1.2];
  const TOOLC: RGB = [0.5, 0.95, 1.3];
  const MOON: RGB = [0.55, 0.75, 1.2];
  const FLARE: RGB = [1.4, 0.95, 0.65];

  /** What will be struck, by tile. A live blow outranks a held one, and two blows on one tile are one mark. */
  let threats = new Uint8Array(0);
  let threatAt = new Float64Array(0);
  const HOLLOW = 1;
  const LIVE = 2;
  /** Can anybody be hit here? Songs and rays also run over walls and furniture, where a mark would say nothing. */
  function standable(s: GameState, x: number, y: number): boolean {
    const t = s.floor.tiles[y * s.floor.width + x];
    return t === 'floor' || t === 'pit' || t === 'stairs' || s.enemies.some((e) => e.x === x && e.y === y);
  }

  function gatherThreats(s: GameState): void {
    const { width: w, tiles } = s.floor;
    if (threats.length !== tiles.length) { threats = new Uint8Array(tiles.length); threatAt = new Float64Array(tiles.length); }
    threats.fill(0);
    for (const a of scene.actors.values()) {
      if (!a.wind) continue;
      const v = a.held ? HOLLOW : LIVE;
      for (const t of a.windTiles) {
        if (!standable(s, t.x, t.y)) continue;
        const i = t.y * w + t.x;
        if (v > (threats[i] ?? LIVE)) { threats[i] = v; threatAt[i] = a.windAt; }
      }
    }
  }

  /** Flat things on the floor, below every figure. */
  function drawFloor(g: Gpu, s: GameState): void {
    const f = s.floor;
    freshSprite(f.stairs.x + 0.5, f.stairs.y + 0.5);
    sp.flat = FLAT;
    sp.rr = sp.rg = sp.rb = 0;
    const st = prop(f.stairsOpen ? 'stairsOpen' : 'stairsClosed');
    putSprite(g, st, st);
    if (f.stairsOpen) {
      const q = 0.5 + 0.5 * Math.sin(time * 2);
      under(FX.pool, sp.x, sp.y, 1.15, 1.15, GOLD, 0.2 + 0.1 * q);
      under(FX.streak, sp.x, sp.y - 0.65, 0.95, 0.42, GOLD, 0.2 + 0.08 * q, 0, 0, Math.PI / 2);
    }
    for (const m of f.marks) {
      const x = m.x + 0.5;
      const y = m.y + 0.5;
      if (m.kind === 'grave') {
        freshSprite(x, y);
        sp.flat = FLAT;
        sp.rr = sp.rg = sp.rb = 0;
        sp.glow = 0.8 + 0.5 * Math.sin(time * 1.5 + m.id);
        putSprite(g, prop('grave'), prop('grave'));
      } else if (m.kind === 'shade') {
        // It gives no light to anything else, but can be found from across a dark room. Light sets it on fire.
        const q = 0.5 + 0.5 * Math.sin(time * 1.7 + m.id);
        const burns = scene.litAt(m.x, m.y) > 0;
        under(FX.gloom, x, y, 0.95, 0.85, VIOLET, 0.75);
        freshSprite(x, y);
        sp.flat = FLAT;
        sp.rr = sp.rg = sp.rb = 0;
        sp.glow = 0.95 + 0.45 * q;
        sp.scale = 1.04 + 0.03 * q;
        if (burns) {
          const f = 0.8 + 0.2 * Math.sin(time * 13 + m.id) * Math.sin(time * 7.7);
          sp.tr = 1; sp.tg = 0.42; sp.tb = 0.1; sp.ta = 0.55 * f;
          sp.rr = 2.2 * f; sp.rg = 0.95 * f; sp.rb = 0.2 * f;
          under(FX.pool, x, y, 0.8, 0.7, WARM, 0.5 * f);
        }
        putSprite(g, prop('shade'), prop('shade'));
        under(FX.pool, x, y, 0.95, 0.8, VIOLET, 0.28 + 0.14 * q);
      } else {
        for (let i = 0; i < 14; i++) {
          const a = hash2(m.id, i) * 6.283;
          const r = 0.12 + hash2(i, m.id) * 0.26;
          under(FX.chip, x + Math.cos(a) * r, y + Math.sin(a) * r, 0.045, 0.035, SALT, 0.9, 0, 0, a);
        }
        under(FX.ring, x, y, 0.44, 0.44, SALT, 0.7, 0.1, 0);
      }
    }
    for (const d of f.darks) under(FX.gloom, d.x + 0.5, d.y + 0.5, d.radius + 0.8, d.radius + 0.8, VIOLET, 1);
    // Telegraphs: solid and clawed if the blow will land, hollow and broken while its owner is held.
    const w = f.width;
    for (let i = 0; i < threats.length; i++) {
      const t = threats[i]!;
      if (!t) continue;
      const grow = 0.75 + 0.25 * outBack(clamp01((scene.now - threatAt[i]!) / 160));
      const x = (i % w) + 0.5;
      const y = Math.floor(i / w) + 0.5;
      if (t === HOLLOW) under(FX.held, x, y, 0.5, 0.5, HELD, 0.85);
      else under(FX.strike, x, y, 0.5 * grow, 0.5 * grow, contrast ? RED_HC : RED, 0.95);
    }
  }
  const SALT: RGB = [0.75, 0.78, 0.85];
  const RED_HC: RGB = [2.2, 0.35, 0.1];

  /** Marks that must stay crisp: drawn after the lens, straight on to the screen. */
  function drawHud(s: GameState): void {
    const live = s.phase === 'play';
    const o = live ? overlay : null;
    const pv = o?.preview?.ok ? o.preview : null;
    const unit = Math.max(1, 34 / layout.tile);
    // The floor mark can be stood on; its corners and teeth are repeated over everything so that it can always be read.
    for (let i = 0; i < threats.length; i++) {
      const t = threats[i]!;
      if (t) fx(FX.rim, (i % s.floor.width) + 0.5, Math.floor(i / s.floor.width) + 0.5, 0.5, 0.5, t === HOLLOW ? HELD : contrast ? RED_HC : REDUI, t === HOLLOW ? 0.6 : 0.95, t === HOLLOW ? 1 : 0);
    }
    if (o?.targets) for (const v of o.targets) fx(FX.target, v.x + 0.5, v.y + 0.5, 0.47, 0.47, TARGET, 0.85);
    if (o?.path) for (let i = 0; i < o.path.length; i++) {
      const v = o.path[i]!;
      const end = i === o.path.length - 1;
      fx(FX.step, v.x + 0.5, v.y + 0.5, end ? 0.13 : 0.085, end ? 0.13 : 0.085, PATH, 0.9);
    }
    if (pv) for (const v of pv.threatened) {
      if (threats[v.y * s.floor.width + v.x] !== LIVE && standable(s, v.x, v.y)) fx(FX.bracket, v.x + 0.5, v.y + 0.5, 0.46, 0.46, WARN, 0.75 + 0.2 * Math.sin(time * 6));
    }
    if (o?.hover) fx(FX.bracket, o.hover.x + 0.5, o.hover.y + 0.5, 0.5, 0.5, WHITE, 0.95);
    for (const a of scene.actors.values()) {
      const boss = isBoss(a.kind);
      const fr = framesOf(a.kind)[0]!;
      const head = boss ? (a.kind === 'drownedSun' ? 2.35 : 1.98) : a.kind === 'lurcher' ? 0.72 : a.kind === 'moth' ? 1.34 : a.kind === 'eclipse' ? 1.5 : 1.24;
      const x = a.x + 0.5;
      const y = a.y + FOOT;
      // Marks wait until their owner has arrived.
      if (boss && scene.arriving(a.id)) continue;
      if (a.maxHp > 1) {
        const n = a.maxHp;
        // Never wider than the owner's tile: long lives wrap into two rows.
        const cols = n > 6 ? Math.ceil(n / 2) : n;
        const size = Math.min(0.085 * unit, 0.96 / cols / 2.05);
        // Stack up from the feet. The near edge of the tile belongs to the strike frame.
        const topRow = y - (n > 6 ? size * 2.2 : 0);
        for (let i = 0; i < n; i++) {
          const row = Math.floor(i / cols);
          const wide = Math.min(cols, n - row * cols);
          fx(i < a.hp ? FX.pip : FX.pipEmpty, x + ((i % cols) - (wide - 1) / 2) * size * 2.05, topRow + row * size * 2.2, size, size * 1.15, a.stone > 0.5 ? PIP_STONE : PIP, 1, 0, y);
        }
      }
      const top = Math.max(-0.02, y - Math.min(head, fr.foot) - 0.14);
      const g1 = 0.17 * unit;
      if (pv) {
        const kill = pv.kills.includes(a.id);
        const free = pv.freed.includes(a.id);
        const hold = pv.frozen.includes(a.id);
        const bob = 0.03 * Math.sin(time * 5);
        if (kill) fx(FX.skull, x, top + bob, g1 * 1.25, g1 * 1.25, GOLDUI, 1, 0, y);
        else if (free && a.held) fx(FX.eyeOpen, x, top + bob, g1 * 1.2, g1 * 1.2, REDUI, 1, 0, y);
        else if (hold && !a.held) fx(FX.eyeShut, x, top + bob, g1 * 1.2, g1 * 1.2, ICE, 1, 0, y);
        else if (free) fx(FX.eyeOpen, x, top, g1 * 0.8, g1 * 0.8, REDUI, 0.6, 0, y);
        else if (hold) fx(FX.eyeShut, x, top, g1 * 0.8, g1 * 0.8, ICE, 0.5, 0, y);
      } else if (live) {
        const strikes = a.wind && !a.held;
        // Awake and about to strike: both signs, as light will not stop this blow.
        const by = a.data.loose && strikes ? g1 * 1.15 : 0;
        if (a.data.loose) fx(FX.eyeOpen, x + by, top, g1, g1, LOOSE, 0.95, 0, y);
        if (strikes) {
          const k = g1 * 1.2 * (1 + 0.08 * Math.sin(time * 8));
          fx(FX.warn, x - by, top, k, k, REDUI, 1, 0, y);
        }
      }
    }
    if (pv && pv.damage > 0) {
      const b = o?.hover && pv.verb === 'move' ? o.hover : s.player;
      const k = 0.24 * unit * (1 + 0.1 * Math.sin(time * 9));
      fx(FX.skull, b.x + 0.5, b.y - 0.4, k, k, REDUI, 1, 0, b.y + FOOT);
    }
  }
  const TARGET: RGB = [0.55, 0.9, 1];
  const PATH: RGB = [1, 0.85, 0.55];
  const WARN: RGB = [1, 0.45, 0.25];
  const WHITE: RGB = [1, 0.96, 0.86];
  const PIP: RGB = [0.95, 0.25, 0.18];
  const PIP_STONE: RGB = [0.72, 0.72, 0.7];
  const GOLDUI: RGB = [1, 0.8, 0.35];
  const REDUI: RGB = [1, 0.33, 0.2];
  const LOOSE: RGB = [1, 0.62, 0.22];
  const ICE: RGB = [0.7, 0.84, 1];

  /* ---------- frame ---------- */

  function bindTex(unit: number, tex: WebGLTexture): void {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  function bindTarget(t: Target | null): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    if (t) gl.viewport(0, 0, t.w, t.h);
    else gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function lightUniforms(p: Program, g: Gpu, s: GameState): void {
    gl.uniform1i(p.u('uLightN'), lightN);
    gl.uniform4fv(p.u('uL0'), l0);
    gl.uniform4fv(p.u('uL1'), l1);
    gl.uniform4fv(p.u('uL2'), l2);
    gl.uniform1i(p.u('uShadow'), 0);
    gl.uniform1i(p.u('uMask'), 1);
    gl.uniform1i(p.u('uTaps'), quality === 'high' ? 6 : 3);
    const lift = contrast ? 1.3 : 1;
    const v = scene.inverted;
    gl.uniform3f(p.u('uAmbient'), lerp(pal.ambient[0] * air[0], 0.12, v) * lift, lerp(pal.ambient[1] * air[1], 0.3, v) * lift, lerp(pal.ambient[2] * air[2], 0.32, v) * lift);
    gl.uniform4f(p.u('uFill'), scene.player.x + 0.5, scene.player.y + 0.5, 0.5, 2.6);
    gl.uniform2f(p.u('uBoard'), s.floor.width, s.floor.height);
    gl.uniform1f(p.u('uTime'), time);
    gl.uniform1f(p.u('uHdr'), hdrScale(g));
    gl.uniform1f(p.u('uReveal'), scene.reveal);
    gl.uniform1f(p.u('uContrast'), contrast ? 1 : 0);
  }
  const hdrScale = (g: Gpu): number => (g.hdr.hdr ? 1 : 0.45);

  function setView(jx: number, jy: number): void {
    const sx = (2 * layout.tile) / css.w;
    const sy = (-2 * layout.tile) / css.h;
    view[0] = sx;
    view[1] = sy;
    view[2] = (2 * layout.x) / css.w - 1 + jx * sx;
    view[3] = 1 - (2 * layout.y) / css.h + jy * sy;
  }

  function camera(p: Program): void {
    gl.uniform4fv(p.u('uView'), view);
    gl.uniform4f(p.u('uCamera'), layout.cols * 0.5, layout.rows * 0.5, layout.tilt, layout.convergence);
  }

  function quad(g: Gpu): void {
    gl.bindVertexArray(g.tri);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  /** Fill every layer for this frame. Nothing here talks to the GPU. */
  function layOut(g: Gpu, s: GameState): void {
    const l = g.layers;
    if (reflects(g)) {
      mirror = true;
      figureLayer = l.mirrored;
      fxLayer = l.mirroredFx;
      for (let i = 0; i < itemN; i++) drawItem(g, items[i]!, s);
      mirror = false;
    }
    figureLayer = l.figures;
    fxLayer = l.over;
    drawFloor(g, s);
    for (let i = 0; i < itemN; i++) drawItem(g, items[i]!, s);
    for (const r of scene.rings) {
      const t = clamp01((scene.now - r.at) / r.dur);
      const e = outCubic(t) * r.r;
      fx(FX.ring, r.x, r.y, e, e * 0.86, r.color, (1 - t) * 0.75, (0.05 + 0.1 * (1 - t)) / Math.max(1, e * 0.7), 0.6);
    }
    const sl = clamp01((scene.now - scene.slashAt) / 140);
    if (sl > 0 && sl < 1) fx(FX.slash, scene.slash.x, scene.slash.y, 0.72, 0.72, SLASH, 1, sl, 0, scene.slash.a);
    scene.fx.draw(g.layers.over);
    drawShows();
    fxLayer = l.marks;
    drawHud(s);
  }
  const reflects = (g: Gpu): boolean => pal.water > 0 && quality === 'high' && g.reflect !== null;

  function draw(g: Gpu, s: GameState): void {
    pal = PALETTES[s.floor.stratum];
    air = roomOf(s.floor).air;
    gatherLights(s, pal);
    stage(s);
    gatherThreats(s);
    layOut(g, s);
    g.sheet!.settle();
    const sh = scene.shake * shakeScale;
    setView(Math.sin(time * 71) * sh * 0.075, Math.sin(time * 83 + 1) * sh * 0.075);

    gl.disable(gl.BLEND);
    // 1. One shadow row per light.
    bindTarget(g.shadowRt);
    gl.useProgram(g.shadow.id);
    bindTex(0, g.texGrid);
    gl.uniform1i(g.shadow.u('uGrid'), 0);
    gl.uniform2f(g.shadow.u('uBoard'), s.floor.width, s.floor.height);
    gl.uniform4fv(g.shadow.u('uL0'), l0);
    gl.uniform4fv(g.shadow.u('uBody'), bodies);
    gl.uniform1i(g.shadow.u('uBodyN'), bodyN);
    quad(g);

    bindTex(0, g.shadowRt.tex);
    bindTex(1, g.texMask);
    bindTex(2, g.texAlbedo);
    bindTex(3, g.texMaterial);
    bindTex(4, g.sheet!.albedo);
    bindTex(5, g.sheet!.emissive);

    const spr = g.sprite;
    gl.useProgram(spr.id);
    lightUniforms(spr, g, s);
    gl.uniform1i(spr.u('uSprites'), 4);
    gl.uniform1i(spr.u('uGlow'), 5);
    camera(spr);
    gl.uniform1f(spr.u('uMirror'), 0);
    gl.useProgram(g.fx.id);
    camera(g.fx);
    gl.uniform1f(g.fx.u('uTime'), time);
    gl.uniform1f(g.fx.u('uHdr'), hdrScale(g));
    gl.uniform1f(g.fx.u('uMirror'), 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 2. Reflections, only where there is water to show them.
    const wet = reflects(g);
    if (wet) {
      bindTarget(g.reflect);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.useProgram(spr.id);
      gl.uniform1f(spr.u('uMirror'), 1);
      g.layers.mirrored.flush();
      gl.uniform1f(spr.u('uMirror'), 0);
      gl.useProgram(g.fx.id);
      gl.uniform1f(g.fx.u('uMirror'), 1);
      g.layers.mirroredFx.flush();
      gl.uniform1f(g.fx.u('uMirror'), 0);
      gl.disable(gl.BLEND);
    }

    // 3. Board.
    bindTarget(g.main);
    const b = g.board;
    gl.useProgram(b.id);
    if (g.reflect) bindTex(6, g.reflect.tex);
    lightUniforms(b, g, s);
    camera(b);
    gl.uniform1i(b.u('uAlbedo'), 2);
    gl.uniform1i(b.u('uMaterial'), 3);
    gl.uniform1i(b.u('uReflect'), 6);
    bindTex(7, g.texSurround);
    gl.uniform1i(b.u('uSurround'), 7);
    gl.uniform1f(b.u('uGlow'), scene.player.flame);
    const age = scene.wave ? (scene.now - scene.wave.at) / WAVE_MS : 1;
    gl.uniform4f(b.u('uWave'), scene.wave?.x ?? 0, scene.wave?.y ?? 0, Math.min(1, age), age < 1 ? (scene.reducedMotion ? 0.35 : 1) : 0);
    gl.uniform3fv(b.u('uWaveC'), (scene.wave?.color ?? WARM) as unknown as number[]);
    gl.uniform2f(b.u('uTexel'), 1.2 / (s.floor.width * boardPx), 1.2 / (s.floor.height * boardPx));
    gl.uniform4f(b.u('uScreen'), g.main!.w, g.main!.h, 1 / g.main!.w, 1 / g.main!.h);
    gl.uniform1f(b.u('uPredict'), predictMix);
    gl.uniform1f(b.u('uWater'), wet ? 1 : pal.water * 0.35);
    gl.uniform1f(b.u('uDust'), 0.11);
    gl.uniform1f(b.u('uTide'), scene.inverted);
    gl.uniform3fv(b.u('uPit'), pal.pit as unknown as number[]);
    for (let i = 0; i < 3; i++) fog[i] = lerp(pal.fog[i]!, HEAT[i]!, scene.heat);
    gl.uniform3fv(b.u('uFog'), fog);
    gl.uniform3fv(b.u('uRim'), pal.rim as unknown as number[]);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    g.masonry.draw();

    // 4. Figures, back to front.
    gl.enable(gl.BLEND);
    gl.useProgram(spr.id);
    g.layers.flat.flush();
    gl.useProgram(g.fx.id);
    g.layers.under.flush();
    gl.useProgram(spr.id);
    g.layers.figures.flush();
    gl.useProgram(g.fx.id);
    g.layers.over.flush();
    gl.disable(gl.BLEND);

    // 5. Bloom.
    let src = g.main!;
    gl.useProgram(g.down.id);
    gl.uniform1i(g.down.u('uTex'), 0);
    gl.uniform1f(g.down.u('uHdr'), hdrScale(g));
    for (let i = 0; i < g.mips.length; i++) {
      const m = g.mips[i]!;
      bindTarget(m);
      bindTex(0, src.tex);
      gl.uniform2f(g.down.u('uStep'), 1 / src.w, 1 / src.h);
      gl.uniform1f(g.down.u('uKnee'), i === 0 ? 0.85 : 0);
      quad(g);
      src = m;
    }
    gl.useProgram(g.up.id);
    gl.uniform1i(g.up.u('uTex'), 0);
    gl.uniform1i(g.up.u('uBase'), 1);
    gl.uniform1f(g.up.u('uMix'), 0.85);
    for (let i = g.mips.length - 2; i >= 0; i--) {
      const u = g.ups[i]!;
      bindTarget(u);
      bindTex(0, src.tex);
      bindTex(1, g.mips[i]!.tex);
      gl.uniform2f(g.up.u('uStep'), 1 / src.w, 1 / src.h);
      quad(g);
      src = u;
    }

    // 6. Lens.
    bindTarget(null);
    const fin = g.final;
    gl.useProgram(fin.id);
    bindTex(0, g.main!.tex);
    bindTex(1, src.tex);
    gl.uniform1i(fin.u('uTex'), 0);
    gl.uniform1i(fin.u('uBloom'), 1);
    gl.uniform1f(fin.u('uHdr'), hdrScale(g));
    gl.uniform1f(fin.u('uBloomAmt'), 0.34);
    gl.uniform1f(fin.u('uTime'), scene.reducedMotion ? 0 : time);
    gl.uniform1f(fin.u('uGrain'), quality === 'high' ? 0.03 : 0.018);
    gl.uniform1f(fin.u('uVignette'), 0.38 + 0.3 * dread);
    gl.uniform1f(fin.u('uFade'), 1);
    const fl = scene.reducedMotion ? 0 : scene.flash * 0.5;
    // One heart left: a slow double beat at the edges, where it covers nothing.
    const beat = (time % 1.5) / 1.5;
    const throb = pain * (scene.reducedMotion ? 0.5 : Math.exp(-(((beat - 0.12) / 0.07) ** 2)) + 0.6 * Math.exp(-(((beat - 0.33) / 0.09) ** 2)) + 0.15);
    gl.uniform3f(fin.u('uFlash'), scene.flashColor[0] * fl + 0.045 * throb, scene.flashColor[1] * fl + 0.002 * throb, scene.flashColor[2] * fl + 0.004 * throb);
    gl.uniform3fv(fin.u('uShadowTint'), pal.gradeShadow as unknown as number[]);
    gl.uniform3fv(fin.u('uLightTint'), pal.gradeLight as unknown as number[]);
    quad(g);

    // 7. Crisp marks.
    gl.enable(gl.BLEND);
    gl.useProgram(g.fx.id);
    gl.uniform1f(g.fx.u('uHdr'), 1);
    g.layers.marks.flush();
    gl.disable(gl.BLEND);
  }
  /** What the dark round the board turns into as the bell of the last floors goes on. */
  const HEAT: RGB = [0.42, 0.11, 0.065];
  const fog = [0, 0, 0];
  const SLASH: RGB = [1.1, 0.85, 0.55];

  function clearFrames(): void { keyCache.clear(); creatureFrames.clear(); }

  const onLost = (e: Event): void => { e.preventDefault(); gpu = null; };
  const onRestored = (): void => {
    if (disposed) return;
    gpu = build();
    rest.stir();
    curtain.restored();
    sizeDirty = true;
    scene.boardDirty = true;
    scene.maskDirty = true;
    staged = false;
    shown = around = '';
    clearFrames();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  gpu = build();

  return {
    reset(state) { rest.stir(); scene.reset(state); staged = false; relayout(); },
    apply(state: GameState, events: GameEvent[]) {
      rest.stir();
      const before = scene.state?.floor;
      scene.apply(state, events);
      if (scene.boardDirty) staged = false;
      predictMix *= 0.25;
      if (before?.width !== state.floor.width || before.height !== state.floor.height) relayout();
    },
    setOverlay(o) {
      rest.stir();
      overlay = o;
      scene.predict(o?.preview?.ok ? o.preview.light.lit : null);
    },
    setOptions(o) {
      rest.stir();
      if (o.reducedMotion !== undefined) scene.reducedMotion = o.reducedMotion;
      if (o.flat !== undefined && o.flat !== flat) {
        flat = o.flat;
        staged = false;
        relayout();
        sizeDirty = true;
        if (gpu && scene.state && !gl.isContextLost()) gpu.masonry.upload(scene.state.floor, flat);
      }
      if (o.screenShake !== undefined) shakeScale = o.screenShake;
      if (o.highContrast !== undefined) contrast = o.highContrast;
      if (o.quality !== undefined && o.quality !== quality) {
        quality = o.quality;
        if (gpu && !gl.isContextLost()) {
          gl.deleteProgram(gpu.board.id);
          gl.deleteProgram(gpu.sprite.id);
          gpu.board = program(gl, BOARD_VS, defines() + BOARD_FS);
          gpu.sprite = program(gl, SPRITE_VS, defines() + SPRITE_FS);
          link(gpu);
        }
        sizeDirty = true;
        scene.boardDirty = true;
      }
      applyDensity();
    },
    frame(timeMs) {
      if (disposed) return;
      const dt = last < 0 ? 16 : Math.min(100, Math.max(0, timeMs - last));
      last = timeMs;
      const s = scene.state;
      if (!s || !gpu || gl.isContextLost()) return;
      if (layout.scrolls) relayout();
      const usable = compiled = linked();
      // The clock waits until the picture can be drawn whole. Meanwhile there is darkness, and not the floor we have left.
      if (!ensureSheet(gpu, s) || !ensureBoard(gpu, s) || !usable) {
        if (shown !== boardKey(s) && shown) {
          bindTarget(null);
          gl.clearColor(0.012, 0.012, 0.02, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
        return;
      }
      if (!curtain.ready()) return;
      // Everything that sways, breathes or flickers by itself runs on this clock. At zero all of it is at rest.
      time = scene.reducedMotion ? 0 : time + dt / 1000;
      if (rest.skip(dt, scene.reducedMotion && !scene.busy() && !!gpu.sheet?.complete)) return;
      scene.update(dt);
      const on = overlay?.preview?.ok && s.phase === 'play' ? 1 : 0;
      predictMix += (on - predictMix) * Math.min(1, dt * 0.016);
      // The dark leans in during the last turns before the Gathering.
      const near = s.phase === 'play' && s.floor.gatherIn <= 3 ? (4 - Math.max(1, s.floor.gatherIn)) / 3 : 0;
      // One heart is a wound only to someone who has had more.
      const hurt = s.phase === 'play' && s.player.hp === 1 && s.player.maxHp > 1 && !s.station && !s.tutorial ? 1 : 0;
      dread += (near - dread) * Math.min(1, dt * 0.004);
      pain += (hurt - pain) * Math.min(1, dt * 0.004);
      // Resizing clears the canvas, so it waits for the frame that fills it again.
      ensureTargets(gpu);
      uploadMask(gpu);
      draw(gpu, s);
      curtain.drawn();
    },
    resize(cssW, cssH, dpr, ins) {
      css = { w: Math.max(1, cssW), h: Math.max(1, cssH), dpr: Math.min(3, Math.max(0.5, dpr)) };
      insets = ins ?? NO_INSETS;
      rest.stir();
      sizeDirty = true;
      const before = layout.tile;
      relayout();
      if (Math.abs(before - layout.tile) > 6) scene.boardDirty = true;
    },
    screenToTile: (x, y) => pickTile(layout, x, y),
    tileToScreen: (v) => tileRect(layout, v),
    busy: () => scene.busy(),
    progress: () => (!curtain.down ? 'shown' : curtain.asked || !compiled ? 'waiting' : 'painting'),
    dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      if (gpu) {
        const g = gpu;
        freeTargets(g);
        freeTarget(gl, g.shadowRt);
        for (const p of [g.shadow, g.board, g.sprite, g.fx, g.down, g.up, g.final]) gl.deleteProgram(p.id);
        for (const t of [g.texAlbedo, g.texMaterial, g.texMask, g.texGrid, g.texSurround]) gl.deleteTexture(t);
        g.sheet?.dispose();
        g.next?.dispose();
        for (const b of Object.values(g.layers) as QuadBatch[]) b.dispose();
        g.masonry.dispose();
        gl.deleteVertexArray(g.tri);
        gl.deleteBuffer(g.triBuf);
      }
      gpu = null;
    },
  };
}
