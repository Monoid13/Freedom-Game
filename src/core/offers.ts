import type { GameState, LanternId, Offer, RelicInfo } from './types.ts';
import { chance, shuffle, stream, weighted } from './rng.ts';
import { OMENS, RELICS, TOOLS } from './data.ts';
import { gainAsh, gainOil, has, heal, type Ctx } from './engine.ts';
import { DECLINE_ASH, MAX_TOOLS, MEND_CHANCE, MEND_PRICE, MEND_RISE } from './config.ts';
import { SHRINE_PRICES } from './gen.ts';

/** Things that would do nothing, or trap you, with a given lantern. */
const USELESS: Partial<Record<LanternId, string[]>> = {
  votive: ['blind_saint', 'mirror', 'weathervane'],
  janus: ['mirror'],
};
const available = (s: GameState, id: string): boolean => !s.locked.includes(id) && !(USELESS[s.player.lantern] ?? []).includes(id);

function relicOrder(s: GameState, label: string, rich: boolean): string[] {
  const r = stream(s.seed, label, s.floor.index), weight = rich ? { common: 3, rare: 9, cursed: 3 } : { common: 10, rare: 4, cursed: 2 };
  let pool: RelicInfo[] = Object.values(RELICS);
  const order: string[] = [];
  // Draw the whole deck first and filter after, so what you own never changes what the rest of the deck is.
  while (pool.length) {
    const x = weighted(r, pool.map((o) => [o, weight[o.rarity]] as const));
    order.push(x.id);
    pool = pool.filter((o) => o !== x);
  }
  return order.filter((id) => available(s, id) && !has(s, id) && (id !== 'lever' || s.floor.index >= 4));
}

function toolOrder(s: GameState, label: string): string[] {
  const full = s.player.tools.length >= MAX_TOOLS;
  return shuffle(stream(s.seed, label, s.floor.index), Object.keys(TOOLS))
    .filter((id) => available(s, id) && (!full || s.player.tools.some((t) => t.id === id)));
}

export function boonOffers(s: GameState): Offer[] {
  const f = s.floor, r = stream(s.seed, 'boon', f.index), wantsHeal = chance(r, MEND_CHANCE);
  const count = Math.max(1, 3 + (has(s, 'crow_tithe') ? 1 : 0) + (f.omen === 'restless' ? 1 : 0));
  const relics = relicOrder(s, 'boonRelics', f.boss), tools = toolOrder(s, 'boonTools'), out: Offer[] = [];
  const glass = has(s, 'glass_heart');
  const canMend = s.player.hp < s.player.maxHp && s.vigil < 4 && !glass;
  for (let i = 0; i < count; i++) {
    const relic = relics.shift(), tool = tools[0];
    if (i === count - 1 && count > 1 && !f.boss) {
      if (wantsHeal && canMend) { out.push({ id: 'soothe', type: 'heal', cost: 0 }); continue; }
      if (tool) { out.push({ id: tool, type: 'tool', cost: 0 }); continue; }
    }
    if (relic) out.push({ id: relic, type: 'relic', cost: 0 });
    else if (!glass && !out.some((o) => o.type === 'maxhp')) out.push({ id: 'maxhp', type: 'maxhp', cost: 0 });
    else if (!out.some((o) => o.type === 'oil')) out.push({ id: 'oil', type: 'oil', cost: 0 });
  }
  if (canMend) out.push(mendOffer(s));
  return out;
}

export const mendOffer = (s: GameState): Offer => ({ id: 'mend', type: 'heal', cost: MEND_PRICE + MEND_RISE * (s.mends ?? 0) });

export function pathOffers(s: GameState): Offer[] {
  return shuffle(stream(s.seed, 'path', s.floor.index), Object.keys(OMENS)).slice(0, 2).map((id) => ({ id, type: 'omen', cost: 0 }));
}

export function shrineOffers(s: GameState): Offer[] {
  const relic = relicOrder(s, 'shrineRelics', false)[0], tool = toolOrder(s, 'shrineTools')[0];
  const out: Offer[] = [], glass = has(s, 'glass_heart');
  if (!glass && s.vigil < 4) out.push({ id: 'heal', type: 'heal', cost: SHRINE_PRICES.heal });
  out.push({ id: 'oil', type: 'oil', cost: SHRINE_PRICES.oil });
  if (tool) out.push({ id: tool, type: 'tool', cost: SHRINE_PRICES.tool });
  if (relic) out.push({ id: relic, type: 'relic', cost: SHRINE_PRICES.relic });
  if (!glass) out.push({ id: 'maxhp', type: 'maxhp', cost: SHRINE_PRICES.maxhp });
  return out;
}

export function giveTool(s: GameState, id: string): void {
  const mine = s.player.tools.find((t) => t.id === id), info = TOOLS[id]!;
  if (mine) { mine.maxCharges++; mine.charges = mine.maxCharges; return; }
  if (s.player.tools.length >= MAX_TOOLS) s.player.tools.shift();
  s.player.tools.push({ id, charges: info.charges, maxCharges: info.charges });
}

export function takeOffer(c: Ctx, o: Offer): void {
  const { s } = c, p = s.player;
  if (o.type === 'heal') heal(c, o.id === 'soothe' ? 1 : 2);
  else if (o.type === 'oil') gainOil(c, 30);
  else if (o.type === 'maxhp') { p.maxHp++; heal(c, 1); }
  else if (o.type === 'tool') giveTool(s, o.id);
  else if (o.type === 'relic') {
    p.relics.push(o.id);
    if (o.id === 'blind_saint' && !p.shutterOpen) { p.shutterOpen = true; c.ev.push({ type: 'shutter', open: true }); }
  }
}

export const declineBoon = (c: Ctx): void => gainAsh(c, DECLINE_ASH);
