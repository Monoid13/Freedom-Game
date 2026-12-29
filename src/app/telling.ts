/** Turns exact simulation results into plain words. Nothing here guesses: it only reads previews and events. */
import { computeLight, creatureStates, ENEMIES, isInverted, lampDir, pairEffects, previewAction, step, TOOLS } from '../core/index';
import type { Action, Dir, Enemy, EnemyKind, GameEvent, GameState, Preview, Vec } from '../core/index';

export type Tone = 'calm' | 'good' | 'held' | 'free' | 'bad';
export interface Phrase { tone: Tone; text: string; ids: number[] }
export interface Forecast {
  ok: boolean;
  title: string;
  phrases: Phrase[];
  preview: Preview;
  /** This action, exactly as previewed, ends the run. */
  fatal: boolean;
}

export const DIRS = ['north', 'east', 'south', 'west'] as const;
export const DELTA: readonly Vec[] = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];
export const same = (a: Vec, b: Vec): boolean => a.x === b.x && a.y === b.y;
export const ahead = (v: Vec, dir: Dir): Vec => ({ x: v.x + DELTA[dir]!.x, y: v.y + DELTA[dir]!.y });
export const distance = (a: Vec, b: Vec): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const tileAt = (s: GameState, v: Vec) => (v.x < 0 || v.y < 0 || v.x >= s.floor.width || v.y >= s.floor.height ? 'wall' : s.floor.tiles[v.y * s.floor.width + v.x] ?? 'wall');
export const enemyAt = (s: GameState, v: Vec): Enemy | undefined => s.enemies.find((e) => same(e, v));

const PROPER: ReadonlySet<string> = new Set(['sexton', 'drownedSun']);
/** "the husk", "the Sexton". */
export const nameOf = (kind: EnemyKind | string): string => {
  if (kind === 'other') return 'the Gathering';
  const name = ENEMIES[kind as EnemyKind]?.name ?? kind;
  if (PROPER.has(kind)) return name.replace(/^The /, 'the ');
  return kind === 'saintA' || kind === 'saintB' ? `the ${name}` : `the ${name.toLowerCase()}`;
};
/** "a husk", "an eclipse". */
export const newcomer = (kind: EnemyKind): string => { const n = ENEMIES[kind].name.toLowerCase(); return `${/^[aeiou]/.test(n) ? 'an' : 'a'} ${n}`; };
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Point words from the player: "2 north, 1 east". */
export function bearing(from: Vec, to: Vec): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const parts: string[] = [];
  if (dy) parts.push(`${Math.abs(dy)} ${dy < 0 ? 'north' : 'south'}`);
  if (dx) parts.push(`${Math.abs(dx)} ${dx < 0 ? 'west' : 'east'}`);
  return parts.join(', ') || 'here';
}

/** Most pressing first: a raised blow, then whatever stands nearest. */
const pressing = (s: GameState) => (a: Enemy, b: Enemy): number => Number(!!b.windup) - Number(!!a.windup) || distance(a, s.player) - distance(b, s.player) || a.id - b.id;

/** More kinds than this are not read, only counted. The board marks every one of them. */
const NAMED = 3;
function group(state: GameState, ids: number[]): { names: string; count: number } {
  const kinds = new Map<string, number>();
  for (const e of state.enemies.filter((x) => ids.includes(x.id)).sort(pressing(state))) kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + 1);
  // The Twins are one name, whichever stands nearer.
  if (kinds.has('saintA') && kinds.has('saintB')) { kinds.set('twins', 2); kinds.delete('saintA'); kinds.delete('saintB'); }
  const all = [...kinds];
  const told = all.length > NAMED ? all.slice(0, NAMED - 1) : all;
  const names = told.map(([k, n]) => (k === 'twins' ? 'the Twin Saints' : n === 1 ? nameOf(k) : `${n} ${(ENEMIES[k as EnemyKind]?.name ?? k).toLowerCase()}s`));
  const rest = ids.length - told.reduce((n, [, m]) => n + m, 0);
  if (rest > 0) names.push(`${rest} more`);
  const list = names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return { names: cap(list), count: ids.length };
}

