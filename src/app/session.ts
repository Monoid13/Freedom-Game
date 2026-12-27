/** What the player has: the profile, the descent in progress, and the disk they live on. No screens, no drawing. */
import { computeLight, newRun, previewAction } from '../core/index';
import type { GameEvent, GameState, LanternId, Offer } from '../core/index';
import { INSCRIPTIONS, nextInscription, type Inscription } from '../ui/story';
import { hash, score } from './daily';
import { lockedIds, news, topVigil, type Deed } from './deeds';
import { defaultProfile, loadProfile, recordRun, saveProfile, see, type Profile, type RunKind, type RunRecord } from './profile';
import { clearRun, loadRun, RUN_VERSION, saveRun, type Run } from './runsave';
import type { Store } from './storage';

/** What there is to tell about a descent that is over. */
export interface Outcome { run: Run; record: RunRecord; deeds: Deed[]; vigilOpened: number | null }

export class Session {
  profile: Profile;
  run: Run | null;
  /** The real descent, set aside while the player takes the lessons. Lessons are never written to disk. */
  private parked: Run | null = null;
  /** Something to say on the title screen, once. */
  notice: string | null = null;
  lastLantern: LanternId = 'hooded';
  lastVigil = 0;

  constructor(private store: Store) {
    const loaded = loadProfile(store);
    this.profile = loaded.profile;
    const saved = loadRun(store, (s) => { previewAction(s, { type: 'wait' }); computeLight(s); });
    this.run = saved.run;
    if (loaded.damaged) this.notice = 'Your saved progress could not be read. It has been set aside and a new record begun.';
    else if (saved.damaged) this.notice = 'The descent you left could not be read and has been set aside. Everything else is intact.';
    if (this.run) this.lastLantern = this.run.state.player.lantern;
  }

  get durable(): boolean { return this.store.durable; }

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

  /** Anything seen on a floor becomes a codex entry. */
  meet(s: GameState): void {
    const offered = (t: Offer['type']): string[] => s.offers.filter((o) => o.type === t).map((o) => o.id);
    const next = see(this.profile, {
      enemies: s.enemies.map((e) => e.kind), relics: [...s.player.relics, ...offered('relic')],
      tools: [...s.player.tools.map((t) => t.id), ...offered('tool')],
    });
    if (JSON.stringify([next.seenEnemies, next.seenRelics, next.seenTools]) !== JSON.stringify([this.profile.seenEnemies, this.profile.seenRelics, this.profile.seenTools])) this.profile = next;
  }

  // ------------------------------------------------------------ descents

  begin(kind: RunKind, lantern: LanternId, vigil: number, seed: string, day: string | null): GameEvent[] {
    const tutorial = kind === 'tutorial';
    // The daily offers everything to everyone, so that scores can be compared.
    const locked = kind === 'normal' || kind === 'seeded' ? lockedIds(this.profile) : [];
    const { state, events } = newRun({ seed, lantern, vigil, tutorial, locked });
    if (tutorial && this.run?.kind !== 'tutorial') this.parked = this.run;
    this.run = { version: RUN_VERSION, kind, day, state, floorDamage: 0, inscriptions: [], log: [] };
    if (kind === 'normal' || kind === 'seeded') { this.lastLantern = lantern; this.lastVigil = vigil; }
    this.save({ tutorialAsked: true });
    this.persist();
    this.meet(state);
    return events;
  }

  persist(): void { if (this.run && this.run.kind !== 'tutorial') saveRun(this.store, this.run); }

  /** Back from the lessons to whatever was going on before them. */
  endLessons(done: boolean): void {
    if (done) this.save({ tutorialDone: true });
    this.run = this.parked;
    this.parked = null;
  }

  private recordOf(run: Run, left: boolean): RunRecord {
    const s = run.state;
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

  /** The inscription found with this floor's boon: chosen once, then remembered. */
  carving(): Inscription | null {
    const run = this.run!;
    const { floor, seed } = run.state;
    const key = `${floor.index}:`;
    const known = run.inscriptions.find((i) => i.startsWith(key));
    if (known) return INSCRIPTIONS.find((i) => i.id === known.slice(key.length)) ?? null;
    const found = nextInscription(floor.stratum, floor.index, run.inscriptions.map((i) => i.split(':')[1]!), this.profile.readInscriptions, hash(`${seed}${floor.index}`));
    if (!found) return null;
    run.inscriptions = [...run.inscriptions, key + found.id];
    this.persist();
    this.profile = see(this.profile, { inscriptions: [found.id] });
    this.save();
    return found;
  }
}
