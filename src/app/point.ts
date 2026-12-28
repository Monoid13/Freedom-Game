/** What a tile means when it is pointed at. Pure: the same answer for mouse, finger, look mode and tests. */
import { ALTAR_COLD, LANTERNS, step, threatenedTiles, TOOLS } from '../core/index';
import type { Action, Dir, GameState, Vec } from '../core/index';
import type { Overlay } from '../render/index';
import { readingCard, type Card, type Saying } from '../ui/hud';
import { ahead, cap, DELTA, DIRS, distance, enemyAt, forecast, nameOf, once, plural, previewOf, readEnemy, readTile, same, STUCK, tileAt, type Forecast } from './telling';
import { pathTiles, planWalk, type WalkPlan } from './walk';

export const WAIT: Action = { type: 'wait' };

/** A tool in hand, the tiles it may be used on, and the one chosen now. */
export interface Aim { slot: number; targets: Vec[]; at: Vec }

export const towards = (from: Vec, to: Vec): Dir => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
};

/** What a click on a tile does. Null: nothing at all. */
export function actionFor(s: GameState, v: Vec, turning: boolean): Action | { type: 'walk'; plan: WalkPlan } | null {
  if (same(v, s.player)) return turning ? null : WAIT;
  if (turning) {
    const dir = towards(s.player, v);
    return dir === s.player.dir ? null : { type: 'face', dir };
  }
  if (distance(v, s.player) === 1) {
    const dir = towards(s.player, v);
    const move: Action = { type: 'move', dir };
    if (previewOf(s, move).ok) return move;
    return dir === s.player.dir ? null : { type: 'face', dir };
  }
  const plan = planWalk(s, v);
  return plan && { type: 'walk', plan };
}

/** Why a tile cannot be entered, in the simulation's own words where it has any. */
function refusal(s: GameState, v: Vec): string {
  if (distance(v, s.player) === 1) {
    const no = step(s, { type: 'move', dir: towards(s.player, v) }).events.find((e) => e.type === 'invalid');
    if (no?.type === 'invalid') return no.reason;
  }
  const kind = tileAt(s, v);
  if (kind === 'wall' || kind === 'pillar' || kind === 'glass') return 'You cannot walk there.';
  return kind === 'pit' ? 'You cannot cross a pit.' : 'There is no way there that keeps clear of creatures and marked tiles.';
}

function walkTitle(s: GameState, v: Vec, plan: WalkPlan): string {
  const e = enemyAt(s, v);
  const drop = s.floor.pickups.find((p) => same(p, v));
  const name = e ? nameOf(e.kind) : `the ${readTile(s, v).name.toLowerCase()}`;
  const what = {
    on: drop ? `Walk to ${name}` : 'Walk here', light: 'Walk to the brazier and light it', descend: 'Walk to the stair and go down',
    shrine: 'Walk to the shrine', beside: e ? `Walk up to ${name}` : `Walk to ${name}`,
  }[plan.ends];
  return `${what}: ${plural(plan.turns, 'turn')}`;
}

/** Everything shown about a tile that is pointed at. The title always names what a click, tap or Enter will really do. */
export interface Meaning { say: Saying; hint: string | null; overlay: Overlay }

export function meaning(s: GameState, v: Vec, turning: boolean): Meaning {
  const a = actionFor(s, v, turning);
  if (!a) {
    const facing = turning && !same(v, s.player);
    return { say: { title: facing ? 'You already face that way' : 'Nothing to do here', phrases: [] }, hint: turning ? 'Choose another direction to turn to.' : refusal(s, v), overlay: { hover: v } };
  }
  if (a.type === 'walk') {
    const overlay = { path: pathTiles(s.player, a.plan.dirs), hover: v };
    if (!a.plan.safe) return { say: { title: 'No safe way to walk there', phrases: [] }, hint: 'The first step would put you in harm\u2019s way. Step by hand if you mean to.', overlay };
    return { say: { title: walkTitle(s, v, a.plan), phrases: [] }, hint: 'You stop at once if anything wakes, comes close or raises an attack.', overlay };
  }
  const f = forecast(s, a);
  const blocked = a.type === 'face' && !turning && distance(v, s.player) === 1;
  return { say: f, hint: blocked ? `${refusal(s, v)} You only turn.` : null, overlay: { preview: f.preview, hover: v } };
}

