import type { Dir, Enemy, Floor, GameState, LightMap } from './types.ts';
import { DX, DY } from './grid.ts';
import { ENEMIES } from './data.ts';
import { BRAZIER_RADIUS, ECLIPSE_REACH_SQ, LAMP_REACH, LAMP_TURNS, MONSTRANCE_RADIUS } from './config.ts';

/**
 * Exact light. A tile is lit when the straight segment between the two tile centres is clear.
 * Walls block as full squares (and where two of them touch at a corner), pillars as discs of radius 0.5,
 * bodies as discs of radius 0.4. All tests use integers, and the segment is the same both ways,
 * so sight is perfectly symmetric and there are no rounding exploits.
 */
export const LANTERN = 1, HEARTH = 2, GLOW = 4, FLARE = 8, SHINE = 16;
const WALL = 1, PILLAR = 2, BODY = 4;

/** cells: dx, dy, mask triples that may block; corners: pairs of cells that block only together. */
interface Ray { cells: number[]; corners: number[] }
const rays = new Map<number, Ray>();

function ray(dx: number, dy: number): Ray {
  const key = (dx + 32) * 64 + dy + 32;
  let r = rays.get(key);
  if (r) return r;
  r = { cells: [], corners: [] };
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1, ax = Math.abs(dx), ay = Math.abs(dy), len = ax * ax + ay * ay;
  for (let y = 0; y <= ay; y++) {
    for (let x = 0; x <= ax; x++) {
      if ((x === 0 && y === 0) || (x === ax && y === ay)) continue;
      const cross = ax * y - ay * x;
      let mask = 0;
      if (2 * Math.abs(cross) < ax + ay) mask |= WALL;
      if (4 * cross * cross < len) mask |= PILLAR;
      if (25 * cross * cross < 4 * len) mask |= BODY;
      if (mask) r.cells.push(x * sx, y * sy, mask);
      if (x < ax && y < ay && ax * (2 * y + 1) === ay * (2 * x + 1)) r.corners.push((x + 1) * sx, y * sy, x * sx, (y + 1) * sy);
    }
  }
  // The start cell was skipped above but can own the first corner.
  if (ax > 0 && ax === ay) r.corners.push(sx, 0, 0, sy);
  rays.set(key, r);
  return r;
}

let occ = new Uint8Array(0);

function fillOccluders(f: Floor, enemies: Enemy[]): void {
  const n = f.tiles.length;
  if (occ.length !== n) occ = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const t = f.tiles[i];
    occ[i] = t === 'wall' ? WALL : t === 'pillar' ? PILLAR : 0;
  }
  for (const e of enemies) if (ENEMIES[e.kind].opaque) occ[e.y * f.width + e.x]! |= BODY;
}

function clear(w: number, x0: number, y0: number, dx: number, dy: number, veil: number): boolean {
  const { cells, corners } = ray(dx, dy);
  for (let i = 0; i < cells.length; i += 3) {
    if (occ[(y0 + cells[i + 1]!) * w + x0 + cells[i]!]! & veil & cells[i + 2]!) return false;
  }
  for (let i = 0; i < corners.length; i += 4) {
    if (occ[(y0 + corners[i + 1]!) * w + x0 + corners[i]!]! & occ[(y0 + corners[i + 3]!) * w + x0 + corners[i + 2]!]! & WALL) return false;
  }
  return true;
}

/** Straight sight between two tiles. Bodies block it when `bodies` is set. */
export function sees(s: GameState, ax: number, ay: number, bx: number, by: number, bodies: boolean): boolean {
  fillOccluders(s.floor, s.enemies);
  return clear(s.floor.width, ax, ay, bx - ax, by - ay, bodies ? 7 : WALL | PILLAR);
}

function circle(out: Uint8Array, f: Floor, cx: number, cy: number, reachSq: number, bit: number, veil: number): void {
  const r = Math.floor(Math.sqrt(reachSq));
  for (let y = Math.max(0, cy - r); y <= Math.min(f.height - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(f.width - 1, cx + r); x++) {
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy <= reachSq && clear(f.width, cx, cy, dx, dy, veil)) out[y * f.width + x]! |= bit;
    }
  }
}

/** Tiles within a circular light of radius r: dx² + dy² <= r² + r. */
export const reachSq = (radius: number): number => radius * radius + radius;

function cone(out: Uint8Array, f: Floor, px: number, py: number, dir: Dir, gap: boolean, reach: number, narrow: boolean, veil: number, bit = LANTERN): void {
  const limit = reachSq(reach), fx = DX[dir], fy = DY[dir];
  for (let fwd = 1; fwd <= reach; fwd++) {
    const side = narrow ? 0 : fwd;
    for (let lat = -side; lat <= side; lat++) {
      if (gap && fwd === 1 && lat === 0) continue;
      if (!narrow && fwd * fwd + lat * lat > limit) continue;
      const dx = fx * fwd - fy * lat, dy = fy * fwd + fx * lat, x = px + dx, y = py + dy;
      if (x < 0 || y < 0 || x >= f.width || y >= f.height) continue;
      if (clear(f.width, px, py, dx, dy, veil)) out[y * f.width + x]! |= bit;
    }
  }
}

export function lanternReach(s: GameState): number {
  const base = { hooded: 4, bullseye: 9, votive: 2, janus: 3 }[s.player.lantern];
  return Math.max(1, base + (s.player.relics.includes('far_lens') ? 3 : 0) + (s.player.relics.includes('blind_saint') ? 2 : 0) - (s.floor.omen === 'fog' ? 1 : 0));
}

