import type { Dir, Enemy, EnemyKind, GameEvent, GameState, LightSource, Vec } from './types.ts';
import { ASH, KILL_OIL, LAST_FLOOR, PYRE_TURNS, SHROUD_ASH } from './config.ts';
import { ENEMIES } from './data.ts';
import { ahead, at, DX, DY, enemyAt, inside, onRim, same, tileAt } from './grid.ts';
import { isStoneIn } from './light.ts';

/** One turn in progress. `s` is a private copy, so everything here may mutate it. */
export interface Ctx {
  s: GameState;
  ev: GameEvent[];
  /** Light that decides stone or flesh right now: the displayed light in the player's half, the snapshot in the enemies'. */
  bits: Uint8Array;
  /** The way the player has just stepped, if they did. */
  stride?: Dir;
}

export const has = (s: GameState, relic: string): boolean => s.player.relics.includes(relic);
export const flag = (s: GameState, k: string): number => s.player.flags[k] ?? 0;
export const isBoss = (k: EnemyKind): boolean => k === 'sexton' || k === 'saintA' || k === 'saintB' || k === 'drownedSun';
export const canShove = (s: GameState, e: Enemy): boolean => ENEMIES[e.kind].shovable || (e.kind === 'brute' && has(s, 'lever'));
export const trigger = (c: Ctx, id: string): void => { c.ev.push({ type: 'relicTrigger', id }); };
export const brittle = (s: GameState): number => (s.floor.omen === 'brittle' ? 1 : 0);

export function clone(s: GameState): GameState {
  const f = s.floor, p = s.player;
  return {
    ...s,
    player: { ...p, relics: p.relics.slice(), tools: p.tools.map((t) => ({ ...t })), flags: { ...p.flags } },
    enemies: s.enemies.map((e) => ({ ...e, windup: e.windup && { tiles: e.windup.tiles.map(at), damage: e.windup.damage }, data: { ...e.data } })),
    floor: {
      ...f, tiles: f.tiles.slice(), braziers: f.braziers.map((b) => ({ ...b })), lights: f.lights.map((l) => ({ ...l })),
      pickups: f.pickups.map((k) => ({ ...k })), stairs: { ...f.stairs }, darks: f.darks.map((d) => ({ ...d })),
      marks: f.marks.map((m) => ({ ...m })), shrineStock: f.shrineStock.map((o) => ({ ...o })),
    },
    offers: s.offers.map((o) => ({ ...o })),
    stats: { ...s.stats },
    locked: s.locked.slice(),
  };
}

export function recoverTallow(c: Ctx): void {
  if (has(c.s, 'tallow_hands')) { trigger(c, 'tallow_hands'); gainOil(c, 8); }
}

export function gainOil(c: Ctx, amount: number): void {
  const p = c.s.player, delta = Math.max(-p.oil, Math.min(p.maxOil - p.oil, amount));
  if (!delta) return;
  p.oil += delta;
  c.ev.push({ type: 'oil', delta });
  if (p.oil === 0) c.ev.push({ type: 'lampOut' });
}

export function gainAsh(c: Ctx, delta: number): void {
  if (!delta) return;
  c.s.player.ash += delta;
  if (delta > 0) c.s.stats.ashEarned += delta;
  c.ev.push({ type: 'ash', delta });
}

export function heal(c: Ctx, amount: number): void {
  const p = c.s.player, gained = has(c.s, 'glass_heart') ? 0 : Math.min(amount, p.maxHp - p.hp);
  if (gained <= 0) return;
  p.hp += gained;
  c.ev.push({ type: 'playerHeal', amount: gained, hp: p.hp });
}

export function addLight(c: Ctx, kind: LightSource['kind'], v: Vec, radius: number, ttl: number | null): void {
  c.s.floor.lights.push({ id: c.s.nextId++, kind, x: v.x, y: v.y, radius, ttl });
  c.ev.push({ type: 'lightAdded', at: at(v), radius });
}

