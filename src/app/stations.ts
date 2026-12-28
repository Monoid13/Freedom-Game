/** What the application knows about the stations beside their rules: names that last, and the way out for whoever is stuck. */
import { newStation, STATIONS, step } from '../core/index';
import type { Action, GameState, StationInfo } from '../core/index';

type Station = StationInfo & { id?: string; solution?: readonly Action[] };
const info = (index: number): Station => STATIONS[index]!;

const slug = (title: string): string => title.toLowerCase().replace(/[^a-z ]/g, '').replace(/ /g, '-');
/** Records are kept under this, so that stations can change places. */
export const stationId = (index: number): string => info(index).id ?? slug(info(index).title);

/** The order in which profiles before version 3 counted them. */
export const FORMER_ORDER: readonly string[] = [
  'the-long-slide', 'turn-your-back', 'what-the-flame-wants', 'the-cell', 'the-ringer-at-the-door', 'rest', 'two-thirsts', 'the-narrow-vestry',
  'wide-swing', 'the-chain', 'its-own-night', 'behind-the-choir', 'let-it-work', 'ember-watch', 'no-wall-for-the-dead', 'three-and-a-moon',
  'a-cap-for-the-moon', 'the-changeling', 'one-beam-down-two-halls', 'the-masons-problem', 'stepping-stones', 'raven-ink', 'the-quarry', 'the-last-lamp',
];

/** Whether any station knows its own way out. Where none does, the command is not mentioned. */
export const helpExists = (): boolean => STATIONS.some((_, i) => !!info(i).solution?.length);

export interface WayOut { back: number; action: Action }

/**
 * The next step of the shortest way, from the present state or from the last one that lay on it.
 * `past` holds every state since the start, oldest first. `back` is how many actions must be taken back first.
 */
export function wayOut(index: number, past: readonly GameState[], now: GameState, solution = info(index).solution): WayOut | null {
  if (!solution?.length) return null;
  const path = new Map<string, Action>();
  let s = newStation(index).state;
  for (const a of solution) { path.set(JSON.stringify(s), a); s = step(s, a).state; }
  const states = [...past, now];
  for (let back = 0; back < states.length; back++) {
    const action = path.get(JSON.stringify(states[states.length - 1 - back]));
    if (action) return { back, action };
  }
  return null;
}

/** Long enough without an answer that help is offered: three times the actions it takes, or four minutes. */
export const HELP_MS = 240_000;
export const stuck = (index: number, actions: number, ms: number): boolean =>
  !!info(index).solution?.length && (actions >= Math.max(15, 3 * info(index).par) || ms >= HELP_MS);
