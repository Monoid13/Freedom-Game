/** Exhaustive search over a small floor: every state reachable by legal actions, with a filter on turns allowed. */
import { legalActions, step, type Action, type GameState, type StepResult } from '../src/core/index.ts';

const key = (s: GameState): string => JSON.stringify([
  s.phase, s.floor.index, s.player.x, s.player.y, s.player.dir, s.player.hp, s.player.shutterOpen,
  s.enemies.map((e) => [e.id - s.enemies[0]!.id, e.kind, e.x, e.y, e.dir, e.hp, e.windup, e.data]), s.floor.braziers.map((b) => b.lit), s.floor.stairsOpen,
]);

export interface Graph { states: number; solutionLength: number | null; stuck: GameState[]; solution: Action[] }

/** `allow` may forbid a turn; a forbidden turn is simply not taken. Leaving the floor counts as solved. */
export function explore(start: GameState, allow: (before: GameState, r: StepResult) => boolean = () => true, limit = 400_000): Graph {
  const ids = new Map([[key(start), 0]]), states = [start], depth = [0], back: number[][] = [[]], from: { at: number; a: Action }[] = [{ at: -1, a: { type: 'wait' } }];
  const goals: number[] = [];
  for (let i = 0; i < states.length && states.length < limit; i++) {
    const s = states[i]!;
    if (s.phase !== 'play' || s.floor.index !== start.floor.index) { goals.push(i); continue; }
    for (const a of legalActions(s)) {
      const r = step(s, a);
      if (!allow(s, r)) continue;
      // A failed lesson restarts the floor: that is the start again.
      const restarted = r.events.some((e) => e.type === 'floorEnter') && r.state.floor.index === start.floor.index;
      const k = restarted ? key(start) : key(r.state);
      let j = ids.get(k);
      if (j === undefined) { j = states.length; ids.set(k, j); states.push(r.state); depth.push(depth[i]! + 1); back.push([]); from.push({ at: i, a }); }
      back[j]!.push(i);
    }
  }
  const ok = new Set(goals), queue = [...goals];
  for (let q = 0; q < queue.length; q++) for (const p of back[queue[q]!]!) if (!ok.has(p)) { ok.add(p); queue.push(p); }
  const solution: Action[] = [];
  if (goals.length) for (let i = goals[0]!; from[i]!.at >= 0; i = from[i]!.at) solution.unshift(from[i]!.a);
  return { states: states.length, solutionLength: goals.length ? depth[goals[0]!]! : null, stuck: states.filter((_, i) => !ok.has(i)), solution };
}
