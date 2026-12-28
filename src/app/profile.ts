/** Everything that outlives a run: settings, deeds, the codex, the ledger of past runs. */
import { FORMER_ORDER } from './stations';
import type { LanternId } from '../core/index';
import { readKeys, type KeyChoice } from './input';
import { bool, counts, isDict, num, oneOf, parse, strings, type Dict, type Store } from './storage';

export const PROFILE_KEY = 'vesperstone.profile';
export const PROFILE_VERSION = 3;
export const LANTERN_IDS: readonly LanternId[] = ['hooded', 'bullseye', 'votive', 'janus'];
export const MAX_VIGIL = 8;
const HISTORY_LIMIT = 60;
const DAILY_LIMIT = 120;

export interface Settings {
  master: number; music: number; sfx: number;
  motion: 'system' | 'reduced' | 'full';
  contrast: boolean;
  /** Keep the board directly overhead, with square tiles. */
  flat: boolean;
  /** auto starts high and steps down once if the device cannot keep up. */
  quality: 'auto' | 'high' | 'low';
  textScale: number;
  /** First press shows what an action will do, the second does it. */
  previewFirst: boolean;
  confirmLast: boolean;
  pad: 'auto' | 'show' | 'hide';
  /** A short word the first time something new appears. */
  hints: boolean;
  /** Keys the player has chosen, by command. See input.ts. */
  keys: KeyChoice;
}

export type RunKind = 'normal' | 'daily' | 'seeded' | 'tutorial' | 'station';
export type Ending = 'dawn' | 'dusk';

export interface RunRecord {
  at: string; // ISO time
  kind: RunKind;
  seed: string;
  lantern: LanternId;
  vigil: number;
  won: boolean;
  /** Left by choice instead of by death. */
  left: boolean;
  ending: Ending | null;
  floor: number;
  turns: number;
  kills: number;
  ash: number;
  score: number;
  killedBy: string | null;
}

export interface DailyRecord { score: number; floor: number; won: boolean; tries: number }

export interface Totals {
  runs: number; wins: number; kills: number; shoved: number; pitKills: number; braziers: number;
  turns: number; deepest: number;
}

export interface Profile {
  version: number;
  settings: Settings;
  totals: Totals;
  killsByKind: Record<string, number>;
  deathsByKind: Record<string, number>;
  /** Highest vigil won with any lantern; -1 when never won. */
  vigilWon: number;
  winsByLantern: Record<string, number>;
  /** Highest vigil won with each lantern. Missing when it has not won. */
  vigilByLantern: Record<string, number>;
  bestByLantern: Record<string, number>;
  /** Single moments worth remembering, see deeds.ts. */
  feats: string[];
  /** Deeds the player has already been told about. */
  told: string[];
  seenEnemies: string[];
  seenRelics: string[];
  seenTools: string[];
  readInscriptions: string[];
  history: RunRecord[];
  daily: Record<string, DailyRecord>;
  tutorialAsked: boolean;
  tutorialDone: boolean;
  /** Hints already given. */
  hinted: string[];
  /** Fewest actions each station was solved in, by its id. */
  stations: Record<string, number>;
  /** Stations solved only with help so far. */
  helped: string[];
}

export const defaultSettings = (): Settings => ({
  master: 0.8, music: 0.6, sfx: 0.8, motion: 'system', contrast: false, quality: 'auto', textScale: 1,
  previewFirst: false, confirmLast: true, pad: 'auto', hints: true, keys: {}, flat: false,
});

export const defaultProfile = (): Profile => ({
  version: PROFILE_VERSION,
  settings: defaultSettings(),
  totals: { runs: 0, wins: 0, kills: 0, shoved: 0, pitKills: 0, braziers: 0, turns: 0, deepest: 0 },
  killsByKind: {}, deathsByKind: {}, vigilWon: -1, winsByLantern: {}, vigilByLantern: {}, bestByLantern: {},
  feats: [], told: [], seenEnemies: [], seenRelics: [], seenTools: [], readInscriptions: [],
  history: [], daily: {}, tutorialAsked: false, tutorialDone: false, hinted: [], stations: {}, helped: [],
});

