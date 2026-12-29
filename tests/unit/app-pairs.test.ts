import { expect, test } from 'vitest';
import { forecast } from '../../src/app/telling';
import { step, type Action, type GameState } from '../../src/core/index';
import { E, move, scene, tool, wait, W } from './core-scene';

const words = (s: GameState, action: Action) => forecast(s, action).phrases.map((p) => p.text);

test('aiming the Cap shows where the Knife will be ready, after the danger', () => {
  const s = scene('######\n#.@r.#\n######', { tools: ['snuff'], relics: ['knife_dark', 'blind_saint'] });
  const here = tool(0, 2, 1);
  const f = forecast(s, here);
  expect(f.phrases.map((p) => p.tone)).toEqual(['free', 'bad', 'good']);
  expect(f.phrases.at(-1)?.text).toBe('Knife adds 1 damage here.');
  expect(words(step(s, here).state, move(E))).toContain('Knife adds 1 damage.');
  const beyond = tool(0, 4, 1);
  expect(words(s, beyond).join(' ')).not.toMatch(/Knife/);
  expect(words(step(s, beyond).state, move(E)).join(' ')).not.toMatch(/Knife/);
});

test('Salt previews a fresh charge and the following strike counts the bonus once', () => {
  const s = scene('#######\n#.r@..#\n#######', { tools: ['salt'], relics: ['held_breath'] });
  const salt = tool(0, 4, 1);
  expect(words(s, salt)).toContain('Held Breath charges.');
  expect(words(step(s, wait).state, salt)).not.toContain('Held Breath charges.');
  const ready = step(s, salt).state;
  expect(words(ready, move(W))).toContain('Held Breath adds 1 damage.');
  expect(words(step(ready, move(W)).state, move(W)).join(' ')).not.toMatch(/Breath/);
});

test('two strike bonuses share one line and keep the kill visible', () => {
  const s = scene('#######\n#.r@..#\n#######', { tools: ['salt'], relics: ['held_breath', 'knife_dark'], open: false });
  const ready = step(s, tool(0, 4, 1)).state;
  expect(words(ready, move(W))).toEqual(['The bellringer is killed.', 'Knife and Breath add 2 damage.']);
  expect(step(ready, move(W)).state.enemies).toHaveLength(0);
});

test('the Candle names only oil that fits in the lantern before the turn burns fuel', () => {
  const s = scene('#####\n#@..#\n#####', { tools: ['candle'], relics: ['tallow_hands'] });
  const candle = tool(0, 2, 1);
  s.player.oil = s.player.maxOil - 2;
  expect(words(s, candle)).toContain('Tallow Hands give 2 oil.');
  expect(step(s, candle).state.player.oil).toBe(s.player.maxOil - 1);
  const full = { ...s, player: { ...s.player, oil: s.player.maxOil } };
  expect(words(full, candle).join(' ')).not.toMatch(/oil/);
});

test('a bonus never displaces a warning or competes with a fatal blow', () => {
  const s = scene('#######\n#..h..#\n#.h@..#\n#######', { tools: ['salt'], relics: ['held_breath'] });
  s.enemies[0]!.windup = { tiles: [{ x: 3, y: 2 }], damage: 1 };
  const salt = tool(0, 4, 2);
  expect(step(s, salt).state.player.flags.breath).toBe(1);
  expect(forecast(s, salt).phrases.map((p) => p.tone)).toEqual(['bad', 'bad', 'free']);
  const last = { ...s, player: { ...s.player, hp: 1 } };
  expect(words(last, salt)).toEqual(['You die.']);
});
