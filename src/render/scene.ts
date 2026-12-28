/** What is on stage: positions, poses and light as the eye sees them, moving towards the state the rules gave. */
import type { Enemy, EnemyKind, GameEvent, GameState, Vec } from '../core/index';
import { computeLight, creatureStates, isInverted, lampDir } from '../core/index';
import { FLAME_AT, type View } from './art/bearers';
import { isBoss } from './art/creatures';
import { approach, clamp01, inOut, lerp, outCubic, thrust, turn } from './easing';
import { hash2 } from './noise';
import { PALETTES } from './palette';
import { Particles } from './particles';
import { FX } from './shaders';
import { BOSS, heatOf, soulAt, type Cue, ENEMY_IMPACT, endOf, schedule, SHOVE_LEAD, slideMs, tilesBetween, TWIN } from './timeline';

/** Where feet stand inside a tile. */
export const FOOT = 0.8;
/** How much faster the clock runs while a hit-stop is made up. */
const CATCH_UP = 0.5;
const STONE_CHIP = [0.62, 0.6, 0.56] as const;
const EMBER = [1.6, 0.62, 0.16] as const;
const FLARE_SPRAY = [1.8, 1.2, 0.6] as const;
const ASH = [0.42, 0.4, 0.46] as const;

export interface Actor {
  id: number;
  kind: EnemyKind;
  /** Tile-space position of the tile's corner, fractional while moving. */
  x: number; y: number;
  fromX: number; fromY: number; toX: number; toY: number;
  moveAt: number; moveDur: number; hop: number;
  /** Thrown across the floor: keeps its speed until it hits. 2 = something breaks when it arrives. */
  slide: 0 | 1 | 2;
  stone: number; stoneTo: number;
  held: boolean;
  lit: number; litTo: number;
  wind: boolean; windAt: number;
  windTiles: Vec[];
  flip: number;
  lungeAt: number; lungeX: number; lungeY: number;
  /** When it was struck last, and which way that threw it. */
  hitAt: number; hitX: number; hitY: number; spawnAt: number; sinkAt: number;
  hp: number; maxHp: number;
  data: Record<string, number>;
  seed: number;
}

export interface Ghost { kind: EnemyKind; x: number; y: number; flip: number; stone: boolean; at: number; dur: number; pit: boolean; seed: number; wind: boolean; lit: number;
  /** Goes down into the earth instead of falling to ash. */
  bury: boolean;
  /** Which way it was going when it went. */
  dx: number }

export type ShowKind = 'enter' | 'emerge' | 'change' | 'mourn' | 'death';

/** A long boss sequence. It only decorates: what the rules say is on the board at once. */
export interface Show {
  what: ShowKind; id: number; kind: EnemyKind;
  /** Tile it plays on. */
  x: number; y: number;
  at: number; dur: number;
  /** Next moment to emit, and how many of its turning points have passed. */
  tick: number; beat: number;
  /** Where its light comes from, for a mourner. */
  from: Vec;
  color: readonly [number, number, number];
}

export const bossColor = (k: EnemyKind): readonly [number, number, number] =>
  k === 'sexton' ? [1.35, 0.78, 0.3] : k === 'saintA' ? [1.5, 1.1, 0.5] : k === 'saintB' ? [0.65, 0.9, 1.5] : [1.6, 0.5, 0.16];

export interface Bearer {
  x: number; y: number; fromX: number; fromY: number; toX: number; toY: number;
  moveAt: number; moveDur: number; blink: boolean;
  angle: number; angleTo: number;
  view: View; flip: number;
  open: boolean;
  /** 0 dark .. 1 burning, eased. */
  flame: number;
  hurtAt: number; hurtX: number; hurtY: number; lungeAt: number; lungeX: number; lungeY: number; deadAt: number; gutterAt: number;
}

const NEVER = -1e9;
/** What is left of an entrance once the player acts, in ms. */
const HURRY = 160;
const angleOf = (dir: number): number => (dir - 1) * Math.PI * 0.5;

const SCORCH: readonly [number, number, number] = [1.6, 0.8, 0.3];

export class Scene {
  state: GameState | null = null;
  readonly actors = new Map<number, Actor>();
  readonly ghosts: Ghost[] = [];
  readonly fx: Particles;
  readonly player: Bearer = {
    x: 0, y: 0, fromX: 0, fromY: 0, toX: 0, toY: 0, moveAt: NEVER, moveDur: 1, blink: false, angle: 0, angleTo: 0,
    view: 'front', flip: 1, open: true, flame: 1, hurtAt: NEVER, hurtX: 0, hurtY: 0, lungeAt: NEVER, lungeX: 0, lungeY: 0, deadAt: NEVER, gutterAt: NEVER,
  };
  /** Scene clock in ms. Hit-stop halts it. */
  now = 0;
  /** Seconds of the last step, for eased values. */
  dt = 0;
  /** RGBA per tile: lit, lantern, predicted, occupied. */
  mask = new Uint8Array(4);
  maskDirty = true;
  boardDirty = true;
  /** Farthest lantern-lit tile from the player, in tiles. */
  lanternReach = 4;
  inverted = 0;
  /** 0..1, eased: how near the bell of the last floors is to waking stone. */
  heat = 0;
  /** The great lamp of a floor whose beam turns. */
  lamp: { x: number; y: number; angle: number } | null = null;
  reveal = 1;
  shake = 0;
  flash = 0;
  /** The moment the stair opens: a ring of warm light runs through the room and into the windows. */
  wave: { x: number; y: number; at: number; color?: readonly [number, number, number] } | null = null;
  flashColor: readonly [number, number, number] = [1, 0, 0];
  reducedMotion = false;
  /** Lit braziers by id with the time they caught, for the flare-up. */
  readonly brazierAt = new Map<number, number>();
  slashAt = NEVER;
  readonly slash = { x: 0, y: 0, a: 0 };
  readonly rings: { x: number; y: number; at: number; dur: number; r: number; color: readonly [number, number, number] }[] = [];

  readonly shows: Show[] = [];

  private cues: Cue[] = [];
  private cueAt = 0;
  private cueStart = 0;
  private cueEnd = 0;
  private stop = 0;
  /** Time held back by hit-stops and not yet made up. */
  private owed = 0;
  /** When the cue being handled was due. A picture may come up to a frame later; a blow must not. */
  private due = 0;
  private maskNow = new Float32Array(4);
  private maskTo = new Float32Array(4);
  private predictKey: unknown = null;
  private pendingLight = false;
  /** Direction of the last blow, for whoever it hits, and who dealt it. */
  private readonly blow = { x: 0, y: 0, by: -1 };
  /** What a creature's blow stirs up once it lands. */
  private readonly landing: { at: number; fn: () => void }[] = [];
  private emberClock = 0;

  constructor(particles: number) { this.fx = new Particles(particles); }

  /* ---------- state in ---------- */

  reset(state: GameState): void {
    const sameFloor = this.state && this.state.floor.index === state.floor.index && this.state.seed === state.seed
      && this.state.floor.width === state.floor.width && this.state.floor.height === state.floor.height;
    this.cues = [];
    this.cueAt = 0;
    this.cueEnd = 0;
    this.stop = 0;
    this.owed = 0;
    this.state = state;
    this.actors.clear();
    this.ghosts.length = 0;
    this.rings.length = 0;
    this.shows.length = 0;
    this.landing.length = 0;
    this.fx.clear();
    this.brazierAt.clear();
    this.shake = this.flash = 0;
    this.wave = null;
    this.slashAt = NEVER;
    const n = state.floor.width * state.floor.height * 4;
    this.mask = new Uint8Array(n);
    this.maskNow = new Float32Array(n);
    this.maskTo = new Float32Array(n);
    this.predictKey = null;
    this.boardDirty = true;
    if (!sameFloor) this.reveal = 0;
    const p = this.player;
    p.moveAt = p.hurtAt = p.lungeAt = p.deadAt = NEVER;
    this.sync(true);
    p.flame = this.flameTarget();
  }

