import type { FloorRule, EnemyInfo, EnemyKind, LanternId, LanternInfo, OmenInfo, RelicInfo, ToolInfo, TutorialInfo, VigilInfo } from './types.ts';
import { HP, SHROUD_ASH } from './config.ts';

const enemy = (kind: EnemyKind, name: string, blurb: string, shovable = true, opaque = true): EnemyInfo =>
  ({ kind, name, blurb, hp: HP[kind], shovable, opaque });

export const ENEMIES: Record<EnemyKind, EnemyInfo> = {
  husk: enemy('husk', 'Husk', 'Walks straight at you, but waits 3 turns at the edge of firelight. It raises its attack beside you, and strikes a turn later for 1.'),
  lurcher: enemy('lurcher', 'Lurcher', 'Moves two tiles at a time and goes around the light. Strikes for 1.'),
  moth: enemy('moth', 'Lamp Moth', 'Moves only in light; in the dark it rests and can be killed. Its touch drains 6 oil, or 1 heart if you have none. Flies over pits and casts no shadow.', true, false),
  cantor: enemy('cantor', 'Cantor', 'Lines up from afar, then sings along the whole line for 1. The first creature or wall in the way stops the song.'),
  brute: enemy('brute', 'Bellringer', 'Cannot be shoved. Swings across the three tiles in front of it for 1, then needs a turn to lift the bell again.', false),
  eclipse: enemy('eclipse', 'Eclipse', 'No light but a flare survives near it. Moves every other turn. Strikes for 1.'),
  snuffer: enemy('snuffer', 'Snuffer', 'Ignores you and puts out lit braziers. Brazier light does not hold it; your lantern does.'),
  wraith: enemy('wraith', 'Wraith', 'Walks through walls, pillars and glass. Pits do not hold it. Strikes for 2.'),
  monstrance: enemy('monstrance', 'Monstrance', 'Walks at you like a husk and strikes for 1. While any light falls on it, it is stone and shines 2 tiles around.'),
  echo: enemy('echo', 'Echo', 'Only moves when you step, and then takes the same step the other way. Strikes for 2.'),
  sexton: enemy('sexton', 'The Sexton', 'Raises husks from graves that lie in the dark. Once hurt, he swings across three tiles for 1, and sinks into the farthest dark grave at every wound. Fires that light a keeper go out.', false),
  saintA: enemy('saintA', 'Saint of the Lance', 'Thrusts three tiles in a line for 2. Light holds only the nearer of the two saints.', false),
  saintB: enemy('saintB', 'Saint of the Censer', 'Strikes all eight tiles around it for 1. A free saint grows wrathful while its twin is held.', false),
  drownedSun: enemy('drownedSun', 'The Drowned Sun', 'Burns along rows and columns, then along diagonals, for 2. At high tide the rule turns over: light frees and darkness holds. No tide lasts.', false),
};

const relic = (id: string, rarity: RelicInfo['rarity'], name: string, text: string, flavour: string): [string, RelicInfo] =>
  [id, { id, name, text, flavour, rarity }];

