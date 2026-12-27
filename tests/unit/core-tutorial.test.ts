import { describe, expect, test } from 'vitest';
import { creatureStates, newRun, previewAction, step, TUTORIAL, type GameState, type StepResult } from '../../src/core/index';
import { makeTutorialFloor } from '../../src/core/tutorial';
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
  test('floor 5 can be solved', () => { expect(previewAction(lesson(5), { type: 'wait' }).ok).toBe(true); expect(step(lesson(5), { type: 'wait' }).ok).toBe(true); });
});
