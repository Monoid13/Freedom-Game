/**
 * Deeds unlock choices, never strength. The first kind opens lanterns and kinds of relic, and comes by itself in the first
 * hours. The second kind asks for a way of playing one would not think of, and pays with a letter to read.
 * Every deed says plainly how it is done and how far along the player is.
 */
import { LANTERNS, STATIONS, VIGILS } from '../core/index';
import type { GameEvent, GameState, LanternId } from '../core/index';
import { stationId } from './stations';
import { LETTERS } from '../ui/story';
import { LANTERN_IDS, MAX_VIGIL, type Profile } from './profile';

export interface Deed {
  id: string;
  name: string;
  how: string;
  /** What it adds, in words. */
  gives: string;
  progress: (p: Profile) => [number, number];
  lantern?: LanternId;
  /** Relic and tool ids that join the pool. */
  opens?: readonly string[];
  /** What there is to read once it is done. */
  letter?: string;
}

const feat = (id: string) => (p: Profile): [number, number] => [p.feats.includes(id) ? 1 : 0, 1];

const LETTER = (id: keyof typeof LETTERS): Pick<Deed, 'gives' | 'letter'> => ({ gives: 'A letter', letter: LETTERS[id] });

export const DEEDS: readonly Deed[] = [
  { id: 'descent', name: 'Mind the Step', how: 'Reach floor 3.', gives: 'The Bullseye lantern', lantern: 'bullseye', progress: (p) => [p.totals.deepest, 3] },
  { id: 'lamplighter', name: 'Lamplighter', how: 'Light 25 braziers, over any number of descents.', gives: 'The Votive lantern', lantern: 'votive', progress: (p) => [p.totals.braziers, 25] },
  { id: 'sexton', name: 'The Second Spade', how: 'Kill the Sexton on floor 4.', gives: 'The Janus lantern', lantern: 'janus', progress: (p) => [p.killsByKind.sexton ?? 0, 1] },
  { id: 'drop', name: 'A Long Drop', how: 'Shove 8 creatures into pits, over any number of descents.', gives: 'Relics for shoving', opens: ['lever', 'long_shove', 'procession', 'hook'], progress: (p) => [p.totals.pitKills, 8] },
  { id: 'waterline', name: 'Below the Water Line', how: 'Reach floor 5.', gives: 'Relics and ink for working in the dark', opens: ['knife_dark', 'backdraft', 'sacristans_key', 'blink'], progress: (p) => [p.totals.deepest, 5] },
  { id: 'pair', name: 'Two at Once', how: 'Kill two creatures in the same turn.', gives: 'Relics for fighting crowds', opens: ['pike', 'thin_veil', 'swap'], progress: feat('pair') },
  { id: 'untouched', name: 'Untouched', how: 'Leave floor 3 or any deeper floor without losing a heart on it.', gives: 'Relics for the patient', opens: ['dripping_candle', 'paper_shroud', 'lens'], progress: feat('untouched') },
  { id: 'farside', name: 'Bad Company', how: 'Reach floor 9.', gives: 'Cursed relics, which take as well as give', opens: ['glass_heart', 'blind_saint', 'crow_tithe'], progress: (p) => [p.totals.deepest, 9] },
  { id: 'dawn', name: 'A Long Afternoon', how: 'Kill the Drowned Sun on floor 12.', gives: 'An ending', progress: feat('dawn') },
  { id: 'dusk', name: 'Evening', how: 'Let the sun set. The carvings on the way down say how.', gives: 'The other ending', progress: feat('dusk') },
  { id: 'quarrel', name: 'Somebody Else\u2019s Quarrel', how: 'Let one creature\u2019s blow kill another.', progress: feat('quarrel'), ...LETTER('quarrel') },
  { id: 'softly', name: 'Walk Softly', how: 'Finish floor 3 or any deeper floor without killing anything.', progress: feat('softly'), ...LETTER('softly') },
  { id: 'clean', name: 'A Clean Blade', how: 'Finish floor 3 or any deeper floor with 3 kills or more, none of them by your blade.', progress: feat('clean'), ...LETTER('clean') },
  { id: 'shut', name: 'Eyes Shut', how: 'Finish floor 3 or any deeper floor without once opening the shutter on it.', progress: feat('shut'), ...LETTER('shut') },
  { id: 'empty', name: 'Nothing in Your Hands', how: 'Reach floor 5 carrying no relic and no tool.', progress: feat('empty'), ...LETTER('empty') },
  { id: 'rounds', name: 'The Rounds', how: 'Solve every station.', progress: (p) => [STATIONS.filter((_, i) => p.stations[stationId(i)]).length, STATIONS.length], ...LETTER('rounds') },
  { id: 'shelf', name: 'The Whole Shelf', how: 'Reach an ending with each of the four lanterns.', progress: (p) => [LANTERN_IDS.filter((id) => p.winsByLantern[id]).length, 4], ...LETTER('shelf') },
  { id: 'late', name: 'The Last Vigil', how: `Reach an ending at vigil ${MAX_VIGIL}.`, progress: (p) => [p.vigilWon >= MAX_VIGIL ? 1 : 0, 1], ...LETTER('late') },
];