export const RELICS: Record<string, RelicInfo> = Object.fromEntries([
  relic('mirror_shard', 'common', 'Mirror Shard', 'Your blade also strikes flesh on the tile directly behind you.', 'What you do before it, it does behind you.'),
  relic('weathervane', 'common', 'Weathervane', 'The first time you turn in place after each step takes no time.', 'It turns before the wind does.'),
  relic('vesper_bell', 'common', 'Vesper Bell', 'Lighting the last brazier on a floor heals 1 heart.', 'Rung once, at the end of work.'),
  relic('tallow_hands', 'common', 'Tallow Hands', 'Lighting a brazier or setting a Grave Candle gives you 8 oil.', 'They never quite wash clean.'),
  relic('spite_wick', 'common', 'Spiteful Wick', 'When you lose a heart, a flare of radius 2 burns on your tile for 2 turns.', 'Hurt it and it burns brighter.'),
  relic('vesper_ward', 'common', 'Vesper Ward', 'The first blow that would hurt you on each floor does nothing.', 'A name said over you, long ago.'),
  relic('deep_toll', 'common', 'Toll of the Deep', 'The first creature to fall into a pit on each floor heals you 1 heart.', 'The deep pays its debts.'),
  relic('kindling', 'common', 'Kindling Rite', 'A creature shoved against a brazier takes 2 damage and lights it.', 'Dry old saints burn well.'),
  relic('dripping_candle', 'rare', 'Dripping Candle', 'Waiting leaves a candle of radius 1 on your tile for 3 turns.', 'Patience, in wax.'),
  relic('held_breath', 'common', 'Held Breath', 'After you wait or pour salt, your next strike deals 1 more damage.', 'One, two, and.'),
  relic('follow_through', 'rare', 'Follow Through', 'When your blade kills, you step into the tile the creature stood on.', 'Do not stop where it fell.'),
  relic('quiet_shoes', 'common', 'Felt Slippers', 'The Gathering does not begin to count until you light a brazier, or until turn 40.', 'Worn by those who dust the altars.'),
  relic('backdraft', 'common', 'Backdraft', 'Opening the shutter shoves every creature beside you, stone or not. Bellringers stand firm.', 'The flame has been waiting.'),
  relic('cracked_font', 'common', 'Cracked Font', 'A creature shoved against a wall, pillar or glass takes 1 damage.', 'Stone remembers it can break.'),
  relic('lever', 'common', 'Sexton\'s Lever', 'You can shove Bellringers.', 'Give me a place to stand.'),
  relic('knife_dark', 'common', 'Blackened Knife', 'Your blade deals 1 more damage with the shutter closed or while you stand in darkness.', 'Nothing on it to catch the light.'),
  relic('procession', 'common', 'Procession', 'When you shove a creature and it moves, you step after it.', 'Slowly, and all together.'),
  relic('afterglow', 'rare', 'Afterglow', 'When you turn in place or close the shutter, the tiles your lantern was lighting stay lit for that turn.', 'Close your eyes. Still there.'),
  relic('thin_veil', 'rare', 'Thin Veil', 'Creatures cast no shadow in your lantern\'s light.', 'The light goes through them like grief.'),
  relic('far_lens', 'rare', 'Far Lens', 'Your lantern reaches 3 tiles further, but no longer lights the tile you face.', 'It was ground for watching ships.'),
  relic('reapers_arc', 'rare', 'Reaper\'s Arc', 'Your blade also strikes flesh on the two tiles to either side of your target.', 'The harvest was poor. The scythe was not.'),
  relic('pike', 'rare', 'Processional Pike', 'Your blade also strikes flesh directly behind your target.', 'It once carried a banner.'),
  relic('slow_burn', 'rare', 'Slow Burn', 'Your lantern burns oil only on turns when its light falls on a creature.', 'It feeds on being needed.'),
  relic('paper_shroud', 'rare', 'Paper Shroud', `When a blow would hurt you and you hold ${SHROUD_ASH} ash or more, lose all your ash instead.`, 'Every page a name.'),
  relic('sacristans_key', 'rare', 'Sacristan\'s Key', 'While you stand in the light of a brazier, your blade cuts stone.', 'It opens what should stay shut.'),
  relic('second_wick', 'rare', 'Second Wick', 'When you would die, keep 1 heart and fill your oil. Then this is gone.', 'He always carried a spare.'),
  relic('long_shove', 'rare', 'Grinding Stone', 'A creature you shove deals 1 damage to every creature it slides past.', 'It takes the edge off everything.'),
  relic('glass_heart', 'cursed', 'Glass Heart', 'Your blade deals 1 more damage. So does every blow that lands on you. Nothing heals you.', 'Clear all the way through.'),
  relic('blind_saint', 'cursed', 'Lidless Saint', 'Your shutter cannot be closed. Your lantern burns no oil and reaches 2 tiles further.', 'She asked never to miss anything.'),
  relic('crow_tithe', 'cursed', 'Crow Tithe', 'You are offered 1 more boon after each floor. Two husks join each floor, or take the place of others if it is full.', 'They bring gifts. They bring friends.'),
]);

const tool = (id: string, name: string, charges: number, targeting: ToolInfo['targeting'], range: number, text: string): [string, ToolInfo] =>
  [id, { id, name, text, charges, targeting, range }];

export const TOOLS: Record<string, ToolInfo> = Object.fromEntries([
  tool('flare', 'Flare', 2, 'tile', 5, 'Throw a light of radius 2 to a tile you can see within 5. It burns for 4 turns, and no darkness puts it out.'),
  tool('snuff', 'Snuffing Cap', 2, 'tile', 5, 'Drown a tile within 5 and everything within 1 of it in darkness for 3 turns. Only flares survive it.'),
  tool('blink', 'Raven Ink', 2, 'tile', 4, 'Step from here to any free dark tile within 4, walls or no walls.'),
  tool('mirror', 'Standing Mirror', 2, 'none', 0, 'For 4 turns your lantern also shines behind you.'),
  tool('bell', 'Hand Bell', 2, 'none', 0, 'Every raised attack on the floor is dropped.'),
  tool('salt', 'Blessed Salt', 2, 'dir', 3, 'Pour salt on up to 3 free tiles in a line. No creature steps onto it for 8 turns.'),
  tool('hook', 'Chain Hook', 2, 'dir', 5, 'Drag the first creature within 5 to your side. If a pit lies between, it falls. Drag yourself to what cannot be shoved.'),
  tool('lens', 'Burning Glass', 1, 'none', 0, 'Every creature your lantern is lighting takes 1 damage, stone or not.'),
  tool('candle', 'Grave Candle', 2, 'tile', 1, 'Set a candle of radius 1 on a tile beside you. It burns for 12 turns.'),
  tool('swap', 'Changeling Knot', 2, 'tile', 9, 'Trade places with a creature your lantern is lighting. Keepers refuse.'),
]);

