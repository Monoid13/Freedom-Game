/**
 * node tools/relics.ts [runs per lantern] [seed] [id,id+id...]
 * What is a relic or a tool worth? The learner plays the same seeds with nothing and with one of them (or several, joined by +) given at the start.
 * Prints the gain in floors and in wins, with the standard error of the paired difference, the gain in floors with each lantern,
 * the share of actions with a tool use or relic trigger, and how often each equipped pair earned its bonus.
 */
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { RELICS, TOOLS, type Action, type GameState, type LanternId, type StepResult } from '../src/core/index.ts';
import { playRun } from './bots.ts';
import { observePairs, pairReport, type PairCounts } from './pair-uses.ts';

const LANTERNS: LanternId[] = ['hooded', 'bullseye', 'votive', 'janus'];
interface Job { gift: string; runs: number; seed: string }
interface Result { gift: string; floors: number[]; wins: number[]; uses: number; pairs: string }

function play({ gift, runs, seed }: Job): Result {
  const ids = gift.split('+'), relics = ids.filter((id) => RELICS[id]), tools = ids.filter((id) => TOOLS[id]);
  let turns = 0, uses = 0;
  const pairs: PairCounts[] = [];
  const logs = LANTERNS.flatMap((l) => Array.from({ length: runs }, (_, i) => {
    const pair = observePairs();
    const watch = (before: GameState, a: Action, r: StepResult): void => {
      turns++;
      if (r.events.some((e) => e.type === 'relicTrigger' && relics.includes(e.id) || e.type === 'tool' && tools.includes(e.id))) uses++;
      if (ids.length > 1) pair.watch(before, a, r);
    };
    const log = playRun('learner', l, `${seed}${i}`, 0, { depth: 2, width: 4 }, watch, 4000, { relics, tools });
    pairs.push(pair.counts);
    return log;
  }));
  return { gift, floors: logs.map((l) => l.floor + (l.won ? 1 : 0)), wins: logs.map((l) => (l.won ? 1 : 0)), uses: (100 * uses) / turns, pairs: pairReport(ids, pairs) };
}

if (!isMainThread) parentPort!.on('message', (j: Job) => parentPort!.postMessage(play(j)));
else {
  const runs = Number(process.argv[2] ?? 40), seed = process.argv[3] ?? 'relic', jobs = ['', ...(process.argv[4]?.split(',') ?? [...Object.keys(RELICS), ...Object.keys(TOOLS)])].map((gift) => ({ gift, runs, seed }));
  const results: Result[] = [];
  await Promise.all([0, 1].map(() => new Promise<void>((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url)), feed = (): void => { const j = jobs.shift(); if (j) w.postMessage(j); else { void w.terminate(); resolve(); } };
    w.on('message', (r: Result) => { results.push(r); feed(); });
    w.on('error', reject);
    feed();
  })));
  const base = results.find((r) => r.gift === '')!, mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
  const gain = (a: number[], b: number[]): { mean: number; error: number } => {
    const d = a.map((x, i) => x - b[i]!), m = mean(d);
    return { mean: m, error: Math.sqrt(mean(d.map((x) => (x - m) ** 2)) / d.length) };
  };
  console.log(`${base.wins.length} runs each; with nothing: ${(100 * mean(base.wins)).toFixed(1)}% won, floor ${mean(base.floors).toFixed(2)}`);
  for (const r of results.filter((x) => x.gift).map((x) => ({ ...x, f: gain(x.floors, base.floors), w: gain(x.wins, base.wins) })).sort((a, b) => b.f.mean - a.f.mean)) {
    console.log(`${r.gift.padEnd(28)} floors ${r.f.mean.toFixed(2)} (${r.f.error.toFixed(2)})  wins ${(100 * r.w.mean).toFixed(1)} (${(100 * r.w.error).toFixed(1)})`
      + `  ${LANTERNS.map((l, i) => `${l} ${mean(r.floors.slice(i * runs, (i + 1) * runs).map((x, j) => x - base.floors[i * runs + j]!)).toFixed(1).padStart(4)}`).join('  ')}  actions with item events ${r.uses.toFixed(1)}%`);
    if (r.pairs) console.log(`  ${r.pairs}`);
  }
}
