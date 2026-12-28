/**
 * Three players. The naive one walks at the goal and hits what is in reach. The learner looks two turns ahead and
 * misjudges what it sees. The lookahead one searches several turns and does not.
 */
import { ALTAR_COLD, creatureStates, legalActions, newRun, step, threatenedTiles, TOOLS, type Action, type GameState, type LanternId, type StepResult } from '../src/core/index.ts';
import { stream, int, pick, type Rng } from '../src/core/rng.ts';

export type BotName = 'naive' | 'learner' | 'lookahead';
/** The learner: two plies, few lines kept, small errors of judgement, and one move in five made without looking ahead at all. */
export const LEARNER: SearchOptions = { depth: 2, width: 4, noise: 12 };
const CARELESS = 5;
const BOSSES = new Set(['sexton', 'saintA', 'saintB', 'drownedSun']);

/** Walking distance to the next thing worth touching: a brazier to light, or the open stair. */
export class Compass {
  /** How often each tile of this floor has been stood on, so that a bot tires of a place. */
  visits = new Map<number, number>();
  /** How much progress outweighs safety. Set once per decision, so that waiting never looks like progress. */
  hurry = 1;
  private cache = new Map<string, Int16Array>();
  field(s: GameState): Int16Array {
    const f = s.floor;
    const key = `${f.index}/${f.stairsOpen}/${f.braziers.map((b) => (b.lit ? 1 : 0)).join('')}`;
    let d = this.cache.get(key);
    if (d) return d;
    d = new Int16Array(f.tiles.length).fill(99);
    const queue: number[] = [];
    const add = (x: number, y: number): void => { d![y * f.width + x] = 0; queue.push(y * f.width + x); };
    if (f.stairsOpen) add(f.stairs.x, f.stairs.y); else for (const b of f.braziers) if (!b.lit) add(b.x, b.y);
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q]!;
      for (const o of [1, -1, f.width, -f.width]) if (d[i + o] === 99 && f.tiles[i + o] === 'floor') { d[i + o] = d[i]! + 1; queue.push(i + o); }
    }
    this.cache.set(key, d);
    return d;
  }
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export function evaluate(s: GameState, compass: Compass): number {
  if (s.phase === 'dead') return -1e6;
  if (s.phase === 'won') return 1e6;
  const p = s.player, f = s.floor;
  // Someone who has heard the bell a dozen times would rather bleed than wait.
  let v = p.hp * Math.max(15, 65 - 5 * Math.max(0, f.gatherings - 12)) + Math.min(p.oil, 20) * 1.5 + Math.min(p.oil, 40) * 0.4 + p.oil * 0.1 + f.gatherIn + p.ash * 5 - f.gatherings * 12 - f.turn * 0.6;
  for (const t of p.tools) v += t.charges * 14;
  // From vigil 6 on a late floor leaves no boon, and the player knows it.
  if (s.vigil >= 6 && !f.boss) v -= f.gatherings >= ALTAR_COLD ? 80 : f.gatherings * 6;
  v += f.index * 15000;
  if (s.phase === 'boon' || s.phase === 'path') return v + 9000;
  const hurry = compass.hurry, stale = compass.visits.get(p.y * f.width + p.x) ?? 0;
  v -= Math.min(30, stale * stale) * 1.5 + Math.min(150, Math.max(0, stale - 6) * 12);
  const here = f.braziers.filter((b) => b.lit).length, states = creatureStates(s);
  if (f.boss) {
    for (const e of s.enemies) if (BOSSES.has(e.kind)) v -= e.hp * 70 + Math.min(9, near(e, p)) * 3 * hurry;
    // What every lesson teaches: a lantern that shines all round has to be closed for the blow.
    if (p.lantern === 'votive' && p.shutterOpen && s.enemies.some((e) => BOSSES.has(e.kind) && near(e, p) <= 3)) v -= 30;
    v += here * 3;
    if (f.stairsOpen) v += 200 - compass.field(s)[p.y * f.width + p.x]! * 4;
  } else v += here * 70 * hurry + (f.stairsOpen ? 80 * hurry : 0) - compass.field(s)[p.y * f.width + p.x]! * 4 * hurry;
  let beside = 0;
  for (const e of s.enemies) {
    v -= e.data.hollow ? 6 : 6 + e.hp * 6;
    const d = near(e, p), held = states[e.id]!.held;
    if (d === 1 && !held) beside++;
    if (e.windup && e.windup.damage && e.windup.tiles.some((t) => t.x === p.x && t.y === p.y)) v -= held ? 14 : 45 * e.windup.damage;
  }
  return v - beside * beside * 7;
}

