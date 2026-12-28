/** The few floors with a light of their own. Read loosely, so that a simulation without them works as well. */
import * as core from '../core/index';
import type { GameState } from '../core/index';

const RULES = (core as unknown as { FLOOR_RULES?: Record<string, { name: string; text: string }> }).FLOOR_RULES;

export function floorRule(s: GameState): { id: string; name: string; text: string } | null {
  const id = (s.floor as { rule?: string }).rule;
  const rule = id === undefined ? undefined : RULES?.[id];
  return rule && id ? { id, ...rule } : null;
}
