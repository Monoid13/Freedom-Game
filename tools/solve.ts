/** Exhaustive search over a small floor: every state reachable by legal actions, with a filter on turns allowed. */
import { legalActions, step, type Action, type GameState, type StepResult } from '../src/core/index.ts';

/** What a creature remembers. The rules read a missing entry as 0, so both are the same state, in whatever order they were written. */
const memory = (data: Record<string, number>): string => Object.keys(data).filter((k) => data[k]).sort().map((k) => `${k}${data[k]}`).join();

/** Everything that can matter to the future, and nothing that only counts time. */
const key = (s: GameState): string => {
  const p = s.player, f = s.floor;
  return JSON.stringify([
    s.phase, f.index, p.x, p.y, p.dir, p.hp, p.shutterOpen, p.tools.map((t) => t.charges), p.flags.mirror ?? 0, p.flags.breath ?? 0, p.relics.includes('weathervane') ? p.flags.vane ?? 0 : 0,
    s.enemies.map((e) => [e.id - s.enemies[0]!.id, e.kind, e.x, e.y, e.dir, e.hp, e.windup, memory(e.data)]), f.braziers.map((b) => b.lit), f.stairsOpen,
    f.lights.map((l) => [l.x, l.y, l.ttl]), f.darks.map((d) => [d.x, d.y, d.ttl]), f.marks.map((m) => [m.x, m.y, m.ttl]),
  ]);
};

export interface Graph {
  /** How many states were seen; `complete` is false if the limit stopped the search. */
  states: number; complete: boolean; solutionLength: number | null; solution: Action[];
  /** Reachable states from which the floor can no longer be finished. */
  stuck: GameState[];
  /** How many different shortest solutions there are. */
  ways: number;
  /** Every state seen, by number: what it is, where each allowed action leads, and whether the end can still be reached. The start is 0. */
  nodes: GameState[]; next: number[][]; open: Set<number>;
}

/**
 * `allow` may forbid a turn; a forbidden turn is simply not taken. Leaving the floor or winning counts as solved.
 * The search is breadth first, so the solution is as short as can be. With `first` it stops at that depth,
 * and nothing further than `deep` actions from the start is followed on.
 */
export function explore(start: GameState, allow: (before: GameState, r: StepResult) => boolean = () => true, limit = 400_000, first = false, only: (a: Action) => boolean = () => true, deep = Infinity): Graph {
  const ids = new Map([[key(start), 0]]), states = [start], depth = [0], ways = [1], back: number[][] = [[]], from: { at: number; a: Action }[] = [{ at: -1, a: { type: 'wait' } }];
  const goals: number[] = [], next: number[][] = [];
  let i = 0, cut = false;
  for (; i < states.length && states.length < limit; i++) {
    const s = states[i]!;
    if (s.phase === 'dead') continue;
    if (s.phase !== 'play' || s.floor.index !== start.floor.index) { goals.push(i); continue; }
    // Every state one turn short of the first goal is expanded by now, so the ways are complete; finish this depth only.
    if (depth[i]! >= deep) { cut = true; continue; }
    if (first && goals.length) { if (depth[i]! > depth[goals[0]!]!) break; continue; }
    for (const a of legalActions(s)) {
      if (!only(a)) continue;
      const r = step(s, a);
      if (!allow(s, r)) continue;
      // A failed lesson restarts the floor: that is the start again.
      const restarted = r.events.some((e) => e.type === 'floorEnter') && r.state.floor.index === start.floor.index;
      const k = restarted ? key(start) : key(r.state);
      let j = ids.get(k);
      if (j === undefined) { j = states.length; ids.set(k, j); states.push(r.state); depth.push(depth[i]! + 1); ways.push(0); back.push([]); from.push({ at: i, a }); }
      if (depth[j] === depth[i]! + 1) ways[j]! += ways[i]!;
      back[j]!.push(i);
      (next[i] ??= []).push(j);
    }
  }
  const ok = new Set(goals), queue = [...goals];
  for (let q = 0; q < queue.length; q++) for (const p of back[queue[q]!]!) if (!ok.has(p)) { ok.add(p); queue.push(p); }
  const solution: Action[] = [];
  if (goals.length) for (let g = goals[0]!; from[g]!.at >= 0; g = from[g]!.at) solution.unshift(from[g]!.a);
  const best = goals.length ? depth[goals[0]!]! : null;
  return {
    nodes: states, next, open: ok, states: states.length, complete: goals.length > 0 && first ? true : i >= states.length && !cut, solutionLength: best, solution,
    stuck: first ? [] : states.filter((s, n) => s.phase !== 'dead' && !ok.has(n)), ways: goals.filter((g) => depth[g] === best).reduce((n, g) => n + ways[g]!, 0),
  };
}
