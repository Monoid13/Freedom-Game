import type { Brazier, Enemy, EnemyKind, Floor, FloorRule, GameState, LanternId, LightSource, Offer, Pickup, Stratum, Tile, Vec } from './types.ts';
import { ASH, AWAKE, BRAZIERS, BUDGET, CAST, CROWD, GATHER_FIRST, HP, SPAWN } from './config.ts';
import { BOSS_TEMPLATES, SET_PIECES, TEMPLATES, type Template } from './templates.ts';
import { chance, int, pick, shuffle, stream, weighted, type Rng } from './rng.ts';
import { dirTo, distSq, DX, DY, manhattan, onRim, same } from './grid.ts';
import { TOOLS } from './data.ts';

export const stratumOf = (index: number): Stratum => (index <= 4 ? 'cloister' : index <= 8 ? 'cistern' : 'undersun');
export const isBossFloor = (index: number): boolean => index % 4 === 0;

/** What a tile group may become, per stratum. */
const PALETTE: Record<Stratum, readonly (readonly [Tile, number])[]> = {
  cloister: [['pillar', 5], ['glass', 1.5], ['floor', 2], ['pit', 3]],
  cistern: [['pit', 4], ['pillar', 3], ['glass', 0.5], ['floor', 2.5]],
  undersun: [['pillar', 4], ['pit', 3], ['wall', 1], ['floor', 2]],
};

export function makeEnemy(id: number, kind: EnemyKind, x: number, y: number, face: Vec): Enemy {
  return { id, kind, x, y, hp: HP[kind], maxHp: HP[kind], dir: dirTo({ x, y }, face), windup: null, data: {} };
}

/** Walking distance from a tile over plain floor; -1 where unreachable. */
export function walkField(f: Floor, from: Vec): Int16Array {
  const d = new Int16Array(f.tiles.length).fill(-1), queue = [from.y * f.width + from.x];
  d[queue[0]!] = 0;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!;
    for (let k = 0; k < 4; k++) {
      const j = i + DX[k]! + DY[k]! * f.width;
      if (d[j] === -1 && f.tiles[j] === 'floor') { d[j] = d[i]! + 1; queue.push(j); }
    }
  }
  return d;
}

/** Every plain floor tile is reachable, and every brazier, shrine and the stair can be touched from one. */
export function isSolvable(f: Floor, start: Vec): boolean {
  const field = walkField(f, start);
  return f.tiles.every((t, i) => {
    if (t === 'floor') return field[i] !== -1;
    if (t !== 'brazier' && t !== 'stairs' && t !== 'shrine') return true;
    return [1, -1, f.width, -f.width].some((o) => (field[i + o] ?? -1) >= 0);
  });
}

export function flip(rows: string[], x: boolean, y: boolean): string[] {
  const a = x ? rows.map((r) => [...r].reverse().join('')) : [...rows];
  return y ? a.reverse() : a;
}

export interface Layout { floor: Floor; start: Vec; sites: Vec[]; spawns: { char: string; x: number; y: number }[] }

export function layout(template: Template, rows: string[], index: number, group: (letter: string) => Tile): Layout {
  const width = rows[0]!.length, height = rows.length, tiles: Tile[] = [], sites: Vec[] = [], spawns: Layout['spawns'] = [];
  const lights: LightSource[] = [], marks: Floor['marks'] = [];
  let start: Vec = { x: 1, y: 1 }, stairs: Vec = { x: 1, y: 1 }, lamp: Vec | null = null;
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    let tile: Tile = 'floor';
    if (c === '#') tile = 'wall';
    else if (c === 'o') tile = 'pillar';
    else if (c === 'g') tile = 'glass';
    else if (c === '^') tile = 'pit';
    else if (c === 'T') { tile = 'pillar'; lamp = { x, y }; }
    else if (c === 'E') { tile = 'stairs'; stairs = { x, y }; }
    else if (c === 'S') start = { x, y };
    else if (c === 'B') sites.push({ x, y });
    else if (c === 'G') marks.push({ id: -1 - marks.length, kind: 'grave', x, y, ttl: null });
    else if (c === 'm' || c === 'M') lights.push({ id: -101 - lights.length, kind: 'moon', x, y, radius: c === 'm' ? 1 : 2, ttl: null });
    else if (c >= 'a' && c <= 'd') tile = group(c);
    else if (c !== '.') spawns.push({ char: c, x, y });
    tiles.push(tile);
  }));
  const floor: Floor = {
    index, stratum: stratumOf(index), width, height, tiles, braziers: [], lights, pickups: [], stairs, stairsOpen: false,
    omen: null, boss: false, turn: 0, gatherIn: GATHER_FIRST, gatherings: 0, darks: [], marks, shrineStock: [], name: template.name,
  };
  if (lamp) floor.lamp = lamp;
  return { floor, start, sites, spawns };
}