/** A lit moth that cannot be pushed further changes places with whoever pushes it. Its id, when that is what happens. */
function passed(events: readonly GameEvent[]): number | null {
  const push = events.find((e) => e.type === 'shove' && e.result === 'blocked');
  return push?.type === 'shove' && events.some((e) => e.type === 'playerMove') ? push.target : null;
}
function titleOf(state: GameState, action: Action, p: Preview): string {
  const toward = action.type === 'move' || action.type === 'face' ? DIRS[action.dir] : '';
  const target = action.type === 'move' ? enemyAt(state, ahead(state.player, action.dir)) : undefined;
  switch (p.verb) {
    case 'strike': return target ? `Strike ${nameOf(target.kind)}` : `Strike ${toward}`;
    case 'shove':
      if (target?.kind === 'moth' && passed(step(state, action).events) !== null) return `Change places with ${nameOf(target.kind)}`;
      return target ? `Shove ${nameOf(target.kind)} ${toward}` : `Shove ${toward}`;
    case 'light': return 'Light the brazier';
    case 'descend': return 'Take the stair down';
    case 'shrine': return 'Kneel at the shrine';
    case 'face': return `Turn to face ${toward}`;
    case 'shutter': return state.player.shutterOpen ? 'Close the shutter' : 'Open the shutter';
    case 'wait': return 'Wait one turn';
    case 'tool': return action.type === 'tool' ? `Use ${toolName(state, action.slot)}` : 'Use a tool';
    case 'move': return `Step ${toward}`;
    default: return 'Nothing to do there';
  }
}
export const toolName = (s: GameState, slot: number): string => {
  const t = s.player.tools[slot];
  return t ? (TOOLS[t.id]?.name ?? t.id).toLowerCase() : 'nothing';
};

/** With so much to say already, only changes are told. */
const CROWDED = 3;
export const STUCK = 'It will not budge.';
/** A state never changes, so what an action would do in it is worked out once, however often it is pointed at. */
export function once<T>(work: (state: GameState, action: Action) => T): (state: GameState, action: Action) => T {
  const known = new WeakMap<GameState, Map<string, T>>();
  return (state, action) => {
    let of = known.get(state);
    if (!of) known.set(state, of = new Map());
    const key = JSON.stringify(action);
    let found = of.get(key);
    if (found === undefined) of.set(key, found = work(state, action));
    return found;
  };
}
export const previewOf = once(previewAction);
export const forecast = once(foretell);
function foretell(state: GameState, action: Action): Forecast {
  const preview = previewOf(state, action);
  const phrases: Phrase[] = [];
  if (!preview.ok) return { ok: false, title: titleOf(state, action, preview), phrases, preview, fatal: false };
  const now = previewOf(state, { type: 'wait' });
  const say = (tone: Tone, ids: number[], one: string, many: string): void => {
    if (!ids.length) return;
    const { names, count } = group(state, ids);
    phrases.push({ tone, ids, text: `${names} ${count === 1 ? one : many}.` });
  };
  // Not simply damage against hearts: a relic may catch the last blow.
  const outcome = step(state, action);
  const fatal = preview.damage > 0 && (outcome.state.phase === 'dead' || (state.tutorial && preview.damage >= state.player.hp));
  if (preview.damage > 0) phrases.push({ tone: 'bad', ids: [], text: fatal ? (state.tutorial ? 'You fall, and the lesson starts again.' : state.station !== null ? 'You fall.' : 'You die.') : `You lose ${plural(preview.damage, 'heart')} to ${listed(wounders(outcome.events))}.` });
  const places = passed(outcome.events);
  if (places !== null) phrases.push({ tone: 'calm', ids: [places], text: 'It takes the tile you leave.' });
  else if (outcome.events.some((e) => e.type === 'shove' && e.result === 'blocked')) phrases.push({ tone: 'calm', ids: [], text: STUCK });
  say('good', preview.kills, 'is killed', 'are killed');
  // After the last heart nothing else matters.
  if (fatal) return { ok: true, title: titleOf(state, action, preview), phrases, preview, fatal };
  const alive = (id: number): boolean => !preview.kills.includes(id);
  say('free', preview.freed.filter((id) => alive(id) && !now.freed.includes(id)), 'will be free', 'will be free');
  say('held', preview.frozen.filter((id) => alive(id) && !now.frozen.includes(id)), 'will be held', 'will be held');
  const at = outcome.state.floor.index === state.floor.index ? outcome.state.player : state.player;
  if (preview.threatened.some((t) => same(t, at))) {
    // An attack that was raised before and waits in the light is another matter than one raised just now.
    const aimed = outcome.state.enemies.filter((e) => e.windup?.tiles.some((t) => same(t, at)));
    const waiting = aimed.filter((e) => state.enemies.some((b) => b.id === e.id && b.windup && same(b, e)) && preview.frozen.includes(e.id));
    if (aimed.length > waiting.length || !aimed.length) phrases.push({ tone: 'bad', ids: [], text: 'Then an attack is raised at you, to fall next turn.' });
    else say('held', waiting.map((e) => e.id), `aims at you, held only by the ${isInverted(state) ? 'dark' : 'light'}`, `aim at you, held only by the ${isInverted(state) ? 'dark' : 'light'}`);
  }
  const still = preview.freed.filter((id) => alive(id) && now.freed.includes(id));
  // What stays as it was gives way when there is much that changes: it is shown whenever nothing is pointed at.
  if (phrases.length < CROWDED || action.type === 'wait') say('free', still, 'is free to act', 'are free to act');
  if (!phrases.length) say('held', preview.frozen.filter(alive), 'stays held', 'stay held');
  // Make room for a bonus only after the creatures and their blows are accounted for.
  if (phrases.length < CROWDED && (preview.verb === 'tool' || preview.verb === 'strike')) {
    const bonus = pairBonus(pairEffects(state, outcome));
    if (bonus) phrases.push({ tone: 'good', ids: [], text: bonus });
  }
  if (!phrases.length) phrases.push({ tone: 'calm', ids: [], text: 'Nothing stirs.' });
  return { ok: true, title: titleOf(state, action, preview), phrases, preview, fatal: false };
}