const signature = (s: GameState): string => `${s.phase}${s.player.x},${s.player.y},${s.player.dir},${s.player.hp},${s.player.shutterOpen}`
  + s.enemies.map((e) => `|${e.id},${e.x},${e.y},${e.hp},${e.windup ? 1 : 0}`).join('');

export interface SearchOptions { depth: number; width: number; noise?: number }

function playActions(s: GameState, r: Rng, root: boolean): Action[] {
  const all = legalActions(s), basic: Action[] = all.filter((a) => a.type !== 'tool');
  if (!root) return basic;
  // Targets by the dozen: weigh those near creatures, and a few others.
  for (const [slot] of s.player.tools.entries()) {
    const mine = all.filter((a) => a.type === 'tool' && a.slot === slot);
    if (mine.length <= 8) { basic.push(...mine); continue; }
    const by = (a: Action): number => (a.type === 'tool' && a.target ? Math.min(99, ...s.enemies.map((e) => near(e, a.target!))) : 99);
    basic.push(...mine.map((a) => ({ a, k: by(a) + int(r, 100) / 200 })).sort((a, b) => a.k - b.k).slice(0, 7).map((o) => o.a));
  }
  return basic;
}

export function lookahead(s: GameState, compass: Compass, r: Rng, o: SearchOptions): Action {
  // Anyone can hear the bell come faster. Past the sixth it is better to be hit than to be late.
  compass.hurry = 1 + Math.min(4, Math.max(0, s.floor.turn - 20) / 15) + Math.max(0, s.floor.gatherings - 5) * 1.5;
  interface Node { s: GameState; first: Action; v: number }
  let beam: Node[] = [{ s, first: { type: 'wait' }, v: 0 }], best: Node | null = null;
  for (let depth = 0; depth < o.depth; depth++) {
    const seen = new Map<string, Node>();
    for (const n of beam) {
      if (n.s.phase !== 'play') { const k = `end${signature(n.s)}`, old = seen.get(k); if (!old || n.v > old.v) seen.set(k, n); continue; }
      for (const a of playActions(n.s, r, depth === 0)) {
        const next = step(n.s, a).state, v = evaluate(next, compass) + (o.noise ? (int(r, 1000) / 1000 - 0.5) * o.noise : 0), key = signature(next), old = seen.get(key);
        if (!old || v > old.v) seen.set(key, { s: next, first: depth ? n.first : a, v });
      }
    }
    beam = [...seen.values()].sort((a, b) => b.v - a.v).slice(0, o.width);
    best = beam[0] ?? best;
  }
  return best!.first;
}

function naive(s: GameState, compass: Compass, r: Rng): Action {
  const acts = legalActions(s), field = compass.field(s), p = s.player, w = s.floor.width, states = creatureStates(s);
  const danger = new Set(threatenedTiles(s).map((t) => t.y * w + t.x)), inDanger = danger.has(p.y * w + p.x);
  let best = acts[0]!, score = -1e9;
  for (const a of acts) {
    let v = int(r, 100) / 100;
    if (a.type === 'move') {
      const x = p.x + [0, 1, 0, -1][a.dir]!, y = p.y + [-1, 0, 1, 0][a.dir]!, e = s.enemies.find((o) => o.x === x && o.y === y);
      if (e) v += states[e.id]!.stone ? (BOSSES.has(e.kind) ? 0 : 3) : 12;
      else {
        const goal = s.floor.boss && !s.floor.stairsOpen ? s.enemies.find((o) => BOSSES.has(o.kind)) : null;
        v += goal ? near(p, goal) - near({ x, y }, goal) + 4 : (field[p.y * w + p.x]! - Math.min(field[y * w + x]!, 98)) * 2 + 4;
        if (danger.has(y * w + x)) v -= 8; else if (inDanger) v += 10;
      }
    } else if (a.type === 'face') v += s.floor.boss ? 3 : 1;
    else if (a.type === 'shutter') v += p.shutterOpen ? 0 : 8;
    else if (a.type === 'tool') v += inDanger ? 6 : -5;
    if (v > score) { score = v; best = a; }
  }
  return best;
}

