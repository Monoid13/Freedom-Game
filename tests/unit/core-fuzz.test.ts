import { describe, expect, test } from 'vitest';
import {
  computeLight, creatureStates, legalActions, newRun, previewAction, step, threatenedTiles, toolTargets, type Action, type GameState, type LanternId,
} from '../../src/core/index';
import { isSolvable, makeFloor, wraithCanEnter } from '../../src/core/gen';
import { OMENS, RELICS, TOOLS } from '../../src/core/data';
import { int, pick, stream, type Rng } from '../../src/core/rng';
import { playRun } from '../../tools/bots';

const LANTERNS: LanternId[] = ['hooded', 'bullseye', 'votive', 'janus'];

/** A run dropped at a random depth with random belongings, so every rule meets every other. */
function anywhere(k: number, r: Rng): GameState {
  const s = structuredClone(newRun({ seed: `fuzz${k}`, lantern: LANTERNS[k % 4]!, vigil: k % 9 }).state);
  const relics = Object.keys(RELICS).filter(() => int(r, 5) === 0), index = 1 + (k % 12);
  const made = makeFloor({ seed: s.seed, index, omen: index % 4 && index > 1 ? pick(r, Object.keys(OMENS)) : null, vigil: s.vigil, lantern: s.player.lantern, relics, locked: [], nextId: 1 });
  Object.assign(s, { floor: made.floor, enemies: made.enemies, nextId: made.nextId });
  Object.assign(s.player, { ...made.start, relics, hp: 30, maxHp: 30, ash: int(r, 30), tools: Object.keys(TOOLS).filter(() => int(r, 4) === 0).slice(0, 3).map((id) => ({ id, charges: 3, maxCharges: 3 })) });
  return s;
}

/** Half random, half pushing onwards, so that runs go deep. */
function randomAction(s: GameState, r: Rng): Action {
  const all = legalActions(s), moves = all.filter((a) => a.type === 'move');
  return moves.length && int(r, 2) ? pick(r, moves) : pick(r, all);
}

function check(s: GameState): void {
  const f = s.floor, w = f.width, seen = new Set<number>();
  const p = s.player.y * w + s.player.x;
  if (s.phase === 'play') expect(f.tiles[p]).toBe('floor');
  seen.add(p);
  for (const e of s.enemies) {
    const i = e.y * w + e.x;
    expect(seen.has(i), 'two bodies on one tile').toBe(false);
    seen.add(i);
    expect(e.hp).toBeGreaterThan(0);
    if (e.kind === 'wraith') expect(wraithCanEnter(f, e.x, e.y)).toBe(true);
    else expect(e.kind === 'moth' ? ['floor', 'pit'] : ['floor'], `${e.kind} on ${f.tiles[i]}`).toContain(f.tiles[i]);
    if (e.windup && e.kind !== 'snuffer') for (const v of e.windup.tiles) expect(v.x >= 0 && v.y >= 0 && v.x < w && v.y < f.height).toBe(true);
  }
  expect(new Set(s.enemies.map((e) => e.id)).size).toBe(s.enemies.length);
  expect(s.player.hp).toBeLessThanOrEqual(s.player.maxHp);
  expect(s.player.oil).toBeGreaterThanOrEqual(0);
  expect(s.player.oil).toBeLessThanOrEqual(s.player.maxOil);
  expect(s.player.ash).toBeGreaterThanOrEqual(0);
  expect(computeLight(s).lit).toHaveLength(f.tiles.length);
}

