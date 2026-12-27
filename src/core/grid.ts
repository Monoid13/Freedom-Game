import type { Dir, Enemy, Floor, GameState, Tile, Vec } from './types.ts';

export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;
export const DIRS: readonly Dir[] = [0, 1, 2, 3];
export const turn = (d: Dir, by: number): Dir => ((d + by) & 3) as Dir;
export const ahead = (v: Vec, d: Dir, n = 1): Vec => ({ x: v.x + DX[d] * n, y: v.y + DY[d] * n });
export const same = (a: Vec, b: Vec): boolean => a.x === b.x && a.y === b.y;
export const at = (v: Vec): Vec => ({ x: v.x, y: v.y });
export const manhattan = (a: Vec, b: Vec): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const distSq = (a: Vec, b: Vec): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const inside = (f: Floor, x: number, y: number): boolean => x >= 0 && y >= 0 && x < f.width && y < f.height;
export const onRim = (f: Floor, x: number, y: number): boolean => x <= 0 || y <= 0 || x >= f.width - 1 || y >= f.height - 1;
export const tileAt = (f: Floor, x: number, y: number): Tile => (inside(f, x, y) ? f.tiles[y * f.width + x]! : 'wall');
export const enemyAt = (s: GameState, x: number, y: number): Enemy | undefined => {
  for (const e of s.enemies) if (e.x === x && e.y === y) return e;
  return undefined;
};
/** Anything a walker can stand on, ignoring who is there. */
export const isFloor = (t: Tile): boolean => t === 'floor';

/** Direction of the dominant axis from a to b; ties keep the preferred direction when it helps. */
export function dirTo(a: Vec, b: Vec, prefer?: Dir): Dir {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (prefer !== undefined && Math.abs(dx) === Math.abs(dy) && DX[prefer] * dx + DY[prefer] * dy > 0) return prefer;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 1 : 3;
  return dy >= 0 ? 2 : 0;
}
