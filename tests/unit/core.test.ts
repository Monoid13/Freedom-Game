import { expect, test } from 'vitest';
import { legalActions, newRun, previewAction, step } from '../../src/core/index';

test('a new run is playable and a preview matches the step', () => {
  let s = newRun({ seed: 'slice', lantern: 'hooded' }).state;
  for (let i = 0; i < 12 && s.phase === 'play'; i++) {
    const a = legalActions(s)[i % 3]!, before = JSON.stringify(s), p = previewAction(s, a), r = step(s, a);
    expect(r.ok).toBe(true);
    expect(JSON.stringify(s)).toBe(before);
    expect(p.damage).toBe(s.player.hp - r.state.player.hp);
    s = r.state;
  }
});
