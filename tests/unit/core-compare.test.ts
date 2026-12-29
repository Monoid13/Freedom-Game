import { expect, test } from 'vitest';
import { compare } from '../../tools/compare';

const run = { bot: 'lookahead', lantern: 'hooded', seed: 'nave0', won: true };

test('pairs across worker completion order and keeps bots separate', () => {
  const left = [run, { ...run, lantern: 'janus' }, { ...run, seed: 'nave1', won: false },
    { ...run, seed: 'nave1', lantern: 'janus', won: false }, { ...run, bot: 'learner' }];
  const right = left.map((row, i) => ({ ...row, won: i === 0 || i === 2 })).reverse();
  expect(compare(left, right, 5)).toEqual([
    { bot: 'learner', pairs: 1, seeds: 1, both: 0, leftOnly: 1, rightOnly: 0, neither: 0, change: -100, error: null },
    // One seed drops fifty points and the other gains fifty.
    { bot: 'lookahead', pairs: 4, seeds: 2, both: 1, leftOnly: 1, rightOnly: 1, neither: 1, change: 0, error: 50 },
  ]);
});

test('refuses missing, repeated or incomplete observations on either side', () => {
  expect(() => compare([], [])).toThrow(/nonempty/);
  expect(() => compare([run], [run], 2)).toThrow(/Expected 2/);
  expect(() => compare([run], [run, { ...run, seed: 'nave1' }])).toThrow(/Unequal/);
  for (const mismatch of [{ seed: 'nave1' }, { bot: 'learner' }, { lantern: 'janus' }]) {
    expect(() => compare([run], [{ ...run, ...mismatch }])).toThrow(/Missing/);
  }
  expect(() => compare([run, run], [run])).toThrow(/Duplicate/);
  expect(() => compare([run], [run, run])).toThrow(/Duplicate/);
  const partial = [run, { ...run, seed: 'nave1', lantern: 'janus' }];
  expect(() => compare(partial, partial)).toThrow(/Incomplete/);
  expect(() => compare([{ ...run, won: 'false' }], [run])).toThrow(/Invalid/);
  expect(() => compare([run], [{ ...run, stalled: true }])).toThrow(/Stalled/);
});