/** Relics, tools and paths are taken at random, so the win rate of each one is not biased by taste. */
function pickOffer(s: GameState, r: Rng): Action {
  const can = legalActions(s).flatMap((a) => (a.type === 'choose' && a.index >= 0 ? [a.index] : []));
  if (s.phase === 'shrine') {
    const afford = (type: string): number => can.find((i) => s.offers[i]!.type === type) ?? -1;
    if (s.player.hp < s.player.maxHp && afford('heal') >= 0) return { type: 'choose', index: afford('heal') };
    for (const t of ['relic', 'maxhp', 'tool']) if (afford(t) >= 0) return { type: 'choose', index: afford(t) };
    return { type: 'choose', index: -1 };
  }
  const lost = s.player.maxHp - s.player.hp, mend = can.find((i) => s.offers[i]!.id === 'mend') ?? -1, boons = can.filter((i) => i !== mend);
  if (mend >= 0 && lost >= 2) return { type: 'choose', index: mend };
  const heal = boons.find((i) => s.offers[i]!.type === 'heal') ?? -1;
  if (heal >= 0 && lost >= 2) return { type: 'choose', index: heal };
  return { type: 'choose', index: boons.length ? pick(r, boons) : -1 };
}

/** One kind of creature in one run: how many came near, how many of those light held, the player pushed or the run saw die, hearts they took, and the floor of the first meeting. */
export interface Seen { met: number; held: number; pushed: number; died: number; hurt: number; first: number }
/** Near enough to matter: within this many steps. */
const NEAR = 5;

export interface RunLog {
  bot: BotName; lantern: LanternId; seed: string; won: boolean; floor: number; killedBy: string | null; turns: number; ms: number; steps: number;
  floors: { index: number; turns: number; hp: number; oil: number; ash: number; closed: number; gatherings: number; omen: string | null; cast: number; crowd: number; hurtBy: Record<string, number> }[];
  relics: string[]; tools: string[]; stalled: boolean; stats: GameState['stats']; actions: Record<string, number>; causes: Record<string, number>; shades: number;
  seen: Record<string, Seen>;
  /** Floors with a rule of their own that this run walked. */
  rules: string[];
  /** What ended a lost run: hearts the bell took, a creature the bell called, or one that belonged to the floor. */
  end: 'bell' | 'called' | 'creature' | null;
}

/** State to log once per completed floor, before any reward or next-floor oil. */
export function completedFloor(before: GameState, after: GameState): GameState | null {
  if (before.phase !== 'play') return null;
  // A cold altar may go straight to a keeper, bypassing both the boon and the path.
  if (after.floor.index !== before.floor.index) return before;
  return after.phase === 'boon' || after.phase === 'path' || after.phase === 'dead' || after.phase === 'won' ? after : null;
}

