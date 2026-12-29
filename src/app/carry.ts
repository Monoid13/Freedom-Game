/**
 * Progress as a text that can be kept elsewhere or taken to another device: browsers clear what a page has stored.
 * What comes back is checked as hard as if a stranger had written it, and is joined with what is here, never put in its place.
 */
import { hash } from './daily';
import { defaultProfile, PROFILE_VERSION, readProfile, type DailyRecord, type Profile, type RunRecord } from './profile';
import { loadRun, ruleNotice, RUN_KEY, type Run } from './runsave';
import { isDict, isInt, memoryStore, parse } from './storage';
import type { GameState } from '../core/index';

const MARK = 'VESPERSTONE';
const FORM = 1;
/** Far more than the longest profile. */
const MOST = 400_000;

export interface Parcel { profile: Profile; run: Run | null; notice?: string }

const encode = (text: string): string => {
  let raw = '';
  for (const b of new TextEncoder().encode(text)) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const decode = (text: string): string => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
const seal = (body: string): string => hash(body).toString(16).padStart(8, '0');

export function pack(profile: Profile, run: Run | null): string {
  const body = encode(JSON.stringify({ profile: readProfile(profile), run }));
  return `${MARK}-${FORM}.${body}.${seal(body)}`;
}

/** The parcel, or why it cannot be used. `probe` rejects a descent that the simulation cannot work with. */
export function unpack(text: string, probe: (state: GameState) => void): Parcel | string {
  // Mail and chat programs break long lines.
  const tight = text.replace(/\s+/g, '');
  if (!tight) return 'There is no text here yet.';
  if (tight.length > MOST) return 'This is far too long to be a Vesperstone text.';
  const [, form, body, sum] = /^VESPERSTONE-(\d{1,4})\.([\w-]+)\.([0-9a-f]{8})$/.exec(tight) ?? [];
  if (!body) return tight.startsWith(MARK) ? 'This text is not whole. Copy it again, from the first letter to the last.' : 'This is not a Vesperstone text. It begins with VESPERSTONE.';
  if (Number(form) !== FORM) return 'This text was made by a newer version of the game. Reload the page and try again.';
  if (seal(body) !== sum) return 'This text is damaged or was changed. Copy it again, from the first letter to the last.';
  let raw: unknown;
  try { raw = parse(decode(body)); } catch { raw = undefined; }
  const bad = 'This text is damaged. Nothing was brought in.';
  if (!isDict(raw) || !isDict(raw.profile) || !isInt(raw.profile.version)) return bad;
  const given = raw.profile;
  if (Number(given.version) > PROFILE_VERSION) return 'This text was made by a newer version of the game. Reload the page and try again.';
  // Earlier version 3 exports end with the key bindings. Supply just the missing board view before comparing.
  if (given.version === 3 && isDict(given.settings) && !('flat' in given.settings)) given.settings.flat = false;
  const profile = readProfile(given);
  // The game writes only what it can read back unchanged. Anything else was not written by it.
  if (given.version === PROFILE_VERSION) for (const [key, value] of Object.entries(given)) if (!(key in profile) || JSON.stringify(profile[key as keyof Profile]) !== JSON.stringify(value)) return bad;
  if (raw.run === null || raw.run === undefined) return { profile, run: null };
  const store = memoryStore();
  store.set(RUN_KEY, JSON.stringify(raw.run));
  const saved = loadRun(store, probe);
  return saved.run ? { profile, run: saved.run, notice: ruleNotice(saved) } : bad;
}

type Counts = Record<string, number>;
const most = (a: Counts, b: Counts): Counts => {
  const out = { ...a };
  for (const [k, n] of Object.entries(b)) out[k] = Math.max(out[k] ?? n, n);
  return out;
};
const all = (a: readonly string[], b: readonly string[]): string[] => [...new Set([...a, ...b])];

/** The better of both, everywhere. The settings are those of this device. */
export function join(mine: Profile, theirs: Profile): Profile {
  const [here, there] = [readProfile(mine), readProfile(theirs)];
  const alone = (p: Profile, id: string): number | undefined => (p.helped.includes(id) ? undefined : p.stations[id]);
  const stations: Counts = {};
  const helped: string[] = [];
  for (const id of all(Object.keys(here.stations), Object.keys(there.stations))) {
    const own = [alone(here, id), alone(there, id)].filter((n) => n !== undefined);
    if (!own.length) helped.push(id);
    stations[id] = Math.min(...(own.length ? own : [here.stations[id], there.stations[id]].filter((n) => n !== undefined)));
  }
  const history = new Map<string, RunRecord>();
  for (const r of [...here.history, ...there.history]) history.set(JSON.stringify(r), r);
  const daily: Record<string, DailyRecord> = { ...here.daily };
  for (const [day, r] of Object.entries(there.daily)) {
    const own = daily[day];
    daily[day] = own ? { ...(r.score > own.score ? r : own), tries: Math.max(r.tries, own.tries) } : r;
  }
  // Read back: that cuts what is too long, and sorts nothing it should not.
  return readProfile({
    ...defaultProfile(), settings: here.settings,
    totals: most({ ...here.totals }, { ...there.totals }),
    killsByKind: most(here.killsByKind, there.killsByKind), deathsByKind: most(here.deathsByKind, there.deathsByKind),
    vigilWon: Math.max(here.vigilWon, there.vigilWon),
    winsByLantern: most(here.winsByLantern, there.winsByLantern), vigilByLantern: most(here.vigilByLantern, there.vigilByLantern), bestByLantern: most(here.bestByLantern, there.bestByLantern),
    feats: all(here.feats, there.feats), told: all(here.told, there.told),
    seenEnemies: all(here.seenEnemies, there.seenEnemies), seenRelics: all(here.seenRelics, there.seenRelics), seenTools: all(here.seenTools, there.seenTools),
    readInscriptions: all(here.readInscriptions, there.readInscriptions),
    history: [...history.values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)),
    daily: Object.fromEntries(Object.entries(daily).sort(([a], [b]) => (a < b ? 1 : -1))),
    tutorialAsked: here.tutorialAsked || there.tutorialAsked, tutorialDone: here.tutorialDone || there.tutorialDone,
    hinted: all(here.hinted, there.hinted), stations, helped,
  });
}

/** A descent that already stands in the ledger is over, whatever an older text says. */
export const isOver = (p: Profile, run: Run): boolean =>
  p.history.some((r) => r.seed === run.state.seed && r.kind === run.kind && r.lantern === run.state.player.lantern && r.turns >= run.state.stats.turns);