/** What happens if the player does nothing: shown while nothing is pointed at. */
export const ifYouWait = (s: GameState): Forecast => ({ ...forecast(s, WAIT), title: 'If you wait' });

const list = (words: readonly string[]): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}`);

interface Way { f: Forecast; action: Action; title: string; far: number }
/** What ends the danger first, then what holds it, then what only gets away; and of equals, the one that leads on. */
const worth = (w: Way): number => 4 * w.f.preview.kills.length + 2 * Number(!w.f.phrases.some((p) => p.tone === 'bad')) + Number(w.f.phrases.some((p) => p.tone === 'held'));
const best = (ways: readonly Way[]): Way[] => [...ways].sort((a, b) => worth(b) - worth(a) || a.far - b.far).slice(0, 2);
const name = (ways: readonly Way[]): string => ways.map((w) => lower(w.title)).join(' or ');

/** So many turns before it rings, what the next bell does is said. */
const SOON = 5;
/** What the next bell will do, asked of the rules themselves by letting it ring now. */
const toll = once((s: GameState): { wakes: boolean; bites: boolean } => {
  const { events } = step({ ...s, floor: { ...s.floor, gatherIn: 1 } }, WAIT);
  return { wakes: events.some((e) => e.type === 'enemySpecial' && e.name === 'woken'), bites: events.some((e) => e.type === 'playerHurt' && e.by === 'other') };
});

/** After this action nothing hurts yet, but every step and turn after it does. */
const cornered = once((s: GameState, action: Action): boolean => {
  const p = previewOf(s, action);
  if (!p.ok || p.damage > 0 || !p.threatened.length) return false;
  const next = step(s, action).state;
  if (next.phase !== 'play' || next.floor.index !== s.floor.index || previewOf(next, WAIT).damage === 0) return false;
  const all: Action[] = [{ type: 'shutter' }, ...([0, 1, 2, 3] as Dir[]).flatMap((dir): Action[] => [{ type: 'move', dir }, { type: 'face', dir }])];
  return all.every((a) => { const q = previewOf(next, a); return !q.ok || q.damage > 0; });
});

/**
 * For whoever plays without pointing: what the key straight ahead does when it is more than a step, and what hurts.
 * `guided` is for the lessons and the first descents: when staying hurts, it also names what does not.
 */
export function aroundYou(s: GameState, guided = false): string | null {
  const ask = (action: Action): Forecast => forecast(s, action);
  const hurts = (f: Forecast): boolean => f.preview.damage > 0;
  const steps = ([0, 1, 2, 3] as Dir[]).map((dir) => ({ dir, f: ask({ type: 'move', dir }) })).filter((x) => x.f.ok);
  const turns = ([0, 1, 2, 3] as Dir[]).map((dir) => ({ dir, f: ask({ type: 'face', dir }) })).filter((x) => x.f.ok);
  const shutter = ask({ type: 'shutter' });
  const waiting = ask(WAIT);
  const stay = hurts(waiting);
  const front = steps.find((x) => x.dir === s.player.dir)?.f;
  const out: string[] = [];
  // Of two answers that are as good, the one that leads on: a way out must not lead back and forth.
  const away = guided ? distances(s) : null;
  const far = (dir: Dir | null): number => { const v = dir === null ? s.player : ahead(s.player, dir); return away!.get(v.y * s.floor.width + v.x) ?? 99; };
  const ways: Way[] = !guided ? [] : [
    ...steps.map(({ dir, f }) => ({ f, action: { type: 'move', dir } as Action, title: pointed(f.title, dir), far: far(f.preview.verb === 'move' ? dir : null) })),
    ...turns.map(({ dir, f }) => ({ f, action: { type: 'face', dir } as Action, title: f.title, far: far(null) })),
    ...(shutter.ok ? [{ f: shutter, action: { type: 'shutter' } as Action, title: shutter.title, far: far(null) }] : []),
  ];
  // The dark's own share cannot be dodged: say what it is, not that everything hurts.
  const share = step(s, WAIT).events.reduce((n, e) => n + (e.type === 'playerHurt' && e.by === 'other' ? e.amount : 0), 0);
  const bell = s.floor.gatherIn <= SOON ? toll(s, WAIT) : null;
  if (share) out.push(`The Gathering takes a heart now${s.floor.stairsOpen ? ', unless you take the stair' : ''}.`);
  if (share && waiting.preview.damage <= share) return out.join(' ');
  if (stay && guided) {
    const unhurt = ways.filter((w) => w.f.preview.damage <= share);
    const open = unhurt.filter((w) => !cornered(s, w.action));
    const safe = open.length ? open : unhurt;
    if (safe.length) return [...out, `${share ? 'No other wound' : 'Not hurt'} if you ${name(best(safe))}.`].join(' ');
    if (s.player.tools.some((t) => t.charges > 0)) return [...out, 'Every step and turn hurts. A tool may help.'].join(' ');
    const least = Math.min(...ways.map((w) => w.f.preview.damage));
    const mild = ways.filter((w) => w.f.preview.damage === least);
    return [...out, least < waiting.preview.damage || mild.some((w) => w.f.preview.kills.length) ? `Whatever you do hurts now, least if you ${name(best(mild).slice(0, 1))}.` : 'Whatever you do hurts now.'].join(' ');
  }
  // First the way out of this turn, then what the bell brings.
  if (bell?.bites && !share) out.push(`The next bell takes a heart.${s.floor.stairsOpen ? ' Go down.' : ''}`);
  else if (bell?.wakes && s.floor.gatherIn <= 2 && !s.floor.boss) out.push('At the next bell nothing is held for a turn.');
  if (s.vigil >= 6 && !s.floor.boss && s.floor.gatherings === ALTAR_COLD - 1 && s.floor.gatherIn <= SOON) out.push('At the next bell this floor\u2019s boon is gone.');
  // One turn earlier there is still something to be done about it.
  if (guided && cornered(s, WAIT)) {
    const free = ways.filter((w) => !hurts(w.f) && !cornered(s, w.action));
    if (free.length) return [...out, `You will be cornered unless you ${name(best(free))}.`].join(' ');
  }
  const trap = guided ? steps.filter((x) => cornered(s, { type: 'move', dir: x.dir })).map((x) => x.dir) : [];
  // An attack that only the light holds back is a trap for whoever stands still: say how to leave it.
  if (guided && waiting.preview.threatened.some((t) => same(t, s.player))) {
    const clear = steps.filter(({ dir, f }) => f.preview.verb === 'move' && !hurts(f) && !trap.includes(dir) && !f.preview.threatened.some((t) => same(t, ahead(s.player, dir)))).sort((a, b) => far(a.dir) - far(b.dir)).map((x) => DIRS[x.dir]);
    if (clear.length) out.push(`Clear of the attack if you step ${list(clear)}.`);
  }
  // Whoever has just learned to strike does not yet see at a glance when it can be done.
  if (guided) for (const { dir, f } of steps) if (dir !== s.player.dir && f.preview.verb === 'strike' && f.preview.kills.length && !hurts(f) && !trap.includes(dir)) { out.push(`You can ${lower(pointed(f.title, dir))}.`); break; }
  const harm = steps.filter((x) => hurts(x.f)).map((x) => DIRS[x.dir]);
  const all = harm.length > 0 && harm.length === steps.length;
  const warn = [all ? 'every way you can go hurts' : harm.length ? `going ${list(harm)} hurts` : '', trap.length ? `going ${list(trap.map((d) => DIRS[d]))} corners you` : ''].filter(Boolean);
  if (warn.length) out.push(`${cap(warn.join('. ').replace('. going', '. Going'))}.`);
  if (front?.phrases.some((p) => p.text === STUCK)) out.push('What is ahead will not budge.');
  else if (front && front.preview.verb !== 'move') out.push(`Ahead of you: ${lower(front.title)}.`);
  // While staying is safe, letting go of what the light holds is the mistake to warn of.
  if (!stay) {
    const lost = turns.filter((x) => hurts(x.f)).map((x) => DIRS[x.dir]);
    const what = [lost.length === turns.length && lost.length ? 'Turning away' : lost.length ? `Turning ${list(lost)}` : '', shutter.ok && hurts(shutter) ? `${s.player.shutterOpen ? 'closing' : 'opening'} the shutter` : ''].filter(Boolean);
    if (what.length) out.push(`${cap(what.join(' or '))} hurts.`);
  }
  // More than a few sentences are not read in the middle of a fight. The weightiest come first.
  return out.slice(0, MOST).join(' ') || null;
}
const MOST = 3;
/** Steps from every tile to the nearest thing still to be done, a cold brazier or else the open stair, round whatever cannot be crossed. */
function distances(s: GameState): Map<number, number> {
  const { width, height, tiles, stairs, stairsOpen, braziers } = s.floor;
  const goals = stairsOpen ? [stairs] : braziers.filter((b) => !b.lit);
  const known = new Map(goals.map((g) => [g.y * width + g.x, 0]));
  const queue = goals.map((g) => ({ x: g.x, y: g.y }));
  for (let at = queue.shift(); at; at = queue.shift()) {
    const here = known.get(at.y * width + at.x)!;
    for (const dir of [0, 1, 2, 3] as const) {
      const v = ahead(at, dir);
      const key = v.y * width + v.x;
      if (v.x < 0 || v.y < 0 || v.x >= width || v.y >= height || known.has(key) || tiles[key] !== 'floor') continue;
      known.set(key, here + 1);
      queue.push(v);
    }
  }
  return known;
}
/** Two creatures of one name may stand beside the player: say which. */
const pointed = (title: string, dir: Dir): string => (title.includes(DIRS[dir]) ? title : `${title} to the ${DIRS[dir]}`);
const lower = (t: string): string => t.charAt(0).toLowerCase() + t.slice(1);

export function describe(s: GameState, v: Vec): Card {
  const e = enemyAt(s, v);
  if (e) return readingCard(readEnemy(s, e), e.kind);
  const lantern = LANTERNS[s.player.lantern];
  const t = readTile(s, v);
  if (same(v, s.player)) return { title: 'You', kicker: lantern.name, icon: s.player.lantern, lines: [lantern.text, t.lit ? 'You are standing in light.' : 'You are standing in darkness.'] };
  const marked = threatenedTiles(s).some((x) => same(x, v));
  return { title: t.name, kicker: t.lit ? 'In light' : 'In darkness', lines: [t.text, marked ? 'An attack will fall here.' : ''] };
}

const targeting = (s: GameState, slot: number): string | undefined => TOOLS[s.player.tools[slot]?.id ?? '']?.targeting;

export function toolAction(s: GameState, aim: Aim, at: Vec = aim.at): Action {
  return targeting(s, aim.slot) === 'none' ? { type: 'tool', slot: aim.slot } : { type: 'tool', slot: aim.slot, target: { x: at.x, y: at.y } };
}

/** The next target in a direction: straight ahead first, then whatever lies least to the side. */
export function moveAim(s: GameState, aim: Aim, dir: Dir): Aim {
  const origin = targeting(s, aim.slot) === 'dir' ? s.player : aim.at;
  const d = DELTA[dir]!;
  const ranked = aim.targets
    .map((t) => ({ t, main: (t.x - origin.x) * d.x + (t.y - origin.y) * d.y, off: Math.abs((t.x - origin.x) * d.y) + Math.abs((t.y - origin.y) * d.x) }))
    .filter((r) => r.main > 0).sort((a, b) => a.main + a.off * 2 - b.main - b.off * 2);
  return ranked[0] ? { ...aim, at: ranked[0].t } : aim;
}
