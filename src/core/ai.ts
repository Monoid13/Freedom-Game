import type { Dir, Enemy, EnemyKind, Floor, GameState, Vec } from './types.ts';
import { ahead, at, dirTo, DIRS, DX, DY, enemyAt, inside, manhattan, same, tileAt, turn } from './grid.ts';
import { BALK } from './config.ts';
import { enemyStrike, isBoss, gainOil, hurtPlayer, moveEnemy, type Ctx } from './engine.ts';
import { makeEnemy, wraithCanEnter } from './gen.ts';
import { GLOW, FLARE, HEARTH, isHeldIn, isInverted } from './light.ts';

const FAR = 9999;
let cost = new Int16Array(0), dist = new Int16Array(0), queue = new Int16Array(0), queued = new Uint8Array(0);

function canStand(f: Floor, kind: EnemyKind, x: number, y: number): boolean {
  if (kind === 'wraith') return wraithCanEnter(f, x, y);
  const t = tileAt(f, x, y);
  return t === 'floor' || (kind === 'moth' && t === 'pit');
}

/**
 * One step of a shortest path to any goal. The path prices waiting behind others, so creatures go round a jam
 * when that is short and queue when it is not. Ties keep the longer axis, which makes paths read as straight.
 */
function stepToward(c: Ctx, e: Enemy, goals: Vec[], shunLight = false): boolean {
  const { s } = c, f = s.floor, n = f.tiles.length, w = f.width;
  // Keepers fear no fire: they walk into its light and put it out. Others know which lights do not move, and balk at the rim before they walk in and turn to stone.
  const fixed = e.kind === 'moth' || isBoss(e.kind) || isInverted(s) ? 0 : e.kind === 'snuffer' ? GLOW | FLARE : GLOW | FLARE | HEARTH;
  if (cost.length !== n) { cost = new Int16Array(n); dist = new Int16Array(n); queue = new Int16Array(n * 64); queued = new Uint8Array(n); }
  for (let i = 0; i < n; i++) {
    cost[i] = canStand(f, e.kind, i % w, (i / w) | 0) ? 1 + (c.bits[i]! & fixed ? 12 : shunLight && c.bits[i] ? 5 : 0) : 0;
    dist[i] = FAR;
    queued[i] = 0;
  }
  for (const m of f.marks) if (m.kind === 'salt' && cost[m.y * w + m.x]) cost[m.y * w + m.x]! += 40;
  for (const o of s.enemies) if (o !== e && cost[o.y * w + o.x]) cost[o.y * w + o.x]! += isHeldIn(s, c.bits, o) ? 8 : 2;
  let head = 0, tail = 0;
  for (const g of goals) { const i = g.y * w + g.x; dist[i] = 0; if (!cost[i]) cost[i] = 1; queue[tail++] = i; }
  while (head !== tail) {
    const i = queue[head]!;
    head = (head + 1) % queue.length;
    queued[i] = 0;
    const d = dist[i]! + cost[i]!;
    for (let k = 0; k < 4; k++) {
      const j = i + DX[k]! + DY[k]! * w;
      if (j < 0 || j >= n || !cost[j] || d >= dist[j]!) continue;
      dist[j] = d;
      if (!queued[j]) { queued[j] = 1; queue[tail] = j; tail = (tail + 1) % queue.length; }
    }
  }
  if (dist[e.y * w + e.x] === 0) return false;
  const aim = goals.length === 1 ? goals[0]! : s.player;
  const first = dirTo(e, aim, e.dir);
  let best = -1, low = FAR;
  for (const d of [first, turn(first, 1), turn(first, 3), turn(first, 2)]) {
    const x = e.x + DX[d], y = e.y + DY[d];
    if (!inside(f, x, y)) continue;
    const i = y * w + x;
    if (!cost[i] || dist[i] === FAR) continue;
    let total = dist[i]! + cost[i]!;
    // Prefer closing the longer axis; otherwise keep heading the same way.
    total = total * 4 + (d === first ? 0 : d === e.dir ? 1 : 2);
    if (total < low) { low = total; best = d; }
  }
  if (best < 0) return false;
  const to = ahead(e, best as Dir);
  e.dir = best as Dir;
  const sleeper = enemyAt(s, to.x, to.y);
  if (sleeper?.kind === 'moth' && e.kind !== 'moth' && !c.bits[to.y * w + to.x] && !sleeper.windup) {
    // A moth at rest is no plug: whoever wants to pass changes places with it.
    const from = at(e);
    moveEnemy(c, e, to);
    moveEnemy(c, sleeper, from);
    return true;
  }
  if (same(to, s.player) || sleeper || f.marks.some((m) => m.kind === 'salt' && same(m, to))) return false;
  if (c.bits[to.y * w + to.x]! & fixed) {
    // Nothing waits for ever: hunger wins after a few turns.
    e.data.balk = (e.data.balk ?? 0) + 1;
    if (e.data.balk <= BALK) return false;
  }
  e.data.balk = 0;
  moveEnemy(c, e, to);
  return true;
}

