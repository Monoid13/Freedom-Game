/** The last turns of a descent, kept so that the player can see how it ended. The simulation is exact, so actions are enough. */
import { step } from '../core/index';
import type { Action, GameEvent, GameState } from '../core/index';
import { forecast, narrate, type Forecast } from './telling';

/** A state, and everything done since. It never reaches back beyond the present floor. */
export interface Trail { state: GameState; actions: Action[] }
export const TRAIL_TURNS = 12;

export function extend(trail: Trail | null, before: GameState, action: Action, after: GameState): Trail {
  if (after.floor.index !== before.floor.index || before.phase !== 'play') return { state: after, actions: [] };
  const { state, actions } = trail ?? { state: before, actions: [] };
  const all = [...actions, action];
  return all.length > TRAIL_TURNS ? { state: step(state, all[0]!).state, actions: all.slice(1) } : { state, actions: all };
}

/** Does it really lead to this state? A save from an older version of the rules may not. */
export function leadsTo(trail: Trail, end: GameState): boolean {
  const last = trail.actions.reduce<GameState | null>((s, a) => { const r = s && step(s, a); return r?.ok ? r.state : null; }, trail.state);
  return JSON.stringify(last) === JSON.stringify(end);
}

/** One picture of the replay: a moment, and what was done next. The last one has nothing after it. */
export interface Frame {
  state: GameState;
  /** What led here from the frame before, for the animation. */
  events: GameEvent[];
  /** What the game said the next action would do. */
  said: Forecast | null;
  /** The turn log up to here. */
  lines: string[];
}

export function frames(trail: Trail): Frame[] {
  const out: Frame[] = [];
  let { state } = trail;
  let events: GameEvent[] = [];
  let lines: string[] = [];
  for (const action of trail.actions) {
    out.push({ state, events, said: forecast(state, action), lines });
    const r = step(state, action);
    lines = [...lines, ...narrate(state, r.events, r.state)];
    ({ state, events } = r);
  }
  return [...out, { state, events, said: null, lines }];
}
