/** All the prose that is not a rule. Kept short: the player reads it standing up. */
import type { CommandId } from '../app/input';
import type { EnemyKind, Stratum } from '../core/index';

export const STRATA: Record<Stratum, { name: string; epigraph: string }> = {
  cloister: { name: 'The Cloister', epigraph: 'The lamps are out in the nave. The statues are not where they were.' },
  cistern: { name: 'The Cistern', epigraph: 'Below the nave the water is warm. It has no business being warm.' },
  undersun: { name: 'The Undersun', epigraph: 'Three hundred years of one afternoon are stored down here. Mind your eyes.' },
};

export interface Inscription { id: string; stratum: Stratum; text: string; where: string; from?: number }

export const INSCRIPTIONS: readonly Inscription[] = [
  { id: 's0', stratum: 'cloister', from: 2, text: 'How to pick up a shadow. Shut the lamp. Stand where it lies. Then do nothing at all, until it gets up with you.', where: 'A child\u2019s hand, very neat, by the kitchen door' },
  { id: 'c0', stratum: 'cloister', from: 3, text: 'The old sexton died at night, with the lamps shut. Something was left lying on the stones, like a coat. The novice held up a candle to see what it was, and then it was nothing.', where: 'Chalk, on the stair above the garden' },
  { id: 'c1', stratum: 'cloister', text: 'Fill the lamp at four. Trim it at five. Light it at six. At seven, do not look up.', where: 'Rule of the lamplighters, painted by the stair' },
  { id: 'c2', stratum: 'cloister', text: 'To the masons, for moving one figure from the nave to the yard: nine pence. To the masons, next morning, for the same figure: nine pence.', where: 'Account book, nailed to a door' },
  { id: 'c3', stratum: 'cloister', text: 'Brother Anselm asked whom the statues commemorate. Nobody liked to tell him that we did not carve them.', where: 'Chapter minutes, the last page' },
  { id: 'c4', stratum: 'cloister', text: 'Candles do not keep them out. Candles keep them where they are. Please teach the novices the difference.', where: 'Notice in the vestry' },
  { id: 'c5', stratum: 'cloister', text: 'The sexton has asked for a second spade. He says the first one is being used.', where: 'Account book, in a different hand' },
  { id: 'c6', stratum: 'cloister', text: 'I have turned my back on it four times and counted its steps each time. It is always nearer than the number.', where: 'Charcoal, low on the wall' },
  { id: 's7', stratum: 'cistern', from: 6, text: 'The sun will not lie down for strangers. It knew the one who dug, and it knew the sisters. Somebody would have to bring them, and they would have to be dead. They weigh nothing.', where: 'Slate, propped where the last lamplighter slept' },
  { id: 's1', stratum: 'cistern', text: 'The water came up through the floor on a clear day. It was as warm as a bath, and it was orange.', where: 'Scratched along the high-water mark' },
  { id: 's2', stratum: 'cistern', text: 'We let down a lamp on a chain to learn the depth. The chain came back. The lamp is still burning. We can see it from here.', where: 'Cut into the well-head' },
  { id: 's3', stratum: 'cistern', text: 'The twins were cut from one block. Neither has forgiven the other the missing half.', where: 'Mason\u2019s note, under a plinth' },
  { id: 's4', stratum: 'cistern', text: 'My daughter learned to walk down here. She does it backwards, holding a candle.', where: 'Pencil, at the height of a table' },
  { id: 's5', stratum: 'cistern', text: 'Do not pity it for standing still. It is not resting. It is leaning on the light with its whole weight.', where: 'Rule of the lamplighters, a later addition' },
  { id: 's6', stratum: 'cistern', text: 'Moths in the choir stalls again. They at least are honest about what they want.', where: 'Choirmaster\u2019s diary, wet through' },
  { id: 'u1', stratum: 'undersun', text: 'It was the bishop\u2019s idea to hold the sun above the tower one hour longer, for the harvest. The chain was forged in a week. We were proud of that chain.', where: 'Foundry stamp and confession' },
  { id: 'u2', stratum: 'undersun', text: 'The first evening it did not set, people danced. By the fourth they had nailed blankets over the windows.', where: 'Parish record' },
  { id: 'u3', stratum: 'undersun', text: 'They came out from under things: beds, eaves, cupped hands. We had left the night nowhere else to be.', where: 'Parish record, unsigned' },
  { id: 'u4', stratum: 'undersun', text: 'It is not angry. It is tired, the way a child is tired, and it is the size of a county.', where: 'Gouged into bone' },
  { id: 'u5', stratum: 'undersun', from: 11, text: 'Nothing can set while it is being watched. Come alone and you will win what we won: a very long afternoon. Come with the one who dug and with the last of the sisters, and when the fires go out, sit with it.', where: 'Engraved on a link of the chain' },
];

/**
 * The next inscription to show. Those that point at the other ending come where they are needed, once; then whatever has
 * not been read; and only when everything has been read do they come again.
 */