export function setBraziers(f: Floor, sites: Vec[]): void {
  f.braziers = sites.map((v, i): Brazier => ({ id: i + 1, x: v.x, y: v.y, lit: false }));
  for (const v of sites) f.tiles[v.y * f.width + v.x] = 'brazier';
}

/** Which floor of this descent, if any, has a light of its own. */
export function setPiece(seed: string): { index: number; rule: FloorRule; template: Template } | null {
  const r = stream(seed, 'set piece');
  if (!chance(r, 0.75)) return null;
  const p = pick(r, SET_PIECES);
  return { index: pick(r, p.on), rule: p.rule, template: p.template };
}

function build(seed: string, index: number, omen: string | null, r: Rng): Layout {
  const stratum = stratumOf(index);
  if (isBossFloor(index)) {
    const template = BOSS_TEMPLATES[stratum], made = layout(template, template.rows, index, () => 'floor');
    made.floor.boss = true;
    setBraziers(made.floor, made.sites);
    return made;
  }
  const order = shuffle(stream(seed, 'templates', stratum), TEMPLATES[stratum]);
  const piece = setPiece(seed), special = piece?.index === index ? piece : null, template = special?.template ?? order[(index - 1) % 4]!;
  for (let attempt = 0; ; attempt++) {
    const groups = new Map<string, Tile>();
    const palette = omen === 'pits' ? ([...PALETTE[stratum], ['pit', 6]] as const) : PALETTE[stratum];
    // After many failures leave the groups open; every template is solvable that way.
    const group = (c: string): Tile => {
      if (attempt >= 30) return 'floor';
      if (!groups.has(c)) groups.set(c, weighted(r, palette));
      return groups.get(c)!;
    };
    const made = layout(template, flip(template.rows, chance(r, 0.5), chance(r, 0.5)), index, group);
    const { floor, start } = made;
    if (special) floor.rule = special.rule;
    if (chance(r, 0.5)) {
      // Walk it the other way round.
      floor.tiles[floor.stairs.y * floor.width + floor.stairs.x] = 'floor';
      floor.tiles[start.y * floor.width + start.x] = 'stairs';
      [made.start, floor.stairs] = [floor.stairs, start];
    }
    const sites = shuffle(r, made.sites).filter((v) => manhattan(v, made.start) > 3).slice(0, BRAZIERS[index]);
    setBraziers(floor, sites);
    if (omen === 'pits') openPits(floor, made.start, r, 3);
    if (sites.length >= 2 && isSolvable(floor, made.start)) return made;
  }
}

function openPits(f: Floor, start: Vec, r: Rng, count: number): void {
  for (const i of shuffle(r, f.tiles.map((_, k) => k).filter((k) => f.tiles[k] === 'floor'))) {
    if (!count) return;
    if (manhattan({ x: i % f.width, y: Math.floor(i / f.width) }, start) < 3) continue;
    f.tiles[i] = 'pit';
    if (isSolvable(f, start)) count--; else f.tiles[i] = 'floor';
  }
}

export interface FloorSpec {
  seed: string; index: number; omen: string | null; vigil: number; lantern: LanternId; relics: string[]; locked: string[]; nextId: number;
}

