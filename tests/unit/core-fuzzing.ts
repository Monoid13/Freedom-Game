/** Random play for the fuzz tests. Checks throw plain errors: thousands of matcher calls would cost more than the game. */
import {
  computeLight, legalActions, newRun, previewAction, step, threatenedTiles, type Action, type GameState, type LanternId,
} from '../../src/core/index';
import { makeFloor, wraithCanEnter } from '../../src/core/gen';
import { OMENS, RELICS, TOOLS } from '../../src/core/data';
import { int, pick, stream, type Rng } from '../../src/core/rng';

export const LANTERNS: LanternId[] = ['hooded', 'bullseye', 'votive', 'janus'];

/** A run dropped at a random depth with random belongings, so every rule meets every other. */
export function anywhere(k: number, r: Rng): GameState {
  const s = structuredClone(newRun({ seed: `fuzz${k}`, lantern: LANTERNS[k % 4]!, vigil: k % 9 }).state);
  const relics = Object.keys(RELICS).filter(() => int(r, 5) === 0), index = 1 + (k % 12);
  const made = makeFloor({ seed: s.seed, index, omen: index % 4 && index > 1 ? pick(r, Object.keys(OMENS)) : null, vigil: s.vigil, lantern: s.player.lantern, relics, locked: [], nextId: 1 });
  Object.assign(s, { floor: made.floor, enemies: made.enemies, nextId: made.nextId });
  Object.assign(s.player, { ...made.start, relics, hp: 30, maxHp: 30, ash: int(r, 30), tools: Object.keys(TOOLS).filter(() => int(r, 4) === 0).slice(0, 3).map((id) => ({ id, charges: 3, maxCharges: 3 })) });
  return s;
}

/** Half random, half pushing onwards, so that runs go deep. */
export function randomAction(s: GameState, r: Rng): Action {
  const all = legalActions(s), moves = all.filter((a) => a.type === 'move');
  return moves.length && int(r, 2) ? pick(r, moves) : pick(r, all);
}

export function must(ok: boolean, what: string): void { if (!ok) throw new Error(what); }
const same = (a: unknown, b: unknown, what: string): void => must(JSON.stringify(a) === JSON.stringify(b), what);

function check(s: GameState): void {
  const f = s.floor, w = f.width, seen = new Set<number>(), p = s.player, here = p.y * w + p.x;
  if (s.phase === 'play') must(f.tiles[here] === 'floor', 'the player stands on floor');
  seen.add(here);
  for (const e of s.enemies) {
    const i = e.y * w + e.x, t = f.tiles[i]!;
    must(!seen.has(i), 'two bodies on one tile');
    seen.add(i);
    must(e.hp > 0, 'the dead are gone');
    must(e.kind === 'wraith' ? wraithCanEnter(f, e.x, e.y) : t === 'floor' || (e.kind === 'moth' && t === 'pit'), `${e.kind} on ${t}`);
    if (e.windup && e.kind !== 'snuffer') for (const v of e.windup.tiles) must(v.x >= 0 && v.y >= 0 && v.x < w && v.y < f.height, 'wind-up off the map');
  }
  must(new Set(s.enemies.map((e) => e.id)).size === s.enemies.length, 'ids are unique');
  must(p.hp <= p.maxHp && p.oil >= 0 && p.oil <= p.maxOil && p.ash >= 0, 'hearts, oil and ash stay in bounds');
  must(computeLight(s).lit.length === f.tiles.length, 'light covers the floor');
}

/** Plays random legal actions from random states: determinism, purity, save and reload, preview = outcome, valid states. */
export function fuzz(from: number, to: number, turns = 45): void {
  for (let k = from; k < to; k++) {
    const r = stream('fuzz', k);
    let s = anywhere(k, r);
    for (let i = 0; i < turns && s.phase !== 'dead' && s.phase !== 'won'; i++) {
      const a = randomAction(s, r), before = JSON.stringify(s), p = previewAction(s, a), one = step(s, a), two = step(JSON.parse(before) as GameState, a), where = `seed ${k} turn ${i} ${JSON.stringify(a)}: `;
      must(one.ok, `${where}a legal action was refused`);
      must(JSON.stringify(s) === before, `${where}input was mutated`);
      same(two, one, `${where}a save and reload changed the future`);
      same(p.kills, one.events.filter((e) => e.type === 'enemyDeath').map((e) => e.id), `${where}preview kills`);
      must(p.damage === one.events.reduce((n, e) => n + (e.type === 'playerHurt' ? e.amount : 0), 0), `${where}preview damage`);
      same(p.threatened, threatenedTiles(one.state), `${where}preview threat`);
      for (const id of p.frozen) must(!one.events.some((e) => (e.type === 'enemyWindup' || e.type === 'enemyStrike') && e.id === id), `${where}held creature acted`);
      try { check(one.state); } catch (e) { throw new Error(where + (e as Error).message, { cause: e }); }
      s = one.state;
    }
  }
}