/** `absolute` damage ignores relics that catch blows. */
export function hurtPlayer(c: Ctx, amount: number, by: EnemyKind | 'pit' | 'other', absolute = false): void {
  const { s } = c, p = s.player;
  if (p.hp <= 0) return;
  if (!absolute && has(s, 'vesper_ward') && !flag(s, 'wardSpent')) {
    p.flags.wardSpent = 1;
    trigger(c, 'vesper_ward');
    return;
  }
  if (!absolute && has(s, 'paper_shroud') && p.ash >= SHROUD_ASH) {
    trigger(c, 'paper_shroud');
    gainAsh(c, -p.ash);
    return;
  }
  if (!absolute && has(s, 'glass_heart')) amount++;
  if (!absolute && by !== 'pit' && by !== 'other' && s.vigil >= 3) amount++;
  p.hp = Math.max(0, p.hp - amount);
  s.stats.damageTaken += amount;
  c.ev.push({ type: 'playerHurt', amount, hp: p.hp, by });
  if (p.hp === 0 && has(s, 'second_wick')) {
    p.relics = p.relics.filter((r) => r !== 'second_wick');
    trigger(c, 'second_wick');
    heal(c, 1);
    gainOil(c, p.maxOil);
  }
  if (p.hp === 0) {
    s.stats.killedBy = by;
    s.phase = 'dead';
    c.ev.push({ type: 'phase', phase: 'dead' });
  } else if (has(s, 'spite_wick')) {
    trigger(c, 'spite_wick');
    addLight(c, 'flare', p, 2, 2);
  }
}

type Cause = 'strike' | 'collide' | 'pit' | 'tool' | 'other';

export function killEnemy(c: Ctx, e: Enemy, cause: Cause): void {
  const { s } = c, f = s.floor;
  s.enemies = s.enemies.filter((o) => o !== e);
  e.hp = 0;
  c.ev.push({ type: 'enemyDeath', id: e.id, kind: e.kind, at: at(e), cause });
  s.stats.kills++;
  if (cause === 'pit') {
    s.stats.pitKills++;
    if (has(s, 'deep_toll') && !flag(s, 'tolled') && s.player.hp < s.player.maxHp) {
      s.player.flags.tolled = 1;
      trigger(c, 'deep_toll');
      heal(c, 1);
    }
  }
  if (f.rule === 'pyre') addLight(c, 'candle', e, 1, PYRE_TURNS);
  // What the Gathering brings, and what the Sexton raises, is hollow: it pays nothing.
  if (!e.data.hollow) {
    gainAsh(c, ASH[e.kind] * (cause === 'pit' ? 2 : 1));
    gainOil(c, KILL_OIL * (f.omen === 'drought' ? 2 : 1) + (cause === 'pit' && f.omen === 'pits' ? 8 : 0));
  }
  if (s.station !== null || !isBoss(e.kind) || s.enemies.some((o) => isBoss(o.kind))) return;
  // A keeper leaves its shade where it fell: something to take in the dark, or to burn with any light. See tendShade.
  const last = e.kind === 'drownedSun';
  if (!last || s.shades >= 2) {
    f.marks.push({ id: s.nextId++, kind: 'shade', x: e.x, y: e.y, ttl: null });
    s.player.flags.kneel = 1;
    c.ev.push({ type: 'enemySpecial', id: e.id, name: 'shadeLeft', at: at(e) });
  }
  if (last) {
    for (const o of s.enemies) c.ev.push({ type: 'enemyDeath', id: o.id, kind: o.kind, at: at(o), cause: 'other' });
    s.enemies = [];
    for (const b of f.braziers) if (b.lit) { b.lit = false; c.ev.push({ type: 'brazier', id: b.id, lit: false, at: at(b) }); }
    f.lights = [];
    if (s.shades < 2) win(c, 'dawn');
  } else {
    for (const o of s.enemies) c.ev.push({ type: 'enemyDeath', id: o.id, kind: o.kind, at: at(o), cause: 'other' });
    s.enemies = [];
    openStairs(c);
  }
}

function win(c: Ctx, ending: 'dawn' | 'dusk'): void {
  c.s.phase = 'won';
  c.s.ending = ending;
  c.ev.push({ type: 'phase', phase: 'won' });
}

/**
 * After every action on a keeper's floor. `bits` is the light as it now falls. Kneeling (waiting) on a shade in the
 * dark takes it; light on it burns it, except in the very turn it was left. What becomes of the Sun's shade ends the run.
 */
