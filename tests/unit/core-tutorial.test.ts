import { describe, expect, test } from 'vitest';
import { creatureStates, legalActions, newRun, step, threatenedTiles, TUTORIAL, type Action, type Dir, type GameState, type StepResult } from '../../src/core/index';
import { makeTutorialFloor } from '../../src/core/tutorial';
import { stream } from '../../src/core/rng';
import { Compass, lookahead } from '../../tools/bots';
import { explore, type Graph } from '../../tools/solve';

function lesson(index: number): GameState {
  const s = newRun({ seed: 't', lantern: 'hooded', tutorial: true }).state;
  if (index === 1) return s;
  const made = makeTutorialFloor(index, 1);
  return { ...s, floor: made.floor, enemies: made.enemies, nextId: made.nextId, player: { ...s.player, x: made.start.x, y: made.start.y } };
}
/** Every state of a lesson, searched once and used by several tests. */
const whole = new Map<number, Graph>();
const explored = (index: number): Graph => { const g = whole.get(index) ?? explore(lesson(index)); whole.set(index, g); return g; };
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

/** The longest that the shortest way through each lesson may be. */
const most: Record<number, number> = { 1: 10, 2: 15, 3: 12, 4: 12 };

/** Someone who does what the text says and nothing clever. Every step must be legal and unhurt. */
class Pupil {
  s: GameState; done = false; actions: Action['type'][] = [];
  constructor(index: number) { this.s = lesson(index); }
  do(a: Action): StepResult {
    const r = step(this.s, a), left = r.events.some((e) => e.type === 'floorEnter' || (e.type === 'phase' && e.phase === 'won'));
    expect(r.ok, JSON.stringify(a)).toBe(true);
    expect(r.events.some((e) => e.type === 'playerHurt')).toBe(false);
    this.actions.push(a.type);
    if (left) { expect(r.state.floor.index).toBe(this.s.floor.index + 1); this.done = true; }
    this.s = r.state;
    return r;
  }
  walk(dir: Dir, n = 1): void { for (let i = 0; i < n; i++) this.do({ type: 'move', dir }); }
}
const N = 0, E = 1, S = 2, W = 3;
const literal: Record<number, (p: Pupil) => void> = {
  // "Walk towards the husk to hold it in your light. Step up into the alcove, walk into the brazier, and take the stair."
  1: (p) => {
    while (p.s.player.x < 7) p.walk(E);
    expect(creatureStates(p.s)[p.s.enemies[0]!.id]!.stone).toBe(true);
    p.walk(N);
    p.walk(N);
    expect(p.s.floor.braziers[0]!.lit).toBe(true);
    p.walk(E);
  },
  // "Close the shutter; when it comes to you in the dark, step into it." Then the brazier, then back to the stair.
  2: (p) => {
    p.do({ type: 'shutter' });
    for (let i = 0; i < 10 && p.s.enemies[0]!.x > p.s.player.x + 1; i++) p.do({ type: 'wait' });
    expect(p.do({ type: 'move', dir: E }).events).toContainEqual(expect.objectContaining({ type: 'enemyDeath', cause: 'strike' }));
    while (!p.s.floor.stairsOpen) p.walk(E);
    while (p.s.player.x > 4) p.walk(W);
    p.walk(S);
  },
  // "Shove the husk into the pit." Then round the pit to the brazier and the stair.
  3: (p) => {
    p.walk(E);
    expect(p.do({ type: 'move', dir: E }).events).toContainEqual(expect.objectContaining({ type: 'enemyDeath', cause: 'pit' }));
    p.walk(E);
    p.walk(N); p.walk(E, 3);
    expect(p.s.floor.stairsOpen).toBe(true);
    p.walk(S); p.walk(E, 3);
  },
  // "Shove the first husk between the moonlight and the second, then strike the second in its shadow."
  4: (p) => {
    p.walk(E);
    expect(p.do({ type: 'move', dir: E }).events).toContainEqual(expect.objectContaining({ type: 'shove' }));
    p.walk(E, 2); p.walk(S);
    expect(p.do({ type: 'move', dir: E }).events).toContainEqual(expect.objectContaining({ type: 'enemyDeath', cause: 'strike' }));
    while (!p.s.floor.stairsOpen) p.walk(E);
    p.walk(S);
  },
};

describe('tutorial', () => {
  test('has text for every floor', () => { expect(TUTORIAL).toHaveLength(5); });
  for (const index of [1, 2, 3, 4]) {
    test(`floor ${index} can be solved, never traps you, and cannot be passed without its lesson`, () => {
      const start = lesson(index), all = explored(index);
      expect(all.solutionLength).not.toBeNull();
      expect(all.stuck).toHaveLength(0);
      const denied = explore(start, without[index]);
      expect(denied.solutionLength).toBeNull();
    });
  }
  for (const index of [1, 2, 3, 4]) {
    test(`floor ${index} is short, and doing what its text says passes it`, () => {
      expect(explored(index).solutionLength).toBeLessThanOrEqual(most[index]!);
      const pupil = new Pupil(index);
      literal[index]!(pupil);
      expect(pupil.done).toBe(true);
      if (index === 1) expect(new Set(pupil.actions)).toEqual(new Set(['move']));
    });
  }
  test('in the first lesson a wrong step is forgiven or announced one turn ahead', () => {
    // From every state on the way, any first mistake: a blow never lands that was not shown before it.
    let s = lesson(1);
    for (const a of explored(1).solution) {
      for (const wrong of legalActions(s)) {
        for (let r = step(s, wrong), i = 0; i < 12; i++) {
          const before = r.state;
          r = step(before, { type: 'wait' });
          const back = r.events.some((e) => e.type === 'floorEnter');
          if (r.events.some((e) => e.type === 'playerHurt')) expect(threatenedTiles(before)).toContainEqual({ x: before.player.x, y: before.player.y });
          if (back || before.floor.index !== 1) break;
        }
        expect(step(s, wrong).events.some((e) => e.type === 'playerHurt') && !threatenedTiles(s).some((t) => t.x === s.player.x && t.y === s.player.y)).toBe(false);
      }
      s = step(s, a).state;
    }
  });
  test('the solutions chain into one tutorial that ends in victory, and floor 5 can be won', () => {
    let s = newRun({ seed: 't', lantern: 'hooded', tutorial: true }).state;
    for (const index of [1, 2, 3, 4]) {
      expect(s.floor.index).toBe(index);
      for (const a of explored(index).solution) s = step(s, a).state;
    }
    expect(s.floor.index).toBe(5);
    const compass = new Compass(), r = stream('t', 'bot');
    for (let i = 0; i < 300 && s.phase === 'play'; i++) s = step(s, lookahead(s, compass, r, { depth: 4, width: 6 })).state;
    expect(s).toMatchObject({ phase: 'won', tutorial: true });
  });
  test('standing in the dark on floor 5 fails: failing restarts it and never ends the run', () => {
    let s = lesson(5), restarts = 0;
    for (let i = 0; i < 60; i++) {
      const r = step(s, { type: s.player.shutterOpen ? 'shutter' : 'wait' });
      if (r.events.some((e) => e.type === 'floorEnter')) restarts++;
      s = r.state;
      expect(s.phase).toBe('play');
    }
    expect(restarts).toBeGreaterThan(0);
  });
});