  apply(state: GameState, events: readonly GameEvent[]): void {
    let enter = -1;
    events.forEach((e, i) => { if (e.type === 'floorEnter') enter = i; });
    const old = this.state;
    if (!old || enter >= 0 || old.floor.width !== state.floor.width || old.floor.height !== state.floor.height || old.seed !== state.seed) {
      this.reset(state);
      this.reveal = 0;
      if (enter >= 0 && state.floor.boss) {
        for (const a of this.actors.values()) if (isBoss(a.kind)) this.show('enter', a.id, a.kind, a.x, a.y, BOSS.enterAfter, this.reducedMotion ? 500 : BOSS.enter);
      }
      return;
    }
    this.finish();
    // The player has moved on, and so must whoever was making an entrance.
    for (const w of this.shows) if (w.what === 'enter') w.at = Math.min(w.at, this.now + HURRY - w.dur);
    this.state = state;
    this.cues = schedule(events);
    this.cueAt = 0;
    this.cueStart = this.now;
    this.cueEnd = this.now + endOf(this.cues);
    // Creatures leave the state before their death is shown; keep them until their cue.
    this.pendingLight = true;
    if (!this.cues.length) this.sync(false);
  }

  busy(): boolean { return this.cueAt < this.cues.length || this.now < this.cueEnd; }

  /** Play whatever is left at once, so that the next turn starts from the truth. */
  private finish(): void {
    if (!this.cues.length) return;
    this.due = this.now;
    while (this.cueAt < this.cues.length) this.handle(this.cues[this.cueAt++]!.ev, 1);
    this.land(Infinity);
    this.cues = [];
    this.cueAt = 0;
    this.stop = 0;
    this.owed = 0;
    this.sync(false);
  }

  private land(now: number): void {
    while (this.landing.length && this.landing[0]!.at <= now) this.landing.shift()!.fn();
  }
  private aim(x: number, y: number, by: number): void {
    const d = Math.hypot(x, y) || 1;
    this.blow.x = x / d;
    this.blow.y = y / d;
    this.blow.by = by;
  }

  private flameTarget(): number {
    const s = this.state!;
    if (s.phase === 'dead') return 0;
    return s.player.shutterOpen && s.player.oil > 0 ? 1 : 0;
  }

  /** With the bearer dead the lantern is out, whatever the last turn's rules said, and the stones wake. */
  private seen(s: GameState): GameState {
    return s.phase === 'dead' ? { ...s, player: { ...s.player, shutterOpen: false } } : s;
  }

  /** Make every target equal to the state. hard also skips the easing. */
  private sync(hard: boolean): void {
    const s = this.state!;
    const p = this.player;
    this.lightTargets(hard);
    const who = creatureStates(this.seen(s));
    for (const e of s.enemies) {
      let a = this.actors.get(e.id);
      if (!a) this.actors.set(e.id, a = this.makeActor(e));
      const st = who[e.id];
      if (a.toX !== e.x || a.toY !== e.y || hard) this.glide(a, e.x, e.y, hard ? 0 : 90, 0);
      a.stoneTo = st?.stone ? 1 : 0;
      a.held = st?.held ?? false;
      a.litTo = this.litAt(e.x, e.y);
      if (hard) { a.stone = a.stoneTo; a.lit = a.litTo; a.spawnAt = NEVER; }
      this.setWind(a, e);
      a.hp = e.hp;
      a.maxHp = e.maxHp;
      a.data = e.data;
    }
    for (const id of this.actors.keys()) if (!s.enemies.some((e) => e.id === id)) this.actors.delete(id);
    if (p.toX !== s.player.x || p.toY !== s.player.y || hard) {
      p.fromX = hard ? s.player.x : p.x;
      p.fromY = hard ? s.player.y : p.y;
      p.toX = s.player.x;
      p.toY = s.player.y;
      p.moveAt = this.now;
      p.moveDur = hard ? 0 : 90;
      if (hard) { p.x = p.toX; p.y = p.toY; }
    }
    this.faceTo(s.player.dir);
    if (hard) p.angle = p.angleTo;
    p.open = s.player.shutterOpen && s.player.oil > 0;
    if (s.phase === 'dead' && p.deadAt === NEVER) p.deadAt = hard ? this.now - 5000 : this.now;
    if (s.phase !== 'dead') p.deadAt = NEVER;
    for (const b of s.floor.braziers) {
      if (b.lit && !this.brazierAt.has(b.id)) this.brazierAt.set(b.id, hard ? NEVER : this.now);
      else if (!b.lit) this.brazierAt.delete(b.id);
    }
  }

  private makeActor(e: Enemy): Actor {
    return {
      id: e.id, kind: e.kind, x: e.x, y: e.y, fromX: e.x, fromY: e.y, toX: e.x, toY: e.y, moveAt: NEVER, moveDur: 1, hop: 0, slide: 0,
      stone: 0, stoneTo: 0, held: false, lit: 0, litTo: 0, wind: e.windup !== null, windAt: NEVER, windTiles: e.windup?.tiles ?? [],
      flip: e.dir === 3 ? -1 : e.dir === 1 ? 1 : hash2(e.id, 3) < 0.5 ? -1 : 1,
      lungeAt: NEVER, lungeX: 0, lungeY: 0, hitAt: NEVER, hitX: 0, hitY: 0, spawnAt: this.now, sinkAt: NEVER, hp: e.hp, maxHp: e.maxHp,
      data: e.data, seed: hash2(e.id, 17) * 50,
    };
  }

  private setWind(a: Actor, e: Enemy): void {
    const on = e.windup !== null;
    if (on !== a.wind) { a.wind = on; a.windAt = this.now; }
    a.windTiles = e.windup?.tiles ?? [];
    if (e.dir === 1) a.flip = 1;
    else if (e.dir === 3) a.flip = -1;
  }

  private glide(a: Actor, x: number, y: number, dur: number, hop: number): void {
    a.fromX = dur ? a.x : x;
    a.fromY = dur ? a.y : y;
    a.toX = x;
    a.toY = y;
    if (!dur) { a.x = x; a.y = y; }
    if (dur && Math.abs(a.toX - a.fromX) > 0.3) a.flip = Math.sign(a.toX - a.fromX);
    a.moveAt = this.now;
    a.moveDur = dur;
    a.hop = hop;
    a.slide = 0;
  }

  private faceTo(dir: number): void {
    const p = this.player;
    p.angleTo = angleOf(dir);
    p.view = dir === 0 ? 'back' : dir === 2 ? 'front' : 'side';
    p.flip = dir === 3 ? -1 : 1;
  }

