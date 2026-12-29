/** The run in progress: written after every action, checked hard before it is trusted again. */
import { FLOOR_RULES } from '../core/index';
import type { GameState } from '../core/index';
import type { FloorLog } from './deeds';
import { leadsTo, type Trail } from './replay';
import { isDict, isInt, oneOf, parse, strings, type Store } from './storage';
import { LANTERN_IDS, quarantine, type RunKind } from './profile';

export const RUN_KEY = 'vesperstone.run';
export const RUN_VERSION = 1;
/**
 * Which rules the state was last played by. Older ones go on under the present rules, and the player is told so. This is
 * not the version: a tab that still runs the page of before can read the file, and must not set it aside.
 */
export const RUN_RULES = 5;

export interface Run {
  version: number;
  rules: number;
  /** The vigil it was begun at, when its rules no longer exist: they are lifted, but the record keeps it. */
  vow: number | null;
  kind: RunKind;
  /** UTC day of a daily run: a daily finished after midnight still counts for its own day. */
  day: string | null;
  state: GameState;
  /** What happened on this floor, for deeds. */
  floorLog: FloorLog;
  /** Inscriptions already shown in this run. */
  inscriptions: string[];
  /** Creatures met for the first time ever. */
  met: string[];
  /** The deepest floor before this descent. Null when that was not written down. */
  deepest: number | null;
  /** Recent turn log, so a resumed run remembers what just happened. */
  log: string[];
  /** The last turns, for looking back after the end. */
  trail: Trail | null;
}

const TILES = ['floor', 'wall', 'pillar', 'glass', 'pit', 'brazier', 'stairs', 'shrine'];
const PHASES = ['play', 'boon', 'path', 'shrine', 'dead', 'won'];
const STRATA = ['cloister', 'cistern', 'undersun'];

/** Structural check of a GameState. Anything the rest of the game would index into must exist. */
export function validState(v: unknown): v is GameState {
  if (!isDict(v) || typeof v.seed !== 'string' || !isInt(v.version) || !isInt(v.rng) || !isInt(v.nextId) || !isInt(v.vigil)) return false;
  if (!PHASES.includes(v.phase as string)) return false;
  const { player: p, floor: f, enemies, offers, stats } = v;
  if (!isDict(p) || !isDict(f) || !Array.isArray(enemies) || !Array.isArray(offers) || !isDict(stats)) return false;
  if (!isInt(f.width) || !isInt(f.height) || f.width < 3 || f.height < 3 || f.width > 64 || f.height > 64) return false;
  const w = f.width;
  const h = f.height;
  const inside = (o: unknown): boolean => isDict(o) && isInt(o.x) && isInt(o.y) && o.x >= 0 && o.y >= 0 && o.x < w && o.y < h;
  const all = (list: unknown, ok: (o: unknown) => boolean): boolean => Array.isArray(list) && (list as unknown[]).every(ok);
  if (!Array.isArray(f.tiles) || f.tiles.length !== w * h || !f.tiles.every((t) => TILES.includes(t as string))) return false;
  if (!STRATA.includes(f.stratum as string) || !isInt(f.index) || !isInt(f.turn) || !isInt(f.gatherIn)) return false;
  if (v.mends !== undefined && !(isInt(v.mends) && v.mends >= 0)) return false;
  if (f.rule !== undefined && !Object.keys(FLOOR_RULES).includes(f.rule as string)) return false;
  if (f.lamp !== undefined ? !inside(f.lamp) : f.rule === 'lamp') return false;
  if (!inside(f.stairs) || !all(f.braziers, inside) || !all(f.lights, inside) || !all(f.pickups, inside)) return false;
  if (!inside(p) || ![0, 1, 2, 3].includes(p.dir as number) || !LANTERN_IDS.includes(p.lantern as never)) return false;
  if (![p.hp, p.maxHp, p.oil, p.maxOil, p.ash].every(isInt) || typeof p.shutterOpen !== 'boolean') return false;
  const text = (r: unknown): boolean => typeof r === 'string';
  if (!all(f.darks, inside) || !all(f.marks, inside) || typeof f.name !== 'string' || typeof f.boss !== 'boolean' || typeof f.stairsOpen !== 'boolean') return false;
  if (!isInt(f.gatherings) || !Array.isArray(f.shrineStock) || !all(v.locked, text) || typeof v.tutorial !== 'boolean') return false;
  if (!isInt(v.shades) || ![null, 'dawn', 'dusk'].includes(v.ending as null) || v.station !== null || v.goal !== null) return false;
  if (!all(p.relics, text) || !isDict(p.flags) || !Object.values(p.flags).every(isInt)) return false;
  if (!all(p.tools, (t) => isDict(t) && typeof t.id === 'string' && isInt(t.charges) && isInt(t.maxCharges))) return false;
  if (!enemies.every((e) => inside(e) && isDict(e) && isInt(e.id) && typeof e.kind === 'string' && isInt(e.hp) && isInt(e.maxHp)
    && (e.windup === null || (isDict(e.windup) && all(e.windup.tiles, (t) => isDict(t) && isInt(t.x) && isInt(t.y)))) && isDict(e.data))) return false;
  if (!offers.every((o) => isDict(o) && typeof o.id === 'string' && typeof o.type === 'string' && isInt(o.cost))) return false;
  return [stats.turns, stats.kills, stats.braziersLit, stats.damageTaken].every(isInt);
}

