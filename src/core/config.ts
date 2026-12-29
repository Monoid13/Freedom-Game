import type { EnemyKind, LanternId } from './types.ts';

/** Every balance number in one place. tools/balance.ts is the judge of these. */
export const LAST_FLOOR = 12;
export const BRAZIER_RADIUS = 2;
/** Radius of the light a monstrance gives back while any light falls on it. */
export const MONSTRANCE_RADIUS = 2;
/** The turning lamp: how far its beam reaches, and for how many turns it points one way. */
export const LAMP_REACH = 5, LAMP_TURNS = 2;
/** How many turns the dead burn on a field of candles. */
export const PYRE_TURNS = 8;
/** An eclipse swallows light within dx² + dy² <= 4. */
export const ECLIPSE_REACH_SQ = 4;
export const START_HP: Record<LanternId, number> = { hooded: 5, bullseye: 6, votive: 4, janus: 5 };
export const DESCEND_OIL = 8;
export const KILL_OIL = 3;
export const FLASK_OIL = 15;
export const DECLINE_ASH = 2;
/** Beside the boon after a floor, ash buys this many hearts; the price, and by how much each purchase raises it for the rest of the descent. */
export const MEND_HEARTS = 1, MEND_PRICE = 30, MEND_RISE = 25;
/** Chance of a free healing boon in the last slot on a wounded, non-keeper floor. */
export const MEND_CHANCE = 0.2;
export const SHROUD_ASH = 12;
/** Each keeper's shade you carry brings the Gathering this many turns sooner on every later floor. */
export const SHADE_TOLL = 6;
export const MAX_TOOLS = 3;
export const GATHER_FIRST = 30;
export const GATHER_NEXT = 10;
export const GATHER_MIN = 3;
/** From this toll on (on a keeper's floor from the first), light holds nothing for one turn after the bell. */
export const GATHER_BITE = 7;
/** From this toll on each also shakes a spark into a cold brazier: whoever holds out so long is let through. */
export const GATHER_SPARK = 14;
/** From vigil 6 on, a floor that has heard this many tolls leaves no boon. */
export const ALTAR_COLD = 5;
/** From this toll on each also takes a heart. Nobody should get here: it only ends what would never end. */
export const GATHER_DOOM = 20;
/** Turns a creature hesitates at the edge of fixed light before it walks in. */
export const BALK = 3;
/** Turns a creature can stand as stone in fixed light before it wakes for good. Its count is data.bask. */
export const CRUMBLE = 10;

export const HP: Record<EnemyKind, number> = {
  husk: 1, lurcher: 1, moth: 1, cantor: 1, brute: 3, eclipse: 2, snuffer: 1, wraith: 2, monstrance: 1, echo: 1,
  sexton: 4, saintA: 5, saintB: 5, drownedSun: 20,
};
export const ASH: Record<EnemyKind, number> = {
  husk: 1, lurcher: 1, moth: 1, cantor: 2, brute: 3, eclipse: 2, snuffer: 1, wraith: 2, monstrance: 2, echo: 2,
  sexton: 6, saintA: 4, saintB: 4, drownedSun: 0,
};
/** Spawn budget cost, first floor it appears on, and weight. */
export const SPAWN: { kind: EnemyKind; cost: number; from: number; weight: number }[] = [
  { kind: 'husk', cost: 1, from: 1, weight: 6 },
  { kind: 'lurcher', cost: 1.5, from: 2, weight: 3 },
  { kind: 'moth', cost: 1, from: 3, weight: 2 },
  { kind: 'cantor', cost: 2, from: 3, weight: 2 },
  { kind: 'brute', cost: 2.5, from: 3, weight: 1.5 },
  { kind: 'monstrance', cost: 1, from: 5, weight: 2 },
  { kind: 'echo', cost: 1.5, from: 6, weight: 2 },
  { kind: 'eclipse', cost: 2, from: 7, weight: 1.5 },
  { kind: 'snuffer', cost: 1, from: 7, weight: 1.5 },
  { kind: 'wraith', cost: 2, from: 9, weight: 2.5 },
];
/** Index = depth. Boss floors build their own cast. */
export const BUDGET = [0, 5, 9, 12, 0, 15, 16, 17, 0, 20, 21.5, 23, 0];
/** The most creatures a floor draws from its budget. Omens and relics add to it, up to CROWD in all. */
export const CAST = 8;
export const CROWD = 9;
/** How many of a floor's creatures are awake from the start: light never holds them. Index = depth. */
export const AWAKE = [0, 0, 0, 0, 0, 2, 2, 3, 0, 3, 4, 4, 0];
/** The Gathering calls no more while this many creatures stand on the floor. */
export const GATHER_CROWD = 12;
/** Nor while this many of those it called still stand. */
export const CALLED = 5;
export const BRAZIERS = [0, 2, 2, 3, 3, 3, 3, 3, 4, 3, 3, 4, 4];
export const LANTERN_OIL: Record<LanternId, number> = { hooded: 60, bullseye: 60, votive: 70, janus: 60 };