  private lightTargets(hard: boolean): void {
    const s = this.state!;
    const { width: w, height: h, tiles } = s.floor;
    const map = computeLight(this.seen(s));
    const to = this.maskTo;
    let reach = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        let lit = map.lit[i] ? 1 : 0;
        let lan = map.fromLantern[i] ? 1 : 0;
        if (lan) reach = Math.max(reach, Math.hypot(x - s.player.x, y - s.player.y));
        if (tiles[i] === 'wall') {
          // Walls borrow the light of the floor they face, so the edge never stops half-way up a wall.
          for (let k = 0; k < 4 && !lit; k++) {
            const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0);
            const ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const j = ny * w + nx;
            if (tiles[j] !== 'wall' && map.lit[j]) { lit = 0.45; if (map.fromLantern[j]) lan = 0.45; }
          }
        }
        to[i * 4] = lit;
        to[i * 4 + 1] = lan;
      }
    }
    if (reach) this.lanternReach = reach;
    for (const a of this.actors.values()) a.litTo = this.litAt(a.toX, a.toY);
    if (hard) this.maskNow.set(to);
    this.maskDirty = true;
    this.pendingLight = false;
  }

  litAt(x: number, y: number): number {
    const f = this.state!.floor;
    return this.maskTo[(Math.round(y) * f.width + Math.round(x)) * 4] ?? 0;
  }

  /** 0..1, eased: does somebody stand here? */
  crowd(x: number, y: number): number {
    const f = this.state!.floor;
    return this.maskNow[(y * f.width + x) * 4 + 3] ?? 0;
  }

  /** Predicted light goes into the third mask channel. */
  predict(lit: readonly boolean[] | null): void {
    if (lit === this.predictKey) return;
    this.predictKey = lit;
    if (lit && this.state && lit.length * 4 === this.maskTo.length) {
      const { tiles } = this.state.floor;
      for (let i = 0; i < lit.length; i++) {
        const v = lit[i] && tiles[i] !== 'wall' ? 1 : 0;
        this.maskTo[i * 4 + 2] = v;
        this.maskNow[i * 4 + 2] = v;
      }
    }
    this.maskDirty = true;
  }

  /* ---------- events ---------- */

  private hitStop(ms: number): void { if (!this.reducedMotion) this.stop = Math.max(this.stop, ms); }
  private jolt(v: number): void { if (!this.reducedMotion) this.shake = Math.max(this.shake, v); }
  ring(x: number, y: number, r: number, dur: number, color: readonly [number, number, number]): void {
    if (this.rings.length > 16) this.rings.shift();
    this.rings.push({ x, y, at: this.now, dur, r, color });
  }

  private show(what: ShowKind, id: number, kind: EnemyKind, x: number, y: number, after: number, dur: number, color = bossColor(kind), from: Vec = { x, y }): void {
    if (this.shows.length > 8) this.shows.shift();
    this.shows.push({ what, id, kind, x, y, at: this.now + after, dur, tick: 0, beat: 0, color, from: { x: from.x, y: from.y } });
  }

  /** Progress of a creature's sequence, or -1 when it is not in one. An entrance that has yet to begin is at 0. */
  showing(id: number, what: ShowKind): number {
    for (const w of this.shows) if (w.id === id && w.what === what) return clamp01((this.now - w.at) / w.dur);
    return -1;
  }

  /** The open graves of this floor, always in the same order. */
  graves(fn: (x: number, y: number, i: number) => void): void {
    let i = 0;
    for (const m of this.state?.floor.marks ?? []) if (m.kind === 'grave') fn(m.x + 0.5, m.y + 0.5, i++);
  }

  arriving(id: number): boolean { const t = this.showing(id, 'enter'); return t >= 0 && t < 0.8; }

  private runShows(): void {
    for (let i = this.shows.length - 1; i >= 0; i--) {
      const w = this.shows[i]!;
      const t = (this.now - w.at) / w.dur;
      if (t >= 1) { this.beats(w, 1); this.shows.splice(i, 1); continue; }
      if (t < 0) continue;
      this.beats(w, t);
      if (this.now >= w.tick && !this.reducedMotion) { w.tick = this.now + 60; this.trickle(w, t); }
    }
  }

  /** Single moments of a sequence, each once and in order, even if a slow frame jumps over them. */
  private beats(w: Show, t: number): void {
    const x = w.x + 0.5;
    const y = w.y + 0.5;
    const once = (n: number, at: number, fn: () => void): void => { if (w.beat === n && t >= at) { w.beat++; fn(); } };
    const burst = (n: number, speed: number): void =>
      this.fx.emit(x, y, { count: n, life: 1.1, size: 0.075, speed, lift: 1.9, gravity: 1.2, color: w.color, jitter: 0.4, z: 0.4 });
    if (w.what === 'enter') {
      if (w.kind === 'sexton') {
        once(0, 0, () => { this.jolt(0.5); this.chips(x, y + 0.3, 24, 0, 6.283, 2.2); });
        once(1, 0.4, () => { this.jolt(0.35); this.ring(x, y + 0.3, 1.6, 700, [0.5, 0.36, 0.2]); });
        once(2, 0.82, () => { for (let k = 0; k < 3; k++) this.ring(x, y - 0.6, 1.6 + k * 1.3, 700 + k * 220, w.color); burst(30, 1.2); });
      } else if (w.kind === 'drownedSun') {
        once(0, 0, () => { this.jolt(0.8); this.ring(x, y + 0.3, 2.4, 1100, [0.25, 0.6, 0.6]); });
        once(1, 0.35, () => { this.jolt(0.6); this.ring(x, y + 0.3, 3.4, 1100, [0.25, 0.6, 0.6]); });
        once(2, 0.84, () => { this.jolt(1.1); this.ring(x, y - 0.6, 9, 1100, w.color); this.ring(x, y - 0.6, 5, 800, w.color); this.flash = 1; this.flashColor = [0.24, 0.08, 0.02]; burst(60, 2.4); });
      } else {
        once(0, 0.62, () => { this.jolt(0.45); this.ring(x, y + 0.3, 2, 620, w.color); this.chips(x, y + 0.3, 12, 0, 6.283, 2); burst(26, 1.5); });
      }
    } else if (w.what === 'emerge') {
      once(0, 0, () => { this.jolt(0.45); this.chips(x, y + 0.3, 18, 0, 6.283, 2.2); });
    } else if (w.what === 'mourn') {
      once(0, 0.7, () => { this.jolt(0.7); this.ring(x, y - 0.6, 3, 800, w.color); burst(44, 1.8); });
    } else if (w.what === 'death') {
      if (w.kind === 'drownedSun') {
        once(0, 0, () => { this.jolt(0.7); });
        once(1, 0.24, () => { this.jolt(0.9); this.ring(x, y - 0.6, 2, 500, w.color); });
        once(2, BOSS.blast, () => {
          this.jolt(1.6);
          this.flash = 1;
          this.flashColor = [0.36, 0.2, 0.06];
          for (let k = 0; k < 3; k++) this.ring(x, y - 0.6, 5 + k * 3, 900 + k * 250, w.color);
          this.fx.emit(x, y, { mode: FX.chip, count: 70, life: 1.6, size: 0.075, speed: 4.4, lift: 3, gravity: 6, drag: 1, color: [0.9, 0.55, 0.2], jitter: 0.5, z: 0.8 });
          burst(110, 3);
        });
      } else if (w.kind === 'sexton') {
        once(0, 0, () => { this.jolt(0.9); this.ring(x, y - 0.4, 2.4, 700, w.color); });
        once(1, 0.3, () => { this.chips(x, y + 0.3, 22, 0, 6.283, 2); });
        once(2, 0.62, () => { this.ring(x, y - 0.2, 4, 1100, [0.45, 1.1, 0.62]); this.jolt(0.5); this.chips(x, y + 0.3, 26, 0, 6.283, 2.2); });
      } else {
        once(0, 0, () => { this.jolt(0.9); this.ring(x, y - 0.4, 3, 900, w.color); burst(50, 1.4); });
        once(1, 0.55, () => { this.ring(x, y - 1.2, 2, 800, w.color); });
      }
    }
  }

  /** The steady part of a sequence. */
  private trickle(w: Show, t: number): void {
    const { fx } = this;
    const x = w.x + 0.5;
    const y = w.y + 0.5;
    const earth = (n: number): void => {
      fx.emit(x, y + 0.32, { mode: FX.chip, count: n, life: 0.6, size: 0.055, speed: 1.3, lift: 2.2, gravity: 8, color: [0.3, 0.22, 0.16], jitter: 0.5 });
      fx.emit(x, y + 0.36, { count: 1, life: 0.9, size: 0.22, speed: 0.7, lift: 0.4, color: [0.17, 0.14, 0.12], alpha: 0.5, jitter: 0.5, grow: 0.25 });
    };
    const rising = (n: number): void => fx.emit(x, y + 0.2, { count: n, life: 1.2, size: 0.05, speed: 0.3, lift: 1.9, gravity: -0.4, color: w.color, jitter: 0.55 });
    if (w.what === 'enter' || w.what === 'emerge') {
      if (w.kind === 'sexton') { if (t < 0.75) earth(4); } else if (w.kind === 'drownedSun') {
        if (t < 0.8) fx.emit(x, y + 0.3, { count: 7, life: 0.7, size: 0.06, speed: 1.6, lift: 3, gravity: 8, color: [0.3, 0.7, 0.72], alpha: 0.8, jitter: 0.7 });
      } else if (t < 0.65) rising(4);
    } else if (w.what === 'death') {
      if (w.kind === 'sexton') {
        if (t > 0.3) earth(5);
        this.graves((gx, gy, i) => {
          const q = (t - soulAt(i)) / 0.34;
          if (q > 0 && q < 1) fx.emit(gx + Math.sin(q * 9 + i) * 0.13, gy - q * 1.9, { count: 2, life: 0.9, size: 0.06, speed: 0.12, lift: 0.9, gravity: -0.4, color: [0.6, 1.5, 0.85], jitter: 0.08, z: 0.3 });
        });
      } else if (w.kind === 'drownedSun') {
        if (t < BOSS.blast) fx.emit(x, y - 0.5, { count: 6, life: 0.6, size: 0.06, speed: 2.4, lift: 1.4, gravity: 3, color: w.color, jitter: 0.6, z: 0.4 });
        else rising(5);
      } else {
        rising(8);
        // The last of the two does not go alone: both lights climb the same shaft, wound round each other.
        const alone = ![...this.actors.values()].some((o) => o.kind === TWIN[w.kind]);
        if (alone && t < 0.8) for (const k of [0, 1]) {
          const a = t * 19 + k * Math.PI;
          fx.emit(x + Math.cos(a) * 0.42, y + 0.3 - t * 3.6, { count: 5, life: 0.95, size: 0.08, speed: 0.1, lift: 0.5, gravity: -0.3, color: bossColor(k ? 'saintA' : 'saintB'), jitter: 0.05, z: 0.3 });
        }
      }
    } else if (w.what === 'mourn') {
      // The dead twin's light crosses the floor to the one that is left. x, y is the survivor.
      const { from } = w;
      const k = clamp01(t / 0.7);
      if (k < 1) for (let i = 0; i < 3; i++) {
        const q = clamp01(k + (i - 1) * 0.06);
        fx.emit(lerp(from.x, w.x, q) + 0.5, lerp(from.y, w.y, q) + 0.4 - Math.sin(q * Math.PI) * 0.9, { count: 3, life: 0.7, size: 0.08, speed: 0.25, lift: 0.3, color: bossColor(w.kind === 'saintA' ? 'saintB' : 'saintA'), jitter: 0.12 });
      }
    } else rising(3);
  }

  private chips(x: number, y: number, n: number, angle = 0, spread = 6.283, speed = 2.4): void {
    this.fx.emit(x, y, { mode: FX.chip, count: n, life: 0.55, size: 0.05, speed, angle, spread, lift: 2, gravity: 9, drag: 1.5, color: STONE_CHIP, z: 0.35, jitter: 0.15 });
    this.fx.emit(x, y, { count: n * 0.6, life: 0.6, size: 0.17, speed: 0.7, lift: 0.3, color: [0.16, 0.15, 0.14], alpha: 0.5, jitter: 0.25, grow: 0.15 });
  }

  /** late > 0: the turn was cut short, so skip anything that would hold up the next one. */
  private handle(ev: GameEvent, late: number): void {
    const s = this.state!;
    const p = this.player;
    const fx = this.fx;
    const mid = (v: Vec): [number, number] => [v.x + 0.5, v.y + 0.5];
    switch (ev.type) {
      case 'playerMove': {
        p.fromX = p.x; p.fromY = p.y; p.toX = ev.to.x; p.toY = ev.to.y;
        p.moveAt = this.now; p.moveDur = 120;
        // On the longest night a lantern that is carried on holds nothing: its flame ducks.
        if (s.vigil >= 8 && p.open) p.gutterAt = this.now;
        p.blink = Math.abs(ev.to.x - ev.from.x) + Math.abs(ev.to.y - ev.from.y) > 1;
        this.faceTo(s.player.dir);
        const [x, y] = mid(ev.from);
        if (p.blink) {
          const [tx, ty] = mid(ev.to);
          fx.emit(x, y, { count: 26, life: 0.6, size: 0.09, speed: 1.4, lift: 1.4, color: EMBER, jitter: 0.25, z: 0.3 });
          fx.emit(tx, ty, { count: 26, life: 0.5, size: 0.09, speed: 1.6, lift: 1, color: EMBER, jitter: 0.2, z: 0.3 });
          this.ring(tx, ty, 0.8, 320, [1.2, 0.7, 0.3]);
        } else if (s.floor.stratum === 'cistern') {
          fx.emit(x, y + 0.28, { count: 5, life: 0.35, size: 0.045, speed: 0.9, lift: 1.4, gravity: 7, color: [0.35, 0.75, 0.75], alpha: 0.7 });
          this.ring(ev.to.x + 0.5, ev.to.y + 0.8, 0.42, 480, [0.12, 0.3, 0.3]);
        } else {
          fx.emit(x, y + 0.28, { count: 3, life: 0.45, size: 0.12, speed: 0.4, lift: 0.25, color: [0.16, 0.14, 0.12], alpha: 0.4, grow: 0.12 });
        }
        break;
      }
      case 'playerFace':
        this.faceTo(ev.dir);
        break;
      case 'shutter':
        p.open = ev.open;
        if (ev.open) fx.emit(p.x + 0.5, p.y + 0.45, { count: 12, life: 0.5, size: 0.06, speed: 1.6, angle: p.angleTo, spread: 1.4, lift: 0.8, color: EMBER });
        else fx.emit(p.x + 0.5, p.y + 0.3, { count: 7, life: 0.9, size: 0.12, speed: 0.2, lift: 0.7, color: [0.2, 0.2, 0.24], alpha: 0.45, grow: 0.15 });
        break;
      case 'strike': {
        const dx = ev.at.x - p.toX;
        const dy = ev.at.y - p.toY;
        this.lungePlayer(dx, dy);
        this.aim(dx, dy, -1);
        // The blade is half way through its arc when the blow lands, and the hit-stop holds it there.
        this.slashAt = this.due + 5;
        this.slash.x = ev.at.x + 0.5;
        this.slash.y = ev.at.y + 0.35;
        this.slash.a = Math.atan2(dy, dx);
        break;
      }
      case 'shove': {
        const dx = Math.sign(ev.to.x - ev.from.x) || Math.sign(ev.from.x - p.toX);
        const dy = Math.sign(ev.to.y - ev.from.y) || Math.sign(ev.from.y - p.toY);
        // Hands first: the bearer is already leaning when the stone gives way.
        this.lungePlayer(dx, dy, SHOVE_LEAD);
        this.aim(dx, dy, ev.target);
        const a = this.actors.get(ev.target);
        const [x, y] = mid(ev.from);
        const ang = Math.atan2(dy, dx);
        const tiles = tilesBetween(ev.from, ev.to);
        if (tiles) {
          if (a) {
            const { flip } = a;
            this.glide(a, ev.to.x, ev.to.y, slideMs(tiles), 0);
            a.flip = flip;
            a.slide = ev.result === 'collide' ? 2 : 1;
          }
          fx.emit(x, y + 0.3, { count: 12, life: 0.7, size: 0.16, speed: 1.1, angle: ang + Math.PI, spread: 1.8, lift: 0.5, color: [0.2, 0.18, 0.16], alpha: 0.55, grow: 0.22 });
          this.chips(x, y + 0.2, 5, ang + Math.PI, 1.6, 1.6);
        } else {
          if (a) { a.lungeAt = this.now; a.lungeX = dx * 0.18; a.lungeY = dy * 0.18; }
          this.chips(x + dx * 0.4, y + dy * 0.4, ev.result === 'collide' ? 16 : 7, ang + Math.PI, 2.4);
          this.jolt(ev.result === 'collide' ? 0.6 : 0.25);
          if (!late && ev.result === 'collide') this.hitStop(30);
        }
        break;
      }
      case 'enemyMove': {
        const a = this.actors.get(ev.id);
        if (!a) break;
        // Its blow met nobody, and carries it on into the tile: a skid tells that from a step.
        const missed = this.now - a.lungeAt < 240;
        const floats = a.kind === 'moth' || a.kind === 'eclipse' || a.kind === 'wraith' || a.kind === 'drownedSun';
        // Whoever sinks goes through the earth, however near the next grave is.
        if (a.sinkAt > this.now - 400) {
          this.ghosts.push({ kind: a.kind, x: a.x, y: a.y, flip: a.flip, stone: a.stone > 0.5, at: this.now, dur: 420, pit: false, seed: a.seed, wind: false, lit: a.lit, bury: true, dx: 0 });
          this.glide(a, ev.to.x, ev.to.y, 0, 0);
          a.sinkAt = NEVER;
          this.show('emerge', a.id, a.kind, ev.to.x, ev.to.y, 0, BOSS.emerge);
        }
        else this.glide(a, ev.to.x, ev.to.y, a.kind === 'lurcher' ? 90 : 130, floats ? 0 : a.kind === 'brute' ? 0.05 : 0.13);
        if (missed) {
          const way = Math.atan2(ev.to.y - ev.from.y, ev.to.x - ev.from.x);
          for (let i = 1; i <= 3; i++) fx.emit(lerp(ev.from.x, ev.to.x, i / 3) + 0.5, lerp(ev.from.y, ev.to.y, i / 3) + 0.8, { count: 4, life: 0.45 + i * 0.12, size: 0.12, speed: 1.1, angle: way, spread: 1.5, lift: 0.4, color: [0.34, 0.29, 0.25], alpha: 0.6, grow: 0.22 });
          this.chips(ev.to.x + 0.5, ev.to.y + 0.7, 7, way, 1.4, 1.8);
          this.ring(ev.to.x + 0.5, ev.to.y + 0.72, 0.55, 300, [0.8, 0.36, 0.14]);
        }
        if (a.kind === 'brute' || a.kind === 'sexton') { fx.emit(ev.to.x + 0.5, ev.to.y + 0.8, { count: 5, life: 0.5, size: 0.13, speed: 0.8, lift: 0.3, color: [0.2, 0.18, 0.16], alpha: 0.5, grow: 0.2 }); this.jolt(0.12); }
        break;
      }
      case 'enemyWindup': {
        const a = this.actors.get(ev.id);
        if (a) { a.wind = true; a.windAt = this.now; a.windTiles = ev.tiles; const t = ev.tiles[0]; if (t && t.x !== a.toX) a.flip = Math.sign(t.x - a.toX); }
        break;
      }
      case 'enemyStrike': {
        const a = this.actors.get(ev.id);
        const t = ev.tiles[0];
        if (a && t) {
          const d = Math.hypot(t.x - a.toX, t.y - a.toY) || 1;
          a.lungeAt = this.now;
          a.lungeX = ((t.x - a.toX) / d) * 0.5;
          a.lungeY = ((t.y - a.toY) / d) * 0.5;
          a.wind = false;
          a.windAt = this.now;
          a.windTiles = [];
        }
        if (a && t) this.aim(t.x - a.toX, t.y - a.toY, ev.id);
        // Nothing flies before the blow has landed.
        this.landing.push({ at: this.now + ENEMY_IMPACT, fn: () => this.landed(a, ev.tiles) });
        if (late) this.land(Infinity);
        break;
      }
      case 'enemyFrozen': {
        const a = this.actors.get(ev.id);
        if (!a || a.stoneTo === 1) break;
        const st = creatureStates(s)[ev.id];
        a.held = true;
        if (st && !st.stone) break;
        a.stoneTo = 1;
        this.chips(a.x + 0.5, a.y + 0.6, 5, 0, 6.283, 1);
        break;
      }
      case 'enemyFreed': {
        const a = this.actors.get(ev.id);
        if (!a) break;
        a.held = false;
        const st = creatureStates(s)[ev.id];
        if (a.stoneTo === 0 || st?.stone) break;
        a.stoneTo = 0;
        this.chips(a.x + 0.5, a.y + 0.35, 11, 0, 6.283, 1.9);
        break;
      }
      case 'enemyHurt': {
        const a = this.actors.get(ev.id);
        if (!a) break;
        a.hitAt = this.now;
        // Who is thrown against something bounces off it.
        const back = this.blow.by === ev.id ? -0.7 : 1;
        a.hitX = this.blow.x * back;
        a.hitY = this.blow.y * back;
        a.hp = ev.hp;
        const [x, y] = mid(ev.at);
        if (a.stone > 0.5) this.chips(x, y, 14);
        else fx.emit(x, y - 0.1, { count: 16, life: 0.5, size: 0.075, speed: 2.8, angle: Math.atan2(ev.at.y - p.toY, ev.at.x - p.toX), spread: 1.9, lift: 1.2, gravity: 5, color: EMBER, z: 0.3 });
        this.jolt(0.35);
        if (!late) this.hitStop(ev.hp === 0 ? 45 : 28);
        break;
      }
      case 'enemyDeath': {
        const a = this.actors.get(ev.id);
        const [x, y] = mid(ev.at);
        const boss = isBoss(ev.kind);
        const stone = a ? a.stone > 0.5 : false;
        if (a) {
          if (this.ghosts.length > 24) this.ghosts.shift();
          this.ghosts.push({ kind: a.kind, x: a.toX, y: a.toY, flip: a.flip, stone, at: this.now, dur: boss ? BOSS.death : ev.cause === 'pit' ? 460 : 480, pit: ev.cause === 'pit', seed: a.seed, wind: a.wind, lit: a.lit, bury: ev.kind === 'sexton', dx: Math.sign(a.toX - a.fromX) });
          this.actors.delete(ev.id);
        }
        if (ev.cause === 'pit') {
          fx.emit(x, y + 0.2, { count: 14, life: 0.9, size: 0.18, speed: 0.6, lift: 1.1, color: PALETTES[s.floor.stratum].rim, alpha: 0.18, jitter: 0.3, grow: 0.2 });
        } else if (stone) this.chips(x, y, boss ? 60 : 26, 0, 6.283, 3);
        else {
          fx.emit(x, y, { count: boss ? 90 : 22, life: boss ? 1.7 : 0.9, size: 0.07, speed: 1.1, lift: 1.7, gravity: -0.7, color: boss ? bossColor(ev.kind) : EMBER, jitter: boss ? 0.6 : 0.3, z: 0.3 });
          fx.emit(x, y, { mode: FX.leaf, count: boss ? 60 : 14, life: 1.3, size: 0.06, speed: 0.7, lift: 1, gravity: 0.6, color: ASH, jitter: 0.3, z: 0.4 });
        }
        if (boss) {
          // Whoever dies no longer mourns.
          for (let i = this.shows.length - 1; i >= 0; i--) if (this.shows[i]!.id === ev.id) this.shows.splice(i, 1);
          this.show('death', ev.id, ev.kind, ev.at.x, ev.at.y, 0, BOSS.death);
          for (const o of this.actors.values()) if (o.kind === TWIN[ev.kind]) {
            this.show('mourn', o.id, o.kind, o.toX, o.toY, 250, BOSS.change, bossColor(o.kind), ev.at);
          }
        }
        break;
      }
      case 'enemySpawn': {
        const e = s.enemies.find((q) => q.id === ev.id);
        if (e && !this.actors.has(ev.id)) {
          const a = this.makeActor({ ...e, x: ev.at.x, y: ev.at.y });
          a.litTo = a.lit = this.litAt(ev.at.x, ev.at.y);
          this.actors.set(ev.id, a);
        }
        const [x, y] = mid(ev.at);
        fx.emit(x, y + 0.25, { count: 18, life: 0.9, size: 0.2, speed: 0.6, lift: 0.8, color: [0.07, 0.05, 0.1], alpha: 0.85, jitter: 0.35, grow: 0.2, mode: FX.shadow });
        this.ring(x, y + 0.2, 0.7, 500, [0.45, 0.2, 0.6]);
        break;
      }
      case 'enemySpecial': this.special(ev, late); break;
      case 'playerHurt':
        p.hurtAt = this.now;
        p.hurtX = this.blow.x;
        p.hurtY = this.blow.y;
        this.jolt(0.9);
        if (!late) this.hitStop(50);
        this.flash = 1;
        this.flashColor = [0.2, 0.012, 0.008];
        fx.emit(p.toX + 0.5, p.toY + 0.45, { count: 20, life: 0.6, size: 0.06, speed: 2.6, lift: 1.6, gravity: 6, color: [1.3, 0.16, 0.08], z: 0.3 });
        break;
      case 'playerHeal':
        fx.emit(p.toX + 0.5, p.toY + 0.7, { count: 16, life: 1, size: 0.07, speed: 0.4, lift: 1.5, color: [1.5, 0.4, 0.25], jitter: 0.35 });
        this.ring(p.toX + 0.5, p.toY + 0.7, 0.7, 520, [1.3, 0.4, 0.2]);
        break;
      case 'oil':
        if (ev.delta > 1) fx.emit(p.toX + 0.5, p.toY + 0.6, { count: 8, life: 0.7, size: 0.06, speed: 0.4, lift: 1.4, color: [1.6, 0.95, 0.3], jitter: 0.3 });
        break;
      case 'lampOut':
        p.open = false;
        fx.emit(p.toX + 0.5, p.toY + 0.35, { count: 16, life: 1.3, size: 0.16, speed: 0.25, lift: 0.8, color: [0.24, 0.24, 0.28], alpha: 0.5, grow: 0.2 });
        break;
      case 'ash':
        if (ev.delta > 0) fx.emit(p.toX + 0.5, p.toY + 0.5, { count: 6, life: 0.7, size: 0.05, speed: 0.5, lift: 1.1, color: [0.75, 0.62, 1.1], jitter: 0.35 });
        break;
      case 'brazier': {
        const [x, y] = mid(ev.at);
        if (ev.lit) {
          this.brazierAt.set(ev.id, this.now);
          fx.emit(x, y - 0.05, { count: 36, life: 1, size: 0.08, speed: 1.3, lift: 2.2, gravity: 0.6, color: EMBER, jitter: 0.25, z: 0.3 });
          this.ring(x, y, 2.3, 520, [1.3, 0.62, 0.2]);
        } else {
          this.brazierAt.delete(ev.id);
          fx.emit(x, y - 0.1, { count: 18, life: 1.4, size: 0.2, speed: 0.3, lift: 0.9, color: [0.2, 0.2, 0.25], alpha: 0.6, jitter: 0.2, grow: 0.25 });
        }
        break;
      }
      case 'stairsOpen': {
        const [x, y] = mid(ev.at);
        this.ring(x, y, 1.8, 800, [1.3, 0.95, 0.45]);
        this.chips(x, y, 16, 0, 6.283, 2.2);
        fx.emit(x, y, { count: 30, life: 1.4, size: 0.06, speed: 0.4, lift: 1.7, color: [1.6, 1.1, 0.5], jitter: 0.4 });
        this.jolt(0.4);
        const all = this.state!.floor.braziers.filter((b) => b.lit);
        // It starts at the fire that did it, and every other fire answers.
        const last = all.reduce<(typeof all)[number] | null>((a, b) => (!a || (this.brazierAt.get(b.id) ?? -1) > (this.brazierAt.get(a.id) ?? -1) ? b : a), null);
        const from = last ?? ev.at;
        this.wave = { x: from.x + 0.5, y: from.y + 0.5, at: this.now };
        for (const b of all) {
          fx.emit(b.x + 0.5, b.y + 0.4, { count: 14, life: 1.1, size: 0.07, speed: 0.9, lift: 2.4, gravity: 0.5, color: EMBER, jitter: 0.2, z: 0.3 });
        }
        break;
      }
      case 'pickup': {
        const [x, y] = mid(ev.at);
        const c = ev.kind === 'heart' ? [1.6, 0.3, 0.2] as const : ev.kind === 'ash' ? [0.8, 0.65, 1.2] as const : ev.kind === 'tool' ? [0.5, 1, 1.4] as const : [1.6, 0.95, 0.3] as const;
        fx.emit(x, y + 0.2, { count: 16, life: 0.7, size: 0.065, speed: 0.9, lift: 1.7, color: c, jitter: 0.2 });
        this.ring(x, y + 0.2, 0.6, 360, c);
        break;
      }
      case 'tool': {
        const [x, y] = mid(ev.target ?? ev.from);
        this.ring(x, y, ev.target ? 0.9 : 1.6, 420, [0.75, 1, 1.3]);
        fx.emit(x, y, { count: 14, life: 0.6, size: 0.07, speed: 1.6, lift: 1, color: [0.8, 1.1, 1.4], jitter: 0.15 });
        if (ev.target) this.lungePlayer(Math.sign(ev.target.x - ev.from.x) * 0.4, Math.sign(ev.target.y - ev.from.y) * 0.4);
        break;
      }
      case 'lightAdded': {
        const [x, y] = mid(ev.at);
        fx.emit(x, y, { count: 22, life: 0.7, size: 0.07, speed: 2, lift: 1.4, gravity: 2, color: [1.7, 1.2, 0.6] });
        this.ring(x, y, ev.radius + 0.5, 420, [1.2, 0.8, 0.4]);
        break;
      }
      case 'lightExpired': {
        const [x, y] = mid(ev.at);
        fx.emit(x, y, { count: 8, life: 1, size: 0.16, speed: 0.2, lift: 0.7, color: [0.2, 0.2, 0.24], alpha: 0.5, grow: 0.2 });
        break;
      }
      case 'gathering':
        this.jolt(0.35);
        this.flash = Math.max(this.flash, 0.5);
        this.flashColor = [0.09, 0.02, 0.16];
        break;
      case 'relicTrigger':
        this.ring(p.toX + 0.5, p.toY + 0.6, 0.75, 460, [1.2, 0.95, 0.5]);
        break;
      case 'phase':
        if (ev.phase === 'dead') {
          p.deadAt = this.now;
          fx.emit(p.toX + 0.5, p.toY + 0.3, { count: 34, life: 2.2, size: 0.18, speed: 0.35, lift: 0.8, color: [0.22, 0.22, 0.27], alpha: 0.55, jitter: 0.15, grow: 0.25 });
          fx.emit(p.toX + 0.5, p.toY + 0.4, { count: 22, life: 1.6, size: 0.05, speed: 0.9, lift: 1, gravity: 0.8, color: EMBER });
        }
        break;
      case 'floorEnter': case 'invalid': break;
    }
  }

  /** A creature's blow reaches the tiles it was meant for. */
  private landed(a: Actor | undefined, tiles: readonly Vec[]): void {
    for (const v of tiles) {
      const x = v.x + 0.5;
      const y = v.y + 0.5;
      if (a?.kind === 'cantor') this.fx.emit(x, y, { count: 6, life: 0.4, size: 0.12, speed: 0.6, lift: 0.8, color: [1.5, 0.8, 0.3], jitter: 0.3 });
      else if (a?.kind === 'saintB') this.fx.emit(x, y, { mode: FX.chip, count: 7, life: 0.45, size: 0.06, speed: 1.8, lift: 1.6, gravity: 8, color: [0.9, 1.2, 1.9], jitter: 0.2 });
      else this.fx.emit(x, y + 0.15, { count: 6, life: 0.4, size: 0.12, speed: 1.2, lift: 0.4, color: [0.7, 0.16, 0.08], alpha: 0.8, jitter: 0.2 });
      this.ring(x, y, 0.6, 260, [1.1, 0.22, 0.12]);
    }
    if (a && (a.kind === 'brute' || a.kind === 'sexton' || a.kind === 'drownedSun')) this.jolt(0.55);
  }

  private special(ev: Extract<GameEvent, { type: 'enemySpecial' }>, late: number): void {
    const a = this.actors.get(ev.id);
    const x = ev.at.x + 0.5;
    const y = ev.at.y + 0.5;
    switch (ev.name) {
      case 'sink':
        if (a) a.sinkAt = this.now;
        this.jolt(0.4);
        this.fx.emit(x, y + 0.3, { mode: FX.chip, count: 24, life: 0.7, size: 0.06, speed: 1.8, lift: 2.4, gravity: 8, color: [0.3, 0.22, 0.16], jitter: 0.4 });
        break;
      case 'toll':
        for (let i = 0; i < 3; i++) this.ring(x, y - 0.4, 1.4 + i * 1.2, 520 + i * 160, [1.1, 0.8, 0.35]);
        this.jolt(0.5);
        break;
      case 'raise':
        this.fx.emit(x, y + 0.3, { mode: FX.chip, count: 18, life: 0.7, size: 0.05, speed: 1.4, lift: 2, gravity: 7, color: [0.3, 0.22, 0.16], jitter: 0.3 });
        this.ring(x, y + 0.2, 0.8, 500, [0.4, 0.75, 0.3]);
        break;
      case 'wrath':
        this.ring(x, y - 0.6, 1.8, 600, [1.4, 0.5, 0.2]);
        this.fx.emit(x, y, { count: 40, life: 1, size: 0.08, speed: 1.6, lift: 2, color: a ? bossColor(a.kind) : [1.7, 0.6, 0.2], jitter: 0.4 });
        this.jolt(0.7);
        if (a) this.show('change', a.id, a.kind, a.toX, a.toY, 0, BOSS.change);
        break;
      case 'gutter': {
        // The boss drinks a fire: its light runs along the floor to whoever took it.
        for (let i = 0; i < 5; i++) this.fx.emit(x, y - 0.3, { count: 5, life: 0.4 + i * 0.12, size: 0.07, speed: 0.4, lift: 1.4, color: EMBER, jitter: 0.5 });
        this.ring(x, y - 0.5, 1, 420, [1.3, 0.62, 0.2]);
        break;
      }
      case 'shade': {
        // A dying keeper's shade crosses to the bearer.
        const p = this.player;
        for (let i = 0; i <= 12; i++) {
          const q = i / 12;
          this.fx.emit(lerp(x, p.toX + 0.5, q), lerp(y, p.toY + 0.5, q) - 0.3 - Math.sin(q * Math.PI) * 0.7, { count: 4, life: 0.5 + q * 1.1, size: 0.075, speed: 0.2, lift: 0.4, color: [0.7, 0.5, 1.5], jitter: 0.14 });
        }
        this.ring(p.toX + 0.5, p.toY + 0.5, 1.2, 900, [0.7, 0.5, 1.5]);
        return;
      }
      case 'shadeLeft':
        // It settles where the keeper stood, once the keeper is gone.
        this.ring(x, y, 1.6, 1100, [0.7, 0.5, 1.5]);
        this.fx.emit(x, y, { count: 24, life: 1.6, size: 0.08, speed: 0.5, lift: 0.5, color: [0.7, 0.5, 1.5], jitter: 0.45 });
        break;
      case 'shadeBurnt':
        this.ring(x, y, 1.3, 700, [1.5, 0.9, 0.4]);
        this.fx.emit(x, y + 0.2, { count: 30, life: 1.2, size: 0.07, speed: 0.4, lift: 1.8, color: [1.6, 0.8, 0.3], jitter: 0.4 });
        this.fx.emit(x, y, { count: 14, life: 1.5, size: 0.18, speed: 0.3, lift: 0.9, color: [0.24, 0.18, 0.34], alpha: 0.6, jitter: 0.3, grow: 0.25 });
        break;
      case 'woken':
        // The stone cracks from within.
        this.chips(x, y, 16, 0, 6.283, 1.6);
        this.ring(x, y - 0.2, 0.75, 420, [1.4, 0.62, 0.18]);
        this.fx.emit(x, y - 0.2, { count: 10, life: 0.8, size: 0.05, speed: 0.6, lift: 1.4, color: EMBER, jitter: 0.3 });
        break;
      case 'crumble': this.chips(x, y, 22, 0, 6.283, 1.6); return;
      case 'tideTurning':
        for (let i = 0; i < 3; i++) this.ring(x, y - 0.6, 1.4 + i, 500 + i * 240, isInverted(this.state!) ? [1.4, 0.8, 0.3] : [0.4, 1.2, 1.1]);
        break;
      case 'highTide': case 'lowTide':
        this.ring(x, y - 0.6, 9, 1000, ev.name === 'highTide' ? [0.4, 1.2, 1.1] : [1.4, 0.8, 0.3]);
        this.ring(x, y - 0.6, 6, 800, ev.name === 'highTide' ? [0.4, 1.2, 1.1] : [1.4, 0.8, 0.3]);
        if (a) this.show('change', a.id, a.kind, a.toX, a.toY, 0, BOSS.change, ev.name === 'highTide' ? [0.4, 1.3, 1.15] : [1.5, 0.8, 0.3]);
        this.flash = 1;
        this.flashColor = ev.name === 'highTide' ? [0.03, 0.2, 0.2] : [0.25, 0.12, 0.03];
        // The new rule spreads over the stones from the one who makes it.
        this.wave = { x, y, at: this.now, color: ev.name === 'highTide' ? [0.25, 1.05, 0.95] : [1.15, 0.5, 0.14] };
        this.jolt(1.1);
        if (!late) this.hitStop(50);
        break;
      default:
        this.ring(x, y - 0.4, 1.6, 600, [1.2, 0.55, 0.3]);
    }
    if (a && ev.name !== 'sink') a.hitAt = this.now - 60;
  }

  /** Sparks and grit behind a sliding creature, and the blow when it stops. */
  private grindAlong(a: Actor, m: number): void {
    const x = a.x + 0.5;
    const y = a.y + 0.78;
    const back = Math.atan2(a.fromY - a.toY, a.fromX - a.toX);
    if (m < 1) {
      this.fx.emit(x, y, { mode: FX.chip, count: 2, life: 0.4, size: 0.04, speed: 1.8, angle: back, spread: 1.2, lift: 1.5, gravity: 8, color: STONE_CHIP, jitter: 0.15 });
      this.fx.emit(x, y, { count: 1, life: 0.7, size: 0.15, speed: 0.5, angle: back, spread: 1, lift: 0.3, color: [0.2, 0.18, 0.16], alpha: 0.5, jitter: 0.2, grow: 0.25 });
      if (a.stone > 0.5) this.fx.emit(x, y, { count: 1, life: 0.3, size: 0.045, speed: 2.2, angle: back, spread: 0.9, lift: 0.8, gravity: 5, color: EMBER, jitter: 0.1 });
      return;
    }
    const far = Math.abs(a.toX - a.fromX) + Math.abs(a.toY - a.fromY);
    const hard = a.slide === 2 ? 1 : 0.45;
    a.slide = 0;
    this.chips(x - Math.cos(back) * 0.4, y - 0.3 - Math.sin(back) * 0.4, 8 + hard * 12, back, 2.4);
    this.jolt((0.3 + Math.min(5, far) * 0.08) * hard + 0.1);
    if (hard === 1) this.ring(x - Math.cos(back) * 0.4, y - 0.3 - Math.sin(back) * 0.4, 0.9, 280, [0.9, 0.7, 0.45]);
  }

  private lungePlayer(dx: number, dy: number, lead = 0): void {
    const p = this.player;
    p.lungeAt = this.due - lead;
    p.lungeX = dx * 0.42;
    p.lungeY = dy * 0.42;
    if (Math.abs(dx) + Math.abs(dy) > 0.9) this.faceTo(dx > 0 ? 1 : dx < 0 ? 3 : dy > 0 ? 2 : 0);
  }

  /* ---------- time ---------- */

  update(dtMs: number): void {
    const s = this.state;
    if (!s) return;
    if (this.stop > 0) {
      const used = Math.min(this.stop, dtMs);
      this.stop -= used;
      this.owed += used;
      dtMs -= used;
    }
    // Sound does not stop with the picture: what a hit-stop held back is made up at once.
    const extra = Math.min(this.owed, dtMs * CATCH_UP);
    this.owed -= extra;
    dtMs += extra;
    this.now += dtMs;
    const dt = this.dt = dtMs / 1000;
    const t = this.now - this.cueStart;
    if (this.pendingLight && t >= 30) this.lightTargets(false);
    while (this.cueAt < this.cues.length && this.cues[this.cueAt]!.at <= t && this.stop <= 0) {
      const cue = this.cues[this.cueAt++]!;
      this.due = this.cueStart + cue.at;
      this.handle(cue.ev, 0);
    }
    if (this.cues.length && this.cueAt >= this.cues.length && this.now >= this.cueEnd) {
      this.cues = [];
      this.cueAt = 0;
      this.sync(false);
    }
    this.land(this.now);
    const p = this.player;
    const mt = p.moveDur > 0 ? clamp01((this.now - p.moveAt) / p.moveDur) : 1;
    const k = p.blink ? (mt < 0.5 ? 0 : 1) : outCubic(mt);
    p.x = lerp(p.fromX, p.toX, k);
    p.y = lerp(p.fromY, p.toY, k);
    if (mt >= 1) p.blink = false;
    p.angle += turn(p.angle, p.angleTo) * approach(26, dt);
    const gutters = this.now - p.gutterAt < 230;
    p.flame += ((p.deadAt > NEVER ? 0 : p.open ? (gutters ? 0.2 : 1) : 0) - p.flame) * approach(p.deadAt > NEVER ? 4 : 18, dt);
    for (const a of this.actors.values()) {
      const m = a.moveDur > 0 ? clamp01((this.now - a.moveAt) / a.moveDur) : 1;
      const at = a.slide ? m : inOut(m);
      a.x = lerp(a.fromX, a.toX, at);
      a.y = lerp(a.fromY, a.toY, at);
      if (a.slide) this.grindAlong(a, m);
      const step = dt * 6;
      a.stone = a.stoneTo > a.stone ? Math.min(a.stoneTo, a.stone + step) : Math.max(a.stoneTo, a.stone - step * 1.2);
      a.lit += (a.litTo - a.lit) * approach(16, dt);
    }
    for (let i = this.ghosts.length - 1; i >= 0; i--) if (this.now - this.ghosts[i]!.at > this.ghosts[i]!.dur) this.ghosts.splice(i, 1);
    for (let i = this.rings.length - 1; i >= 0; i--) if (this.now - this.rings[i]!.at > this.rings[i]!.dur) this.rings.splice(i, 1);
    this.turnLamp(s, dt);
    const inv = isInverted(s) ? 1 : 0;
    this.inverted += (inv - this.inverted) * approach(5, dt);
    this.heat += (heatOf(s.floor) - this.heat) * approach(1.6, dt);
    this.reveal = this.reducedMotion ? Math.min(1, this.reveal + dt * 5) : Math.min(1, this.reveal + dt * (0.25 + this.reveal * 1.5));
    this.shake *= Math.exp(-dt * 11);
    this.flash *= Math.exp(-dt * 7);
    this.runShows();
    this.occupy(s);
    this.easeMask(dt);
    this.ambientFx(dt, s);
    this.fx.update(dt);
  }

  /** The beam swings to where the rules have it. */
  private turnLamp(s: GameState, dt: number): void {
    const at = s.floor.lamp;
    if (!at) { this.lamp = null; return; }
    const to = angleOf(lampDir(s.floor));
    if (!this.lamp || this.lamp.x !== at.x || this.lamp.y !== at.y || this.reducedMotion) { this.lamp = { ...at, angle: to }; return; }
    this.lamp.angle += turn(this.lamp.angle, to) * approach(9, dt);
  }

  /** Tell the shader where somebody stands, so that nothing tall hides them. */
  private occupy(s: GameState): void {
    const { width: w, height: h } = s.floor;
    const to = this.maskTo;
    for (let i = 3; i < to.length; i += 4) to[i] = 0;
    const at = (x: number, y: number): void => { if (x >= 0 && y >= 0 && x < w && y < h) to[(Math.round(y) * w + Math.round(x)) * 4 + 3] = 1; };
    for (const a of this.actors.values()) at(a.toX, a.toY);
    at(this.player.toX, this.player.toY);
  }

  private easeMask(dt: number): void {
    const { maskNow: a, maskTo: b, mask } = this;
    const k = approach(20, dt);
    let moving = this.maskDirty;
    for (let i = 0; i < a.length; i++) {
      const d = b[i]! - a[i]!;
      if (d === 0) continue;
      a[i] = Math.abs(d) < 0.004 ? b[i]! : a[i]! + d * k;
      moving = true;
    }
    if (!moving) return;
    for (let i = 0; i < a.length; i++) mask[i] = Math.round(a[i]! * 255);
    this.maskDirty = true;
  }

  private ambientFx(dt: number, s: GameState): void {
    if (this.reducedMotion) return;
    this.emberClock += dt;
    if (this.emberClock < 0.12) return;
    this.emberClock = 0;
    const { fx, player: p } = this;
    for (const b of s.floor.braziers) {
      if (b.lit && Math.random() < 0.4) fx.emit(b.x + 0.5, b.y + 0.4, { count: 1, life: 1.4, size: 0.032, speed: 0.25, lift: 0.9, gravity: -0.25, drag: 0.4, color: EMBER, jitter: 0.2, z: 0.2 });
    }
    // What a keeper left burns while any light is on it.
    for (const m of s.floor.marks) if (m.kind === 'shade' && this.litAt(m.x, m.y)) fx.emit(m.x + 0.5, m.y + 0.55, { count: 2, life: 0.9, size: 0.04, speed: 0.3, lift: 1.3, gravity: -0.2, color: SCORCH, jitter: 0.32 });
    // The heat of the last floors rises round the board, where it covers nothing.
    if (this.heat > 0.05 && Math.random() < this.heat) {
      const side = Math.random() < 0.5;
      const { width: w, height: h } = s.floor;
      const off = Math.random() * 2.6 + 0.3;
      const flip = Math.random() < 0.5;
      fx.emit(side ? (flip ? -off : w + off) : Math.random() * w, side ? Math.random() * h : flip ? -off : h + off, { count: 1, life: 3.4, size: 0.03, speed: 0.2, lift: 0.8, gravity: -0.12, drag: 0.1, color: [1.5, 0.5, 0.14], jitter: 0.3 });
    }
    for (const l of s.floor.lights) if (l.kind === 'flare') fx.emit(l.x + 0.7, l.y + 0.52, { count: 2, life: 0.5, size: 0.03, speed: 1.4, lift: 1.8, gravity: 5, color: FLARE_SPRAY, jitter: 0.06 });
    if (p.flame > 0.5 && Math.random() < 0.18) {
      const spots = FLAME_AT[s.player.lantern][p.view];
      const f = spots[Math.floor(Math.random() * spots.length)];
      if (f) fx.emit(p.x + 0.5 + f[0] * p.flip, p.y + FOOT + f[1], { count: 1, life: 0.8, size: 0.022, speed: 0.15, lift: 0.6, gravity: -0.2, drag: 0.4, color: EMBER });
    }
    const rx = Math.random() * s.floor.width;
    const ry = Math.random() * s.floor.height;
    const roll = Math.random();
    if (s.floor.stratum === 'cloister') {
      if (roll < 0.1) fx.emit(rx, ry, { mode: FX.leaf, count: 1, life: 3.6, size: 0.05, speed: 0.35, lift: -0.2, gravity: 0.02, drag: 0.1, color: [0.13, 0.16, 0.09], alpha: 0.8, z: 1 });
      else if (roll < 0.35) fx.emit(rx, ry, { count: 1, life: 4, size: 0.02, speed: 0.12, drag: 0, color: [0.3, 0.36, 0.5], alpha: 0.7, z: 0.4 });
    } else if (s.floor.stratum === 'cistern') {
      const i = Math.floor(ry) * s.floor.width + Math.floor(rx);
      if (roll < 0.25 && s.floor.tiles[i] === 'floor') this.ring(rx, ry, 0.3, 900, [0.07, 0.17, 0.17]);
    } else if (roll < 0.6) fx.emit(rx, ry, { count: 1, life: 3, size: 0.026, speed: 0.2, lift: 0.5, gravity: -0.1, drag: 0.1, color: [1.1, 0.28, 0.1], alpha: 0.9 });
    // A heart under threat of the dark: the last wick smokes.
    if (p.deadAt > NEVER && this.now - p.deadAt < 6000 && Math.random() < 0.5) fx.emit(p.x + 0.5, p.y + 0.35, { count: 1, life: 2, size: 0.13, speed: 0.08, lift: 0.5, color: [0.2, 0.2, 0.25], alpha: 0.4, grow: 0.1 });
  }

  /** Attack and recoil offset for a creature, in tiles. */
  lungeOf(at: number, dur: number): number { return thrust((this.now - at) / dur); }
}