export function tendShade(c: Ctx, bits: Uint8Array, waited: boolean): void {
  const { s } = c, f = s.floor, mark = f.marks.find((m) => m.kind === 'shade');
  if (!mark) return;
  if (flag(s, 'kneel')) { s.player.flags.kneel = 0; return; }
  const lit = bits[mark.y * f.width + mark.x] !== 0;
  if (!lit && !(waited && same(mark, s.player))) return;
  f.marks = f.marks.filter((m) => m !== mark);
  if (!lit) s.shades++;
  c.ev.push({ type: 'enemySpecial', id: mark.id, name: lit ? 'shadeBurnt' : 'shade', at: at(mark) });
  if (f.index === LAST_FLOOR) win(c, lit ? 'dawn' : 'dusk');
}

export function openStairs(c: Ctx): void {
  if (c.s.floor.stairsOpen) return;
  c.s.floor.stairsOpen = true;
  c.ev.push({ type: 'stairsOpen', at: at(c.s.floor.stairs) });
}

export function hurtEnemy(c: Ctx, e: Enemy, amount: number, cause: Cause): void {
  if (e.hp <= 0) return;
  e.hp = Math.max(0, e.hp - amount);
  c.ev.push({ type: 'enemyHurt', id: e.id, hp: e.hp, at: at(e) });
  if (e.hp === 0) { killEnemy(c, e, cause); return; }
  if (e.kind === 'sexton') sink(c, e);
  if (e.kind === 'drownedSun') turnTide(c, e, amount);
}

/** Hurt, the Sexton leaves through the farthest dark, empty grave. Light on the graves pins him. */
function sink(c: Ctx, e: Enemy): void {
  const { s } = c, w = s.floor.width;
  let best: Vec | null = null, far = -1;
  for (const m of s.floor.marks) {
    if (m.kind !== 'grave' || c.bits[m.y * w + m.x] || enemyAt(s, m.x, m.y) || same(m, s.player)) continue;
    const d = Math.abs(m.x - s.player.x) + Math.abs(m.y - s.player.y);
    if (d > far) { far = d; best = m; }
  }
  if (!best) return;
  const from = at(e);
  e.windup = null;
  e.x = best.x; e.y = best.y;
  c.ev.push({ type: 'enemySpecial', id: e.id, name: 'sink', at: from }, { type: 'enemyMove', id: e.id, from, to: at(e) });
}

/** The Sun's thirds: low tide, then a tide that turns every 8 turns, then every 5. No tide lasts, so nobody can sit one out. */
function turnTide(c: Ctx, e: Enemy, dealt: number): void {
  const third = e.maxHp / 3, before = e.hp + dealt;
  if (before > 2 * third && e.hp <= 2 * third) { flipTide(c, e); e.data.tideIn = 8; }
  if (before > third && e.hp <= third) { flipTide(c, e); e.data.tideIn = 5; }
}

export function flipTide(c: Ctx, e: Enemy): void {
  e.data.tide = e.data.tide === 1 ? 0 : 1;
  c.ev.push({ type: 'enemySpecial', id: e.id, name: e.data.tide === 1 ? 'highTide' : 'lowTide', at: at(e) });
}

export function moveEnemy(c: Ctx, e: Enemy, to: Vec): void {
  const from = at(e);
  e.x = to.x; e.y = to.y;
  c.ev.push({ type: 'enemyMove', id: e.id, from, to: at(to) });
}

const flies = (e: Enemy): boolean => e.kind === 'moth' || e.kind === 'wraith';

/** Push a creature. It slides until something stops it, and loses its wind-up if it moves. Returns true when it left its tile. */
export function shove(c: Ctx, e: Enemy, dir: Dir): boolean {
  const { s } = c, from = at(e), grazed = new Set<Enemy>(), moved = slide(c, e, dir, grazed);
  if (has(s, 'long_shove') && grazed.size) {
    trigger(c, 'long_shove');
    for (const o of grazed) if (o !== e) hurtEnemy(c, o, 1 + brittle(s), 'collide');
  }
  return moved || !same(from, e);
}

