import { FLOOR_RULES } from '../core/index';
import type { GameState } from '../core/index';

/** What is told of the few floors with a light of their own. */
export function floorRule(s: GameState): { id: string; name: string; text: string } | null {
  const { rule } = s.floor;
  return rule ? { id: rule, ...FLOOR_RULES[rule] } : null;
}