export function windUp(c: Ctx, e: Enemy, tiles: Vec[], damage: number): void {
  e.windup = { tiles, damage };
  c.ev.push({ type: 'enemyWindup', id: e.id, tiles: tiles.map(at) });
}

const beside = (e: Vec, v: Vec): boolean => manhattan(e, v) === 1;

/** The three tiles in front. */
const arc = (f: Floor, e: Enemy): Vec[] => {
  const front = ahead(e, e.dir);
  return [front, ahead(front, turn(e.dir, 1)), ahead(front, turn(e.dir, 3))].filter((v) => !opaque(f, v.x, v.y));
};

const opaque = (f: Floor, x: number, y: number): boolean => { const t = tileAt(f, x, y); return t === 'wall' || t === 'pillar'; };

/** Tiles a song or a ray crosses. It ends on the first creature, or before the first wall or pillar. */
export function trace(s: GameState, from: Vec, dx: number, dy: number, reach: number): Vec[] {
  const out: Vec[] = [];
  for (let i = 1; i <= reach; i++) {
    const x = from.x + dx * i, y = from.y + dy * i;
    if (opaque(s.floor, x, y)) break;
    if (dx && dy && opaque(s.floor, x - dx, y) && opaque(s.floor, x, y - dy)) break;
    out.push({ x, y });
    if (enemyAt(s, x, y)) break;
  }
  return out;
}

export const SONG = 9;
const song = (s: GameState, e: Enemy): Vec[] => trace(s, e, DX[e.dir], DY[e.dir], SONG);
function rays(s: GameState, e: Enemy): Vec[] {
  // In its last third it burns every way at once.
  const last = 3 * e.hp <= e.maxHp, diagonal = e.data.beat === 1;
  if (last) return DIRS.flatMap((d) => [...trace(s, e, DX[d], DY[d], 12), ...trace(s, e, DX[d] + DX[turn(d, 1)], DY[d] + DY[turn(d, 1)], 12)]);
  return DIRS.flatMap((d) => (diagonal ? trace(s, e, DX[d] + DX[turn(d, 1)], DY[d] + DY[turn(d, 1)], 12) : trace(s, e, DX[d], DY[d], 12)));
}

/** Lines are cut by bodies, so a wind-up is redrawn whenever bodies may have moved. */
export function redraw(s: GameState): void {
  for (const e of s.enemies) {
    if (!e.windup) continue;
    if (e.kind === 'cantor') e.windup.tiles = song(s, e);
    else if (e.kind === 'drownedSun') e.windup.tiles = rays(s, e);
  }
}

function melee(c: Ctx, e: Enemy, damage = 1): boolean {
  const p = c.s.player;
  if (!beside(e, p)) return false;
  e.dir = dirTo(e, p);
  // A lurcher's claws reach past you: step aside, not back.
  const past = ahead(p, e.dir);
  windUp(c, e, e.kind === 'lurcher' && !opaque(c.s.floor, past.x, past.y) ? [at(p), past] : [at(p)], damage);
  return true;
}

const special = (c: Ctx, e: Enemy, name: string, v: Vec = e): void => { c.ev.push({ type: 'enemySpecial', id: e.id, name, at: at(v) }); };

export function raise(c: Ctx, kind: EnemyKind, v: Vec): Enemy {
  const { s } = c, e = makeEnemy(s.nextId++, kind, v.x, v.y, s.player);
  e.data.hollow = 1;
  s.enemies.push(e);
  c.ev.push({ type: 'enemySpawn', id: e.id, kind, at: at(v) });
  return e;
}

