/** Builds a small floor from a drawing, so a rule can be tested where a reader can see it. */
import { newRun, step, type Action, type Dir, type Enemy, type EnemyKind, type FloorRule, type GameEvent, type GameState, type LanternId, type Tile } from '../../src/core/index';
import { makeEnemy } from '../../src/core/gen';

const TILES: Record<string, Tile> = { '#': 'wall', o: 'pillar', g: 'glass', '^': 'pit', b: 'brazier', B: 'brazier', E: 'stairs', H: 'shrine' };
const KINDS: Record<string, EnemyKind> = {
  h: 'husk', l: 'lurcher', m: 'moth', c: 'cantor', r: 'brute', e: 'eclipse', s: 'snuffer', w: 'wraith', X: 'sexton', L: 'saintA', C: 'saintB', D: 'drownedSun', Q: 'monstrance', O: 'echo',
};

export interface SceneOptions {
  dir?: Dir; open?: boolean; lantern?: LanternId; relics?: string[]; tools?: string[]; hp?: number; oil?: number; ash?: number; omen?: string; vigil?: number; boss?: boolean; index?: number; rule?: FloorRule;
}

export function scene(art: string, o: SceneOptions = {}): GameState {
  const rows = art.trim().split('\n').map((r) => r.trim()), s = structuredClone(newRun({ seed: 'scene', lantern: o.lantern ?? 'hooded', vigil: o.vigil ?? 0 }).state), f = s.floor;
  Object.assign(f, { width: rows[0]!.length, height: rows.length, tiles: [], braziers: [], lights: [], pickups: [], marks: [], darks: [], stairsOpen: false, omen: o.omen ?? null, boss: o.boss ?? false, gatherIn: 500, index: o.index ?? 5 });
  delete f.lamp;
  delete f.rule;
  if (o.rule) f.rule = o.rule;
  s.enemies = [];
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    f.tiles.push(TILES[c] ?? 'floor');
    if (c === 'b' || c === 'B') f.braziers.push({ id: f.braziers.length + 1, x, y, lit: c === 'B' });
    if (c === 'T') { f.tiles[f.tiles.length - 1] = 'pillar'; f.lamp = { x, y }; }
    if (c === 'E') f.stairs = { x, y };
    if (c === '@') Object.assign(s.player, { x, y });
    if (c === 'G') f.marks.push({ id: 900 + x + y * 20, kind: 'grave', x, y, ttl: null });
  }));
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (KINDS[c]) s.enemies.push(makeEnemy(s.nextId++, KINDS[c], x, y, s.player)); }));
  Object.assign(s.player, { dir: o.dir ?? 1, shutterOpen: o.open ?? true, relics: o.relics ?? [], hp: o.hp ?? 5, oil: o.oil ?? 40, ash: o.ash ?? 0 });
  s.player.tools = (o.tools ?? []).map((id) => ({ id, charges: 2, maxCharges: 2 }));
  return s;
}

/** Plays actions, failing on an illegal one. Events of all turns are kept together. */
export function play(s: GameState, ...actions: Action[]): { s: GameState; ev: GameEvent[] } {
  const ev: GameEvent[] = [];
  for (const a of actions) {
    const r = step(s, a);
    if (!r.ok) throw new Error(`illegal ${JSON.stringify(a)}: ${JSON.stringify(r.events)}`);
    s = r.state;
    ev.push(...r.events);
  }
  return { s, ev };
}
export const N = 0 as Dir, E = 1 as Dir, S = 2 as Dir, W = 3 as Dir;
export const move = (dir: Dir): Action => ({ type: 'move', dir });
export const face = (dir: Dir): Action => ({ type: 'face', dir });
export const wait: Action = { type: 'wait' };
export const shutter: Action = { type: 'shutter' };
export const tool = (slot: number, x?: number, y?: number): Action => (x === undefined ? { type: 'tool', slot } : { type: 'tool', slot, target: { x, y: y! } });
export const who = (s: GameState, kind: EnemyKind): Enemy | undefined => s.enemies.find((e) => e.kind === kind);
export const has = (ev: GameEvent[], type: GameEvent['type']): boolean => ev.some((e) => e.type === type);