export function nextInscription(stratum: Stratum, floor: number, shown: readonly string[], read: readonly string[], pick: number): Inscription | null {
  const fit = INSCRIPTIONS.filter((i) => i.stratum === stratum && floor >= (i.from ?? 0) && !shown.includes(i.id));
  const fresh = fit.filter((i) => !read.includes(i.id));
  const pool = fresh.length ? fresh : fit;
  const special = pool.find((i) => i.from !== undefined);
  if (special) return special;
  return pool.length ? pool[pick % pool.length]! : null;
}

/**
 * From the lamplighter before this one, to whoever comes after. Never sent. Each is found by doing one unusual thing,
 * in any order, so each stands alone.
 */
export const LETTERS = {
  quarrel: 'You will hear that they hunt us together. They do not. I have seen a singer cut down a husk that stood in its way, and not miss a note. They are no more a pack than people waiting on the same bridge.',
  softly: 'I went down three floors today and hurt nobody. I walked with my face to them, all the way, saying good afternoon. It takes longer. I had not known how loud the knife was until I left it in its sheath.',
  clean: 'The mason\u2019s boy asked me if it hurts them to be pushed. I said stone feels nothing. Then I went home and could not eat. I have never once asked one that was awake.',
  shut: 'My lamp broke on the second landing and I did the rest with my eyes closed. It is not so dark down there. One learns who is standing where by who has stopped breathing. I think some of them were being quiet for my sake.',
  empty: 'They will offer you things on the stair. Rings, hooks, a saint\u2019s left hand. I took nothing once, to see. It was very quiet. Then, I swear to you, something held the door.',
  rounds: 'Old Pell made his novices do the twenty-four rooms before he gave them a wick. I hated him for it. I was forty before I noticed that every way I had ever got out of anything was one of his rooms.',
  shelf: 'Four lamps on the shelf and I have carried them all. The hooded one is for people who know what they are looking for. The narrow one is for the proud. The round one is for the frightened, and it is the best of them. The double one was made for someone with nobody to walk behind them.',
  late: 'I counted wrong. I thought there were seven evenings\u2019 worth of oil left in the world and there were eight. So I went down once more with everything against me, and it was the same stair. Whoever you are: it was always the same stair. I am leaving you the good boots.',
} as const;

/** Shown when the player has taken what a keeper left behind. It has a price, and says so. */
export const SHADE = { title: 'A shade follows you', text: 'It weighs nothing. From now on the bell will find you sooner.' } as const;
/** The last choice, when enough of them have come along. */
export const LAST_SHADE = { title: 'The fires go out', text: 'It has stopped burning. What is left of it lies on the stones in the dark.' } as const;

export const BOSS_LINES: Partial<Record<EnemyKind, { arrive: string; fall: string }>> = {
  sexton: { arrive: 'He has dug a place for everyone in the parish, and he sends them up one at a time. He will not lift the spade himself until something hurts him.', fall: 'The spade stands up by itself for a moment.' },
  saintA: { arrive: 'One of them is looking at you. Worry about the other.', fall: 'Neither of them is looking now. They have never been so alike.' },
  drownedSun: { arrive: 'It fills the crypt from wall to wall. In all that time nobody has let it close its eye.', fall: '' },
};

const DEATHS: Record<string, readonly string[]> = {
  husk: ['A husk is slow. You had all the time in the world, and then a little less.', 'It had been walking towards you since before you were born.'],
  lurcher: ['Two steps in the dark. You had allowed for one.', 'You looked away for as long as it takes to say so.'],
  moth: ['It wanted the lamp. You were holding the lamp.'],
  cantor: ['The note carried the length of the aisle, and you were standing in the aisle.', 'It held the note. You did not.'],
  brute: ['It never hurried. It had seen where you were going.', 'There was no moving it. There was only moving you.'],
  eclipse: ['Your light went in and did not come out.'],
  snuffer: ['It only wanted the fire out. You were standing next to the fire.'],
  wraith: ['It came through the wall you had put your back to.'],
  monstrance: ['You held up a light to see it better. It thought you had come to pray.'],
  echo: ['You stepped back. So did it, from the other side.'],
  sexton: ['There was one place left. It was your size.'],
  saintA: ['You kept your eyes on her sister.'],
  saintB: ['You kept your eyes on her sister.'],
  drownedSun: ['For a moment it was daytime.', 'It did not notice. It turned over in its sleep.'],
  other: ['You stayed until the dark ran out of patience.', 'The bell had been counting. You had stopped.'],
};
export function deathLine(killer: string | null, pick: number): string {
  const lines = DEATHS[killer ?? 'other'] ?? DEATHS.other!;
  return lines[pick % lines.length]!;
}

