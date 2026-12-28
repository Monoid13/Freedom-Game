import { describe, expect, test } from 'vitest';
import { creatureStates, newRun, step, TUTORIAL, type GameState, type StepResult } from '../../src/core/index';
import { makeTutorialFloor } from '../../src/core/tutorial';
import { stream } from '../../src/core/rng';
import { Compass, lookahead } from '../../tools/bots';
import { explore } from '../../tools/solve';

function lesson(index: number): GameState {
  const s = newRun({ seed: 't', lantern: 'hooded', tutorial: true }).state;
  if (index === 1) return s;
  const made = makeTutorialFloor(index, 1);
  return { ...s, floor: made.floor, enemies: made.enemies, nextId: made.nextId, player: { ...s.player, x: made.start.x, y: made.start.y } };
}
const died = (r: StepResult, cause: string): boolean => r.events.some((e) => e.type === 'enemyDeath' && e.cause === cause);
/** Was anything held during the creatures' half of this turn? */
const holds = (s: GameState, r: StepResult): boolean => s.enemies.some((e) => creatureStates(s)[e.id]!.held && r.state.enemies.some((o) => o.id === e.id));

const without: Record<number, (s: GameState, r: StepResult) => boolean> = {
  1: (s, r) => !holds(s, r) && Object.values(creatureStates(r.state)).every((c) => !c.held),
  2: (_, r) => !died(r, 'strike'),
  3: (_, r) => !died(r, 'pit'),
  // Without the first husk's shadow the second is lit for ever, so it can only die once that shadow falls on it.
  4: (_, r) => { const [a, b] = r.state.enemies; return !(a && b && a.x === 5 && a.y === 2); },
};

describe('tutorial', () => {
  test('has text for every floor', () => { expect(TUTORIAL).toHaveLength(5); });
  for (const index of [1, 2, 3, 4]) {
    test(`floor ${index} can be solved, never traps you, and cannot be passed without its lesson`, () => {
      const start = lesson(index), all = explore(start);
      expect(all.solutionLength).not.toBeNull();
      expect(all.stuck).toHaveLength(0);
      const denied = explore(start, without[index]);
      expect(denied.solutionLength).toBeNull();
    });
  }
  test('each lesson is short, and the first asks for steps alone', () => {
    const most: Record<number, number> = { 1: 10, 2: 15, 3: 12, 4: 12 };
    for (const index of [1, 2, 3, 4]) expect(explore(lesson(index), undefined, 400_000, true).solutionLength, `lesson ${index}`).toBeLessThanOrEqual(most[index]!);
    // Do what the text says, with nothing but steps.
    const plain = explore(lesson(1), undefined, 400_000, true, (a) => a.type === 'move' || a.type === 'wait');
    expect(plain.solutionLength).toBe(explore(lesson(1), undefined, 400_000, true).solutionLength);
  });
  test('the solutions chain into one tutorial that ends in victory, and floor 5 can be won', () => {
    let s = newRun({ seed: 't', lantern: 'hooded', tutorial: true }).state;
    for (const index of [1, 2, 3, 4]) {
      expect(s.floor.index).toBe(index);
      for (const a of explore(s).solution) s = step(s, a).state;
    }
    expect(s.floor.index).toBe(5);
    const compass = new Compass(), r = stream('t', 'bot');
    for (let i = 0; i < 300 && s.phase === 'play'; i++) s = step(s, lookahead(s, compass, r, { depth: 4, width: 6 })).state;
    expect(s).toMatchObject({ phase: 'won', tutorial: true });
  });
  test('walking straight through floor 5 fails: failing restarts it and never ends the run', () => {
    let s = lesson(5), restarts = 0;
    for (let i = 0; i < 60; i++) {
      const r = step(s, { type: 'wait' });
      if (r.events.some((e) => e.type === 'floorEnter')) restarts++;
      s = r.state;
      expect(s.phase).toBe('play');
    }
    expect(restarts).toBeGreaterThan(0);
  });
});
