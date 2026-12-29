import { expect, test } from 'vitest';
import { pairEffects, step } from '../../src/core/index';
import { E, move, scene, tool, wait, W } from './core-scene';

const none = { ambush: false, knife: false, salt: false, breath: false, candleOil: 0 };

test('the Cap readies an ambush once and the strike earns the Knife bonus', () => {
  const start = scene('######\n#.@r.#\n######', { tools: ['snuff'], relics: ['knife_dark', 'blind_saint'] });
  const snuff = tool(0, 2, 1);
  const setup = step(start, snuff);
  const original = structuredClone([start, setup]);
  expect(pairEffects(start, setup)).toEqual({ ...none, ambush: true });
  expect([start, setup]).toEqual(original);
  expect(pairEffects(start, step(start, tool(0, 4, 1)))).toEqual(none);
  const ready = setup.state;
  expect(pairEffects(ready, step(ready, snuff))).toEqual(none);
  const hit = step(ready, move(E));
  expect(pairEffects(ready, hit)).toEqual({ ...none, knife: true });
  expect(hit.state.enemies[0]!.hp).toBe(1);
});

test('only credits new darkness from this Cap after enemies and lights have settled', () => {
  const start = scene('######\n#.@..#\n######', { tools: ['snuff'], relics: ['knife_dark'] });
  const snuff = tool(0, 2, 1);
  start.player.shutterOpen = false;
  expect(pairEffects(start, step(start, snuff))).toEqual(none);
  start.player.shutterOpen = true;
  start.floor.lights.push({ id: start.nextId++, kind: 'flare', x: 2, y: 1, radius: 1, ttl: 2 });
  expect(pairEffects(start, step(start, snuff))).toEqual(none);
  // A fading flare uncovers an earlier pool. Another Cap changes nothing.
  start.floor.lights[0]!.ttl = 1;
  start.floor.darks.push({ id: start.nextId++, x: 2, y: 1, radius: 1, ttl: 2 });
  expect(pairEffects(start, step(start, snuff))).toEqual(none);
  const eclipse = scene('######\n#e@..#\n######', { tools: ['snuff'], relics: ['knife_dark'] });
  expect(pairEffects(eclipse, step(eclipse, snuff))).toEqual(none);
});

test('salt newly charges Held Breath, then one strike can spend it alongside the closed-shutter Knife', () => {
  const start = scene('#######\n#.r@..#\n#######', { tools: ['salt'], relics: ['held_breath', 'knife_dark'], open: false });
  const salt = tool(0, 4, 1);
  const setup = step(start, salt);
  expect(pairEffects(start, setup)).toEqual({ ...none, salt: true });
  const ready = setup.state;
  expect(pairEffects(ready, step(ready, salt))).toEqual(none);
  expect(pairEffects(ready, step(ready, wait))).toEqual(none);
  const hit = step(ready, move(W));
  expect(pairEffects(ready, hit)).toEqual({ ...none, knife: true, breath: true });
  expect(hit.state.enemies).toHaveLength(0);
});

test('Grave Candles report the capped oil gain before burning fuel and ignore unrelated triggers', () => {
  const start = scene('#####\n#b@.#\n#####', { tools: ['candle'], relics: ['tallow_hands', 'dripping_candle'] });
  const candle = tool(0, 3, 1);
  expect(pairEffects(start, step(start, move(W)))).toEqual(none);
  expect(pairEffects(start, step(start, wait))).toEqual(none);
  expect(pairEffects(start, step(start, tool(0, 1, 1)))).toEqual(none);
  expect(pairEffects(start, step(start, candle))).toEqual({ ...none, candleOil: 8 });
  start.player.oil = start.player.maxOil - 2;
  expect(pairEffects(start, step(start, candle))).toEqual({ ...none, candleOil: 2 });
  start.player.oil = start.player.maxOil;
  expect(pairEffects(start, step(start, candle))).toEqual(none);
});
