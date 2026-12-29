/** What the player has: the profile, the descent in progress, and the disk they live on. No screens, no drawing. */
import type { Action } from '../core/index';
import { computeLight, newRun, newStation, previewAction } from '../core/index';
import type { GameEvent, GameState, LanternId, Offer } from '../core/index';
import { stationId, stuck, wayOut } from './stations';
import { INSCRIPTIONS, nextInscription, type Inscription } from '../ui/story';
import { hash, score } from './daily';
import { lockedIds, newFloorLog, news, topVigil, type Deed } from './deeds';
import { defaultProfile, loadProfile, PROFILE_KEY, readProfile, recordRun, saveProfile, see, solved, type Profile, type RunKind, type RunRecord } from './profile';
import { isOver, join, pack, unpack } from './carry';
import { clearRun, loadRun, RUN_KEY, RUN_RULES, RUN_VERSION, saveRun, type Run } from './runsave';
import type { Store } from './storage';

/** What there is to tell about a descent that is over. */
export interface Outcome { run: Run; record: RunRecord; deeds: Deed[]; vigilOpened: number | null }

/** A saved state that the simulation itself cannot work with is no use. */
const playable = (s: GameState): void => { previewAction(s, { type: 'wait' }); computeLight(s); };

export class Session {
  profile: Profile;
  run: Run | null;
  /** The real descent, set aside during lessons and stations. Those two are never written to disk. */
  private parked: Run | null = null;
  /** Every state of the station in progress, oldest first, so that any number of actions can be taken back. */
  private past: GameState[] = [];
  /** Something to say on the title screen, once. */
  notice: string | null = null;
  lastLantern: LanternId = 'hooded';
  lastVigil = 0;

  constructor(private store: Store) {
    const loaded = loadProfile(store);
    this.profile = loaded.profile;
    const saved = loadRun(store, playable);
    this.run = saved.run;
    if (loaded.damaged) this.notice = 'Your saved progress could not be read. It has been set aside and a new record begun.';
    else if (saved.damaged) this.notice = 'The descent you left could not be read and has been set aside. Everything else is intact.';
    else if (saved.change === 'mending') this.notice = 'Mending now costs more ash. Any price already on offer still stands.';
    else if (saved.run && saved.change) {
      const { vow } = saved.run;
      this.notice = `The rules have changed since you left your descent. It goes on under the new ones${vow ? `, but free of its vigil. An ending still counts for vigil ${vow}` : ''}.`;
    } else if (!store.durable) this.notice = 'This page may not save anything here. You can play, but nothing is kept when it closes.';
    if (saved.shroud) this.notice = [this.notice, 'Paper Shroud now needs at least 12 ash to stop a blow.'].filter(Boolean).join(' ');
    if (this.run) this.lastLantern = this.run.state.player.lantern;
    // Said once.
    if (saved.change || saved.shroud) this.persist();
  }

  get durable(): boolean { return this.store.durable; }

  /**
   * Another tab has written to the disk: what it wrote is newer than what is held here. True when the descent that is
   * being played here is no longer this tab's to play.
   */
  elsewhere(key: string | null): boolean {
    if (key === PROFILE_KEY || key === null) this.profile = loadProfile(this.store).profile;
    if (key !== RUN_KEY && key !== null) return false;
    const { run } = loadRun(this.store, playable);
    if (this.aside) { this.parked = run; return false; }
    const was = this.run;
    this.run = run;
    return !!was;
  }

  // ------------------------------------------------------------ profile

  save(patch: Partial<Profile> = {}): void {
    this.profile = { ...this.profile, ...patch };
    saveProfile(this.store, this.profile);
  }

  /** Everything but the settings. */
  erase(): void {
    this.save({ ...defaultProfile(), settings: this.profile.settings, tutorialAsked: true });
    clearRun(this.store);
    this.run = null;
    this.parked = null;
    this.notice = 'All progress has been erased.';
  }

  // ------------------------------------------------------------ carrying progress elsewhere

  /** Everything there is, as a text. The descent in progress goes with it, lessons and stations do not. */
  carried(): string { return pack(this.profile, this.aside ? this.parked : this.run); }