function pairBonus({ ambush, knife, salt, breath, candleOil }: ReturnType<typeof pairEffects>): string | null {
  if (ambush) return 'Knife adds 1 damage here.';
  if (salt) return 'Held Breath charges.';
  if (candleOil) return `Tallow Hands give ${candleOil} oil.`;
  if (knife && breath) return 'Knife and Breath add 2 damage.';
  if (knife) return 'Knife adds 1 damage.';
  if (breath) return 'Held Breath adds 1 damage.';
  return null;
}

/** Who hurt the player this turn, for whoever cannot see the log. */
export function woundLine(events: readonly GameEvent[]): string | null {
  const who = wounders(events);
  return who.length ? `${cap(listed(who))} hurt you.` : null;
}
const wounders = (events: readonly GameEvent[]): string[] =>
  [...new Set(events.flatMap((e) => (e.type === 'playerHurt' && e.amount > 0 ? [e.by === 'other' ? 'the Gathering' : e.by === 'pit' ? 'the pit' : nameOf(e.by)] : [])))];
export const listed = (names: readonly string[]): string => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export interface Reading { name: string; state: string; does: string; next: string; hp: string; traits: string[] }

/** Is this creature able to act if nothing changes? Uses the simulation's own verdict, so moths come out right. */
export function readEnemy(state: GameState, e: Enemy): Reading {
  const info = ENEMIES[e.kind];
  const wait: Action = { type: 'wait' };
  const free = previewOf(state, wait).freed.includes(e.id);
  const now = creatureStates(state)[e.id] ?? { stone: false, held: false };
  const traits: string[] = [];
  if (!info.shovable) traits.push('Cannot be shoved');
  if (!info.opaque) traits.push('Casts no shadow');
  if (e.data.loose) traits.push(e.data.loose === 1 ? 'Awake this turn: nothing holds it' : 'Awake: nothing holds it');
  return {
    name: info.name,
    does: info.blurb,
    state: `${now.stone ? `Stone: your blade does nothing to it${info.shovable ? ', but you can shove it' : ''}` : 'Flesh: your blade can hurt it'}. ${now.held ? 'It cannot act' : 'It is free to act'}${e.windup ? ', and its attack is raised' : ''}.`,
    next: free ? `If you wait: ${intent(state, e)}` : `If you wait: it stays as it is${e.windup ? ', attack still raised' : ''}.${stepFrees(state, e) ? ' Any step sets it free.' : ''}`,
    hp: `${e.hp} of ${e.maxHp}`,
    traits,
  };
}

/** On the longest night the board shows it as stone, and yet it acts as soon as the player steps. */
function stepFrees(state: GameState, e: Enemy): boolean {
  if (state.vigil < 8) return false;
  const steps = ([0, 1, 2, 3] as Dir[]).map((dir) => previewOf(state, { type: 'move', dir })).filter((p) => p.ok && p.verb === 'move');
  return steps.length > 0 && steps.every((p) => p.freed.includes(e.id));
}