/** Without a readable log this floor earns nothing: better one deed late than one undeserved. */
const readFloorLog = (v: unknown): FloorLog => (isDict(v) && isInt(v.damage) && isInt(v.kills) && isInt(v.blade) && typeof v.opened === 'boolean'
  ? { damage: v.damage, kills: v.kills, blade: v.blade, opened: v.opened } : { damage: 1, kills: 1, blade: 1, opened: true });

/** Only a trail that leads exactly to the present state is worth anything. */
function readTrail(v: unknown, end: GameState): Trail | null {
  try {
    if (!isDict(v) || !validState(v.state) || !Array.isArray(v.actions) || v.actions.length > 50) return null;
    const trail = { state: v.state, actions: v.actions as Trail['actions'] };
    return leadsTo(trail, end) ? trail : null;
  } catch { return null; }
}

export const saveRun = (store: Store, run: Run): void => store.set(RUN_KEY, JSON.stringify(run));
export const clearRun = (store: Store): void => store.remove(RUN_KEY);

/** `probe` lets the caller reject states the simulation itself cannot work with. */
export function loadRun(store: Store, probe: (state: GameState) => void): { run: Run | null; damaged: boolean; change?: 'rules' | 'mending'; shroud?: boolean } {
  const text = store.get(RUN_KEY);
  if (text === null) return { run: null, damaged: false };
  const raw = parse(text);
  try {
    if (isDict(raw) && raw.version === RUN_VERSION && validState(raw.state)) {
      probe(raw.state);
      const rules = isInt(raw.rules) ? raw.rules : 1;
      // Lift a vigil whose rules would change halfway down. Changes to starting capacity never apply to a resumed game.
      const vigil = raw.state.vigil;
      const lifted = (rules < 2 && vigil > 0) || (rules < 3 && vigil > 2) || (rules < 5 && (vigil === 1 || vigil >= 5));
      const changed = rules < 3 || lifted;
      // Existing offers keep the price already shown. Check each replay against the saved state under the new prices.
      const dearer = rules < 5 && raw.state.vigil < 4;
      let { state } = raw;
      if (lifted) state = { ...state, vigil: 0 };
      // Nor is there a second boon to buy: what was still on offer then is a gift, and must not be shown with a price.
      if (rules < 2) state = { ...state, offers: state.phase === 'boon' ? state.offers.map((o) => ({ ...o, cost: 0 })) : state.offers };
      return {
        damaged: false,
        shroud: rules < 5 && state.player.relics.includes('paper_shroud'),
        change: changed ? 'rules' : dearer ? 'mending' : undefined,
        run: {
          version: RUN_VERSION,
          rules: RUN_RULES,
          vow: lifted ? raw.state.vigil : isInt(raw.vow) ? raw.vow : null,
          kind: oneOf(raw.kind, ['normal', 'daily', 'seeded', 'tutorial'] as const, 'normal'),
          day: typeof raw.day === 'string' ? raw.day : null,
          state,
          floorLog: readFloorLog(raw.floorLog),
          inscriptions: strings(raw.inscriptions),
          met: strings(raw.met),
          deepest: isInt(raw.deepest) ? raw.deepest : null,
          log: Array.isArray(raw.log) ? raw.log.filter((l): l is string => typeof l === 'string').slice(-40) : [],
          trail: changed ? null : readTrail(raw.trail, raw.state),
        },
      };
    }
  } catch { /* fall through: the simulation refused it */ }
  quarantine(store, RUN_KEY);
  return { run: null, damaged: true };
}

/** The same rules apply whether a descent comes from this browser or from a copy on another device. */
export function ruleNotice({ change, shroud, run }: ReturnType<typeof loadRun>): string | undefined {
  const lines: string[] = [];
  if (change === 'mending') lines.push('Mending now costs more ash. Any price already on offer still stands.');
  if (change === 'rules' && run) {
    const { vow } = run;
    lines.push(`The rules have changed since you left your descent. It goes on under the new ones${vow ? `, but free of its vigil. An ending still counts for vigil ${vow}` : ''}.`);
  }
  if (shroud) lines.push('Paper Shroud now needs at least 12 ash to stop a blow.');
  return lines.join(' ') || undefined;
}