export const isDone = (d: Deed, p: Profile): boolean => { const [n, of] = d.progress(p); return n >= of; };
export const hasLantern = (p: Profile, id: LanternId): boolean => DEEDS.every((d) => d.lantern !== id || isDone(d, p));
export const deedFor = (id: LanternId): Deed | undefined => DEEDS.find((d) => d.lantern === id);
/** Vigil n+1 opens by an ending at vigil n. */
export const topVigil = (p: Profile): number => Math.min(MAX_VIGIL, p.vigilWon + 1);
export const lockedIds = (p: Profile): string[] => DEEDS.filter((d) => d.opens && !isDone(d, p)).flatMap((d) => [...d.opens!]);

/** Deeds done but not yet announced. */
export const news = (p: Profile): Deed[] => DEEDS.filter((d) => isDone(d, p) && !p.told.includes(d.id));

/** Something to try next: whatever is more than half done, else a deed not yet done, a different one each time. */
export function toTry(p: Profile, pick: number): Deed | null {
  const open = DEEDS.filter((d) => !isDone(d, p) && d.id !== 'dusk');
  const share = (d: Deed): number => { const [n, of] = d.progress(p); return n / of; };
  const near = open.filter((d) => share(d) > 0.5).sort((a, b) => share(b) - share(a))[0];
  return near ?? (open.length ? open[pick % Math.min(3, open.length)]! : null);
}

/** What is still ahead, in one line. After an ending another kind of goal each time; and there is always one. */
export function nextGoal(p: Profile): string {
  const deed = toTry(p, p.totals.runs)?.how;
  if (p.vigilWon < 0) return deed ?? 'Reach floor 12.';
  const lantern = LANTERN_IDS.find((id) => !p.winsByLantern[id]);
  const station = STATIONS.findIndex((_, i) => !p.stations[stationId(i)]);
  const open = [
    isDone(DEEDS.find((d) => d.id === 'dusk')!, p) ? null : 'The other ending. The carvings in your codex say how.',
    p.vigilWon < MAX_VIGIL ? `Vigil ${topVigil(p)}, ${VIGILS[topVigil(p)]!.name}.` : null,
    lantern ? `An ending with the ${LANTERNS[lantern].name}.` : null,
    station >= 0 ? `Station ${station + 1}, ${STATIONS[station]!.title}.` : null,
    deed,
  ].filter((x) => !!x);
  return open.length ? open[p.totals.runs % open.length]! : 'Everything is done. Today\u2019s descent is new.';
}

/** What has happened on the present floor, as far as deeds care. */
export interface FloorLog { damage: number; kills: number; blade: number; opened: boolean }
export const newFloorLog = (s: GameState): FloorLog => ({ damage: 0, kills: 0, blade: 0, opened: s.player.shutterOpen });

/** The log after one more turn. A new floor begins a new one. */
export function logTurn(log: FloorLog, events: readonly GameEvent[], after: GameState): FloorLog {
  return events.some((e) => e.type === 'floorEnter') ? newFloorLog(after) : withTurn(log, events, after);
}
/** The log of the floor on which this turn was played, even when it led to the next. */
export function withTurn(log: FloorLog, events: readonly GameEvent[], after: GameState): FloorLog {
  const next = { ...log, opened: log.opened || after.player.shutterOpen };
  for (const e of events) {
    if (e.type === 'playerHurt') next.damage += e.amount;
    else if (e.type === 'enemyDeath') { next.kills++; if (e.cause === 'strike') next.blade++; }
  }
  return next;
}

/** Fold one turn into the lifetime totals. `log` is that of the floor it was played on, with this turn. */
export function tally(p: Profile, before: GameState, events: readonly GameEvent[], after: GameState, log: FloorLog): Profile {
  if (before.tutorial || before.station !== null) return p;
  let next = p;
  const edit = (): Profile => (next === p ? (next = { ...p, totals: { ...p.totals }, killsByKind: { ...p.killsByKind }, feats: [...p.feats] }) : next);
  const addFeat = (id: string): void => { if (!next.feats.includes(id)) edit().feats.push(id); };
  let deaths = 0;
  for (const e of events) {
    if (e.type === 'enemyDeath') {
      deaths++;
      const n = edit();
      n.totals.kills++;
      if (e.cause === 'pit') n.totals.pitKills++;
      n.killsByKind[e.kind] = (n.killsByKind[e.kind] ?? 0) + 1;
    } else if (e.type === 'brazier' && e.lit) edit().totals.braziers++;
    else if (e.type === 'shove' && e.result !== 'blocked') edit().totals.shoved++;
    else if (e.type === 'floorEnter' && e.index > next.totals.deepest) edit().totals.deepest = e.index;
  }
  if (deaths >= 2) addFeat('pair');
  if (events.some((e) => e.type === 'enemyDeath' && e.cause === 'other'
    && events.some((x) => x.type === 'enemyStrike' && x.id !== e.id && x.tiles.some((t) => t.x === e.at.x && t.y === e.at.y)))) addFeat('quarrel');
  const left = before.phase === 'play' && before.floor.index >= 3 && (after.phase === 'boon' || after.phase === 'path' || after.phase === 'won' || after.floor.index > before.floor.index);
  if (left) {
    if (log.damage === 0) addFeat('untouched');
    if (log.kills === 0) addFeat('softly');
    if (log.kills >= 3 && log.blade === 0) addFeat('clean');
    if (!log.opened) addFeat('shut');
  }
  if (events.some((e) => e.type === 'floorEnter' && e.index === 5) && !after.player.relics.length && !after.player.tools.length) addFeat('empty');
  return next;
}