  /**
   * Bring in what such a text holds. The better of both is kept. When both hold a descent, nothing happens to either:
   * the one from the text is returned, to ask about.
   */
  bring(text: string): { said: string; other: Run | null } {
    const parcel = unpack(text, playable);
    if (typeof parcel === 'string') return { said: parcel, other: null };
    const before = JSON.stringify(readProfile(this.profile));
    this.save(join(this.profile, parcel.profile));
    const more = JSON.stringify(this.profile) !== before;
    const run = parcel.run && !isOver(this.profile, parcel.run) ? parcel.run : null;
    const same = !!run && JSON.stringify(run.state) === JSON.stringify(this.run?.state);
    if (run && !this.run) this.take(run);
    const said = more ? 'Brought in. Wherever the two differed, the better one was kept.' : run && !same ? 'Brought in.' : 'Everything in this text is already here.';
    return { said, other: run && !same && this.run !== run ? run : null };
  }
  /** Go on with a descent that was brought in. One that was here is entered in the ledger as it stands. */
  take(run: Run): void {
    if (this.run) this.finish(true, false);
    this.run = run;
    this.lastLantern = run.state.player.lantern;
    this.persist();
  }

  /** Anything seen on a floor becomes a codex entry. */
  meet(s: GameState): void {
    if (s.station !== null) return;
    const offered = (t: Offer['type']): string[] => s.offers.filter((o) => o.type === t).map((o) => o.id);
    const next = see(this.profile, {
      enemies: s.enemies.map((e) => e.kind), relics: [...s.player.relics, ...offered('relic')],
      tools: [...s.player.tools.map((t) => t.id), ...offered('tool')],
    });
    if (JSON.stringify([next.seenEnemies, next.seenRelics, next.seenTools]) !== JSON.stringify([this.profile.seenEnemies, this.profile.seenRelics, this.profile.seenTools])) {
      const met = next.seenEnemies.filter((id) => !this.profile.seenEnemies.includes(id));
      if (this.run && met.length && !this.aside) this.run = { ...this.run, met: [...new Set([...this.run.met, ...met])] };
      this.profile = next;
    }
  }

  // ------------------------------------------------------------ descents

  begin(kind: RunKind, lantern: LanternId, vigil: number, seed: string, day: string | null): GameEvent[] {
    const tutorial = kind === 'tutorial';
    // The daily offers everything to everyone, so that scores can be compared.
    const locked = kind === 'normal' || kind === 'seeded' ? lockedIds(this.profile) : [];
    const { state, events } = newRun({ seed, lantern, vigil, tutorial, locked });
    if (tutorial) this.park();
    this.run = { version: RUN_VERSION, rules: RUN_RULES, vow: null, kind, day, state, floorLog: newFloorLog(state), inscriptions: [], met: [], deepest: this.profile.totals.deepest, log: [], trail: null };
    if (kind === 'normal' || kind === 'seeded') { this.lastLantern = lantern; this.lastVigil = vigil; }
    this.meet(state);
    this.save({ tutorialAsked: true });
    this.persist();
    return events;
  }

  private park(): void { if (this.run && !this.aside) this.parked = this.run; }
  /** Practice: lessons and stations. They leave no trace in the ledger or on the disk. */
  get aside(): boolean { return this.run?.kind === 'tutorial' || this.run?.kind === 'station'; }
  persist(): void { if (this.run && !this.aside) saveRun(this.store, this.run); }

  // ------------------------------------------------------------ stations

  /** How long and how hard the present station has been tried. Starting again does not reset it; another station does. */
  private trying = { station: -1, actions: 0, since: 0, helped: false };

  beginStation(index: number): GameEvent[] {
    const { state, events } = newStation(index);
    if (this.trying.station !== index) this.trying = { station: index, actions: 0, since: performance.now(), helped: false };
    this.park();
    this.past = [];
    this.run = { version: RUN_VERSION, rules: RUN_RULES, vow: null, kind: 'station', day: null, state, floorLog: newFloorLog(state), inscriptions: [], met: [], deepest: this.profile.totals.deepest, log: [], trail: null };
    return events;
  }

