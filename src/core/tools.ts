import type { Dir, Enemy, Vec } from './types.ts';
import { TOOLS } from './data.ts';
import { addLight, canShove, has, hurtEnemy, isBoss, killEnemy, recoverTallow, trigger, type Ctx } from './engine.ts';
import { ahead, at, DIRS, dirTo, distSq, enemyAt, same, tileAt } from './grid.ts';
import { LANTERN, reachSq, sees } from './light.ts';

/** First creature a hook would catch, with nothing but floor and pits between. */
function hooked(c: Ctx, d: Dir): Enemy | null {
  const { s } = c;
  for (let i = 1; i <= TOOLS.hook!.range; i++) {
    const v = ahead(s.player, d, i), e = enemyAt(s, v.x, v.y);
    if (e) return i > 1 && (canShove(s, e) || tileAt(s.floor, ahead(v, d, -1).x, ahead(v, d, -1).y) === 'floor') ? e : null;
    const t = tileAt(s.floor, v.x, v.y);
    if (t !== 'floor' && t !== 'pit') return null;
  }
  return null;
}

function saltLine(c: Ctx, d: Dir): Vec[] {
  const out: Vec[] = [];
  for (let i = 1; i <= TOOLS.salt!.range; i++) {
    const v = ahead(c.s.player, d, i);
    if (tileAt(c.s.floor, v.x, v.y) !== 'floor' || enemyAt(c.s, v.x, v.y)) break;
    out.push(v);
  }
  return out;
}

const lanternLights = (c: Ctx, e: Enemy): boolean => (c.bits[e.y * c.s.floor.width + e.x]! & LANTERN) !== 0;

/** Legal targets. Directional tools offer the tile beside you in each useful direction. */
export function targetsFor(c: Ctx, id: string): Vec[] {
  const { s } = c, f = s.floor, p = s.player, info = TOOLS[id];
  if (!info || info.targeting === 'none') return [];
  if (info.targeting === 'dir') {
    return DIRS.filter((d) => (id === 'hook' ? hooked(c, d) : saltLine(c, d).length > 0)).map((d) => ahead(p, d));
  }
  if (id === 'candle') return DIRS.map((d) => ahead(p, d)).filter((v) => tileAt(f, v.x, v.y) === 'floor');
  if (id === 'swap') return s.enemies.filter((e) => !isBoss(e.kind) && lanternLights(c, e) && tileAt(f, e.x, e.y) === 'floor' && distSq(e, p) <= reachSq(info.range)).map(at);
  const out: Vec[] = [], limit = reachSq(info.range);
  for (let y = 1; y < f.height - 1; y++) {
    for (let x = 1; x < f.width - 1; x++) {
      const t = tileAt(f, x, y), v = { x, y };
      if (t === 'wall' || t === 'pillar' || distSq(v, p) > limit) continue;
      if (id === 'flare' && !sees(s, p.x, p.y, x, y, false)) continue;
      if (id === 'blink' && (t !== 'floor' || c.bits[y * f.width + x] || same(v, p) || enemyAt(s, x, y))) continue;
      out.push(v);
    }
  }
  return out;
}

export function usable(c: Ctx, id: string): boolean {
  if (id === 'lens') return c.s.enemies.some((e) => lanternLights(c, e));
  return true;
}

/** Applies a tool whose target has already been checked. */
export function applyTool(c: Ctx, id: string, target: Vec | undefined, arrive: (to: Vec) => void): void {
  const { s } = c, p = s.player, v = target ?? p;
  if (id === 'flare') addLight(c, 'flare', v, 2, 4);
  else if (id === 'candle') { addLight(c, 'candle', v, 1, 12); recoverTallow(c); }
  else if (id === 'snuff') s.floor.darks.push({ id: s.nextId++, x: v.x, y: v.y, radius: 1, ttl: 3 });
  else if (id === 'blink') arrive(v);
  else if (id === 'mirror') p.flags.mirror = 4;
  else if (id === 'bell') for (const e of s.enemies) e.windup = null;
  else if (id === 'lens') for (const e of [...s.enemies]) { if (lanternLights(c, e)) hurtEnemy(c, e, 1, 'tool'); }
  else if (id === 'salt') {
    for (const m of saltLine(c, dirTo(p, v))) s.floor.marks.push({ id: s.nextId++, kind: 'salt', x: m.x, y: m.y, ttl: 8 });
    if (has(s, 'held_breath') && !p.flags.breath) { trigger(c, 'held_breath'); p.flags.breath = 1; }
  } else if (id === 'swap') {
    const e = enemyAt(s, v.x, v.y)!, from = at(p), to = at(e);
    e.x = from.x; e.y = from.y;
    e.windup = null;
    c.ev.push({ type: 'enemyMove', id: e.id, from: to, to: from });
    arrive(to);
  } else if (id === 'hook') hook(c, dirTo(p, v), arrive);
}

function hook(c: Ctx, d: Dir, arrive: (to: Vec) => void): void {
  const { s } = c, p = s.player, e = hooked(c, d)!;
  p.dir = d;
  if (!canShove(s, e)) { arrive(ahead(e, d, -1)); return; }
  const from = at(e), flies = e.kind === 'moth' || e.kind === 'wraith';
  e.windup = null;
  for (;;) {
    const to = ahead(e, d, -1);
    if (same(to, p)) break;
    e.x = to.x; e.y = to.y;
    if (tileAt(s.floor, to.x, to.y) === 'pit' && !flies) {
      c.ev.push({ type: 'shove', target: e.id, from, to, result: 'pit' });
      killEnemy(c, e, 'pit');
      return;
    }
  }
  c.ev.push({ type: 'enemyMove', id: e.id, from, to: at(e) });
}