function intent(state: GameState, e: Enemy): string {
  const { events } = step(state, { type: 'wait' });
  const out: string[] = [];
  let from: Vec = e;
  let to: Vec = e;
  for (const ev of events) {
    if (ev.type === 'enemyMove' && ev.id === e.id) to = ev.to;
    else if (ev.type === 'enemyStrike' && ev.id === e.id) out.push(ev.hit ? 'it strikes and hits you' : 'it strikes and misses');
    else if (ev.type === 'enemyWindup' && ev.id === e.id) out.push('it raises an attack on the marked tiles, to fall a turn later');
    else if (ev.type === 'enemyDeath' && ev.id === e.id) out.push('it is destroyed');
    else if (ev.type === 'brazier' && !ev.lit) out.push('it puts out a brazier');
  }
  from = { x: e.x, y: e.y };
  if (!same(from, to)) out.unshift(`it moves ${bearing(from, to)}`);
  return out.length ? `${out.join(', then ')}.` : 'it does not move.';
}

const TILE_TEXT: Record<string, { name: string; text: string }> = {
  floor: { name: 'Flagstones', text: '' },
  wall: { name: 'Wall', text: 'Stops you, them and the light.' },
  pillar: { name: 'Pillar', text: 'Stops you, them and the light. Whatever stands in its shadow is free, and can be killed.' },
  glass: { name: 'Glass', text: 'Nothing walks through it. Light does.' },
  pit: { name: 'Pit', text: 'You cannot cross it, but light can. A creature shoved into it is gone.' },
  shrine: { name: 'Shrine', text: 'Sells help for the ash that creatures leave. Walk into it.' },
};

export function readTile(state: GameState, v: Vec): { name: string; text: string; lit: boolean } {
  const lit = computeLight(state).lit[v.y * state.floor.width + v.x] ?? false;
  const kind = tileAt(state, v);
  const pickup = state.floor.pickups.find((p) => same(p, v));
  if (pickup) {
    const words = {
      oil: ['Oil flask', 'Fuel for your lantern.'], heart: ['Votive heart', `Restores ${plural(pickup.amount, 'heart')}.`],
      ash: ['Ash', `${pickup.amount} ash, to spend at shrines and after a floor.`],
      tool: [pickup.toolId ? TOOLS[pickup.toolId]?.name ?? 'Tool' : 'Tool', pickup.toolId ? TOOLS[pickup.toolId]?.text ?? '' : ''],
    }[pickup.kind];
    return { name: words[0]!, text: `${words[1]!} Step on it to take it.`, lit };
  }
  if (kind === 'brazier') {
    const b = state.floor.braziers.find((x) => same(x, v));
    return b?.lit
      ? { name: 'Lit brazier', text: 'Its light turns creatures to stone, but wakes them after ten turns.', lit }
      : { name: 'Cold brazier', text: 'Walk into it to light it. When every brazier burns, the stair opens.', lit };
  }
  if (kind === 'stairs') {
    return state.floor.stairsOpen ? { name: 'Open stair', text: 'The way down. Walk onto it.', lit }
      : { name: 'Sealed stair', text: state.floor.boss ? 'Opens when the keeper of this floor is dead.' : 'Opens when every brazier on this floor burns.', lit };
  }
  if (state.floor.lamp && same(state.floor.lamp, v)) return { name: 'The great pillar', text: `Its beam points ${DIRS[lampDir(state.floor)]} now. Whatever the beam falls on is held.`, lit };
  const t = TILE_TEXT[kind] ?? TILE_TEXT.floor!;
  if (t !== TILE_TEXT.floor) return { ...t, lit };
  if (kind === 'floor' && state.floor.marks.some((m) => (m.kind as string) === 'shade' && same(m, v))) {
    return { name: 'Something left behind', text: 'It is the shape of the keeper, and as thin as breath. It is only there because it is dark.', lit };
  }
  const holds = lit !== isInverted(state);
  return { ...t, lit, text: holds ? 'Creatures that stand here turn to stone.' : 'Creatures that stand here can move, strike and be killed.' };
}

/** The Sun is down, its fires are out, and what it left decides how this ends: taken or burnt. */
export const lastChoice = (s: GameState): boolean => s.floor.index === 12 && s.shades >= 2 && s.enemies.length === 0 && s.floor.marks.some((m) => (m.kind as string) === 'shade');