export function playRun(bot: BotName, lantern: LanternId, seed: string, vigil: number, search: SearchOptions, watch?: (before: GameState, a: Action, after: StepResult) => void, maxTurns = 4000, gift: { relics: string[]; tools: string[] } = { relics: [], tools: [] }): RunLog {
  const r = stream(seed, 'bot', bot), compass = new Compass();
  let s = newRun({ seed, lantern, vigil }).state, steps = 0;
  s.player.relics.push(...gift.relics);
  for (const id of gift.tools) s.player.tools.push({ id, charges: TOOLS[id]!.charges, maxCharges: TOOLS[id]!.charges });
  const floors: RunLog['floors'] = [], tools = new Set<string>(), relics = new Set<string>(), actions: Record<string, number> = {}, t0 = performance.now();
  const causes: Record<string, number> = {}, seen: Record<string, Seen> = {}, marks = new Set<string>(), rules = new Set<string>();
  const note = (kind: string): Seen => (seen[kind] ??= { met: 0, held: 0, pushed: 0, died: 0, hurt: 0, first: s.floor.index });
  /** Counts each creature once for each thing. */
  const once = (what: 'met' | 'held' | 'pushed', e: { id: number; kind: string }): void => { if (!marks.has(`${what}${e.id}`)) { marks.add(`${what}${e.id}`); note(e.kind)[what]++; } };
  let end: RunLog['end'] = null;
  let cast = s.enemies.length, crowd = cast, closed = 0, hurtBy: Record<string, number> = {}, visited = -1;
  while (s.phase !== 'dead' && s.phase !== 'won' && s.stats.turns < maxTurns && steps < 3 * maxTurns) {
    let a: Action;
    if (s.phase !== 'play') a = pickOffer(s, r);
    else {
      const shop = s.floor.shrineStock.length && visited !== s.floor.index && s.floor.stairsOpen && s.player.ash >= 8 && s.floor.turn < 40 ? walkToShrine(s) : null;
      if (shop) a = shop;
      else a = bot === 'naive' || (bot === 'learner' && int(r, CARELESS) === 0) ? naive(s, compass, r) : lookahead(s, compass, r, bot === 'learner' ? LEARNER : search);
    }
    const res = step(s, a);
    watch?.(s, a, res);
    if (!res.ok) throw new Error(`bot made an illegal move: ${JSON.stringify([a, res.events])}`);
    if (s.phase === 'play') {
      if (s.floor.rule) rules.add(s.floor.rule);
      const states = creatureStates(s);
      for (const e of s.enemies) if (near(e, s.player) <= NEAR) { once('met', e); if (states[e.id]!.held) once('held', e); }
      actions[a.type] = (actions[a.type] ?? 0) + 1;
      if (res.state.stats.turns > s.stats.turns && !res.state.player.shutterOpen) closed++;
    }
    for (const e of res.events) {
      const whom = 'id' in e ? e.id : 'target' in e ? e.target : -1, creature = s.enemies.find((o) => o.id === whom);
      if (e.type === 'shove' && creature && e.result !== 'blocked') once('pushed', creature);
      if (e.type === 'enemyDeath' && creature) note(creature.kind).died++;
      if (e.type === 'playerHurt' && e.by !== 'pit' && e.by !== 'other') note(e.by).hurt += e.amount;
      if (e.type === 'playerHurt') hurtBy[e.by] = (hurtBy[e.by] ?? 0) + e.amount;
      if (e.type === 'enemyDeath') causes[e.cause] = (causes[e.cause] ?? 0) + 1;
    }
    if (res.state.phase === 'dead') {
      const by = res.state.stats.killedBy, p = res.state.player;
      end = by === 'other' ? 'bell' : s.enemies.some((e) => e.kind === by && e.data.called && e.windup?.tiles.some((t) => t.x === p.x && t.y === p.y)) ? 'called' : 'creature';
    }
    if (res.state.phase === 'shrine') visited = s.floor.index;
    const completed = completedFloor(s, res.state);
    if (s.phase === 'play') { const k = res.state.player.y * s.floor.width + res.state.player.x; compass.visits.set(k, (compass.visits.get(k) ?? 0) + 1); }
    // Preserve the benchmark's movement policy. It forgets visited tiles on reaching a boon.
    if (s.phase === 'play' && res.state.phase === 'boon') compass.visits.clear();
    if (completed) {
      const p = completed.player, f = completed.floor;
      floors.push({ index: f.index, turns: f.turn, hp: p.hp, oil: p.oil, ash: p.ash, closed, gatherings: f.gatherings, omen: f.omen, cast, crowd, hurtBy });
      closed = 0; hurtBy = {};
    }
    if (res.state.floor.index !== s.floor.index) { cast = res.state.enemies.length; crowd = cast; }
    crowd = Math.max(crowd, res.state.enemies.length);
    s = res.state;
    for (const t of s.player.tools) tools.add(t.id);
    for (const id of s.player.relics) relics.add(id);
    steps++;
  }
  return {
    bot, lantern, seed, won: s.phase === 'won', floor: s.floor.index, killedBy: s.stats.killedBy, turns: s.stats.turns, ms: performance.now() - t0, steps,
    floors, relics: [...relics], tools: [...tools], stalled: s.phase !== 'won' && s.phase !== 'dead', stats: s.stats, actions, causes, shades: s.shades, end, seen, rules: [...rules],
  };
}

/** Only worth the walk when nothing is near enough to punish it. */
function walkToShrine(s: GameState): Action | null {
  const f = s.floor, p = s.player, goal = f.tiles.indexOf('shrine');
  if (goal < 0 || s.enemies.some((e) => near(e, p) < 4)) return null;
  const d = new Map([[goal, 0]]), queue = [goal];
  for (let q = 0; q < queue.length; q++) for (const o of [1, -1, f.width, -f.width]) {
    const j = queue[q]! + o;
    if (!d.has(j) && f.tiles[j] === 'floor') { d.set(j, d.get(queue[q]!)! + 1); queue.push(j); }
  }
  let best: Action | null = null, low = 1e9;
  for (const a of legalActions(s)) {
    if (a.type !== 'move') continue;
    const j = (p.y + [-1, 0, 1, 0][a.dir]!) * f.width + p.x + [0, 1, 0, -1][a.dir]!, v = d.get(j);
    if (v !== undefined && v < low) { low = v; best = a; }
  }
  return best;
}