const darkGraves = (c: Ctx): Vec[] => c.s.floor.marks.filter((m) => m.kind === 'grave' && !c.bits[m.y * c.s.floor.width + m.x]
  && !enemyAt(c.s, m.x, m.y) && !same(m, c.s.player));

/**
 * Called only for creatures the snapshot leaves free. Whatever reaches your side winds up in the same action,
 * so a creature beside you is always about to strike, and always says so one turn ahead.
 */
export function act(c: Ctx, e: Enemy): void {
  const { s } = c, p = s.player;
  if (e.windup) {
    if (e.kind === 'cantor') { e.windup.tiles = song(s, e); e.data.rest = 1; }
    if (e.kind === 'drownedSun') { e.windup.tiles = rays(s, e); e.data.beat = e.data.beat === 1 ? 0 : 1; e.data.rest = 1; }
    if (e.kind === 'moth') { drain(c, e); return; }
    if (e.kind === 'snuffer') { snuff(c, e); return; }
    if (e.kind === 'brute') e.data.rest = 1;
    enemyStrike(c, e);
    return;
  }
  switch (e.kind) {
    case 'husk': case 'wraith': {
      const damage = e.kind === 'wraith' ? 2 : 1;
      if (!melee(c, e, damage) && stepToward(c, e, [p])) melee(c, e, damage);
      return;
    }
    case 'monstrance':
      if (!melee(c, e) && stepToward(c, e, [p])) melee(c, e);
      return;
    case 'echo': echo(c, e); return;
    case 'moth':
      if (!melee(c, e, 0)) stepToward(c, e, [p]);
      return;
    case 'lurcher':
      if (melee(c, e)) return;
      if (stepToward(c, e, [p], true) && !beside(e, p)) stepToward(c, e, [p], true);
      melee(c, e);
      return;
    case 'brute':
      // The bell is heavy: after a swing it needs a turn to lift it. That is the moment to strike.
      if (e.data.rest) { e.data.rest = 0; return; }
      if (!beside(e, p) && !(stepToward(c, e, [p]) && beside(e, p))) return;
      e.dir = dirTo(e, p);
      windUp(c, e, arc(s.floor, e), 1);
      return;
    case 'eclipse':
      if (melee(c, e)) return;
      e.data.beat = e.data.beat === 1 ? 0 : 1;
      if (e.data.beat === 1 && stepToward(c, e, [p])) melee(c, e);
      return;
    case 'cantor': cantor(c, e); return;
    case 'snuffer': snuffer(c, e); return;
    case 'sexton': sexton(c, e); return;
    case 'saintA': case 'saintB': saint(c, e); return;
    case 'drownedSun': sun(c, e); return;
  }
}

/** It has no will of its own: it answers each of the player's steps with the opposite one. */
function echo(c: Ctx, e: Enemy): void {
  if (melee(c, e, 2) || c.stride === undefined) return;
  const { s } = c, d = turn(c.stride, 2), to = ahead(e, d);
  e.dir = d;
  if (!canStand(s.floor, e.kind, to.x, to.y) || enemyAt(s, to.x, to.y) || same(to, s.player) || s.floor.marks.some((m) => m.kind === 'salt' && same(m, to))) return;
  moveEnemy(c, e, to);
  melee(c, e, 2);
}

function drain(c: Ctx, e: Enemy): void {
  const { s } = c, tiles = e.windup!.tiles, hit = tiles.some((v) => same(v, s.player));
  e.windup = null;
  c.ev.push({ type: 'enemyStrike', id: e.id, tiles, hit });
  if (!hit) return;
  if (s.player.oil > 0) gainOil(c, -6); else hurtPlayer(c, 1, 'moth');
}

function cantor(c: Ctx, e: Enemy): void {
  const { s } = c, p = s.player;
  if (e.data.rest) { e.data.rest = 0; return; }
  if (e.x === p.x || e.y === p.y) {
    const d = dirTo(e, p);
    if (trace(s, e, DX[d], DY[d], SONG).some((v) => same(v, p))) {
      e.dir = d;
      windUp(c, e, song(s, e), 1);
      return;
    }
  }
  // Walk to the nearest place with a clear line, keeping a little distance when it can.
  const near: Vec[] = [], far: Vec[] = [];
  for (const d of DIRS) {
    trace(s, p, DX[d], DY[d], SONG).forEach((v, i) => {
      if (tileAt(s.floor, v.x, v.y) === 'floor' && !enemyAt(s, v.x, v.y)) (i > 0 ? far : near).push(v);
    });
  }
  const goals = far.length ? far : near.length ? near : [p];
  stepToward(c, e, goals);
}