/** Where the beam of the turning lamp points. */
export const lampDir = (f: Floor): Dir => (Math.floor(f.turn / LAMP_TURNS) & 3) as Dir;

/** Light as bits per tile. Zero means dark. `echo` adds lantern light held over from before the action. */
export function lightBits(s: GameState, echo?: Uint8Array | null, gutter = false): Uint8Array {
  const f = s.floor, p = s.player, out = new Uint8Array(f.tiles.length);
  fillOccluders(f, s.enemies);
  if (!gutter && p.shutterOpen && p.oil <= 0) {
    // The wick still glows: an empty lantern lights the one tile you face, so the dark is never a dead end.
    out[p.y * f.width + p.x]! |= LANTERN;
    const ember = (p.y + DY[p.dir]) * f.width + p.x + DX[p.dir];
    if (f.tiles[ember] !== 'wall' && f.tiles[ember] !== 'pillar') out[ember]! |= LANTERN;
  } else if (!gutter && p.shutterOpen) {
    const reach = lanternReach(s), has = (id: string): boolean => p.relics.includes(id);
    const veil = has('thin_veil') ? WALL | PILLAR : 7, gap = has('far_lens');
    out[p.y * f.width + p.x]! |= LANTERN;
    if (p.lantern === 'votive') {
      circle(out, f, p.x, p.y, reachSq(reach), LANTERN, veil);
      if (gap) out[(p.y + DY[p.dir]) * f.width + p.x + DX[p.dir]] = 0;
    } else {
      const narrow = p.lantern === 'bullseye';
      cone(out, f, p.x, p.y, p.dir, gap, reach, narrow, veil);
      if (p.lantern === 'janus' || (p.flags.mirror ?? 0) > 0) cone(out, f, p.x, p.y, ((p.dir + 2) & 3) as Dir, false, reach, narrow, veil);
    }
  }
  if (!gutter && echo) for (let i = 0; i < out.length; i++) out[i]! |= echo[i]! & LANTERN;
  const hearth = reachSq(BRAZIER_RADIUS + (p.relics.includes('cracked_halo') ? 1 : 0));
  for (const b of f.braziers) if (b.lit) circle(out, f, b.x, b.y, hearth, HEARTH, 7);
  for (const l of f.lights) circle(out, f, l.x, l.y, reachSq(l.radius), l.kind === 'flare' ? FLARE : GLOW, 7);
  if (f.lamp) cone(out, f, f.lamp.x, f.lamp.y, lampDir(f), false, LAMP_REACH, false, 7, SHINE);
  const quench = (): void => {
    for (const e of s.enemies) if (e.kind === 'eclipse') swallow(out, f, e.x, e.y, ECLIPSE_REACH_SQ);
    for (const d of f.darks) swallow(out, f, d.x, d.y, reachSq(d.radius));
  };
  quench();
  // A monstrance in light gives light, which may reach the next one. Darkness still unmakes it.
  let cold = s.enemies.filter((e) => e.kind === 'monstrance');
  while (cold.length) {
    const caught = cold.filter((e) => out[e.y * f.width + e.x]);
    if (!caught.length) break;
    for (const e of caught) circle(out, f, e.x, e.y, reachSq(MONSTRANCE_RADIUS), SHINE, 7);
    quench();
    cold = cold.filter((e) => !caught.includes(e));
  }
  return out;
}

/** Darkness unmakes every light but a flare. */
function swallow(out: Uint8Array, f: Floor, cx: number, cy: number, limit: number): void {
  const r = Math.floor(Math.sqrt(limit));
  for (let y = Math.max(0, cy - r); y <= Math.min(f.height - 1, cy + r); y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(f.width - 1, cx + r); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= limit) out[y * f.width + x]! &= FLARE;
    }
  }
}

/** The Drowned Sun, or the floor itself, turns the rule over: light frees and darkness holds. */
export const isInverted = (s: GameState): boolean => s.floor.rule === 'tide' || s.floor.boss && s.enemies.some((e) => e.kind === 'drownedSun' && e.data.tide === 1);

/** Stone: the blade does nothing and the creature can be shoved. */
export function isStoneIn(s: GameState, bits: Uint8Array, e: Enemy): boolean {
  // A keeper the bell has just woken is flesh for one turn, whatever falls on it.
  if (e.data.loose) return false;
  const here = bits[e.y * s.floor.width + e.x]!;
  // Hearth fire does not hold a snuffer.
  const lit = (e.kind === 'snuffer' ? here & ~HEARTH : here) !== 0;
  if (lit && (e.kind === 'saintA' || e.kind === 'saintB')) {
    const twin = s.enemies.find((o) => o !== e && (o.kind === 'saintA' || o.kind === 'saintB'));
    if (twin && bits[twin.y * s.floor.width + twin.x]) {
      const p = s.player, mine = (e.x - p.x) ** 2 + (e.y - p.y) ** 2, theirs = (twin.x - p.x) ** 2 + (twin.y - p.y) ** 2;
      return mine < theirs || (mine === theirs && e.id < twin.id);
    }
  }
  return lit !== isInverted(s);
}

/** Held: the creature will not act. Moths are the only kind that act while stone and rest while flesh. */
export const isHeldIn = (s: GameState, bits: Uint8Array, e: Enemy): boolean => (e.kind === 'moth') !== isStoneIn(s, bits, e);

export function toLightMap(bits: Uint8Array): LightMap {
  const lit = new Array<boolean>(bits.length), fromLantern = new Array<boolean>(bits.length);
  for (let i = 0; i < bits.length; i++) { lit[i] = bits[i] !== 0; fromLantern[i] = (bits[i]! & LANTERN) !== 0; }
  return { lit, fromLantern };
}
