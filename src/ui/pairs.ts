/** Read in either direction. The other item must already be carried, or discovered in the codex. */
/** For a clash, a disables b. */
interface Pair { a: string; b: string; tip: string; clash?: boolean }
const pairs: Pair[] = [
  { a: 'blind_saint', b: 'backdraft', tip: 'Lidless Saint locks the shutter open. Backdraft cannot fire.', clash: true },
  { a: 'glass_heart', b: 'second_wick', tip: 'Glass Heart prevents Second Wick from saving you.', clash: true },
  { a: 'glass_heart', b: 'deep_toll', tip: 'Glass Heart prevents Toll of the Deep from healing you.', clash: true },
  { a: 'glass_heart', b: 'vesper_bell', tip: 'Glass Heart prevents Vesper Bell from healing you.', clash: true },
  { a: 'knife_dark', b: 'snuff', tip: 'Use the Snuffing Cap on your own tile to strengthen the Blackened Knife.' },
  { a: 'held_breath', b: 'salt', tip: 'Lay Blessed Salt across a doorway to ready Held Breath.' },
  { a: 'tallow_hands', b: 'candle', tip: 'With Tallow Hands, each Grave Candle returns 8 oil.' },
  { a: 'deep_toll', b: 'hook', tip: 'Hook a foe into a pit to ring the Toll of the Deep.' },
  { a: 'snuff', b: 'blink', tip: 'Use the Snuffing Cap to make a dark landing for Raven Ink.' },
  { a: 'backdraft', b: 'cracked_font', tip: 'Use Backdraft to smash foes against walls with Cracked Font.' },
  { a: 'blind_saint', b: 'far_lens', tip: 'Far Lens leaves a gap for your blade even with Lidless Saint.' },
  { a: 'thin_veil', b: 'lens', tip: 'Thin Veil lets Burning Glass reach creatures behind the first.' },
];

export function pairing(id: string, known: readonly string[]): Pair | undefined {
  return pairs.find(({ a, b }) => (id === a && known.includes(b)) || (id === b && known.includes(a)));
}

/** A disabled relic cannot support another tactic. The codex describes combinations independently. */
export function carriedPair(id: string, owned: readonly string[]): Pair | undefined {
  const active = owned.filter((item) => !pairs.some(({ a, b, clash }) => clash && b === item && owned.includes(a)));
  return pairing(id, active);
}