  /** The state before an action, kept so that it can be taken back. */
  remember(state: GameState): void { if (state.station !== null) { this.past.push(state); this.trying.actions++; } }
  get canUndo(): boolean { return this.past.length > 0; }
  /** Take back the last action. Returns the state that is current again, or null when there was nothing to take back. */
  undo(): GameState | null {
    const state = this.past.pop();
    if (!state || !this.run) return null;
    this.run = { ...this.run, state, log: [] };
    return state;
  }

  /** Help is offered to whoever has tried for a while, and stays once it was used. */
  get mayHelp(): boolean {
    const { station, actions, since, helped } = this.trying;
    return this.run?.kind === 'station' && (helped || stuck(station, actions, performance.now() - since));
  }
  get helped(): boolean { return this.trying.helped; }
  /** The next step of the shortest way, after taking back whatever led away from it. */
  help(): { action: Action; back: number } | null {
    if (!this.mayHelp) return null;
    const way = wayOut(this.trying.station, this.past, this.run!.state);
    if (!way) return null;
    this.trying.helped = true;
    for (let n = 0; n < way.back; n++) this.undo();
    return way;
  }

  /** Enter a solution. Returns the best before this one. */
  solve(): number | null {
    const { station, stats } = this.run!.state;
    const id = stationId(station!);
    const before = this.profile.stations[id] ?? null;
    this.profile = solved(this.profile, id, stats.turns, this.trying.helped);
    this.save();
    return before;
  }

  /** Back from practice to whatever was going on before it. */
  endAside(done = false): void {
    if (done) this.save({ tutorialDone: true });
    if (!this.aside) return;
    this.past = [];
    this.trying = { station: -1, actions: 0, since: 0, helped: false };
    this.run = this.parked;
    this.parked = null;
  }

  private recordOf(run: Run, left: boolean): RunRecord {
    const s = run.vow === null ? run.state : { ...run.state, vigil: run.vow };
    return {
      at: new Date().toISOString(), kind: run.kind, seed: s.seed, lantern: s.player.lantern, vigil: s.vigil, won: s.phase === 'won', left,
      ending: s.ending, floor: s.floor.index, turns: s.stats.turns, kills: s.stats.kills, ash: s.stats.ashEarned,
      score: score(s), killedBy: s.stats.killedBy,
    };
  }

  /** The descent is over, by its end or by choice: into the ledger once, then off the disk. Untold deeds are told next time. */
  finish(left: boolean, told = true): Outcome {
    const run = this.run!;
    const record = this.recordOf(run, left);
    const before = topVigil(this.profile);
    this.profile = recordRun(this.profile, record, run.day);
    if (record.ending) this.profile = see(this.profile, { feats: [record.ending] });
    const deeds = news(this.profile);
    const after = topVigil(this.profile);
    this.save(told ? { told: [...this.profile.told, ...deeds.map((d) => d.id)] } : {});
    clearRun(this.store);
    this.run = null;
    return { run, record, deeds, vigilOpened: after > before ? after : null };
  }

  /** The inscription found on the stair of a floor: with its boon, or, where a vigil leaves none, on the way after it. Chosen once, then remembered. */
  carving({ floor, seed, phase }: GameState): Inscription | null {
    const run = this.run!;
    const key = `${floor.index}:`;
    const known = run.inscriptions.find((i) => i.startsWith(key))?.split(':');
    if (known) return known[2] === 'path' || phase !== 'path' ? INSCRIPTIONS.find((i) => i.id === known[1]) ?? null : null;
    const found = nextInscription(floor.stratum, floor.index, run.inscriptions.map((i) => i.split(':')[1]!), this.profile.readInscriptions, hash(`${seed}${floor.index}`));
    if (!found) return null;
    run.inscriptions = [...run.inscriptions, key + found.id + (phase === 'path' ? ':path' : '')];
    this.persist();
    this.profile = see(this.profile, { inscriptions: [found.id] });
    this.save();
    return found;
  }
}
