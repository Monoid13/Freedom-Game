import { expect, test } from 'vitest';
import { playRun } from '../../tools/bots';
import { LANTERNS } from './core-fuzzing';

test.each(LANTERNS)('the bots play whole runs without an illegal move: %s', (lantern) => {
  expect(playRun('naive', lantern, 'unit', 0, { depth: 1, width: 1 }).stalled).toBe(false);
  expect(playRun('lookahead', lantern, 'unit', 0, { depth: 2, width: 3 }).stalled).toBe(false);
}, 60_000);
