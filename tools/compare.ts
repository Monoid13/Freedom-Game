/**
 * node tools/compare.ts left.json right.json [expected-count]
 * Compare two balance --json reports. Pass the requested total runs per file to catch two identical early stops.
 */
import { readFileSync } from 'node:fs';
import { LANTERNS } from '../src/core/index.ts';
import type { RunLog } from './bots.ts';

type Run = Pick<RunLog, 'bot' | 'lantern' | 'seed' | 'won'>;

function index(rows: unknown, side: string): Map<string, Run> {
  if (!Array.isArray(rows) || !rows.length) throw Error(`${side} needs a nonempty array of runs`);
  const runs = new Map<string, Run>();
  for (const row of rows) {
    if (!row || !['lookahead', 'learner', 'naive'].includes(row.bot) || typeof row.lantern !== 'string' || !Object.hasOwn(LANTERNS, row.lantern)
      || typeof row.seed !== 'string' || !row.seed || typeof row.won !== 'boolean') throw Error(`Invalid run on ${side}`);
    const key = JSON.stringify([row.bot, row.lantern, row.seed]);
    if (row.stalled) throw Error(`Stalled run on ${side}: ${key}`);
    if (runs.has(key)) throw Error(`Duplicate run on ${side}: ${key}`);
    runs.set(key, row);
  }
  return runs;
}

export function compare(left: unknown, right: unknown, expected?: number) {
  const a = index(left, 'left'), b = index(right, 'right');
  if (a.size !== b.size) throw Error(`Unequal run counts: ${a.size} and ${b.size}`);
  if (expected !== undefined && a.size !== expected) throw Error(`Expected ${expected} runs per file, found ${a.size}`);
  return [...new Set([...a.values()].map((r) => r.bot))].sort().map((bot) => {
    const bySeed = new Map<string, number>(), lanterns = new Set<string>();
    let pairs = 0, both = 0, leftOnly = 0, rightOnly = 0;
    for (const [key, run] of a) {
      if (run.bot !== bot) continue;
      const other = b.get(key);
      if (!other) throw Error(`Missing run on right: ${key}`);
      pairs++;
      if (run.won && other.won) both++;
      else if (run.won) leftOnly++;
      else if (other.won) rightOnly++;
      lanterns.add(run.lantern);
      bySeed.set(run.seed, (bySeed.get(run.seed) ?? 0) + Number(other.won) - Number(run.won));
    }
    // Lanterns on a seed share rooms. Estimate the standard error across seeds using the mean change on each.
    const seeds = bySeed.size;
    if (pairs !== seeds * lanterns.size) throw Error(`Incomplete lantern coverage for ${bot}`);
    const change = 100 * (rightOnly - leftOnly) / pairs;
    const squares = [...bySeed.values()].reduce((sum, n) => sum + (100 * n / lanterns.size - change) ** 2, 0);
    const error = seeds > 1 ? Math.sqrt(squares / (seeds * (seeds - 1))) : null;
    return { bot, pairs, seeds, both, leftOnly, rightOnly, neither: pairs - both - leftOnly - rightOnly, change, error };
  });
}

if (import.meta.main) {
  const [left, right, count] = process.argv.slice(2);
  if (!left || !right || process.argv.length > 5) throw Error('Usage: node tools/compare.ts left.json right.json [expected-count]');
  const read = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));
  for (const r of compare(read(left), read(right), count === undefined ? undefined : Number(count))) {
    console.log(`=== ${r.bot}: ${r.pairs} pairs (${r.seeds} seeds), left won ${r.both + r.leftOnly}, right won ${r.both + r.rightOnly}, `
      + `both ${r.both}, left only ${r.leftOnly}, right only ${r.rightOnly}, neither ${r.neither}, `
      + `right minus left ${r.change.toFixed(2)} pp (SE ${r.error === null ? 'unavailable' : r.error.toFixed(2) + ' pp'})`);
  }
}
