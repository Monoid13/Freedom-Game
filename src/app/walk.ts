/** Auto-walk: one step at a time, giving up the moment anything on the floor becomes more dangerous. */
import { previewAction, threatenedTiles } from '../core/index';
import type { Action, Dir, GameEvent, GameState, Vec } from '../core/index';
import { ahead, distance, enemyAt, same, tileAt } from './telling';

/** Shortest safe route. The goal itself may be something you act on (a brazier, a creature, the stair). */
export function route(state: GameState, goal: Vec): Dir[] | null {
  const { width, height } = state.floor;
  if (goal.x < 0 || goal.y < 0 || goal.x >= width || goal.y >= height) return null;
  const danger = threatenedTiles(state);
  const start = state.player;
  if (same(start, goal)) return [];
  const key = (v: Vec): number => v.y * width + v.x;
  const came = new Map<number, { from: Vec; dir: Dir }>([[key(start), { from: start, dir: 0 }]]);
  const queue: Vec[] = [{ x: start.x, y: start.y }];
  for (let at = queue.shift(); at; at = queue.shift()) {
    // Prefer to keep going the way we came: it keeps the lantern steady.
    const facing = same(at, start) ? start.dir : came.get(key(at))!.dir;
    for (const turn of [0, 1, 3, 2]) {
      const dir = ((facing + turn) % 4) as Dir;
      const next = ahead(at, dir);
      if (next.x < 0 || next.y < 0 || next.x >= width || next.y >= height || came.has(key(next))) continue;
      const isGoal = same(next, goal);
      const tile = tileAt(state, next);
      const open = tile === 'floor' && !enemyAt(state, next) && !danger.some((d) => same(d, next));
      const useful = isGoal && (tile === 'floor' || tile === 'brazier' || tile === 'shrine' || (tile === 'stairs'));
      if (!open && !useful) continue;
      came.set(key(next), { from: at, dir });
      if (isGoal) {
        const dirs: Dir[] = [];
        for (let v = next; !same(v, start);) { const c = came.get(key(v))!; dirs.unshift(c.dir); v = c.from; }
        return dirs;
      }
      queue.push(next);
    }
  }
  return null;
}

export interface WalkPlan {
  dirs: Dir[];
  /** Turns it takes if nothing gets in the way. */
  turns: number;
  /** How it ends: on the tile, with the thing on it used, or beside something that cannot be walked onto. */
  ends: 'on' | 'light' | 'descend' | 'shrine' | 'beside';
  /** The first step can be taken without coming to harm. */
  safe: boolean;
}

export function planWalk(state: GameState, goal: Vec): WalkPlan | null {
  const dirs = route(state, goal);
  if (!dirs?.length) return null;
  const tile = tileAt(state, goal);
  const cold = state.floor.braziers.some((b) => !b.lit && same(b, goal));
  const ends = enemyAt(state, goal) ? 'beside' : tile === 'floor' ? 'on' : tile === 'shrine' ? 'shrine'
    : tile === 'brazier' && cold ? 'light' : tile === 'stairs' && state.floor.stairsOpen ? 'descend' : 'beside';
  return { dirs, ends, turns: dirs.length - (ends === 'beside' ? 1 : 0), safe: safeStep(state, dirs[0]!) };
}

export function pathTiles(from: Vec, dirs: readonly Dir[]): Vec[] {
  let at: Vec = from;
  return dirs.map((d) => (at = ahead(at, d)));
}

const WAIT: Action = { type: 'wait' };
const freeNow = (s: GameState): number[] => previewAction(s, WAIT).freed;

/** May the walk take this step at all? */
export function safeStep(state: GameState, dir: Dir): boolean {
  const p = previewAction(state, { type: 'move', dir });
  if (!p.ok || p.damage > 0 || p.verb !== 'move') return false;
  const to = ahead(state.player, dir);
  return !p.threatened.some((t) => same(t, to));
}

/** Null while it is fine to go on, else the reason to stop, in words. */
export function interrupted(before: GameState, events: readonly GameEvent[], after: GameState): string | null {
  if (after.phase !== 'play' || after.floor.index !== before.floor.index) return 'You have arrived somewhere new.';
  for (const e of events) {
    if (e.type === 'playerHurt') return 'You are hurt.';
    if (e.type === 'enemyWindup') return 'An attack is raised.';
    if (e.type === 'enemySpawn') return 'Something has crawled out of the dark.';
    if (e.type === 'lampOut') return 'The lantern has gone out.';
    if (e.type === 'brazier' && !e.lit) return 'A brazier has gone out.';
    if (e.type === 'enemySpecial') return 'Something is happening.';
  }
  if (threatenedTiles(after).length > threatenedTiles(before).length) return 'An attack is raised.';
  const was = new Set(freeNow(before));
  const now = freeNow(after);
  if (now.some((id) => !was.has(id))) return 'Something has woken.';
  for (const e of after.enemies) {
    if (now.includes(e.id) && distance(e, after.player) <= 3) return 'Something is close.';
  }
  if (after.player.oil <= 5 && before.player.oil > 5) return 'The oil is running low.';
  return null;
}
