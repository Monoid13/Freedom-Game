/**
 * npm run balance -- [--runs 60] [--learner 100] [--naive 200] [--procs 2] [--vigil 0] [--lantern hooded] [--depth 5] [--width 8] [--seed b] [--start 0] [--json file]
 * Plays many runs with all three bots on every lantern and prints the evidence used to tune src/core/config.ts.
 * --start is the first seed suffix. For instance --seed trial --start 20 --runs 10 plays trial20 through trial29 for lookahead.
 * A tally of every lantern is printed as runs finish. Stopping it early (Ctrl+C or a plain kill) prints the full report of what is done.
 */
import { cpus } from 'node:os';
import { writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import type { LanternId } from '../src/core/index.ts';
import { playRun, type BotName, type RunLog, type SearchOptions, type Seen } from './bots.ts';

interface Job { bot: BotName; lantern: LanternId; seed: string; vigil: number; search: SearchOptions }

if (!isMainThread) {
  parentPort!.on('message', (j: Job) => parentPort!.postMessage(playRun(j.bot, j.lantern, j.seed, j.vigil, j.search)));
}

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] ?? fallback : fallback;
}

async function main(): Promise<void> {
  const runs = Number(arg('runs', '60')), naive = Number(arg('naive', '200')), learner = Number(arg('learner', '100')), vigil = Number(arg('vigil', '0')), seed = arg('seed', 'b');
  const start = Number(arg('start', '0'));
  if (!Number.isSafeInteger(start) || start < 0) throw new RangeError('--start must be a non-negative integer');
  const search = { depth: Number(arg('depth', '5')), width: Number(arg('width', '8')) };
  const lanterns = arg('lantern', 'hooded,bullseye,votive,janus').split(',') as LanternId[], jobs: Job[] = [];
  for (const [bot, n] of [['lookahead', runs], ['learner', learner], ['naive', naive]] as const) {
    for (let i = 0; i < n; i++) for (const lantern of lanterns) jobs.push({ bot, lantern, seed: `${seed}${start + i}`, vigil, search });
  }
  // Mix the bots, so that a run cut short has seen some of each.
  const place = new Map(jobs.map((j) => [j, 0]));
  for (const bot of ['lookahead', 'learner', 'naive'] as const) { const mine = jobs.filter((j) => j.bot === bot); mine.forEach((j, i) => place.set(j, i / mine.length)); }
  jobs.sort((a, b) => place.get(a)! - place.get(b)!);
  const total = jobs.length, every = Math.max(1, Math.ceil(total / 20)), logs: RunLog[] = [], t0 = Date.now();
  const tally = (): void => {
    console.log(`${logs.length}/${total} runs, ${Math.round((Date.now() - t0) / 1000)} s: ${(['naive', 'learner', 'lookahead'] as const).map((bot) => `${bot} ${lanterns.map((l) => {
      const mine = logs.filter((x) => x.bot === bot && x.lantern === l);
      return `${l} ${mine.filter((x) => x.won).length}/${mine.length}`;
    }).join(' ')}`).join(' | ')}`);
  };
  const finish = (): void => {
    if (file) writeFileSync(file, JSON.stringify(logs));
    console.log(`seed prefix ${JSON.stringify(seed)}, first suffix ${start}, lanterns ${lanterns.join(', ')}, requested per lantern: naive ${naive}, learner ${learner}, lookahead ${runs}`);
    console.log(`vigil ${vigil}, lookahead depth ${search.depth} width ${search.width}, ${logs.length} of ${total} runs in ${Math.round((Date.now() - t0) / 1000)} s`);
    for (const bot of ['naive', 'learner', 'lookahead'] as const) report(bot, logs.filter((l) => l.bot === bot));
  };
  const file = arg('json', '');
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { finish(); process.exit(1); });
  await Promise.all(Array.from({ length: Math.min(jobs.length, Number(arg('procs', '2')), cpus().length) }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url));
    const feed = (): void => { const j = jobs.shift(); if (j) w.postMessage(j); else { void w.terminate(); resolve(); } };
    w.on('message', (log: RunLog) => { logs.push(log); if (logs.length % every === 0) tally(); feed(); });
    w.on('error', reject);
    feed();
  })));
  finish();
}

const pct = (n: number, of: number): string => `${of ? ((100 * n) / of).toFixed(1) : '-'}%`;
const mean = (l: number[]): number => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN);
const table = (rows: Record<string, string | number>[]): void => { console.table(rows); };

