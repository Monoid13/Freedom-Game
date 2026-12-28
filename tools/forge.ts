/**
 * The workshop for the Stations. Give it a sketch: '?' cells may become floor or an obstacle, and `place` puts creatures on them.
 * It keeps drawings that the solver can finish, that need the idea, and that have few shortest solutions,
 * and removes every obstacle that turns out not to matter. A person then chooses, trims and names.
 *   node tools/forge.ts <sketch> [seconds] [seed]
 */
import { step, type GameState, type StepResult } from '../src/core/index.ts';
import { openStation } from '../src/core/step.ts';
import type { Station } from '../src/core/stations.ts';
import { pick, stream, weighted, type Rng } from '../src/core/rng.ts';
import { explore } from './solve.ts';
import { IDEAS, type Idea } from './ideas.ts';
import { SKETCHES } from './sketches.ts';

export interface Sketch { base: Omit<Station, 'id' | 'way' | 'weight' | 'title' | 'epigraph' | 'par' | 'art'>; art: string; place: string[]; fill: [string, number][]; ideas: Idea[]; par: [number, number] }
/** Needed nearly everywhere, so no sign of a good station. */
const PLAIN: Idea[] = ['lure', 'light', 'turn'];
const LIMIT = 40_000;
interface Found { art: string; par: number; ways: number; states: number; needs: Idea[]; score: number }

function draw(k: Sketch, r: Rng): string {
  const cells = [...k.art.trim().split('\n').map((l) => l.trim()).join('\n')], open = cells.flatMap((c, i) => (c === '?' ? [i] : []));
  for (const c of k.place) { const at = pick(r, open.filter((i) => cells[i] === '?')); cells[at] = c; }
  for (const i of open) if (cells[i] === '?') cells[i] = weighted(r, k.fill);
  return cells.join('');
}

const worth = (f: Omit<Found, 'score'>): number => f.par - 1.5 * Math.log2(f.ways) + 2 * f.needs.filter((id) => !PLAIN.includes(id)).length - [...f.art].filter((c) => 'og^'.includes(c)).length * 0.25;

/** Which ideas can the station not be finished without? Only ideas its solution uses can be needed. */
function needs(start: GameState, used: Idea[]): Idea[] {
  return used.filter((id) => {
    const allow = (s: GameState, r: StepResult): boolean => !IDEAS[id](s, r);
    // Most drawings have a way round the idea that a short search finds.
    if (explore(start, allow, 2500, true).solutionLength !== null) return false;
    const g = explore(start, allow, LIMIT, true);
    return g.solutionLength === null && g.complete;
  });
}

function judge(k: Sketch, art: string, floorScore: number): Found | null {
  const start = openStation({ ...k.base, id: '', way: '', weight: 0, title: '', epigraph: '', par: 0, art }, 0).state, quick = explore(start, undefined, 6000, true), par = quick.solutionLength;
  if (par === null || par < k.par[0] || par > k.par[1]) return null;
  let s = start;
  const used = new Set<Idea>();
  for (const a of quick.solution) { const r = step(s, a); for (const id of Object.keys(IDEAS) as Idea[]) if (IDEAS[id](s, r)) used.add(id); s = r.state; }
  const f = { art, par, ways: quick.ways, states: quick.states, needs: [...used] };
  if (k.ideas.some((id) => !used.has(id)) || worth(f) <= floorScore) return null;
  f.needs = needs(start, k.ideas);
  if (f.needs.length < k.ideas.length) return null;
  f.needs = needs(start, [...used]);
  return { ...f, score: worth(f) };
}

/** Take away every obstacle that does not matter. */
function trim(k: Sketch, found: Found): Found {
  let best = found;
  for (let i = 0; i < best.art.length; i++) {
    if (!'og^'.includes(best.art[i]!)) continue;
    const g = judge(k, `${best.art.slice(0, i)}.${best.art.slice(i + 1)}`, -99);
    if (g && g.par >= best.par - 1 && g.needs.length >= best.needs.length) best = g;
  }
  return best;
}

const name = process.argv[2] ?? '', k = SKETCHES[name], until = Date.now() + 1000 * Number(process.argv[3] ?? 30), r = stream(process.argv[4] ?? 'forge', name);
if (!k) throw new Error(`Sketches: ${Object.keys(SKETCHES).join(', ')}`);
const kept: Found[] = [];
let tried = 0;
while (Date.now() < until) {
  tried++;
  const f = judge(k, draw(k, r), kept[2]?.score ?? -99);
  if (!f || (kept.length >= 3 && f.score <= kept[2]!.score)) continue;
  const t = trim(k, f);
  if (kept.some((o) => o.art === t.art)) continue;
  kept.push(t);
  kept.sort((a, b) => b.score - a.score).splice(3);
}
console.log(`${name}: ${tried} drawings`);
for (const f of kept) {
  const g = explore(openStation({ ...k.base, id: '', way: '', weight: 0, title: '', epigraph: '', par: 0, art: f.art }, 0).state, undefined, LIMIT, true);
  console.log(`${f.art}\npar ${f.par}, ways ${f.ways}, needs ${f.needs.join('+')}\n${g.solution.map((a) => (a.type === 'move' ? 'NESW'[a.dir] : a.type === 'face' ? 'nesw'[a.dir] : a.type === 'tool' ? `T${a.target ? `${a.target.x},${a.target.y}` : ''}` : a.type[0])).join(' ')}\n`);
}
