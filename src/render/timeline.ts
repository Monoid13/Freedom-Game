import type { EnemyKind, Floor, GameEvent, Vec } from '../core/index';
import { GATHER_BITE } from '../core/index';

/** One event placed in time. `at` is when it starts, `dur` how long its main motion takes, both in ms. */
export interface Cue { at: number; dur: number; ev: GameEvent }

/**
 * Bosses arrive, change and end in sequences longer than a turn. None of them holds up input: they play beside the
 * game, and an entrance is cut short as soon as the player acts. Picture and sound both read these, in ms.
 */
export const BOSS = { enterAfter: 450, enter: 1700, emerge: 460, change: 1300, death: 2300, blast: 0.46 } as const;

/** When the grave with this number gives up its dead, as a share of the Sexton's end. */
export const soulAt = (i: number): number => 0.2 + Math.min(i, 7) * 0.065;

/** Who is left behind when one of a pair dies. No other boss has anyone to mourn it. */
export const TWIN: Partial<Record<EnemyKind, EnemyKind>> = { saintA: 'saintB', saintB: 'saintA' };

/** On the last floors before the Sun the bell can be felt: 0 before the first toll, 1 once every toll wakes stone. */
export const heatOf = (f: Pick<Floor, 'index' | 'boss' | 'gatherings'>): number => (f.index < 9 || f.boss ? 0 : Math.min(1, f.gatherings / GATHER_BITE));

/** Hard ceiling for a turn. */
export const TURN_MS = 340;
/** From the start of a blow until it lands: the player's, and a creature's. */
export const IMPACT = 60;
export const ENEMY_IMPACT = 75;
const ENEMY_START = 110;

export const tilesBetween = (a: Vec, b: Vec): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
/** Shoved creatures slide until something stops them. Long slides run faster, so that every one fits the turn. */
export const slideMs = (tiles: number): number => (tiles ? Math.min(230, 90 + (tiles - 1) * 26) : 55);
const SHOVE_AT = 20;
/** How far into the bearer's push the stone gives way. */
export const SHOVE_LEAD = 45;
/** The light has moved by now, and stone answers it. */
const LIGHT_LANDS = 40;

/**
 * Lay a turn's events out in time. The player's deed leads, creatures answer together,
 * and consequences land on the blow that caused them.
 */
export function schedule(events: readonly GameEvent[]): Cue[] {
  const cues: Cue[] = [];
  const freeAt = new Map<number, number>();
  let effect = 0; // when the latest blow lands
  let enemies = false;
  let started = 0;
  let enemyStart = ENEMY_START;
  const steps = new Map<number, number>();
  for (const ev of events) if (ev.type === 'enemyMove') steps.set(ev.id, (steps.get(ev.id) ?? 0) + 1);
  const put = (at: number, dur: number, ev: GameEvent): void => {
    const start = Math.min(at, TURN_MS - 40);
    cues.push({ at: start, dur: Math.min(dur, TURN_MS - start), ev });
  };
  /** Creatures act together, with a hair of stagger so that a crowd does not move as one block. */
  const actor = (id: number): number => {
    enemies = true;
    let t = freeAt.get(id);
    if (t === undefined) {
      t = enemyStart + Math.min(36, started * 6);
      started++;
    }
    return t;
  };
  for (const ev of events) {
    switch (ev.type) {
      case 'playerMove': case 'playerFace': case 'shutter': case 'tool':
        put(0, 110, ev);
        effect = ev.type === 'tool' ? IMPACT : 40;
        break;
      case 'strike':
        put(0, 150, ev);
        effect = IMPACT;
        break;
      case 'shove':
        effect = SHOVE_AT + slideMs(tilesBetween(ev.from, ev.to));
        put(SHOVE_AT, effect - SHOVE_AT, ev);
        // Whoever answers waits for the crash, near enough.
        enemyStart = Math.max(enemyStart, effect - 50);
        break;
      case 'enemyFrozen': case 'enemyFreed':
        put(enemies ? 230 : LIGHT_LANDS, 200, ev);
        break;
      case 'enemyMove': {
        const t = actor(ev.id);
        const dur = (steps.get(ev.id) ?? 1) > 1 ? 85 : 130;
        put(t, dur, ev);
        freeAt.set(ev.id, t + dur);
        effect = t + dur;
        break;
      }
      case 'enemyWindup': {
        const t = actor(ev.id);
        put(t + 20, 140, ev);
        freeAt.set(ev.id, t + 60);
        break;
      }
      case 'enemyStrike': {
        const t = actor(ev.id);
        put(t, 170, ev);
        effect = t + ENEMY_IMPACT;
        freeAt.set(ev.id, t + 120);
        break;
      }
      case 'enemySpawn': case 'gathering':
        put(170, 160, ev);
        break;
      case 'enemySpecial':
        put(enemies ? actor(ev.id) : effect, 180, ev);
        break;
      default:
        put(effect, 120, ev);
    }
  }
  // Stable: simultaneous cues keep the order in which the rules reported them.
  return cues.map((c, i) => ({ c, i })).sort((a, b) => a.c.at - b.c.at || a.i - b.i).map((x) => x.c);
}

export const endOf = (cues: readonly Cue[]): number => cues.reduce((m, c) => Math.max(m, c.at + c.dur), 0);
