/**
 * Deeds unlock choices, never strength: more lanterns, more kinds of relic to be offered, harder vigils.
 * Every deed says plainly how it is done and how far along the player is.
 */
import type { GameEvent, GameState, LanternId } from '../core/index';
import { MAX_VIGIL, type Profile } from './profile';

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
}

const feat = (id: string) => (p: Profile): [number, number] => [p.feats.includes(id) ? 1 : 0, 1];

export const DEEDS: readonly Deed[] = [
  { id: 'descent', name: 'Mind the Step', how: 'Reach floor 3.', gives: 'The Bullseye lantern', lantern: 'bullseye', progress: (p) => [p.totals.deepest, 3] },
  { id: 'lamplighter', name: 'Lamplighter', how: 'Light 25 braziers, over any number of runs.', gives: 'The Votive lantern', lantern: 'votive', progress: (p) => [p.totals.braziers, 25] },
  { id: 'sexton', name: 'The Second Spade', how: 'Kill the Sexton on floor 4.', gives: 'The Janus lantern', lantern: 'janus', progress: (p) => [p.killsByKind.sexton ?? 0, 1] },
  { id: 'drop', name: 'A Long Drop', how: 'Shove 8 creatures into pits, over any number of runs.', gives: 'Relics for shoving', opens: ['lever', 'long_shove', 'procession', 'hook'], progress: (p) => [p.totals.pitKills, 8] },
  { id: 'waterline', name: 'Below the Water Line', how: 'Reach floor 5.', gives: 'Relics and ink for working in the dark', opens: ['knife_dark', 'backdraft', 'sacristans_key', 'blink'], progress: (p) => [p.totals.deepest, 5] },
  { id: 'pair', name: 'Two at Once', how: 'Kill two creatures in the same turn.', gives: 'Relics for fighting crowds', opens: ['pike', 'thin_veil', 'swap'], progress: feat('pair') },
  { id: 'untouched', name: 'Untouched', how: 'Leave floor 3 or any deeper floor without losing a heart on it.', gives: 'Relics for the patient', opens: ['dripping_candle', 'paper_shroud', 'lens'], progress: feat('untouched') },
  { id: 'farside', name: 'Bad Company', how: 'Reach floor 9.', gives: 'Cursed relics, which take as well as give', opens: ['glass_heart', 'blind_saint', 'crow_tithe'], progress: (p) => [p.totals.deepest, 9] },
  { id: 'dawn', name: 'A Long Afternoon', how: 'Kill the Drowned Sun on floor 12.', gives: 'An ending', progress: feat('dawn') },
  { id: 'dusk', name: 'Evening', how: 'In one descent, let all three keepers (floors 4, 8 and 12) die while the tile you stand on is dark.', gives: 'The other ending', progress: feat('dusk') },
];

export const isDone = (d: Deed, p: Profile): boolean => { const [n, of] = d.progress(p); return n >= of; };
export const hasLantern = (p: Profile, id: LanternId): boolean => DEEDS.every((d) => d.lantern !== id || isDone(d, p));
export const deedFor = (id: LanternId): Deed | undefined => DEEDS.find((d) => d.lantern === id);
/** Vigil n+1 opens by winning at vigil n. */
export const topVigil = (p: Profile): number => Math.min(MAX_VIGIL, p.vigilWon + 1);
export const lockedIds = (p: Profile): string[] => DEEDS.filter((d) => d.opens && !isDone(d, p)).flatMap((d) => [...d.opens!]);

/** Deeds done but not yet announced. */
export const news = (p: Profile): Deed[] => DEEDS.filter((d) => isDone(d, p) && !p.told.includes(d.id));

/** Fold one turn into the lifetime totals. */
export function tally(p: Profile, before: GameState, events: readonly GameEvent[], floorDamage: number): Profile {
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
    else if (e.type === 'phase' && e.phase === 'boon' && before.phase === 'play' && before.floor.index >= 3 && floorDamage === 0) addFeat('untouched');
  }
  if (deaths >= 2) addFeat('pair');
  return next;
}