function readSettings(v: unknown): Settings {
  const d = defaultSettings();
  if (!isDict(v)) return d;
  return {
    master: num(v.master, d.master, 0, 1), music: num(v.music, d.music, 0, 1), sfx: num(v.sfx, d.sfx, 0, 1),
    motion: oneOf(v.motion, ['system', 'reduced', 'full'] as const, d.motion),
    contrast: bool(v.contrast, d.contrast),
    quality: oneOf(v.quality, ['auto', 'high', 'low'] as const, d.quality),
    textScale: num(v.textScale, d.textScale, 0.9, 1.5),
    previewFirst: bool(v.previewFirst, d.previewFirst),
    confirmLast: bool(v.confirmLast, d.confirmLast),
    pad: oneOf(v.pad, ['auto', 'show', 'hide'] as const, d.pad),
    hints: bool(v.hints, d.hints),
    keys: readKeys(v.keys),
    flat: bool(v.flat, d.flat),
  };
}

function readRecord(v: unknown): RunRecord | null {
  if (!isDict(v) || typeof v.at !== 'string' || typeof v.seed !== 'string') return null;
  if (Number.isNaN(Date.parse(v.at))) return null;
  return {
    at: v.at, seed: v.seed,
    kind: oneOf(v.kind, ['normal', 'daily', 'seeded', 'tutorial'] as const, 'normal'),
    lantern: oneOf(v.lantern, LANTERN_IDS, 'hooded'),
    vigil: num(v.vigil, 0, 0, MAX_VIGIL), won: bool(v.won, false), left: bool(v.left, false),
    ending: v.ending === 'dawn' || v.ending === 'dusk' ? v.ending : null,
    floor: num(v.floor, 1, 1), turns: num(v.turns, 0, 0), kills: num(v.kills, 0, 0), ash: num(v.ash, 0, 0),
    score: num(v.score, 0, 0), killedBy: typeof v.killedBy === 'string' ? v.killedBy : null,
  };
}

const bestVigil = (map: Record<string, number>, r: RunRecord): Record<string, number> => (r.won ? { ...map, [r.lantern]: Math.max(map[r.lantern] ?? 0, r.vigil) } : map);

/** Version 1 kept volume as one number and called feats "marks". Version 2 kept stations by their place in the list. */
function migrate(raw: Dict): Dict {
  let v = raw;
  if (v.version === 1) {
    const settings = isDict(v.settings) ? v.settings : {};
    v = { ...v, version: 2, feats: v.feats ?? v.marks, settings: { ...settings, master: settings.master ?? settings.volume } };
  }
  if (v.version === 2) {
    const old = isDict(v.stations) ? v.stations : {};
    v = { ...v, version: 3, stations: Object.fromEntries(Object.entries(old).flatMap(([i, n]) => (FORMER_ORDER[Number(i)] ? [[FORMER_ORDER[Number(i)], n]] : []))) };
  }
  return v;
}

/** Accepts anything; whatever is not valid falls back to its default, field by field. */
export function readProfile(raw: unknown): Profile {
  const d = defaultProfile();
  if (!isDict(raw)) return d;
  const v = migrate(raw);
  const t = isDict(v.totals) ? v.totals : {};
  const totals = { ...d.totals };
  for (const key of Object.keys(totals) as (keyof Totals)[]) totals[key] = Math.floor(num(t[key], 0, 0));
  const daily: Record<string, DailyRecord> = {};
  if (isDict(v.daily)) {
    for (const [day, r] of Object.entries(v.daily)) {
      if (/^\d{4}-\d\d-\d\d$/.test(day) && isDict(r)) {
        daily[day] = { score: num(r.score, 0, 0), floor: num(r.floor, 1, 1), won: bool(r.won, false), tries: num(r.tries, 1, 1) };
      }
    }
  }
  const history = Array.isArray(v.history) ? v.history.map(readRecord).filter((r) => r !== null).slice(0, HISTORY_LIMIT) : [];
  return {
    version: PROFILE_VERSION,
    settings: readSettings(v.settings),
    totals,
    killsByKind: counts(v.killsByKind), deathsByKind: counts(v.deathsByKind),
    vigilWon: Math.floor(num(v.vigilWon, -1, -1, MAX_VIGIL)),
    winsByLantern: counts(v.winsByLantern),
    // Not kept before: read off the descents that are still in the ledger.
    vigilByLantern: isDict(v.vigilByLantern) ? counts(v.vigilByLantern) : history.reduce(bestVigil, {}),
    bestByLantern: counts(v.bestByLantern),
    feats: strings(v.feats), told: strings(v.told),
    seenEnemies: strings(v.seenEnemies), seenRelics: strings(v.seenRelics), seenTools: strings(v.seenTools),
    readInscriptions: strings(v.readInscriptions),
    history,
    daily,
    tutorialAsked: bool(v.tutorialAsked, false), tutorialDone: bool(v.tutorialDone, false),
    hinted: strings(v.hinted), stations: counts(v.stations), helped: strings(v.helped),
  };
}

