/** node tools/ways.ts [id ...] : write the shortest way and par of every station (or of those named) into src/core/stations.ts. */
import { readFileSync, writeFileSync } from 'node:fs';
import { newStation, STATIONS, type Action } from '../src/core/index.ts';
import { explore } from './solve.ts';

const word = (a: Action): string => {
  if (a.type === 'move') return 'NESW'[a.dir]!;
  if (a.type === 'face') return 'nesw'[a.dir]!;
  if (a.type === 'tool') return `T${a.slot}${a.target ? `@${a.target.x},${a.target.y}` : ''}`;
  return a.type === 'wait' ? '-' : '*';
};
const file = new URL('../src/core/stations.ts', import.meta.url), wanted = process.argv.slice(2);
let text = readFileSync(file, 'utf8');
STATIONS.forEach((info, i) => {
  if (wanted.length && !wanted.includes(info.id)) return;
  const g = explore(newStation(i).state, undefined, 400_000, true);
  if (g.solutionLength === null) { console.log(`${info.id}: NO WAY`); return; }
  text = text.replace(new RegExp(`(id: '${info.id}'.*?way: ')[^']*('.*?par: )\\d+`, 's'), (_, a: string, b: string) => `${a}${g.solution.map(word).join(' ')}${b}${g.solutionLength}`);
  console.log(`${info.id}: ${g.solution.map(word).join(' ')} (${g.solutionLength})`);
});
writeFileSync(file, text);