describe('random play', () => {
  test('300 random starts keep every invariant, and previews are the outcome', () => {
    for (let k = 0; k < 300; k++) {
      const r = stream('fuzz', k);
      let s = anywhere(k, r);
      for (let i = 0; i < 45 && s.phase !== 'dead' && s.phase !== 'won'; i++) {
        const a = randomAction(s, r), before = JSON.stringify(s), p = previewAction(s, a), one = step(s, a), two = step(JSON.parse(before) as GameState, a);
        expect(one.ok, JSON.stringify([a, one.events])).toBe(true);
        expect(JSON.stringify(s), 'input was mutated').toBe(before);
        const after = JSON.stringify(one.state);
        expect(JSON.stringify(two), 'a save and reload changed the future').toBe(JSON.stringify(one));
        expect(p.kills).toEqual(one.events.filter((e) => e.type === 'enemyDeath').map((e) => e.id));
        expect(p.damage).toBe(one.events.reduce((n, e) => n + (e.type === 'playerHurt' ? e.amount : 0), 0));
        expect(p.threatened).toEqual(threatenedTiles(one.state));
        // Those the preview calls held did nothing.
        for (const id of p.frozen) expect(one.events.some((e) => (e.type === 'enemyWindup' || e.type === 'enemyStrike') && e.id === id)).toBe(false);
        check(one.state);
        expect(JSON.stringify(one.state)).toBe(after);
        s = one.state;
      }
    }
  }, 120_000);

  test('every legal action is accepted and every tool target is legal', () => {
    for (let k = 0; k < 60; k++) {
      const s = anywhere(k, stream('legal', k));
      for (const a of legalActions(s)) expect(step(s, a).ok, JSON.stringify(a)).toBe(true);
      s.player.tools.forEach((_, slot) => {
        for (const target of toolTargets(s, slot)) expect(step(s, { type: 'tool', slot, target }).ok).toBe(true);
      });
      for (const bad of [{ type: 'tool', slot: 9 }, { type: 'choose', index: 0 }, { type: 'tool', slot: 0, target: { x: -1, y: 99 } }] as Action[]) {
        const r = step(s, bad);
        if (!r.ok) expect(r.state).toBe(s);
      }
    }
  });

  test('random runs from the start always end', () => {
    for (let k = 0; k < 120; k++) {
      const r = stream('end', k);
      let s = newRun({ seed: `end${k}`, lantern: LANTERNS[k % 4]!, vigil: k % 9 }).state, n = 0;
      while (s.phase !== 'dead' && s.phase !== 'won') { s = step(s, randomAction(s, r)).state; expect(++n).toBeLessThan(6000); }
    }
  });

  test('standing still always ends the run, even in the safest place with the best relics', () => {
    for (let k = 0; k < 20; k++) {
      let s = structuredClone(newRun({ seed: `still${k}`, lantern: 'votive' }).state), n = 0;
      s.player.relics = ['vesper_ward', 'paper_shroud', 'dripping_candle', 'slow_burn', 'quiet_shoes'];
      for (const b of s.floor.braziers) b.lit = true;
      while (s.phase === 'play') { s = step(s, { type: 'wait' }).state; expect(++n).toBeLessThan(400); }
      expect(s.phase).toBe('dead');
    }
  });
});

describe('generation', () => {
  test('600 seeds: every floor can be finished and starts fairly', () => {
    const names = new Set<string>();
    for (let k = 0; k < 600; k++) for (const index of [1 + (k % 12), 1 + ((k + 5) % 12)]) {
      const omens = [null, ...Object.keys(OMENS)], omen = index % 4 && index > 1 ? omens[k % omens.length]! : null;
      const { floor, enemies, start } = makeFloor({ seed: `gen${k}`, index, omen, vigil: k % 9, lantern: 'hooded', relics: [], locked: [], nextId: 1 });
      names.add(floor.name);
      expect(isSolvable(floor, start), `${floor.name} gen${k}`).toBe(true);
      expect(floor.braziers.length).toBeGreaterThanOrEqual(2);
      expect(floor.width).toBeLessThanOrEqual(13);
      expect(enemies.length).toBeGreaterThan(0);
      for (const e of enemies) expect(Math.abs(e.x - start.x) + Math.abs(e.y - start.y), 'too close').toBeGreaterThanOrEqual(3);
      const s = { ...newRun({ seed: 'g', lantern: 'hooded', vigil: k % 9 }).state, floor, enemies };
      s.player = { ...s.player, ...start };
      const first = step(s, { type: 'wait' });
      expect(first.state.player.hp, 'hurt on the first turn').toBe(s.player.hp);
      expect(Object.keys(creatureStates(s))).toHaveLength(enemies.length);
    }
    expect(names.size).toBe(27);
  });
});

test('the bots play whole runs without an illegal move', () => {
  for (const lantern of LANTERNS) {
    expect(playRun('naive', lantern, 'unit', 0, { depth: 1, width: 1 }).stalled).toBe(false);
    expect(playRun('lookahead', lantern, 'unit', 0, { depth: 2, width: 3 }).stalled).toBe(false);
  }
}, 60_000);

test('a step is fast', () => {
  const states: GameState[] = [];
  for (let k = 0; k < 60; k++) states.push(anywhere(k, stream('speed', k)));
  const spend = (): number => { const t = process.hrtime.bigint(); for (let i = 0; i < 3000; i++) { const s = states[i % 60]!; step(s, { type: 'wait' }); computeLight(s); } return Number(process.hrtime.bigint() - t) / 3e9; };
  spend();
  const ms = Math.min(spend(), spend(), spend());
  console.log(`step + computeLight: ${ms.toFixed(3)} ms`);
  expect(ms).toBeLessThan(1);
});
