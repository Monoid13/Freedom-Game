import { describe, expect, test } from 'vitest';
import { creatureStates, newRun, step } from '../../src/core/index';
import { CROWD } from '../../src/core/config';
import { OMENS } from '../../src/core/data';
import { isSolvable, makeFloor } from '../../src/core/gen';

describe('generation', () => {
  const names = new Set<string>();
  test.each([0, 150, 300, 450])('600 seeds: every floor can be finished and starts fairly, seeds from %i', (from) => {
    for (let k = from; k < from + 150; k++) for (const index of [1 + (k % 12), 1 + ((k + 5) % 12)]) {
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
  });
  test('and every room was among them', () => {
    expect(names.size).toBe(39);
  });
  test('a floor never opens with a crowd, whatever is added to it', () => {
    for (let index = 1; index <= 11; index++) {
      for (const omen of ['', ...Object.keys(OMENS)]) {
        for (let i = 0; i < 4; i++) {
          const { enemies } = makeFloor({ seed: `crowd${i}`, index, omen: omen || null, vigil: 8, lantern: 'hooded', relics: ['crow_tithe'], locked: [], nextId: 1 });
          expect(enemies.length).toBeLessThanOrEqual(CROWD);
          if (omen === 'pilgrim' && index % 4) expect(enemies.length).toBeGreaterThanOrEqual(5);
        }
      }
    }
  });
});