/** What to do about it next time. One sentence or two, and only what the rules bear out. */
const COUNSEL: Record<string, string> = {
  husk: 'It raises its attack beside you and strikes a turn later. Strike it then, or step away.',
  lurcher: 'It moves two tiles at a time, and its blow also reaches the tile behind you. Step aside, not back.',
  moth: 'Close the shutter when it comes near. In the dark it rests, and one blow kills it.',
  cantor: 'It sings along a whole row or column. Leave the line, or keep a creature between you.',
  brute: 'Step aside when it swings. It needs a turn to lift the bell again: strike then, in the dark.',
  eclipse: 'Your lamp is no help beside it. It moves only every other turn: strike on the turn it rests.',
  wraith: 'Walls do not stop it, light does. Keep it in front of you.',
  monstrance: 'A brazier can keep it shining when you turn away. Shove it clear of the firelight while it is stone.',
  echo: 'It steps the other way when you move. If it marks your tile, step clear or kill it before it strikes.',
  sexton: 'He cannot reach further than the three tiles before him. Wound him, step away, and let him come.',
  saintA: 'Your light holds only the nearer sister. Her lance reaches three tiles in a line: stand beside the line.',
  saintB: 'Your light holds only the nearer sister. The censer reaches every tile around her: keep two steps away.',
  drownedSun: 'It burns rows and columns, then diagonals, and marks them first. At high tide your light frees it.',
  other: 'A closed shutter makes the bell count two a turn. Light the braziers, go down, and leave the rest standing.',
};
export const counsel = (killer: string | null): string | null => COUNSEL[killer ?? 'other'] ?? null;

export const ENDINGS = {
  dawn: {
    title: 'A Long Afternoon',
    text: [
      'The chain parts. The sun goes up through the crypt, the cistern and the broken nave, and takes its old place above the tower.',
      'Everything you turned your back on is standing where the light found it. There are a great many statues. People come out to lean on them and talk about the weather.',
      'You fill the lamp at four. You trim it at five. At seven you look up, and it has not moved.',
    ],
    note: 'There is another way to end this. The carvings kept in your codex say how.',
  },
  dusk: {
    title: 'Evening',
    text: [
      'There is no light left to see it by. Nobody is watching. After three hundred years, the sun sets.',
      'Things pass you on the stair, going up, keeping politely to the wall. The sexton is among them, and two sisters who are not speaking. They have a long way to travel, back to the undersides of beds and eaves.',
      'You sit on the tower steps with a cold lamp. It gets properly dark. Nobody had told you about the stars. Some hours later, without anyone\u2019s help, it gets light.',
    ],
    note: '',
  },
} as const;

/** The whole rulebook, for looking things up. */
export const RULES: readonly [string, string][] = [
  ['Light', 'A creature in light is stone: held, safe from your blade, easy to shove. In darkness it is flesh: free, and mortal.'],
  ['Your lantern', 'It shines the way you face, and you face the way you move. Turning in place takes a turn, and so does the shutter.'],
  ['Oil', 'An open lantern burns 1 oil a turn. Empty, it lights only the tile you face. Kills, flasks and each new floor give more.'],
  ['Shadows', 'Walls, pillars and most stone creatures stop light. Whatever stands behind them is free.'],
  ['A turn', 'You act. The light falls anew. Then every creature it does not hold acts, all by that same light.'],
  ['Attacks', 'A creature marks tiles, and strikes them a turn later. Light only delays a raised attack. Shoving the creature away ends it.'],
  ['Shoving', 'Shoved stone slides until something stops it. Against another creature, both are hurt. In a pit it is gone, and pays double ash.'],
  ['Braziers', 'Light them all to open the stair. Their light holds a creature for ten turns, then wakes it. A keeper puts out fires.'],
  ['The Gathering', 'At zero something new crawls out of the dark, sooner each time. A closed shutter doubles the count. Late bells wake everything for a turn.'],
  ['Keepers', 'On floors 4, 8 and 12 only the keeper\u2019s death opens the stair. There the bell calls nobody, but wakes the keeper for one turn.'],
  ['Ash', 'Kills leave ash. Shrines take it. After a floor you take a boon or 2 ash, and ash can mend you, dearer each time.'],
  ['Strange floors', 'A few floors have a rule of their own: a turning beam, light turned over, dead that burn on. It stays written on the screen.'],
];

/** How to do what each lesson asks, for keys and mouse, and for touch. Index = lesson - 1. */
export const LESSON_KEYS: readonly { keys: (key: (id: CommandId) => string) => string; touch: string }[] = [
  { keys: (k) => `Arrow keys to step, or ${(['north', 'west', 'south', 'east'] as const).map(k).join(' ')}, or click a tile. ${k('wait')} waits.`, touch: 'Tap a tile beside you, swipe, or use the arrows.' },
  { keys: (k) => `Shift and a direction, or a right click, turns in place. ${k('shutter')} works the shutter.`, touch: 'Turn, then a direction, turns in place. Shutter closes or opens the lantern.' },
  { keys: () => '', touch: '' },
  { keys: () => '', touch: '' },
  { keys: (k) => `Point at anything, or press ${k('look')}, to read what it will do.`, touch: 'Hold a finger on anything to read what it will do.' },
];

export const PREMISE = 'The sun went down under the cathedral and did not come up. You are the last lamplighter. Go and see about it.';