/** The bell counts two a turn while the shutter is closed, except for whoever carries the Votive. */
export const bellHurried = (s: GameState): boolean => s.player.lantern !== 'votive' && !s.player.shutterOpen;

/** The turn log. One short sentence for each thing that matters, in order. */
export function narrate(before: GameState, events: readonly GameEvent[], after: GameState): string[] {
  const out: string[] = [];
  const kinds = new Map<number, string>([...before.enemies, ...after.enemies].map((e) => [e.id, e.kind]));
  const who = (id: number): string => cap(nameOf(kinds.get(id) ?? 'husk'));
  const dead = new Set(events.flatMap((e) => (e.type === 'enemyDeath' ? [e.id] : [])));
  let wounded = false;
  for (const ev of events) {
    switch (ev.type) {
      case 'strike': if (!dead.has(ev.target)) out.push(`You strike ${nameOf(kinds.get(ev.target) ?? 'husk')}.`); break;
      case 'shove':
        if (passed(events) === ev.target) out.push(`You change places with ${nameOf(kinds.get(ev.target) ?? 'husk')}.`);
        else if (ev.result === 'blocked') out.push(`${who(ev.target)} does not budge.`);
        else if (ev.result === 'moved') out.push(`You shove ${nameOf(kinds.get(ev.target) ?? 'husk')}. It slides ${plural(distance(ev.from, ev.to), 'tile')}.`);
        else if (ev.result === 'collide') out.push(`You shove ${nameOf(kinds.get(ev.target) ?? 'husk')} into ${events.filter((e) => e.type === 'enemyHurt').length > 1 ? 'another creature. Both are hurt' : 'something hard'}.`);
        break;
      case 'enemyDeath':
        out.push(ev.cause === 'pit' ? `${cap(nameOf(ev.kind))} drops into the pit.` : `${cap(nameOf(ev.kind))} is dead.`);
        break;
      case 'enemyWindup': out.push(`${who(ev.id)} raises an attack.`); break;
      case 'enemyStrike': if (!ev.hit) out.push(`${who(ev.id)} strikes and misses.`); break;
      case 'playerHurt': wounded = true; out.push(`${ev.by === 'other' ? 'You have stayed too long, and the dark takes its share' : ev.by === 'pit' ? 'You are hurt' : `${cap(nameOf(ev.by))} hits you`}: ${plural(ev.amount, 'heart')} lost, ${ev.hp} left.`); break;
      case 'playerHeal': out.push(`You recover ${plural(ev.amount, 'heart')}.`); break;
      case 'lampOut': out.push('The oil is gone. The lantern lights only the tile you face.'); break;
      case 'brazier': out.push(ev.lit ? 'The brazier catches.' : 'A brazier goes out.'); break;
      case 'stairsOpen': out.push('Stone grinds. The stair is open.'); break;
      case 'enemySpawn': out.push(`${cap(newcomer(ev.kind))} crawls out of the dark.`); break;
      case 'pickup': out.push({ oil: 'You refill the lantern.', heart: 'You take the votive heart.', ash: 'You gather the ash.', tool: 'You take the tool.' }[ev.kind]); break;
      case 'lightExpired': out.push('A light burns out.'); break;
      case 'enemySpecial':
        if (ev.name === 'shadeLeft') out.push('The keeper has left something lying in the dark.');
        else if (ev.name === 'shadeBurnt') out.push('Light falls on what the keeper left, and then it is nothing.');
        else if (ev.name === 'shade') out.push('You wait with it in the dark. It gets up, and follows you.');
        else if (ev.name === 'woken') {
          const tolled = after.floor.gatherings > before.floor.gatherings;
          const kind = kinds.get(ev.id) ?? 'husk';
          const said = tolled ? 'The bell wakes whatever stands here. For a turn nothing will hold it.'
            : kind === 'saintA' || kind === 'saintB' ? 'No light holds the last Saint for long. It wakes.' : `${who(ev.id)} has stood too long in the firelight, and wakes.`;
          if (!out.includes(said)) out.push(said);
        }
        break;
      case 'shutter': out.push(ev.open ? 'You open the shutter.' : 'You close the shutter.'); break;
      default: break;
    }
  }
  if (!wounded && after.player.oil <= 5 && before.player.oil > 5 && after.floor.index === before.floor.index) out.push('The oil is running low.');
  return out;
}
