import { expect, test } from 'vitest';
import { step, type Action, type GameState } from '../../src/core/index';
import { observePairs, pairReport } from '../../tools/pair-uses';
import { E, move, scene, tool, wait, W } from './core-scene';

function record(s: GameState, ...actions: Action[]) {
  const pair = observePairs();
  for (const a of actions) {
    const result = step(s, a);
    expect(result.ok).toBe(true);
    pair.watch(s, a, result);
    s = result.state;
  }
  return pair.counts;
}

test('only credits a Knife strike if the Cap supplied the darkness', () => {
  const start = scene('######\n#.@r.#\n######', { tools: ['snuff'], relics: ['knife_dark'] });
  const snuff = tool(0, 2, 1);
  expect(record(start, snuff, move(E)).knifeStrikes).toBe(1);
  expect(record(start, snuff).knifeStrikes).toBe(0);
  expect(record(start, tool(0, 4, 1), move(E)).knifeStrikes).toBe(0);
  start.player.shutterOpen = false;
  expect(record(start, snuff, move(E)).knifeStrikes).toBe(0);
  const eclipse = scene('######\n#e@r.#\n######', { tools: ['snuff'], relics: ['knife_dark'] });
  expect(record(eclipse, snuff, move(E)).knifeStrikes).toBe(0);
});

test('separates new Salt charges from strikes and waits that would charge the blade anyway', () => {
  const start = scene('#######\n#.r@..#\n#######', { tools: ['salt'], relics: ['held_breath'] });
  const salt = tool(0, 4, 1);
  expect(record(start, salt, move(W))).toMatchObject({ saltCharges: 1, saltStrikes: 1 });
  expect(record(start, wait, salt, move(W))).toMatchObject({ saltCharges: 0, saltStrikes: 0 });
  expect(record(start, salt, wait, move(W))).toMatchObject({ saltCharges: 1, saltStrikes: 0 });
});

test('credits oil actually returned by Grave Candles before burning fuel, excluding braziers and passive candles', () => {
  const start = scene('#####\n#b@.#\n#####', { tools: ['candle'], relics: ['tallow_hands', 'dripping_candle'] });
  const candle = tool(0, 3, 1);
  expect(record(start, move(W), wait)).toMatchObject({ candles: 0, oil: 0 });
  start.player.oil = start.player.maxOil - 2;
  const first = record(start, candle, candle);
  expect(first).toMatchObject({ candles: 2, oil: 3 });
  start.player.oil = start.player.maxOil;
  const full = record(start, candle);
  expect(full).toMatchObject({ candles: 0, oil: 0 });
  expect(pairReport(['candle', 'tallow_hands'], [first, full])).toBe('Candles returning oil 2 in 1/2 runs, oil gained 3');
  expect(pairReport(['candle'], [first])).toBe('');
});