/** Everything about a floor comes from the seed, its depth and its omen. The player's belongings only add to it. */
export function makeFloor(spec: FloorSpec): { floor: Floor; enemies: Enemy[]; start: Vec; nextId: number } {
  const { seed, index, omen, vigil } = spec, r = stream(seed, 'floor', index);
  const { floor, start, spawns } = build(seed, index, omen, r);
  let id = spec.nextId;
  floor.omen = omen;
  for (const l of floor.lights) l.id = id++;
  for (const m of floor.marks) m.id = id++;
  const enemies: Enemy[] = [];
  const place = (kind: EnemyKind, v: Vec): void => { enemies.push(makeEnemy(id++, kind, v.x, v.y, start)); };

  floor.gatherIn = GATHER_FIRST - (vigil >= 1 ? 14 : 0) - (omen === 'restless' ? 14 : 0) + (floor.boss ? 25 : 0);
  if (floor.boss) {
    for (const s of spawns) {
      if (s.char === 'K') place(index === 4 ? 'sexton' : index === 8 ? 'saintA' : 'drownedSun', s);
      if (s.char === 'J') place('saintB', s);
    }
  }

  const field = walkField(floor, start);
  const free = (minDist: number): Vec[] => {
    const list: Vec[] = [];
    floor.tiles.forEach((t, i) => {
      const v = { x: i % floor.width, y: Math.floor(i / floor.width) };
      if (t === 'floor' && field[i]! >= minDist && !enemies.some((e) => same(e, v)) && !floor.pickups.some((p) => same(p, v))
        && !floor.marks.some((m) => same(m, v))) list.push(v);
    });
    return list;
  };

  // Creatures: spend the budget, then spread them out, never beside the player and never in line for an early song.
  const ro = stream(seed, 'cast', index), cast: EnemyKind[] = [];
  let budget = BUDGET[index]!;
  const fresh = SPAWN.find((k) => k.from === index);
  if (fresh && budget) { cast.push(fresh.kind); budget -= fresh.cost; }
  const extras: EnemyKind[] = [];
  const extra = (kind: EnemyKind, n: number): void => { for (let i = 0; i < n; i++) extras.push(kind); };
  if (omen === 'moths') extra('moth', 2);
  if (omen === 'moonlit') extra('lurcher', 1);
  if (omen === 'embers') extra('snuffer', 1);
  if (omen === 'reliquary') extra('brute', 1);
  if (omen === 'pilgrim') extra('husk', 2);
  if (spec.relics.includes('crow_tithe')) extra('husk', 2);
  if (vigil >= 5 && !floor.boss) extra('wraith', 1);
  // Few bodies, well spent: the fewer places are left for the budget, the costlier the creatures that may fill them.
  while (budget >= 1 && cast.length < CAST) {
    const each = budget / (CAST - cast.length);
    const open = SPAWN.filter((k) => k.from <= index && k.cost <= budget && cast.filter((c) => c === k.kind).length < (k.kind === 'husk' ? 8 : k.kind === 'snuffer' || k.kind === 'eclipse' ? 1 : k.kind === 'brute' ? 1 : 3));
    const worthy = open.filter((k) => k.cost >= each - 0.75), kinds = worthy.length ? worthy : open;
    if (!kinds.length) break;
    const k = weighted(ro, kinds.map((x) => [x, x.weight] as const));
    cast.push(k.kind);
    budget -= k.cost;
  }
  cast.splice(Math.max(0, CROWD - extras.length));
  cast.push(...extras);
  const rp = stream(seed, 'place', index), inFile = new Map<Enemy, boolean>();
  // Below the cloister every second husk has learnt to hurry.
  let husks = 0;
  for (const drawn of cast) {
    const kind = drawn === 'husk' && index > 4 && husks++ % 2 === 0 ? 'lurcher' : drawn;
    let spots = free(5);
    if (kind === 'cantor') { const off = spots.filter((v) => v.x !== start.x && v.y !== start.y); if (off.length) spots = off; }
    // From the second stratum on, the slow and the far-reaching keep watch over the braziers.
    if (index > 4 && (kind === 'brute' || kind === 'eclipse' || kind === 'cantor')) {
      const post = spots.filter((v) => floor.braziers.some((b) => (kind === 'cantor' ? (b.x === v.x || b.y === v.y) && manhattan(b, v) <= 5 : distSq(b, v) <= 4)));
      if (post.length) spots = post;
    }
    // From floor 3 on, some walk in file: whoever stands behind another is in its shadow when your light comes.
    if (index > 2 && enemies.length % 2 && !(kind === 'moth' || kind === 'snuffer')) {
      const file = spots.filter((v) => enemies.some((e) => manhattan(e, v) === 1 && field[v.y * floor.width + v.x]! > field[e.y * floor.width + e.x]! && inFile.get(e) === undefined && e.kind !== 'moth'));
      if (file.length) {
        const v = pick(rp, file), front = enemies.find((e) => manhattan(e, v) === 1 && inFile.get(e) === undefined)!;
        place(kind, v);
        inFile.set(front, true); inFile.set(enemies.at(-1)!, true);
        continue;
      }
    }
    if (!spots.length) spots = free(3);
    if (!spots.length) break;
    // Best of four random spots by distance to the nearest creature.
    let best = pick(rp, spots), score = -1;
    for (let i = 0; i < 4; i++) {
      const v = pick(rp, spots), d = Math.min(20, ...enemies.map((e) => distSq(e, v)));
      if (d > score) { score = d; best = v; }
    }
    place(kind, best);
  }

  // Some have stood in the light too long before you came. Those light never holds.
  const light = shuffle(stream(seed, 'awake', index), enemies.filter((e) => e.kind === 'husk' || e.kind === 'lurcher' || e.kind === 'cantor' || e.kind === 'wraith' || e.kind === 'echo'));
  // Whoever is awake starts well away: the first choices on a floor are the player's.
  light.sort((a, b) => Math.min(9, manhattan(b, start)) - Math.min(9, manhattan(a, start)));
  // Never more than half of all that live here: the rest obeys the one rule.
  const eyes = Math.min(AWAKE[index]! + (vigil >= 2 ? 2 : 0), Math.floor(enemies.length / 2));
  // At The Unwalled, one of those awake must be a wraith.
  if (vigil >= 5 && !floor.boss) {
    const wraith = light.findIndex((e) => e.kind === 'wraith');
    if (wraith > 0) light.unshift(...light.splice(wraith, 1));
  }
  for (const e of light.slice(0, eyes)) e.data.loose = 2;

  // Things worth walking for.
  const ri = stream(seed, 'items', index);
  const drop = (kind: Pickup['kind'], amount: number, toolId?: string): void => {
    const spots = free(3);
    if (!spots.length) return;
    const v = pick(ri, spots);
    floor.pickups.push(toolId ? { id: id++, kind, amount, x: v.x, y: v.y, toolId } : { id: id++, kind, amount, x: v.x, y: v.y });
  };
  const flasks = omen === 'drought' ? 0 : 1 + (omen === 'moths' ? 1 : 0);
  for (let i = 0; i < flasks; i++) drop('oil', 1);
  if (omen === 'fog') drop('heart', 1);
  if (!floor.boss && chance(ri, 0.5)) drop('ash', 2 + int(ri, 2));
  if (omen === 'reliquary') {
    const tools = Object.keys(TOOLS).filter((k) => !spec.locked.includes(k));
    if (tools.length) drop('tool', 1, pick(ri, tools));
  }
  if (omen === 'moonlit') {
    for (let i = 0; i < 2; i++) {
      const v = pick(ri, free(3));
      floor.lights.push({ id: id++, kind: 'moon', x: v.x, y: v.y, radius: 1, ttl: null });
    }
  }
  if (omen === 'embers') floor.braziers[int(ri, floor.braziers.length)]!.lit = true;
  if (!floor.boss && (index % 4 === 2 || omen === 'pilgrim')) placeShrine(floor, start, enemies, ri);
  return { floor, enemies, start, nextId: id };
}

