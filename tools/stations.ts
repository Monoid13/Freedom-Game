/**
 * npm run stations [-- --procs 4]
 * Measures all stations again and compares them with src/core/stations.ts: par, weight, and the order of the weights.
 * Fails on any difference. After a change of rules, `node tools/ways.ts` writes new pars and solutions; weights are written by hand from here.
 */
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { newStation } from '../src/core/index.ts';
import { STATION_DATA } from '../src/core/stations.ts';
import { measure, type Measure } from './measure.ts';

/** Weights are kept to one place, so half of the last one is the most that rounding explains. */
export const sameWeight = (found: number, kept: number): boolean => Math.abs(found - kept) <= 0.051;

if (!isMainThread) parentPort!.on('message', (i: number) => parentPort!.postMessage([i, measure(newStation(i).state)]));
else if (process.argv[1]?.endsWith('stations.ts')) {
  const at = process.argv.indexOf('--procs'), procs = at > 0 ? Number(process.argv[at + 1]) : availableParallelism(), t0 = Date.now();
  const jobs = STATION_DATA.map((_, i) => i), found: Measure[] = [];
  await Promise.all(Array.from({ length: Math.min(procs, jobs.length) }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url)), feed = (): void => { const i = jobs.shift(); if (i !== undefined) w.postMessage(i); else { void w.terminate(); resolve(); } };
    w.on('message', ([i, m]: [number, Measure]) => { found[i] = m; feed(); });
    w.on('error', reject);
    feed();
  })));
  let wrong = 0;
  STATION_DATA.forEach((s, i) => {
    const m = found[i]!, faults: string[] = [];
    if (m.par !== s.par) faults.push(`par is kept as ${s.par}`);
    if (!sameWeight(m.difficulty, s.weight)) faults.push(`weight is kept as ${s.weight}`);
    if (i && s.weight < STATION_DATA[i - 1]!.weight) faults.push('is easier than the one before');
    wrong += faults.length;
    console.log(`${String(i + 1).padStart(2)} ${s.title.padEnd(24)} par ${String(m.par).padStart(2)}  ways ${String(m.ways).padStart(3)}  choices ${m.choices.toFixed(1)}  traps ${(100 * m.traps).toFixed(0).padStart(2)}%  tempting ${m.tempting}`
      + `  random ${m.random}  greedy ${m.greedy}  weight ${m.difficulty.toFixed(1)}${faults.length ? `  WRONG: ${faults.join(', ')}` : ''}`);
  });
  console.log(`${STATION_DATA.length} stations on ${procs} threads in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${wrong} differences`);
  if (wrong) process.exitCode = 1;
}