function report(bot: BotName, logs: RunLog[]): void {
  if (!logs.length) return;
  const wins = logs.filter((l) => l.won).length;
  console.log(`\n=== ${bot}: ${wins}/${logs.length} won (${pct(wins, logs.length)}), stalled ${logs.filter((l) => l.stalled).length}, ${mean(logs.map((l) => l.ms / 1000)).toFixed(2)} s per run`);
  table([...new Set(logs.map((l) => l.lantern))].map((lantern) => {
    const mine = logs.filter((l) => l.lantern === lantern), w = mine.filter((l) => l.won).length, p = w / mine.length;
    return { lantern, runs: mine.length, won: pct(w, mine.length), 'plus/minus': `${(196 * Math.sqrt((p * (1 - p)) / mine.length)).toFixed(0)}`, 'mean floor': mean(mine.map((l) => l.floor)).toFixed(1), turns: Math.round(mean(mine.map((l) => l.turns))) };
  }));
  if (wins) console.log(`endings at dusk: ${logs.filter((l) => l.won && l.shades >= 3).length}/${wins}`);
  const killers: Record<string, number> = {}, hurt: Record<string, number> = {}, dead = logs.filter((l) => !l.won);
  for (const l of dead) killers[l.killedBy ?? 'none'] = (killers[l.killedBy ?? 'none'] ?? 0) + 1;
  for (const l of logs) for (const f of l.floors) for (const [k, n] of Object.entries(f.hurtBy)) hurt[k] = (hurt[k] ?? 0) + n;
  const allHurt = Object.values(hurt).reduce((a, b) => a + b, 0);
  console.log('ended by:', (['bell', 'called', 'creature'] as const).map((k) => `${k} ${pct(dead.filter((l) => l.end === k).length, dead.length)}`).join(', '));
  console.log('killers:', Object.entries(killers).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${pct(n, dead.length)}`).join(', '));
  console.log('damage: ', Object.entries(hurt).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${pct(n, allHurt)}`).join(', '));
  table(Array.from({ length: 12 }, (_, i) => i + 1).map((index) => {
    const at = logs.flatMap((l) => l.floors.filter((f) => f.index === index)), deaths = dead.filter((l) => l.floor === index).length;
    return {
      floor: index, reached: at.length, 'died here': pct(deaths, at.length), turns: mean(at.map((f) => f.turns)).toFixed(0), 'hp after': mean(at.map((f) => f.hp)).toFixed(1),
      'oil after': mean(at.map((f) => f.oil)).toFixed(0), ash: mean(at.map((f) => f.ash)).toFixed(1), 'shutter closed': pct(mean(at.map((f) => f.closed / Math.max(1, f.turns))), 1), gatherings: mean(at.map((f) => f.gatherings)).toFixed(1),
      'cast (most)': `${mean(at.map((f) => f.cast)).toFixed(1)} (${Math.max(0, ...at.map((f) => f.cast))})`, 'crowd (most)': `${mean(at.map((f) => f.crowd)).toFixed(1)} (${Math.max(0, ...at.map((f) => f.crowd))})`,
    };
  }));
  const actions: Record<string, number> = {};
  for (const l of logs) for (const [k, n] of Object.entries(l.actions)) actions[k] = (actions[k] ?? 0) + n;
  console.log('actions:', JSON.stringify(actions), 'kills per run', mean(logs.map((l) => l.stats.kills)).toFixed(1), 'pit', mean(logs.map((l) => l.stats.pitKills)).toFixed(1), 'shoves', mean(logs.map((l) => l.stats.shoved)).toFixed(1));
  const causes: Record<string, number> = {};
  for (const l of logs) for (const [k, n] of Object.entries(l.causes)) causes[k] = (causes[k] ?? 0) + n;
  console.log('creatures killed per run by:', Object.entries(causes).map(([k, n]) => `${k} ${(n / logs.length).toFixed(1)}`).join(', '));
  // Who is met often enough to be learned? One row for each kind, all counts for the runs that met it.
  table([...new Set(logs.flatMap((l) => Object.keys(l.seen)))].map((kind) => {
    const met = logs.filter((l) => l.seen[kind]?.met), sum = (get: (x: Seen) => number): number => met.reduce((n, l) => n + get(l.seen[kind]!), 0), all = sum((x) => x.met);
    return {
      kind, 'runs that met it': pct(met.length, logs.length), 'met in each': (all / met.length).toFixed(1), 'first on floor': mean(met.map((l) => l.seen[kind]!.first)).toFixed(1),
      held: pct(sum((x) => x.held), all), pushed: pct(sum((x) => x.pushed), all), died: pct(sum((x) => x.died), all), 'hearts taken in each': (sum((x) => x.hurt) / met.length).toFixed(2),
      'runs it ended': pct(dead.filter((l) => l.killedBy === kind).length, logs.length),
    };
  }));
  console.log('floors with a rule of their own:', ['lamp', 'tide', 'pyre'].map((id) => `${id} in ${pct(logs.filter((l) => l.rules.includes(id)).length, logs.length)} of runs`).join(', '));
  if (bot !== 'lookahead') return;
  // Survivors own more, so relics are compared among runs that reached floor 5: did holding it go with going further?
  const far = logs.filter((l) => l.floor >= 5), base = far.filter((l) => l.won).length / far.length;
  console.log(`relics and tools among the ${far.length} runs that reached floor 5 (base win rate ${pct(base, 1)})`);
  const count = (get: (l: RunLog) => string[]): Record<string, string | number>[] => [...new Set(far.flatMap(get))].map((id) => {
    const own = far.filter((l) => get(l).includes(id)), w = own.filter((l) => l.won).length;
    return { id, held: own.length, won: pct(w, own.length), sort: w / own.length };
  }).sort((a, b) => b.sort - a.sort).map(({ id, held, won }) => ({ id, held, won }));
  table(count((l) => l.relics));
  table(count((l) => l.tools));
  const omens = logs.flatMap((l) => l.floors.map((f) => ({ omen: f.omen ?? '-', lost: Object.values(f.hurtBy).reduce((a, b) => a + b, 0), died: !l.won && l.floor === f.index, turns: f.turns, index: f.index }))).filter((f) => f.index % 4 && f.index > 1);
  table([...new Set(omens.map((f) => f.omen))].map((o) => { const m = omens.filter((f) => f.omen === o); return { omen: o, floors: m.length, 'hearts lost': mean(m.map((f) => f.lost)).toFixed(2), died: pct(m.filter((f) => f.died).length, m.length), turns: mean(m.map((f) => f.turns)).toFixed(0) }; }));
}

if (isMainThread) await main();