const omen = (id: string, name: string, text: string): [string, OmenInfo] => [id, { id, name, text }];

export const OMENS: Record<string, OmenInfo> = Object.fromEntries([
  omen('moths', 'Moth Season', 'Two more moths. One more oil flask.'),
  omen('drought', 'Dry Wells', 'No oil flasks. Kills give twice the oil.'),
  omen('pits', 'Open Floor', 'More pits. Every creature that falls gives 8 more oil.'),
  omen('restless', 'Restless Dark', 'The Gathering comes 14 turns sooner. One more boon to choose from after this floor.'),
  omen('moonlit', 'Moonlit', 'Moonlight falls in two places. One more lurcher.'),
  omen('embers', 'Old Embers', 'One brazier is already lit. A snuffer knows.'),
  omen('brittle', 'Glass Hour', 'Every blow deals 1 more damage: yours and theirs.'),
  omen('fog', 'Low Fog', 'Your lantern reaches 1 tile less. A heart lies somewhere on the floor.'),
  omen('reliquary', 'Reliquary', 'A tool lies on the floor. So does its keeper, a Bellringer.'),
  omen('pilgrim', 'Pilgrim\'s Way', 'There is a shrine. Two more husks have come to pray.'),
  omen('longwick', 'Long Wick', 'Your oil is filled as you arrive, but burns twice as fast.'),
]);

export const LANTERNS: Record<LanternId, LanternInfo> = {
  hooded: { id: 'hooded', name: 'Hooded Lantern', text: 'A cone ahead of you, one quarter of the circle, 4 tiles deep.' },
  bullseye: { id: 'bullseye', name: 'Bullseye', text: 'A beam one tile wide and 9 tiles long. You begin with 1 more heart.' },
  votive: { id: 'votive', name: 'Votive', text: 'A circle of 2 tiles around you. Burns oil every other turn. Closing it does not hurry the bell.' },
  janus: { id: 'janus', name: 'Janus Lamp', text: 'Two cones, ahead and behind, 3 tiles deep. Your sides are always dark.' },
};

/** Rare floors with a light of their own: Floor.rule. */
export const FLOOR_RULES: Record<FloorRule, { name: string; text: string }> = {
  lamp: { name: 'The Turning Lamp', text: 'A beam turns about the great pillar: a quarter turn every 2 turns.' },
  tide: { name: 'The Drowned Choir', text: 'The rule is turned over here: light frees, darkness holds.' },
  pyre: { name: 'The Field of Candles', text: 'Whatever dies here burns on as a candle for 8 turns.' },
};

/** Index = vigil level. Every level keeps the rules of the levels below it. */
export const VIGILS: VigilInfo[] = [
  { name: 'Vespers', text: 'The descent as it was first walked.' },
  { name: 'Early Gathering', text: 'Lose 1 heart of capacity. The bell tolls 14 turns sooner. Up to one more creature on each floor is awake.' },
  { name: 'Open Eyes', text: 'Up to a second extra creature on each floor is awake. Light never holds awake creatures.' },
  { name: 'Heavy Hands', text: 'Every blow from a creature takes 1 more heart.' },
  { name: 'Old Wounds', text: 'Lose another heart of capacity and start wounded by 1. Neither ash nor boon mends you.' },
  { name: 'The Unwalled', text: 'An awake wraith walks every floor without a keeper.' },
  { name: 'The Cold Altar', text: 'A floor leaves a boon only if you take its stair before the fifth toll.' },
  { name: 'Two by Two', text: 'The bell calls two at a time. The second is an awake Lurcher.' },
  { name: 'The Long Night', text: 'Your lantern holds nothing on a turn in which you step.' },
];

/** Index = floor.index - 1 in a tutorial run. */
export const TUTORIAL: TutorialInfo[] = [
  { title: 'Light holds them', text: 'What your lantern lights turns to stone. You face the way you move.', goal: 'Walk towards the husk to hold it in your light. Step up into the alcove, walk into the brazier, and take the stair.' },
  { title: 'Darkness ends them', text: 'Your blade cannot cut stone. Turn away or close the shutter; when it comes to you in the dark, step into it.', goal: 'Kill the husk, light the brazier, then go back to the stair.' },
  { title: 'Stone can be moved', text: 'Moonlight never lets this one go, so no blade will ever hurt it. Walk into stone to shove it: it slides until something stops it.', goal: 'Shove the husk into the pit.' },
  { title: 'Bodies cast shadows', text: 'Stone blocks light. Whatever stands in its shadow is flesh again.', goal: 'Shove the first husk between the moonlight and the second, then strike the second in its shadow.' },
  { title: 'Read the raised attack', text: 'A creature marks the tiles it will strike one turn before it strikes them. Be elsewhere. Lit braziers are safe ground.', goal: 'Light both braziers and take the stair.' },
];
