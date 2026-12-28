import { describe, expect, test } from 'vitest';
import { computeLight, legalActions, newRun, step, toolTargets, type Action, type GameState } from '../../src/core/index';
import { stream } from '../../src/core/rng';
import { anywhere, LANTERNS, must, randomAction } from './core-fuzzing';

describe('random play', () => {
  test.each([0, 15, 30, 45])('every legal action is accepted and every tool target is legal, starts from %i', (from) => {
    for (let k = from; k < from + 15; k++) {
      const s = anywhere(k, stream('legal', k));
      for (const a of legalActions(s)) must(step(s, a).ok, JSON.stringify(a));
      s.player.tools.forEach((_, slot) => {
        for (const target of toolTargets(s, slot)) must(step(s, { type: 'tool', slot, target }).ok, `tool ${slot}`);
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
      while (s.phase !== 'dead' && s.phase !== 'won') { s = step(s, randomAction(s, r)).state; must(++n < 6000, 'a run went on for ever'); }
    }
  });

  test('standing still always ends the run, even in the safest place with the best relics', () => {
    for (let k = 0; k < 20; k++) {
      let s = structuredClone(newRun({ seed: `still${k}`, lantern: 'votive' }).state), n = 0;
      s.player.relics = ['vesper_ward', 'paper_shroud', 'dripping_candle', 'slow_burn', 'quiet_shoes'];
      for (const b of s.floor.braziers) b.lit = true;
      while (s.phase === 'play') { s = step(s, { type: 'wait' }).state; must(++n < 400, 'standing still did not end'); }
      expect(s.phase).toBe('dead');
    }
  });
});

/**
 * Speed as a ratio, so that a busy machine slows both sides alike: a step with its light is weighed
 * against a round trip of the same state through JSON. It measures 5 to 8; the bound catches a step grown several times slower.
 */
test('a step is fast', () => {
  const states: GameState[] = [];
  for (let k = 0; k < 40; k++) states.push(anywhere(k, stream('speed', k)));
  const time = (work: (s: GameState) => void): number => { const t = process.hrtime.bigint(); for (let i = 0; i < 160; i++) work(states[i % 40]!); return Number(process.hrtime.bigint() - t); };
  const turn = (s: GameState): void => { step(s, { type: 'wait' }); computeLight(s); }, copy = (s: GameState): void => { JSON.parse(JSON.stringify(s)); };
  time(turn); time(copy);
  // Alternate the two and keep the best of each: a pause then spoils one sample, not the verdict.
  let a = Infinity, b = Infinity;
  for (let i = 0; i < 12; i++) { a = Math.min(a, time(turn)); b = Math.min(b, time(copy)); }
  expect(a / b).toBeLessThan(25);
});
