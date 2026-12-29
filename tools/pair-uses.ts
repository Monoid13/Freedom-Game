import { computeLight, pairEffects, type Action, type GameState, type StepResult } from '../src/core/index.ts';

/** One observer per run. Count bonuses attributable to both gifts, separately from individual item events. */
export function observePairs() {
  const counts = { knifeStrikes: 0, saltCharges: 0, saltStrikes: 0, candles: 0, oil: 0 };
  let chargedBySalt = false;

  function watch(before: GameState, action: Action, result: StepResult): void {
    const { player: p, floor } = before;
    const effects = pairEffects(before, result);
    // A closed shutter or nearby Eclipse already gives the bonus, even without a pool.
    if (effects.knife && p.shutterOpen && floor.darks.length) {
      const tile = p.y * floor.width + p.x;
      if (computeLight({ ...before, floor: { ...floor, darks: [] } }).lit[tile]) counts.knifeStrikes++;
    }
    if (chargedBySalt && effects.breath) counts.saltStrikes++;
    if (effects.salt) { counts.saltCharges++; chargedBySalt = true; }
    if (action.type === 'wait' || !result.state.player.flags.breath) chargedBySalt = false;
    if (effects.candleOil) { counts.candles++; counts.oil += effects.candleOil; }
  }

  return { counts, watch };
}

export type PairCounts = ReturnType<typeof observePairs>['counts'];

export function pairReport(ids: string[], runs: PairCounts[]): string {
  const sum = (key: keyof PairCounts): number => runs.reduce((n, r) => n + r[key], 0);
  const used = (key: keyof PairCounts): string => `${sum(key)} in ${runs.filter((r) => r[key]).length}/${runs.length} runs`;
  const parts = [];
  if (ids.includes('knife_dark') && ids.includes('snuff')) parts.push(`Snuff-assisted Knife strikes ${used('knifeStrikes')}`);
  if (ids.includes('held_breath') && ids.includes('salt')) parts.push(`Salt charges ${used('saltCharges')}, strikes before waiting ${sum('saltStrikes')}`);
  if (ids.includes('tallow_hands') && ids.includes('candle')) parts.push(`Candles returning oil ${used('candles')}, oil gained ${sum('oil')}`);
  return parts.join('  ');
}
