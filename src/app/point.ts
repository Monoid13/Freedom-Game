/** What a tile means when it is pointed at. Pure: the same answer for mouse, finger, look mode and tests. */
import { LANTERNS, step, threatenedTiles, TOOLS } from '../core/index';
import type { Action, Dir, GameState, Vec } from '../core/index';
import type { Overlay } from '../render/index';
import { readingCard, type Card, type Saying } from '../ui/hud';
import { ahead, cap, DELTA, DIRS, distance, enemyAt, forecast, nameOf, plural, previewOf, readEnemy, readTile, same, STUCK, tileAt, type Forecast } from './telling';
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
  if (stay && guided) {
    const safe = [...steps.map((x) => ({ ...x.f, title: pointed(x.f.title, x.dir) })), ...turns.map((x) => x.f), ...(shutter.ok ? [shutter] : [])].filter((f) => !hurts(f));
    // What ends the danger first, then what holds it, then what only gets away.
    const worth = (f: Forecast): number => 4 * f.preview.kills.length + 2 * Number(!f.phrases.some((p) => p.tone === 'bad')) + Number(f.phrases.some((p) => p.tone === 'held'));
    const best = safe.sort((a, b) => worth(b) - worth(a)).slice(0, 2).map((f) => lower(f.title));
    const tools = s.player.tools.some((t) => t.charges > 0);
    return best.length ? `Not hurt if you ${best.join(' or ')}.` : tools ? 'Every step and turn hurts. A tool may help.' : 'Whatever you do hurts now.';
  }
  // An attack that only the light holds back is a trap for whoever stands still: say how to leave it.
  if (guided && waiting.preview.threatened.some((t) => same(t, s.player))) {
    const clear = steps.filter(({ dir, f }) => f.preview.verb === 'move' && !hurts(f) && !f.preview.threatened.some((t) => same(t, ahead(s.player, dir)))).map((x) => DIRS[x.dir]);
    if (clear.length) out.push(`Clear of the attack if you step ${list(clear)}.`);
  }
  if (front?.phrases.some((p) => p.text === STUCK)) out.push('What is ahead of you will not budge.');
  else if (front && front.preview.verb !== 'move') out.push(`Ahead of you: ${lower(front.title)}.`);
  const harm = steps.filter((x) => hurts(x.f)).map((x) => DIRS[x.dir]);
  if (harm.length) out.push(harm.length === steps.length ? 'Every way you can go hurts.' : `Going ${list(harm)} hurts.`);
  // While staying is safe, letting go of what the light holds is the mistake to warn of.
  if (!stay) {
    const away = turns.filter((x) => hurts(x.f)).map((x) => DIRS[x.dir]);
    const what = [away.length === turns.length && away.length ? 'Turning away' : away.length ? `Turning ${list(away)}` : '', shutter.ok && hurts(shutter) ? `${s.player.shutterOpen ? 'closing' : 'opening'} the shutter` : ''].filter(Boolean);
    if (what.length) out.push(`${cap(what.join(' or '))} hurts.`);
  }
  return out.join(' ') || null;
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
