/**
 * node tools/measure.ts : how hard is each station for someone who cannot see the answer?
 *   ways     different shortest answers                     choices  actions to weigh at each step of the answer
 *   traps    share of the states within par of the start from which the station can no longer be finished
 *   tempting steps along the answer at which the greedy move leads into such a state
 *   random   actions a random player needs, starting again after a fall or 4 x par actions (median of 200)
 *   greedy   the same for a player who takes what brings the goal nearer, and one time in three anything
 * Difficulty is the mean of the two players' needs in doublings, plus the weight of the traps.
 */
import { newStation, STATIONS, type GameState } from '../src/core/index.ts';
import { int, pick, stream } from '../src/core/rng.ts';
import { explore, type Graph } from './solve.ts';

export interface Measure { par: number; ways: number; choices: number; traps: number; tempting: number; random: number; greedy: number; difficulty: number; states: number }

/** What the eye sees: fewer creatures, more fire, a shorter way to the stair. Falling counts as worst. */
function looks(s: GameState): number {
  if (s.phase === 'won') return 1000;
  if (s.phase === 'dead') return -1000;
  const f = s.floor, p = s.player, near = (v: { x: number; y: number }): number => Math.abs(v.x - p.x) + Math.abs(v.y - p.y);
  if (s.goal === 'stair') return -near(f.stairs);
  if (s.goal === 'light') return 20 * f.braziers.filter((b) => b.lit).length - Math.min(...f.braziers.filter((b) => !b.lit).map(near), 20);
  return -20 * s.enemies.length - Math.min(...s.enemies.map(near), 20);
}

/** The best looking of the moves, first come first served. */
function tempted(g: Graph, at: number): number {
  let best = g.next[at]![0]!, score = -Infinity;
  for (const j of g.next[at]!) { const v = looks(g.nodes[j]!); if (v > score && j !== at) { score = v; best = j; } }
  return best;
}

/** Median number of actions until the end is reached. A player gives up a try after a fall or after four times par. */
function effort(g: Graph, choose: (at: number) => number, most = 200_000): number {
  const need: number[] = [], patience = 4 * g.solutionLength!;
  for (let n = 0; n < 200; n++) {
    let total = 0, at = 0, here = 0;
    while (g.nodes[at]!.phase !== 'won' && total < most) {
      if (!g.next[at]?.length || here >= patience) { at = 0; here = 0; continue; }
      at = choose(at);
      total++; here++;
    }
    need.push(total);
    if (n === 20 && need.every((x) => x >= most)) return most;
  }
  return need.sort((a, b) => a - b)[100]!;
}

export function measure(start: GameState, seed = 'measure'): Measure {
  const g = explore(start, undefined, 90_000), r = stream(seed, 'players'), par = g.solutionLength!;
  // A very large station is searched only so far: what lies beyond counts as open, and a player who gets there starts again.
  if (!g.complete) g.nodes.forEach((s, i) => { if (s.phase === 'play' && !g.next[i]) g.open.add(i); });
  const depth = new Map([[0, 0]]), queue = [0];
  for (const i of queue) if (depth.get(i)! < par) for (const j of g.next[i] ?? []) if (!depth.has(j)) { depth.set(j, depth.get(i)! + 1); queue.push(j); }
  const alive = queue.filter((i) => g.nodes[i]!.phase === 'play');
  // Along one shortest answer.
  let at = 0, choices = 0, tempting = 0;
  const left = new Map<number, number>(), back = new Map<number, number[]>();
  g.next.forEach((l, i) => l.forEach((j) => { const b = back.get(j); if (b) b.push(i); else back.set(j, [i]); }));
  const ends = g.nodes.flatMap((s, i) => (s.phase === 'won' ? [i] : []));
  ends.forEach((i) => left.set(i, 0));
  for (const i of ends) for (const b of back.get(i) ?? []) if (!left.has(b)) { left.set(b, left.get(i)! + 1); ends.push(b); }
  while (left.get(at)! > 0) {
    choices += new Set(g.next[at]).size;
    const t = tempted(g, at);
    if (!g.open.has(t)) tempting++;
    at = g.next[at]!.reduce((a, b) => ((left.get(b) ?? 1e9) < (left.get(a) ?? 1e9) ? b : a));
  }
  const random = effort(g, (i) => pick(r, g.next[i]!)), greedy = effort(g, (i) => (int(r, 3) ? tempted(g, i) : pick(r, g.next[i]!)));
  const traps = alive.filter((i) => !g.open.has(i)).length / alive.length;
  return { par, ways: g.ways, choices: choices / par, traps, tempting, random, greedy, states: g.states, difficulty: (Math.log2(random) + Math.log2(greedy)) / 2 + 3 * traps };
}

if (process.argv[1]?.endsWith('measure.ts')) {
  STATIONS.forEach((info, i) => {
    const m = measure(newStation(i).state);
    console.log(`${String(i + 1).padStart(2)} ${info.title.padEnd(26)} par ${m.par}/${info.par} ways ${m.ways} choices ${m.choices.toFixed(1)} traps ${(100 * m.traps).toFixed(0)}% tempting ${m.tempting} random ${m.random} greedy ${m.greedy} -> ${m.difficulty.toFixed(1)}`);
  });
}