function slide(c: Ctx, e: Enemy, dir: Dir, grazed: Set<Enemy>): boolean {
  const { s } = c, f = s.floor, from = at(e);
  let moved = false;
  for (;;) {
    const to = ahead(e, dir), other = enemyAt(s, to.x, to.y), tile = tileAt(f, to.x, to.y);
    const report = (result: 'moved' | 'blocked' | 'collide' | 'pit', end: Vec): void => {
      c.ev.push({ type: 'shove', target: e.id, from, to: at(end), result });
    };
    if (other) {
      report('collide', e);
      hurtEnemy(c, e, 1 + brittle(s), 'collide');
      hurtEnemy(c, other, 1 + brittle(s), 'collide');
      return moved || e.hp <= 0;
    }
    const passes = e.kind === 'wraith' && inside(f, to.x, to.y) && !onRim(f, to.x, to.y) && (tile === 'wall' || tile === 'pillar' || tile === 'glass');
    if (same(to, s.player) || (tile !== 'floor' && tile !== 'pit' && !passes)) {
      report(moved ? 'moved' : 'blocked', e);
      if (tile === 'brazier' && has(s, 'kindling')) {
        const b = f.braziers.find((o) => same(o, to));
        trigger(c, 'kindling');
        if (b && !b.lit) lightBrazier(c, to);
        hurtEnemy(c, e, 2 + brittle(s), 'collide');
      }
      if (has(s, 'cracked_font') && (tile === 'wall' || tile === 'pillar' || tile === 'glass')) {
        trigger(c, 'cracked_font');
        hurtEnemy(c, e, 1 + brittle(s), 'collide');
      }
      return moved || e.hp <= 0;
    }
    e.x = to.x; e.y = to.y;
    e.windup = null;
    if (!moved) s.stats.shoved++;
    moved = true;
    for (const d of [(dir + 1) & 3, (dir + 3) & 3] as Dir[]) { const o = enemyAt(s, to.x + DX[d], to.y + DY[d]); if (o) grazed.add(o); }
    if (tile === 'pit' && !flies(e)) {
      report('pit', e);
      killEnemy(c, e, 'pit');
      return true;
    }
  }
}

export function lightBrazier(c: Ctx, v: Vec): void {
  const { s } = c, f = s.floor, b = f.braziers.find((o) => same(o, v));
  if (!b || b.lit) return;
  b.lit = true;
  s.stats.braziersLit++;
  c.ev.push({ type: 'brazier', id: b.id, lit: true, at: at(b) });
  s.player.flags.kindled = 1;
  recoverTallow(c);
  if (!f.braziers.every((o) => o.lit)) return;
  if (has(s, 'vesper_bell') && !flag(s, 'belled')) {
    s.player.flags.belled = 1;
    trigger(c, 'vesper_bell');
    heal(c, 1);
  }
  if (!f.boss) openStairs(c);
}

/** A telegraphed blow lands on its tiles: on the player, and on any other flesh standing there. Bosses are spared. */
export function enemyStrike(c: Ctx, e: Enemy): void {
  const { s } = c, w = e.windup!;
  e.windup = null;
  const hit = w.tiles.some((v) => same(v, s.player));
  c.ev.push({ type: 'enemyStrike', id: e.id, tiles: w.tiles.map(at), hit });
  if (w.damage <= 0) return;
  const damage = w.damage + brittle(s);
  for (const v of w.tiles) {
    const other = enemyAt(s, v.x, v.y);
    if (other && other !== e && !isBoss(other.kind) && !isStoneIn(s, c.bits, other)) hurtEnemy(c, other, damage, 'other');
  }
  if (hit) { hurtPlayer(c, damage, e.kind); return; }
  // A blow at one tile that meets nobody carries the creature into it, so stepping back and forth is no defence.
  const to = w.tiles[0]!;
  if (LUNGERS.has(e.kind) && tileAt(s.floor, to.x, to.y) === 'floor' && !enemyAt(s, to.x, to.y)
    && !s.floor.marks.some((m) => m.kind === 'salt' && same(m, to))) moveEnemy(c, e, to);
}
const LUNGERS: ReadonlySet<EnemyKind> = new Set<EnemyKind>(['husk', 'lurcher', 'eclipse', 'wraith']);
