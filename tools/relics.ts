/**
 * node tools/relics.ts [runs per lantern] [seed] [id,id...]
 * What is a relic worth? The learner plays the same seeds with nothing and with one relic given at the start.
 * Prints the gain in wins and in floors, with the standard error of the paired difference.
 */
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { RELICS, type LanternId } from '../src/core/index.ts';
import { playRun } from './bots.ts';

const LANTERNS: LanternId[] = ['hooded', 'bullseye', 'votive', 'janus'];
interface Job { gift: string; runs: number; seed: string }
interface Result { gift: string; floors: number[]; wins: number[] }

function play({ gift, runs, seed }: Job): Result {
  const logs = LANTERNS.flatMap((l) => Array.from({ length: runs }, (_, i) => playRun('learner', l, `${seed}${i}`, 0, { depth: 2, width: 4 }, undefined, 4000, gift)));
  return { gift, floors: logs.map((l) => l.floor + (l.won ? 1 : 0)), wins: logs.map((l) => (l.won ? 1 : 0)) };
}

if (!isMainThread) parentPort!.on('message', (j: Job) => parentPort!.postMessage(play(j)));
else {
  const runs = Number(process.argv[2] ?? 40), seed = process.argv[3] ?? 'relic', jobs = ['', ...(process.argv[4]?.split(',') ?? Object.keys(RELICS))].map((gift) => ({ gift, runs, seed }));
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
    console.log(`${r.gift.padEnd(16)} floors ${r.f.mean.toFixed(2)} (${r.f.error.toFixed(2)})  wins ${(100 * r.w.mean).toFixed(1)} (${(100 * r.w.error).toFixed(1)})`);
  }
}
