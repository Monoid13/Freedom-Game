/** Public API of the simulation. Other folders import only from here. */
import type { GameState, LightMap } from './types.ts';
import { isHeldIn, isStoneIn, lightBits, toLightMap } from './light.ts';

export type * from './types.ts';
export { pairEffects } from './pairs.ts';
export { newRun, newStation, step, legalActions, previewAction, threatenedTiles, toolTargets } from './step.ts';
export { ENEMIES, RELICS, TOOLS, OMENS, LANTERNS, FLOOR_RULES, VIGILS, TUTORIAL } from './data.ts';
export { STATIONS } from './stations.ts';
export { ALTAR_COLD, BRAZIER_RADIUS, CRUMBLE, ECLIPSE_REACH_SQ, GATHER_BITE, LAST_FLOOR, MEND_HEARTS } from './config.ts';
/** isInverted: the rule is turned over (high tide, or a 'tide' floor). lampDir: where the beam of a 'lamp' floor points now. */
export { isInverted, lampDir } from './light.ts';

export const computeLight = (state: GameState): LightMap => toLightMap(lightBits(state));

/**
 * Who is stone (blade-proof, shovable) and who is held (will not act) in the light as displayed.
 * They are the same set except for moths, and tile light alone does not decide it: snuffers ignore braziers,
 * light holds only the nearer saint, and high tide inverts everything.
 */
export function creatureStates(state: GameState): Record<number, { stone: boolean; held: boolean }> {
  const bits = lightBits(state);
  return Object.fromEntries(state.enemies.map((e) => [e.id, { stone: isStoneIn(state, bits, e), held: isHeldIn(state, bits, e) }]));
}