function snuffer(c: Ctx, e: Enemy): void {
  const { s } = c, lit = s.floor.braziers.filter((b) => b.lit);
  const close = lit.find((b) => beside(e, b));
  if (close) { e.dir = dirTo(e, close); windUp(c, e, [at(close)], 0); return; }
  if (lit.length) { stepToward(c, e, lit); return; }
  // Nothing burns yet: wait near a brazier.
  if (!s.floor.braziers.some((b) => manhattan(e, b) <= 2)) stepToward(c, e, s.floor.braziers);
}

function snuff(c: Ctx, e: Enemy): void {
  const tiles = e.windup!.tiles;
  e.windup = null;
  c.ev.push({ type: 'enemyStrike', id: e.id, tiles, hit: false });
  for (const v of tiles) {
    const b = c.s.floor.braziers.find((o) => same(o, v));
    if (b?.lit) { b.lit = false; c.ev.push({ type: 'brazier', id: b.id, lit: false, at: at(b) }); }
  }
}

/**
 * Tolls once (a warning), then raises husks from the dark graves nearest you. Until he is first hurt he is a lesson:
 * one husk at a time, and no swing of the spade. After that, two husks, and he strikes.
 */
function sexton(c: Ctx, e: Enemy): void {
  const { s } = c, p = s.player, roused = e.hp < e.maxHp;
  if (e.data.toll) {
    e.data.toll = 0;
    e.data.wait = 5;
    const graves = darkGraves(c).sort((a, b) => manhattan(a, p) - manhattan(b, p));
    for (const g of graves.slice(0, roused ? 2 : 1)) raise(c, e.hp <= 2 || s.vigil >= 7 ? 'lurcher' : 'husk', g);
    special(c, e, 'raise');
    return;
  }
  e.data.wait = Math.max(0, (e.data.wait ?? 0) - 1);
  if (roused && beside(e, p)) { e.dir = dirTo(e, p); windUp(c, e, arc(s.floor, e), 1); return; }
  if (!e.data.wait && s.enemies.length < (roused ? 5 : 3) && darkGraves(c).length) { e.data.toll = 1; special(c, e, 'toll'); return; }
  stepToward(c, e, [p]);
}

function saint(c: Ctx, e: Enemy): void {
  const { s } = c, p = s.player, wrath = e.data.wrath ?? 0, more = wrath >= 3 ? 1 : 0;
  if (e.kind === 'saintA') {
    const d = dirTo(e, p), line = trace(s, e, DX[d], DY[d], 3);
    if ((e.x === p.x || e.y === p.y) && line.some((v) => same(v, p))) { e.dir = d; windUp(c, e, line, 2 + more); return; }
  } else if (Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) <= 1) {
    const ring: Vec[] = [];
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if ((x || y) && !opaque(s.floor, e.x + x, e.y + y)) ring.push({ x: e.x + x, y: e.y + y });
    windUp(c, e, ring, 1 + more);
    return;
  }
  if (stepToward(c, e, [p]) && wrath >= 2 && !beside(e, p)) stepToward(c, e, [p]);
}

/** Rays, a rest, then a step. Every eighth action it calls two husks up from the dark corners. */
function sun(c: Ctx, e: Enemy): void {
  const { s } = c, p = s.player;
  if (e.data.rest) { e.data.rest = 0; if (!beside(e, p)) stepToward(c, e, [p]); return; }
  e.data.count = (e.data.count ?? 0) + 1;
  if (e.data.count % 4 === 0 && s.enemies.length < 5) {
    const graves = darkGraves(c).sort((a, b) => manhattan(a, p) - manhattan(b, p)).slice(0, 2);
    if (graves.length) { for (const g of graves) raise(c, s.vigil >= 7 ? 'lurcher' : 'husk', g); special(c, e, 'raise'); return; }
  }
  windUp(c, e, rays(s, e), 2);
}
