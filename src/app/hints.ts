/** One short word of help the first time something new appears on a floor. Each is given once, ever. */
import { CRUMBLE, GATHER_BITE } from '../core/index';
import type { EnemyKind, GameState } from '../core/index';

export interface Hint { id: string; icon: string; text: string; when: (s: GameState) => boolean }

const meets = (kind: EnemyKind) => (s: GameState): boolean => s.enemies.some((e) => e.kind === kind);

/** Most pressing first: only one is shown at a time. */
export const HINTS: readonly Hint[] = [
  { id: 'sexton', icon: 'sexton', when: meets('sexton'), text: 'The Sexton raises husks from dark graves, and does not strike until he is hurt. Shove a stone husk into him.' },
  { id: 'saints', icon: 'saintA', when: meets('saintA'), text: 'Your light holds only the nearer Saint. Watch where the other one stands, and strike the one that is dark.' },
  { id: 'sun', icon: 'drownedSun', when: meets('drownedSun'), text: 'At high tide the rule turns over: light frees, darkness holds. The tide is written beside its health.' },
  { id: 'keeperbell', icon: 'bell', when: (s) => s.floor.boss && s.enemies.length > 0 && s.floor.gatherIn <= 12, text: 'At zero this bell calls nobody. It wakes the keeper for one turn, and no light will hold it. Be out of reach.' },
  { id: 'gathering', icon: 'bell', when: (s) => !s.floor.boss && s.floor.gatherIn <= 12 && s.floor.gatherings === 0, text: 'The bell is nearly at zero. Then something new crawls out of the dark, and sooner each time. Finish this floor and go down.' },
  { id: 'bite', icon: 'bell', when: (s) => !s.floor.boss && s.floor.gatherings >= GATHER_BITE - 1, text: 'You have been here very long. From now on each toll wakes everything on this floor, light or no light. Go down.' },
  { id: 'longnight', icon: 'eclipse', when: (s) => s.vigil >= 8, text: 'On this vigil your lantern holds nothing on a turn in which you step. Stand still, turn or strike, and it holds as ever.' },
  { id: 'oil', icon: 'oil', when: (s) => s.player.oil <= 15, text: 'An open lantern burns 1 oil a turn. Empty, it lights only the tile you face. Kills, flasks and the next floor give more.' },
  { id: 'awake', icon: 'look', when: (s) => s.enemies.some((e) => e.data.loose === 2), text: 'An open eye above a creature means that it is awake. No light holds it any more, but your blade always hurts it.' },
  { id: 'moth', icon: 'moth', when: meets('moth'), text: 'A Lamp Moth is the other way round: light frees it, darkness holds it. Close the shutter, then strike it.' },
  { id: 'cantor', icon: 'cantor', when: meets('cantor'), text: 'A Cantor sings down a whole row or column. Leave the line, or put a creature or a pillar between you.' },
  { id: 'lurcher', icon: 'lurcher', when: meets('lurcher'), text: 'A Lurcher moves two tiles a turn and walks around your light. Do not count on it being far away.' },
  { id: 'brute', icon: 'brute', when: meets('brute'), text: 'A Bellringer cannot be shoved, and it hits hard. Step aside when it swings, then strike it in the dark.' },
  { id: 'eclipse', icon: 'eclipse', when: meets('eclipse'), text: 'Your light goes out near an Eclipse. It is always flesh, and moves only every other turn: strike on the turn it rests.' },
  { id: 'monstrance', icon: 'monstrance', when: meets('monstrance'), text: 'A Monstrance shines while light falls on it, and holds whatever stands near. Look away, and its light goes out too.' },
  { id: 'echo', icon: 'echo', when: meets('echo'), text: 'An Echo moves only when you step, and always the other way. Beside you it raises its attack, whether you step or not.' },
  { id: 'snuffer', icon: 'snuffer', when: meets('snuffer'), text: 'A Snuffer puts out braziers and does not care for you. Your lantern holds it. A brazier does not.' },
  { id: 'wraith', icon: 'wraith', when: meets('wraith'), text: 'A Wraith walks through walls. Only light stops it, so do not trust your back to stone.' },
  { id: 'goal', icon: 'brazier', when: (s) => s.floor.index === 1 && !s.floor.stairsOpen, text: 'Light every brazier to open the stair down: walk into one to light it. The bell counts the turns until something new comes.' },
  { id: 'shrine', icon: 'ash', when: (s) => s.floor.tiles.includes('shrine') && s.player.ash >= 4, text: 'There is a shrine on this floor. Walk into it to trade ash for hearts, oil or a relic.' },
  { id: 'stair', icon: 'stair', when: (s) => s.floor.stairsOpen && s.floor.index === 1, text: 'Every brazier burns, so the stair is open. Walk onto it to go down. Whatever is left up here can stay.' },
  { id: 'woken', icon: 'brazier', when: (s) => s.enemies.some((e) => (e.data.bask ?? 0) >= CRUMBLE / 2), text: `Firelight does not hold for ever. After ${CRUMBLE} turns in it a creature wakes. Shove it out, or be gone by then.` },
  { id: 'pit', icon: 'procession', when: (s) => s.floor.tiles.includes('pit'), text: 'Shoved stone slides until something stops it. Send a creature into a pit and it is gone, for double ash.' },
];

export const nextHint = (s: GameState, given: readonly string[]): Hint | null =>
  s.phase !== 'play' || s.tutorial || s.station !== null ? null : HINTS.find((h) => !given.includes(h.id) && h.when(s)) ?? null;

/** Said with the first cursed relic on offer, where the choice is made. */
export const CURSED_HINT = { id: 'cursed', text: 'A cursed relic is stronger than the others and takes something for it. Nobody has to carry one.' } as const;
