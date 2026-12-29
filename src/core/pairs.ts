import { flag, has } from './engine.ts';
import { lightBits } from './light.ts';
import type { GameState, StepResult } from './types.ts';

/** Use the displayed light at the start of the strike, before the bearer turns to face the victim. */
export function knifeBonus(s: GameState, shown?: Uint8Array): boolean {
  const p = s.player;
  return has(s, 'knife_dark') && (!p.shutterOpen || !(shown ?? lightBits(s))[p.y * s.floor.width + p.x]);
}

function readiesKnife(before: GameState, after: GameState): boolean {
  if (after.phase !== 'play' || !after.player.shutterOpen || knifeBonus(before) || !knifeBonus(after)) return false;
  // An Eclipse can move or a flare can expire this turn. Remove only the new pool to check what the Cap contributed.
  const darks = after.floor.darks.filter((d) => before.floor.darks.some((old) => old.id === d.id));
  return !knifeBonus({ ...after, floor: { ...after.floor, darks } });
}

/** Read bonuses from a completed turn. Ambush means the Cap just enabled the Knife where the bearer stands. */
export function pairEffects(before: GameState, { ok, state, events }: StepResult) {
  const effects = { ambush: false, knife: false, salt: false, breath: false, candleOil: 0 };
  if (!ok) return effects;
  for (const e of events) {
    if (e.type === 'strike') {
      effects.knife = knifeBonus(before);
      effects.breath = flag(before, 'breath') > 0;
    }
    if (e.type !== 'tool') continue;
    if (e.id === 'snuff') effects.ambush = readiesKnife(before, state);
    if (e.id === 'salt') effects.salt = !flag(before, 'breath') && flag(state, 'breath') > 0;
    if (e.id === 'candle') {
      // recoverTallow emits the actual increase immediately after the trigger, before fuel burns or a kill gives oil.
      const trigger = events.findIndex((x) => x.type === 'relicTrigger' && x.id === 'tallow_hands');
      const oil = events[trigger + 1];
      if (trigger >= 0 && oil?.type === 'oil' && oil.delta > 0) effects.candleOil = oil.delta;
    }
  }
  return effects;
}