function placeShrine(f: Floor, start: Vec, enemies: Enemy[], r: Rng): void {
  const spots = shuffle(r, f.tiles.map((_, i) => i).filter((i) => f.tiles[i] === 'floor'));
  for (const i of spots) {
    const x = i % f.width, y = Math.floor(i / f.width), v = { x, y };
    const byWall = [1, -1, f.width, -f.width].some((o) => f.tiles[i + o] === 'wall');
    if (!byWall || manhattan(v, start) < 2 || enemies.some((e) => same(e, v)) || f.pickups.some((p) => same(p, v))) continue;
    f.tiles[i] = 'shrine';
    if (isSolvable(f, start)) return;
    f.tiles[i] = 'floor';
  }
}

/** Dark, free tiles far from the player, for the Gathering and for summons. Best first. */
export function gatherSpots(s: GameState, bits: Uint8Array): Vec[] {
  const f = s.floor, field = walkField(f, s.player), list: { v: Vec; d: number }[] = [];
  f.tiles.forEach((t, i) => {
    if (t !== 'floor' || bits[i] || field[i]! < 3) return;
    const v = { x: i % f.width, y: Math.floor(i / f.width) };
    if (s.enemies.some((e) => same(e, v))) return;
    const rim = [1, -1, f.width, -f.width].some((o) => f.tiles[i + o] === 'wall') ? 4 : 0;
    list.push({ v, d: field[i]! + rim });
  });
  return list.sort((a, b) => b.d - a.d).map((o) => o.v);
}

export const SHRINE_PRICES: Record<Exclude<Offer['type'], 'omen'>, number> = { heal: 16, oil: 4, tool: 12, relic: 20, maxhp: 26 };
export const ashFor = (kind: EnemyKind): number => ASH[kind];
export const wraithCanEnter = (f: Floor, x: number, y: number): boolean => {
  if (onRim(f, x, y)) return false;
  const t = f.tiles[y * f.width + x];
  return t === 'floor' || t === 'wall' || t === 'pillar' || t === 'glass' || t === 'pit';
};
