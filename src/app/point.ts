/** What a tile means when it is pointed at. Pure: the same answer for mouse, finger, look mode and tests. */
import { LANTERNS, previewAction, threatenedTiles, TOOLS } from '../core/index';
import type { Action, Dir, GameState, Vec } from '../core/index';
import { readingCard, type Card } from '../ui/hud';
import { ahead, DELTA, distance, enemyAt, readEnemy, readTile, same } from './telling';
import { route } from './walk';

export const WAIT: Action = { type: 'wait' };

/** A tool in hand, the tiles it may be used on, and the one chosen now. */
export interface Aim { slot: number; targets: Vec[]; at: Vec }

export const towards = (from: Vec, to: Vec): Dir => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
};

/** What a click on a tile does. Null: nothing at all. */
export function actionFor(s: GameState, v: Vec, turning: boolean): Action | { type: 'walk'; dirs: Dir[] } | null {
  if (same(v, s.player)) return WAIT;
  if (distance(v, s.player) === 1) {
    const dir = ([0, 1, 2, 3] as Dir[]).find((d) => same(ahead(s.player, d), v))!;
    if (turning) return { type: 'face', dir };
    const move: Action = { type: 'move', dir };
    if (previewAction(s, move).ok) return move;
    return dir === s.player.dir ? null : { type: 'face', dir };
  }
  if (turning) return { type: 'face', dir: towards(s.player, v) };
  const dirs = route(s, v);
  return dirs?.length ? { type: 'walk', dirs } : null;
}

export function describe(s: GameState, v: Vec): Card {
  const e = enemyAt(s, v);
  if (e) return readingCard(readEnemy(s, e), e.kind);
  const lantern = LANTERNS[s.player.lantern];
  const t = readTile(s, v);
  if (same(v, s.player)) return { title: 'You', kicker: lantern.name, icon: s.player.lantern, lines: [lantern.text, t.lit ? 'You are standing in light.' : 'You are standing in darkness.'] };
  const marked = threatenedTiles(s).some((x) => same(x, v));
  return { title: t.name, kicker: t.lit ? 'In light' : 'In darkness', lines: [t.text, marked ? 'An attack will fall here.' : ''] };
}

const targeting = (s: GameState, slot: number): string | undefined => TOOLS[s.player.tools[slot]?.id ?? '']?.targeting;

export function toolAction(s: GameState, aim: Aim, at: Vec = aim.at): Action {
  return targeting(s, aim.slot) === 'none' ? { type: 'tool', slot: aim.slot } : { type: 'tool', slot: aim.slot, target: { x: at.x, y: at.y } };
}

/** The next target in a direction: straight ahead first, then whatever lies least to the side. */
export function moveAim(s: GameState, aim: Aim, dir: Dir): Aim {
  const origin = targeting(s, aim.slot) === 'dir' ? s.player : aim.at;
  const d = DELTA[dir]!;
  const ranked = aim.targets
    .map((t) => ({ t, main: (t.x - origin.x) * d.x + (t.y - origin.y) * d.y, off: Math.abs((t.x - origin.x) * d.y) + Math.abs((t.y - origin.y) * d.x) }))
    .filter((r) => r.main > 0).sort((a, b) => a.main + a.off * 2 - b.main - b.off * 2);
  return ranked[0] ? { ...aim, at: ranked[0].t } : aim;
}
