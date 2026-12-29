import { computeLight, type Action, type GameState, type StepResult } from '../src/core/index.ts';

/** One observer per run. Count bonuses attributable to both gifts, separately from individual item events. */
export function observePairs() {
  const counts = { knifeStrikes: 0, saltCharges: 0, saltStrikes: 0, candles: 0, oil: 0 };
  let chargedBySalt = false;

  function watch(before: GameState, action: Action, { events, state }: StepResult): void {
    const { player: p, floor } = before;
    for (const [i, e] of events.entries()) {
      if (e.type === 'strike') {
        if (chargedBySalt && p.flags.breath) counts.saltStrikes++;
        // A closed shutter or nearby Eclipse already gives the bonus. A flare survives the Cap.
        if (p.shutterOpen && floor.darks.length && p.relics.includes('knife_dark')) {
          const tile = p.y * floor.width + p.x;
          if (!computeLight(before).lit[tile] && computeLight({ ...before, floor: { ...floor, darks: [] } }).lit[tile]) counts.knifeStrikes++;
        }
      }
      if (e.type !== 'tool') continue;
      if (e.id === 'salt' && !p.flags.breath && state.player.flags.breath) {
        counts.saltCharges++;
        chargedBySalt = true;
      }
      if (e.id === 'candle') {
        // recoverTallow emits the actual increase immediately after the trigger, before fuel burns or a kill gives oil.
        const trigger = events.findIndex((x, j) => j > i && x.type === 'relicTrigger' && x.id === 'tallow_hands');
        const oil = events[trigger + 1];
        if (trigger >= 0 && oil?.type === 'oil' && oil.delta > 0) { counts.candles++; counts.oil += oil.delta; }
      }
    }
    if (action.type === 'wait' || !state.player.flags.breath) chargedBySalt = false;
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
