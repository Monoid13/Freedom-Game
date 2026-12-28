/**
 * node tools/measure.ts : how hard is each station for someone who cannot see the answer?
 *   ways     different shortest answers                     choices  actions to weigh at each step of the answer
 *   traps    share of the states within par of the start from which the station can no longer be finished
 *   tempting steps along the answer at which the greedy move leads into such a state
 *   random   actions a random player needs on average, starting again after a fall or 4 x par actions
 *   greedy   the same for a player who takes what brings the goal nearer, and one time in three anything
 * Difficulty is the mean of the two players' needs in doublings, plus the weight of the traps.
 */
import { newStation, STATIONS, type GameState } from '../src/core/index.ts';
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

/**
 * Expected number of actions until the end is reached, exactly: the odds of every state are carried forward step by step.
 * A player gives up a try after a fall or after four times par, and starts again. `lead` is the weight of the tempting move.
 */
function effort(g: Graph, lead: number): number {
  const n = g.nodes.length, patience = 4 * g.solutionLength!, best = new Int32Array(n).fill(-1);
  let now = new Float64Array(n), won = 0, spent = 0;
  now[0] = 1;
  for (let t = 0; t < patience; t++) {
    const then = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const p = now[i]!, to = g.next[i];
      if (!p || !to?.length) continue;
      spent += p;
      if (lead) { if (best[i]! < 0) best[i] = tempted(g, i); then[best[i]!]! += p * lead; }
      for (const j of to) then[j]! += p * (1 - lead) / to.length;
    }
    for (let i = 0; i < n; i++) if (then[i] && g.nodes[i]!.phase === 'won') { won += then[i]!; then[i] = 0; }
    now = then;
  }
  return Math.round(spent / won);
}

export function measure(start: GameState): Measure {
  const g = explore(start, undefined, 90_000), par = g.solutionLength!;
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
  const random = effort(g, 0), greedy = effort(g, 2 / 3);
  const traps = alive.filter((i) => !g.open.has(i)).length / alive.length;
  return { par, ways: g.ways, choices: choices / par, traps, tempting, random, greedy, states: g.states, difficulty: (Math.log2(random) + Math.log2(greedy)) / 2 + 3 * traps };
}

if (process.argv[1]?.endsWith('measure.ts')) {
  STATIONS.forEach((info, i) => {
    const m = measure(newStation(i).state);
    console.log(`${String(i + 1).padStart(2)} ${info.title.padEnd(26)} par ${m.par}/${info.par} ways ${m.ways} choices ${m.choices.toFixed(1)} traps ${(100 * m.traps).toFixed(0)}% tempting ${m.tempting} random ${m.random} greedy ${m.greedy} -> ${m.difficulty.toFixed(1)}`);
  });
}
