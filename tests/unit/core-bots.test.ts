import { expect, test } from 'vitest';
import { completedFloor, playRun } from '../../tools/bots';
import { E, move, play, scene } from './core-scene';
import { LANTERNS } from './core-fuzzing';

test.each(LANTERNS)('the bots play whole runs without an illegal move: %s', (lantern) => {
  expect(playRun('naive', lantern, 'unit', 0, { depth: 1, width: 1 }).stalled).toBe(false);
  expect(playRun('lookahead', lantern, 'unit', 0, { depth: 2, width: 3 }).stalled).toBe(false);
}, 60_000);

test('a cold altar logs the old floor once, even when a keeper is next', () => {
  for (const index of [2, 3]) {
    const s = scene('####\n#@E#\n####', { index, vigil: 6, oil: 1 });
    Object.assign(s.floor, { stairsOpen: true, gatherings: 5, turn: 57 });
    const next = play(s, move(E)).s;
    expect(next.phase).toBe(index === 2 ? 'path' : 'play');
    expect(completedFloor(s, next)).toMatchObject({ floor: { index, turn: 57, gatherings: 5 }, player: { oil: 1 } });
    if (next.phase === 'path') expect(completedFloor(next, play(next, { type: 'choose', index: 0 }).s)).toBeNull();
  }
});