/** Set a value we could not read aside instead of destroying it. */
export function quarantine(store: Store, key: string): void {
  const text = store.get(key);
  if (text !== null) store.set(`${key}.unreadable`, text);
  store.remove(key);
}

export function loadProfile(store: Store): { profile: Profile; damaged: boolean } {
  const text = store.get(PROFILE_KEY);
  if (text === null) return { profile: defaultProfile(), damaged: false };
  const raw = parse(text);
  if (isDict(raw)) return { profile: readProfile(raw), damaged: false };
  quarantine(store, PROFILE_KEY);
  return { profile: defaultProfile(), damaged: true };
}

export const saveProfile = (store: Store, profile: Profile): void => store.set(PROFILE_KEY, JSON.stringify(profile));

const include = (list: string[], id: string): string[] => (list.includes(id) ? list : [...list, id]);

export function see(profile: Profile, what: { enemies?: string[]; relics?: string[]; tools?: string[]; inscriptions?: string[]; feats?: string[] }): Profile {
  const add = (list: string[], ids: string[] = []): string[] => ids.reduce(include, list);
  return {
    ...profile,
    seenEnemies: add(profile.seenEnemies, what.enemies), seenRelics: add(profile.seenRelics, what.relics),
    seenTools: add(profile.seenTools, what.tools), readInscriptions: add(profile.readInscriptions, what.inscriptions),
    feats: add(profile.feats, what.feats),
  };
}

/** Remember the fewest actions a station took. */
export function solved(profile: Profile, id: string, actions: number, helped = false): Profile {
  const best = profile.stations[id];
  const alone = best !== undefined && !profile.helped.includes(id);
  // What was found alone is never replaced by what was shown, and always replaces it.
  if (helped && alone) return profile;
  if (!helped && best !== undefined && !alone) return { ...profile, stations: { ...profile.stations, [id]: actions }, helped: profile.helped.filter((x) => x !== id) };
  return { ...profile, stations: { ...profile.stations, [id]: Math.min(best ?? actions, actions) }, helped: helped ? include(profile.helped, id) : profile.helped };
}

/** Enter a finished run in the ledger. Practice runs leave no trace. */
export function recordRun(profile: Profile, r: RunRecord, day: string | null): Profile {
  if (r.kind === 'tutorial' || r.kind === 'station') return profile;
  const bump = (map: Record<string, number>, key: string): Record<string, number> => ({ ...map, [key]: (map[key] ?? 0) + 1 });
  const p: Profile = {
    ...profile,
    totals: {
      ...profile.totals, runs: profile.totals.runs + 1, wins: profile.totals.wins + (r.won ? 1 : 0),
      turns: profile.totals.turns + r.turns, deepest: Math.max(profile.totals.deepest, r.floor),
    },
    history: [r, ...profile.history].slice(0, HISTORY_LIMIT),
    bestByLantern: { ...profile.bestByLantern, [r.lantern]: Math.max(profile.bestByLantern[r.lantern] ?? 0, r.floor) },
  };
  if (r.won) {
    p.winsByLantern = bump(p.winsByLantern, r.lantern);
    p.vigilWon = Math.max(p.vigilWon, r.vigil);
    p.vigilByLantern = bestVigil(p.vigilByLantern, r);
  } else if (r.killedBy) p.deathsByKind = bump(p.deathsByKind, r.killedBy);
  if (r.kind === 'daily' && day) {
    const old = p.daily[day];
    const better = !old || r.score > old.score;
    const entry = better ? { score: r.score, floor: r.floor, won: r.won, tries: (old?.tries ?? 0) + 1 } : { ...old, tries: old.tries + 1 };
    const days = Object.entries({ ...p.daily, [day]: entry }).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, DAILY_LIMIT);
    p.daily = Object.fromEntries(days);
  }
  return p;
}
