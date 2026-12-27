/** The conductor: owns the run, the profile and the screen stack, and wires simulation, renderer, audio and UI together. */
import { createAudio, type GameAudio, type MusicScene } from '../audio/index';
import { computeLight, ENEMIES, LANTERNS, newRun, previewAction, step, threatenedTiles, TOOLS, toolTargets } from '../core/index';
import type { Action, Dir, GameEvent, GameState, LanternId, Offer, Vec } from '../core/index';
import { createRenderer, createTitleScene, type Renderer, type TitleScene } from '../render/index';
import { moveFocus } from '../ui/dom';
import { createHud, readingCard, type Card, type Hud, type HudCommand } from '../ui/hud';
import { BOSS_LINES, deathLine, INSCRIPTIONS, nextInscription, SHADE, STRATA, type Inscription } from '../ui/story';
import * as views from '../ui/views';
import { cleanSeed, dailyLantern, dailySeed, hash, randomSeed, score, utcDay } from './daily';
import { lockedIds, news, tally, topVigil } from './deeds';
import { keyIntent, PadReader, swipe, type Intent } from './input';
import { loadProfile, recordRun, saveProfile, see, defaultProfile, type Profile, type RunKind, type RunRecord } from './profile';
import { clearRun, loadRun, RUN_VERSION, saveRun, type Run } from './runsave';
import { back, base, go, open, top, type Screen, type Stack } from './screens';
import { openStore, type Store } from './storage';
import { ahead, bearing, distance, enemyAt, forecast, narrate, readEnemy, readTile, same, tileAt } from './telling';
import { interrupted, pathTiles, route, safeStep } from './walk';

const WAIT: Action = { type: 'wait' };
/** Scenes paint themselves over their first frames and then fade in. */
const FADE_MS = 2200;
const FADE_FRAMES = 45;
/** How long the last blow of a descent is left on the screen. Any input cuts it short. */
const LAST_LOOK = { won: 2100, dead: 700 } as const;
const PHASE_SCREEN = { play: 'play', boon: 'boon', path: 'path', shrine: 'shrine', dead: 'summary', won: 'summary' } as const;

interface Aim { slot: number; targets: Vec[]; at: Vec }

export class App {
  private store: Store;
  private profile: Profile;
  private run: Run | null;
  /** The real descent, set aside while the player takes the lessons. Lessons are never written to disk. */
  private parked: Run | null = null;
  private notice: string | null = null;
  private stack: Stack = ['title'];
  private layers = document.createElement('div');
  private hud: Hud;
  private canvas: HTMLCanvasElement | null = null;
  private renderer: Renderer | null = null;
  private titleCanvas: HTMLCanvasElement | null = null;
  private title: TitleScene | null = null;
  private audio: GameAudio = createAudio();
  private pad = new PadReader();
  private returnFocus: (HTMLElement | null)[] = [];

  /** One press may wait for the current animation. A second one hurries the first along, so none is lost. */
  private queued: Action | null = null;
  /** An action that was shown and now needs a second press. */
  private armed: string | null = null;
  private walk: { goal: Vec; dirs: Dir[] } | null = null;
  private aim: Aim | null = null;
  private lookAt: Vec | null = null;
  private turning = false;
  private hover: Vec | null = null;
  private pendingPhase = false;
  private finished: { record: RunRecord; view: () => HTMLElement } | null = null;
  private confirmBox: { title: string; text: string; yes: string; no: string; then: (yes: boolean) => void } | null = null;
  private lastLantern: LanternId = 'hooded';
  private lastVigil = 0;
  private touch = matchMedia('(pointer: coarse)').matches;
  private motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  private dead = false;
  /** Set once this device has shown it cannot draw at full detail. */
  private slow = false;
  private ticks = 0;
  /** Milliseconds of animation shown since the scene last changed. Scenes fade in, so they get every frame at first. */
  private warm = 0;
  private warmFrames = 0;
  /** The board stays up until then, though the phase has already changed. */
  private lookUntil = 0;
  private pace = { last: 0, frames: 0, late: 0 };

  constructor(private root: HTMLElement) {
    this.store = openStore(() => window.localStorage);
    const loaded = loadProfile(this.store);
    this.profile = loaded.profile;
    const saved = loadRun(this.store, (s) => { previewAction(s, WAIT); computeLight(s); });
    this.run = saved.run;
    if (loaded.damaged) this.notice = 'Your saved progress could not be read. It has been set aside and a new record begun.';
    else if (saved.damaged) this.notice = 'The descent you left could not be read and has been set aside. Everything else is intact.';
    if (this.run) { this.lastLantern = this.run.state.player.lantern; }
    this.hud = createHud((c) => this.command(c));
    this.layers.className = 'layers';
    root.replaceChildren(this.hud.root, this.layers);
    this.applySettings();
    this.listen();
    this.show();
    requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------ test hook

  get state(): GameState | null { return this.run?.state ?? null; }
  get screen(): Screen { return top(this.stack); }
  get settled(): boolean { return !this.queued && !this.walk && !this.pendingPhase && !(this.renderer?.busy() ?? false); }
  /** Where a tile is on the page, in CSS pixels. */
  tile(x: number, y: number): { x: number; y: number; size: number } | null { return this.renderer?.tileToScreen({ x, y }) ?? null; }
  /** The scene has finished fading in. */
  get ready(): boolean { return this.settled && !this.fresh; }
  dispatch(action: Action): boolean {
    if (!this.run || base(this.stack) === 'title') return false;
    return this.commit(action);
  }

  // ------------------------------------------------------------ screens

  private go(to: Screen): void { this.stack = go(this.stack, to); this.returnFocus = []; this.show(); }
  private open(to: Screen): void {
    this.returnFocus.push(document.activeElement as HTMLElement | null);
    this.stack = open(this.stack, to);
    this.audio.ui('open');
    const under = this.layers.lastElementChild as HTMLElement | null;
    if (under) under.inert = true;
    this.hud.root.inert = true;
    this.mount(to);
  }
  private close(): void {
    if (this.stack.length < 2) return;
    this.stack = back(this.stack);
    this.audio.ui('back');
    this.layers.lastElementChild?.remove();
    const under = this.layers.lastElementChild as HTMLElement | null;
    if (under) under.inert = false;
    this.hud.root.inert = this.screen !== 'play';
    const focus = this.returnFocus.pop();
    if (focus?.isConnected && focus !== document.body) focus.focus();
    else if (this.screen === 'play') this.hud.board.focus();
  }

  /** Rebuild from the bottom of the stack. */
  private show(): void {
    const screen = this.screen;
    this.layers.replaceChildren();
    const inRun = ['play', 'boon', 'path', 'shrine', 'summary'].includes(screen);
    document.documentElement.dataset.screen = screen;
    this.hud.root.hidden = !inRun;
    this.hud.root.inert = screen !== 'play';
    if (inRun) this.openBoard(); else this.openTitle();
    if (screen === 'play') this.hud.board.focus({ preventScroll: true });
    else this.mount(screen);
    this.music();
  }

  private mount(screen: Screen): void {
    const el = this.view(screen);
    if (!el) return;
    this.layers.append(el);
    for (const what of ['.lantern[aria-checked="true"]', '.offer-card', '.btn.primary', '.tabs button', 'button']) {
      const first = el.querySelector<HTMLElement>(what);
      if (first) { first.focus({ preventScroll: true }); break; }
    }
  }

  private view(screen: Screen): HTMLElement | null {
    const today = utcDay(new Date());
    switch (screen) {
      case 'play': return null;
      case 'title': {
        const notice = this.notice;
        this.notice = null;
        return views.titleView({
          resume: this.run ? { floor: this.run.state.floor.index, lantern: this.run.state.player.lantern } : null,
          daily: { day: today, best: this.profile.daily[today]?.score ?? null }, notice,
          go: (to) => this.fromTitle(to),
        });
      }
      case 'offer': return views.offerView(() => this.begin('tutorial', 'hooded', 0, 'lessons'), () => {
        this.save({ tutorialAsked: true });
        this.go('title');
        this.chooseLantern();
      });
      case 'lantern': return views.lanternView({
        profile: this.profile, first: this.lastLantern, vigil: this.lastVigil,
        start: (lantern, vigil, text) => {
          const seed = cleanSeed(text);
          this.begin(seed ? 'seeded' : 'normal', lantern, vigil, seed || randomSeed(Math.random));
        },
        back: () => this.go('title'),
      });
      case 'boon': case 'path': case 'shrine': return this.choice();
      case 'summary': return this.finished?.view() ?? null;
      case 'pause': return views.pauseView({ state: this.run!.state, kind: this.run!.kind, go: (to) => this.fromPause(to) });
      case 'settings': return views.settingsView({
        settings: this.profile.settings, durable: this.store.durable, back: () => this.close(),
        change: (patch) => { this.save({ settings: { ...this.profile.settings, ...patch } }); this.applySettings(); if (!('master' in patch || 'music' in patch || 'textScale' in patch)) this.audio.ui('click'); },
        erase: () => this.ask({ title: 'Erase everything?', text: 'Unlocked lanterns, relics, the ledger and the descent in progress will all be gone. Settings are kept.', yes: 'Erase', no: 'Keep' }, (yes) => {
          this.close();
          if (!yes) return;
          this.profile = { ...defaultProfile(), settings: this.profile.settings, tutorialAsked: true };
          saveProfile(this.store, this.profile);
          clearRun(this.store);
          this.run = null;
          this.parked = null;
          this.notice = 'All progress has been erased.';
          if (base(this.stack) !== 'title') this.go('title'); else { this.stack = ['title']; this.returnFocus = []; this.show(); }
        }),
      });
      case 'codex': return views.codexView(this.profile, () => this.close());
      case 'records': return views.recordsView(this.profile, today, () => this.close());
      case 'credits': return views.creditsView(() => this.close());
      case 'confirm': { const c = this.confirmBox!; return views.confirmView({ ...c, answer: c.then }); }
    }
  }

  private ask(text: { title: string; text: string; yes: string; no: string }, then: (yes: boolean) => void): void {
    this.confirmBox = { ...text, then };
    this.open('confirm');
  }

  private fromTitle(to: 'resume' | 'new' | 'daily' | 'tutorial' | 'codex' | 'records' | 'settings' | 'credits'): void {
    this.audio.ui('click');
    if (to === 'codex' || to === 'records' || to === 'settings' || to === 'credits') { this.open(to); return; }
    if (to === 'resume') { this.resume(); return; }
    const start = (): void => {
      if (to === 'tutorial') this.begin('tutorial', 'hooded', 0, 'lessons');
      else if (to === 'daily') { const day = utcDay(new Date()); this.begin('daily', dailyLantern(day), 0, dailySeed(day), day); }
      else if (!this.profile.tutorialAsked && !this.profile.tutorialDone) this.go('offer');
      else this.chooseLantern();
    };
    if (!this.run || to === 'tutorial') { start(); return; }
    this.ask({ title: 'Leave the other descent?', text: `You have a descent waiting on floor ${this.run.state.floor.index}. Beginning another ends it, and it goes into the ledger as it stands.`, yes: 'End it', no: 'Keep it' }, (yes) => {
      this.close();
      if (!yes) return;
      this.abandon();
      start();
    });
  }
  private chooseLantern(): void { this.lastVigil = Math.min(this.lastVigil, topVigil(this.profile)); this.go('lantern'); }

  private fromPause(to: 'back' | 'settings' | 'codex' | 'leave' | 'quit'): void {
    if (to === 'back') this.close();
    else if (to === 'settings' || to === 'codex') this.open(to);
    else if (to === 'leave') this.go('title');
    else if (this.run?.kind === 'tutorial') this.endLessons(false);
    else this.ask({ title: 'Abandon this descent?', text: 'It will be entered in the ledger as it stands. You cannot come back to it.', yes: 'Abandon', no: 'Go on' }, (yes) => {
      this.close();
      if (!yes || !this.run) return;
      const run = this.run;
      const record = this.abandon()!;
      this.finish(run, record);
      this.go('summary');
    });
  }

  // ------------------------------------------------------------ runs

  private begin(kind: RunKind, lantern: LanternId, vigil: number, seed: string, day: string | null = null): void {
    const tutorial = kind === 'tutorial';
    // The daily offers everything to everyone, so that scores can be compared.
    const locked = kind === 'normal' || kind === 'seeded' ? lockedIds(this.profile) : [];
    const { state, events } = newRun({ seed, lantern, vigil, tutorial, locked });
    if (tutorial && this.run?.kind !== 'tutorial') this.parked = this.run;
    this.run = { version: RUN_VERSION, kind, day, state, floorDamage: 0, inscriptions: [], log: [] };
    if (!tutorial) { this.lastLantern = kind === 'daily' ? this.lastLantern : lantern; this.lastVigil = kind === 'daily' ? this.lastVigil : vigil; }
    this.save({ tutorialAsked: true });
    this.finished = null;
    this.resetTurnState();
    this.persist();
    this.meet(state);
    this.go('play');
    this.renderer?.reset(state);
    this.audio.onEvents(events, state);
    this.refresh();
    this.layout();
    this.hud.log([]);
    this.floorBanner();
  }

  private resume(): void {
    if (!this.run) return;
    const { state } = this.run;
    this.resetTurnState();
    if (state.phase === 'dead' || state.phase === 'won') { this.conclude(); this.go('summary'); return; }
    this.go(PHASE_SCREEN[state.phase]);
    this.renderer?.reset(state);
    this.refresh();
    this.layout();
    this.hud.log(this.run.log);
  }

  private resetTurnState(): void {
    this.queued = null; this.armed = null; this.walk = null; this.aim = null; this.lookAt = null; this.turning = false; this.pendingPhase = false; this.hover = null;
    this.hud.hideBanner();
    this.hud.card(null, false);
  }

  private persist(): void { if (this.run && this.run.kind !== 'tutorial') saveRun(this.store, this.run); }

  private save(patch: Partial<Profile>): void {
    this.profile = { ...this.profile, ...patch };
    saveProfile(this.store, this.profile);
  }

  private recordOf(run: Run, left: boolean): RunRecord {
    const s = run.state;
    const won = s.phase === 'won';
    return {
      at: new Date().toISOString(), kind: run.kind, seed: s.seed, lantern: s.player.lantern, vigil: s.vigil, won, left,
      ending: s.ending, floor: s.floor.index, turns: s.stats.turns, kills: s.stats.kills, ash: s.stats.ashEarned,
      score: score(s), killedBy: s.stats.killedBy,
    };
  }

  private abandon(): RunRecord | null {
    if (!this.run) return null;
    const record = this.recordOf(this.run, true);
    this.profile = recordRun(this.profile, record, this.run.day);
    saveProfile(this.store, this.profile);
    clearRun(this.store);
    this.run = null;
    return record;
  }

  /** The run is over: into the ledger once, then off the disk. */
  private conclude(): void {
    const run = this.run!;
    const record = this.recordOf(run, false);
    const vigilBefore = topVigil(this.profile);
    let p = recordRun(this.profile, record, run.day);
    if (record.ending) p = see(p, { feats: [record.ending] });
    this.profile = p;
    this.finish(run, record, vigilBefore);
    clearRun(this.store);
    this.run = null;
  }

  private finish(run: Run, record: RunRecord, vigilBefore = topVigil(this.profile)): void {
    const deeds = news(this.profile);
    const opened = topVigil(this.profile) > vigilBefore ? topVigil(this.profile) : null;
    this.save({ told: [...this.profile.told, ...deeds.map((d) => d.id)] });
    this.finished = {
      record,
      view: () => views.summaryView({
        record, state: run.state, deeds, day: run.day, vigilOpened: opened, line: deathLine(record.killedBy, hash(record.seed) + record.turns),
        again: () => (run.kind === 'daily' ? (this.go('title'), this.fromTitle('daily')) : this.chooseLantern()),
        title: () => this.go('title'),
        share: async (text) => {
          try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
        },
      }),
    };
  }

  private endLessons(done: boolean): void {
    if (done) this.save({ tutorialDone: true });
    this.run = this.parked;
    this.parked = null;
    this.go('title');
  }

  /** Anything seen on a floor becomes a codex entry. */
  private meet(s: GameState): void {
    const relic = (t: Offer['type']): string[] => s.offers.filter((o) => o.type === t).map((o) => o.id);
    const next = see(this.profile, {
      enemies: s.enemies.map((e) => e.kind), relics: [...s.player.relics, ...relic('relic')],
      tools: [...s.player.tools.map((t) => t.id), ...relic('tool')],
    });
    if (JSON.stringify([next.seenEnemies, next.seenRelics, next.seenTools]) !== JSON.stringify([this.profile.seenEnemies, this.profile.seenRelics, this.profile.seenTools])) this.profile = next;
  }

  private choice(): HTMLElement {
    const run = this.run!;
    const s = run.state;
    let carved: Inscription | null = null;
    if (s.phase === 'boon') {
      const key = `${s.floor.index}:`;
      const known = run.inscriptions.find((i) => i.startsWith(key));
      if (known) carved = INSCRIPTIONS.find((i) => i.id === known.slice(key.length)) ?? null;
      else {
        carved = nextInscription(s.floor.stratum, s.floor.index, run.inscriptions.map((i) => i.split(':')[1]!), this.profile.readInscriptions, hash(`${s.seed}${s.floor.index}`));
        if (carved) {
          run.inscriptions = [...run.inscriptions, key + carved.id];
          this.persist();
          this.profile = see(this.profile, { inscriptions: [carved.id] });
          saveProfile(this.store, this.profile);
        }
      }
    }
    return views.choiceView({
      state: s, inscription: carved, decline: s.phase === 'boon' && !s.offers.some((o) => o.cost) ? 'Gives 2 ash' : '',
      describe: (o) => views.offerText(o, s),
      canTake: (o) => o.cost <= s.player.ash,
      choose: (index) => { if (!this.commit({ type: 'choose', index })) this.audio.ui('deny'); else this.audio.ui('boon'); },
    });
  }

  private floorBanner(): void {
    const s = this.run!.state;
    if (s.tutorial) return;
    const boss = s.floor.boss ? s.enemies.find((e) => e.kind in BOSS_LINES) : undefined;
    const first = (s.floor.index - 1) % 4 === 0;
    const st = STRATA[s.floor.stratum];
    if (boss) this.hud.banner(boss.kind === 'saintA' || boss.kind === 'saintB' ? 'The Twin Saints' : ENEMIES[boss.kind].name, (BOSS_LINES[boss.kind] ?? BOSS_LINES.saintA!).arrive, `Floor ${s.floor.index}`);
    else this.hud.banner(first ? st.name : s.floor.name, first ? st.epigraph : '', first ? `Floor ${s.floor.index}` : `${st.name}, floor ${s.floor.index}`);
  }

  // ------------------------------------------------------------ turns

  /** Ask for an action. It may need a second press, or wait for the animation in progress. */
  private act(action: Action): void {
    if (!this.run || this.screen !== 'play' || this.pendingPhase) return;
    this.hud.hideBanner();
    if (this.renderer?.busy()) {
      const waiting = this.queued;
      this.queued = action;
      if (waiting) { this.queued = null; this.perform(waiting); if (!this.pendingPhase && this.screen === 'play') this.queued = action; }
      return;
    }
    this.perform(action);
  }

  private perform(action: Action): void {
    const s = this.run!.state;
    const f = forecast(s, action);
    if (!f.ok) {
      // Walking into a wall costs nothing and turns nothing: say so instead of silently ignoring the key.
      const { events } = step(s, action);
      const why = events.find((e) => e.type === 'invalid');
      this.audio.ui('deny');
      this.armed = null;
      const said = why?.type === 'invalid' ? why.reason : 'Nothing to do there.';
      this.hud.forecast({ ...f, title: said }, null);
      this.hud.announce(said);
      return;
    }
    const key = JSON.stringify(action);
    const { settings } = this.profile;
    const ask = (settings.confirmLast && f.fatal) || settings.previewFirst;
    if (ask && this.armed !== key) {
      this.armed = key;
      const hint = f.fatal ? 'This costs your last heart. Press again to do it anyway.' : 'Press again to do it.';
      this.hud.forecast(f, hint);
      this.hud.announce(`${f.title}. ${f.phrases.map((p) => p.text).join(' ')} ${hint}`);
      this.renderer?.setOverlay({ preview: f.preview });
      this.audio.ui(f.fatal ? 'deny' : 'hover');
      return;
    }
    this.commit(action);
  }

  /** Take the turn. Returns false when the simulation refused it. */
  private commit(action: Action): boolean {
    const run = this.run!;
    const before = run.state;
    const { ok, state, events } = step(before, action);
    if (!ok) return false;
    this.armed = null;
    this.aim = null;
    const lost = events.reduce((n, e) => n + (e.type === 'playerHurt' ? e.amount : 0), 0);
    this.profile = tally(this.profile, before, events, run.floorDamage + lost);
    const newFloor = events.some((e) => e.type === 'floorEnter');
    const again = newFloor && state.floor.index === before.floor.index;
    const lines = narrate(before, events, state);
    const fall = events.find((e) => e.type === 'enemyDeath' && BOSS_LINES[e.kind]?.fall);
    if (fall?.type === 'enemyDeath' && !state.enemies.length) lines.push(BOSS_LINES[fall.kind]!.fall);
    if (again) lines.push('The lesson begins again.');
    this.run = { ...run, state, floorDamage: newFloor ? 0 : run.floorDamage + lost, log: newFloor && !again ? [] : [...run.log, ...lines].slice(-40) };
    this.persist();
    this.meet(state);
    saveProfile(this.store, this.profile);
    this.audio.onEvents(events, state);
    if (newFloor) { this.cool(); this.renderer?.reset(state); this.lookAt = null; this.hover = null; this.walk = null; }
    this.renderer?.apply(state, events);
    this.hud.log(this.run.log);
    this.hud.announce(lines.join(' '));
    this.music();
    if (state.phase !== before.phase) this.changePhase(before);
    else if (['boon', 'path', 'shrine'].includes(state.phase)) this.show(); // bought something and stayed
    this.refresh();
    if (state.player.tools.length !== before.player.tools.length || state.player.relics.length !== before.player.relics.length || newFloor) this.layout();
    if (newFloor && state.phase === 'play') this.floorBanner();
    else if (state.shades > before.shades && state.phase === 'play') this.hud.banner(SHADE.title, SHADE.text, `${state.shades} of 3`);
    return true;
  }

  private changePhase(before: GameState): void {
    this.walk = null;
    this.queued = null;
    // Leaving the board: let the last turn be seen first. Coming from a menu: at once.
    if (before.phase === 'play') {
      this.pendingPhase = true;
      const { phase, tutorial } = this.run!.state;
      const look = tutorial || (phase !== 'won' && phase !== 'dead') ? 0 : LAST_LOOK[phase];
      this.lookUntil = performance.now() + (this.reduced ? look / 3 : look);
    }
    else this.enterPhase();
  }

  private enterPhase(): void {
    this.pendingPhase = false;
    const s = this.run!.state;
    if (s.tutorial && (s.phase === 'won' || s.phase === 'dead')) {
      const won = s.phase === 'won';
      if (won) { this.notice = 'The lessons are done. The rest you learn by going down.'; this.endLessons(true); }
      else { this.begin('tutorial', 'hooded', 0, 'lessons'); }
      return;
    }
    if (s.phase === 'won' || s.phase === 'dead') this.conclude();
    this.go(s.phase === 'play' ? 'play' : PHASE_SCREEN[s.phase]);
  }

  // ------------------------------------------------------------ intents

  private command(c: HudCommand): void {
    this.audio.unlock();
    if (c.type === 'dir') this.intent({ type: 'dir', dir: c.dir, turn: false });
    else if (c.type === 'menu') this.intent({ type: 'menu' });
    else this.intent(c);
    // A button that was clicked must not swallow the next Space or Enter.
    if (this.screen === 'play' && !this.hud.root.querySelector('.rail :focus-visible')) this.hud.board.focus({ preventScroll: true });
  }

  private intent(i: Intent): void {
    if (this.screen !== 'play') { this.menuIntent(i); return; }
    if (i.type === 'menu') { this.stopWalk(); this.open('pause'); return; }
    if (this.pendingPhase) { this.lookUntil = 0; return; }
    if (!this.run) return;
    if (this.walk && i.type !== 'back') this.stopWalk();
    else if (this.walk) { this.stopWalk(); this.refresh(); return; }
    this.hud.card(null, false);
    switch (i.type) {
      case 'dir': this.direction(i.dir, i.turn || this.turning); break;
      case 'shutter': this.act({ type: 'shutter' }); break;
      case 'wait': this.act(WAIT); break;
      case 'turnMode': this.turning = !this.turning; this.refresh(); break;
      case 'look': this.aim = null; this.lookAt = this.lookAt ? null : { x: this.run.state.player.x, y: this.run.state.player.y }; this.refresh(); break;
      case 'tool': this.useTool(i.slot); break;
      case 'nextTool': {
        const usable = this.run.state.player.tools.flatMap((t, n) => (t.charges > 0 ? [n] : []));
        const at = this.aim ? usable.indexOf(this.aim.slot) : -1;
        const next = usable[at + 1];
        if (next === undefined) { this.aim = null; this.refresh(); } else this.useTool(next, true);
        break;
      }
      case 'confirm':
        if (this.aim) this.fire(this.aim.at);
        else if (this.lookAt) { const v = this.lookAt; this.lookAt = null; this.actOn(v); this.refresh(); }
        else this.act(WAIT);
        break;
      case 'back':
        if (this.armed || this.aim || this.lookAt || this.turning) { this.armed = null; this.aim = null; this.lookAt = null; this.turning = false; this.refresh(); }
        else this.open('pause');
        break;
    }
  }

  private direction(dir: Dir, turn: boolean): void {
    const s = this.run!.state;
    if (this.aim) {
      const from = this.aim.at;
      const isDir = TOOLS[s.player.tools[this.aim.slot]?.id ?? '']?.targeting === 'dir';
      const origin = isDir ? s.player : from;
      const d = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }][dir]!;
      const ranked = this.aim.targets
        .map((t) => ({ t, main: (t.x - origin.x) * d.x + (t.y - origin.y) * d.y, off: Math.abs((t.x - origin.x) * d.y) + Math.abs((t.y - origin.y) * d.x) }))
        .filter((r) => r.main > 0).sort((a, b) => a.main + a.off * 2 - b.main - b.off * 2);
      if (ranked[0]) this.aim = { ...this.aim, at: ranked[0].t };
      this.refresh();
      return;
    }
    if (this.lookAt) {
      const next = ahead(this.lookAt, dir);
      if (next.x >= 0 && next.y >= 0 && next.x < s.floor.width && next.y < s.floor.height) this.lookAt = next;
      this.refresh();
      const r = this.describe(this.lookAt);
      this.hud.announce(`${bearing(s.player, this.lookAt)}. ${r.title}. ${r.lines.join(' ')}`);
      return;
    }
    this.turning = false;
    this.act(turn ? { type: 'face', dir } : { type: 'move', dir });
  }

  private useTool(slot: number, aimOnly = false): void {
    const s = this.run!.state;
    const own = s.player.tools[slot];
    const info = own ? TOOLS[own.id] : undefined;
    if (!own || !info || own.charges <= 0) { this.audio.ui('deny'); return; }
    if (this.aim?.slot === slot && !aimOnly) { this.fire(this.aim.at); return; }
    this.lookAt = null;
    if (info.targeting === 'none') {
      if (aimOnly) { this.aim = { slot, targets: [s.player], at: s.player }; this.refresh(); } else this.act({ type: 'tool', slot });
      return;
    }
    const targets = toolTargets(s, slot);
    if (!targets.length) { this.audio.ui('deny'); this.hud.forecast(null, `${info.name}: nothing here to use it on.`); this.hud.announce('Nothing here to use it on.'); return; }
    const front = ahead(s.player, s.player.dir);
    const at = [...targets].sort((a, b) => distance(a, front) - distance(b, front))[0]!;
    this.aim = { slot, targets, at };
    this.refresh();
    this.hud.announce(`${info.name}. Choose a target with the arrow keys, then press Enter.`);
  }

  private toolAction(aim: Aim, at: Vec): Action {
    const none = TOOLS[this.run!.state.player.tools[aim.slot]?.id ?? '']?.targeting === 'none';
    return none ? { type: 'tool', slot: aim.slot } : { type: 'tool', slot: aim.slot, target: { x: at.x, y: at.y } };
  }
  private fire(at: Vec): void {
    const aim = this.aim;
    if (!aim) return;
    if (!aim.targets.some((t) => same(t, at))) { this.aim = null; this.refresh(); return; }
    this.act(this.toolAction(aim, at));
  }

  /** What a click on a tile means. */
  private actionFor(v: Vec): Action | { type: 'walk'; dirs: Dir[] } | null {
    const s = this.run!.state;
    if (same(v, s.player)) return WAIT;
    if (distance(v, s.player) === 1) {
      const dir = ([0, 1, 2, 3] as Dir[]).find((d) => same(ahead(s.player, d), v))!;
      if (this.turning) return { type: 'face', dir };
      const move: Action = { type: 'move', dir };
      if (previewAction(s, move).ok) return move;
      return dir === s.player.dir ? null : { type: 'face', dir };
    }
    if (this.turning) return { type: 'face', dir: towards(s.player, v) };
    const dirs = route(s, v);
    return dirs?.length ? { type: 'walk', dirs } : null;
  }

  private actOn(v: Vec): void {
    if (this.aim) { this.fire(v); return; }
    const a = this.actionFor(v);
    if (!a) { this.audio.ui('deny'); return; }
    this.turning = false;
    if (a.type !== 'walk') { this.act(a); return; }
    this.hud.hideBanner();
    this.walk = { goal: v, dirs: a.dirs };
    this.stride();
  }

  /** One step of an auto-walk, taken only when nothing is animating. */
  private stride(): void {
    const walk = this.walk;
    if (!walk || !this.run || this.screen !== 'play' || this.pendingPhase || this.renderer?.busy()) return;
    const before = this.run.state;
    const dirs = route(before, walk.goal);
    const dir = dirs?.[0];
    if (!dirs || dir === undefined) { this.stopWalk(); this.refresh(); return; }
    // The last step onto a brazier, a stair or a creature is a decision of its own: it is only taken for things that cannot go wrong.
    const tile = tileAt(before, ahead(before.player, dir));
    const last = dirs.length === 1;
    const p = previewAction(before, { type: 'move', dir });
    const useful = last && p.ok && p.damage === 0 && (p.verb === 'light' || p.verb === 'descend' || p.verb === 'shrine');
    if (!safeStep(before, dir) && !useful) { this.stopWalk('You stop: that step is not safe.'); this.refresh(); return; }
    let events: readonly GameEvent[] = [];
    const spy = step(before, { type: 'move', dir });
    events = spy.events;
    this.walk = last || tile !== 'floor' ? null : { goal: walk.goal, dirs: dirs.slice(1) };
    this.commit({ type: 'move', dir });
    if (this.walk && this.run) {
      const why = interrupted(before, events, this.run.state);
      if (why) { this.stopWalk(`You stop. ${why}`); this.refresh(); }
    }
  }
  private stopWalk(why?: string): void {
    this.walk = null;
    if (why && this.run) {
      this.run = { ...this.run, log: [...this.run.log, why].slice(-40) };
      this.hud.log(this.run.log);
      this.hud.announce(why);
    }
  }

  // ------------------------------------------------------------ what is shown about the next action

  private describe(v: Vec): Card {
    const s = this.run!.state;
    const e = enemyAt(s, v);
    if (e) return readingCard(readEnemy(s, e), e.kind);
    if (same(v, s.player)) return { title: 'You', kicker: LANTERNS[s.player.lantern].name, icon: s.player.lantern, lines: [LANTERNS[s.player.lantern].text, readTile(s, v).lit ? 'You are standing in light.' : 'You are standing in darkness.'] };
    const t = readTile(s, v);
    const marked = threatenedTiles(s).some((x) => same(x, v));
    return { title: t.name, kicker: t.lit ? 'In light' : 'In darkness', lines: [t.text, marked ? 'An attack will fall here.' : ''] };
  }

  /** A card over the board goes to the half that the tile is not in. */
  private inUpperHalf(v: Vec): boolean { return v.y < this.run!.state.floor.height / 2; }

  /** Bring HUD, forecast, card and board overlay in line with the state and whatever is pointed at. */
  private refresh(): void {
    const run = this.run;
    if (!run || base(this.stack) !== 'play' && !['boon', 'path', 'shrine', 'summary'].includes(base(this.stack))) return;
    const s = run.state;
    this.hud.update(s);
    this.hud.mode({ turn: this.turning, look: !!this.lookAt, tool: this.aim?.slot ?? null });
    if (s.phase !== 'play') { this.renderer?.setOverlay(null); return; }
    const pointed = this.lookAt ?? (this.touch ? null : this.hover);

    if (this.aim) {
      const at = this.hover && !this.touch && this.aim.targets.some((t) => same(t, this.hover!)) ? this.hover : this.aim.at;
      this.aim = { ...this.aim, at };
      const f = forecast(s, this.toolAction(this.aim, at));
      this.hud.forecast(f, 'Choose where, then press again to use it.');
      this.renderer?.setOverlay({ preview: f.preview, targets: this.aim.targets, hover: at });
      return;
    }
    if (pointed) {
      const a = this.actionFor(pointed);
      const near = !!this.lookAt || !!enemyAt(s, pointed) || distance(pointed, s.player) > 1 || tileAt(s, pointed) !== 'floor' || !!s.floor.pickups.find((p) => same(p, pointed));
      this.hud.card(near ? this.describe(pointed) : null, !!this.lookAt, this.inUpperHalf(pointed));
      if (a?.type === 'walk') {
        this.hud.forecast(forecast(s, WAIT), `Walk there: ${a.dirs.length} steps, stopping if anything changes.`);
        this.renderer?.setOverlay({ path: pathTiles(s.player, a.dirs), hover: pointed });
      } else if (a) {
        const f = forecast(s, a);
        this.hud.forecast(f, null);
        this.renderer?.setOverlay({ preview: f.preview, hover: pointed });
      } else {
        this.hud.forecast(forecast(s, WAIT), null);
        this.renderer?.setOverlay({ hover: pointed });
      }
      return;
    }
    this.hud.card(null, false);
    this.hud.forecast(forecast(s, WAIT), this.turning ? 'Choose a direction to turn to.' : null);
    this.renderer?.setOverlay(null);
  }

  // ------------------------------------------------------------ devices

  private listen(): void {
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('pointerdown', (e) => { this.audio.unlock(); this.setTouch(e.pointerType === 'touch'); }, { capture: true });
    window.addEventListener('resize', () => this.layout());
    document.addEventListener('visibilitychange', () => (document.hidden ? this.audio.suspend() : this.audio.resume()));
    this.motionQuery.addEventListener('change', () => this.applySettings());
    const { board } = this.hud;
    board.addEventListener('contextmenu', (e) => e.preventDefault());
    let press: { id: number; x: number; y: number; held: boolean; timer: number } | null = null;
    const tile = (e: PointerEvent): Vec | null => this.renderer?.screenToTile(e.clientX, e.clientY) ?? null;
    const cancel = (): void => { if (press) clearTimeout(press.timer); press = null; };
    board.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) { cancel(); return; }
      const v = tile(e);
      if (e.pointerType !== 'touch') {
        if (!v || !this.run || this.screen !== 'play') return;
        if (this.walk) { this.stopWalk(); this.refresh(); return; }
        this.lookAt = null;
        if (e.button === 2) this.turnTo(v);
        else if (e.button === 0) { this.actOn(v); this.hover = v; }
        return;
      }
      cancel();
      const p = { id: e.pointerId, x: e.clientX, y: e.clientY, held: false, timer: 0 };
      p.timer = window.setTimeout(() => {
        p.held = true;
        if (v && this.run && this.screen === 'play') { this.hud.card(this.describe(v), true, this.inUpperHalf(v)); this.renderer?.setOverlay({ hover: v }); }
      }, 420);
      press = p;
      board.setPointerCapture(e.pointerId);
    });
    board.addEventListener('pointerup', (e) => {
      const p = press;
      if (!p || p.id !== e.pointerId) return;
      cancel();
      if (p.held || !this.run || this.screen !== 'play') return;
      if (this.walk) { this.stopWalk(); this.refresh(); return; }
      this.hud.card(null, false);
      const dir = swipe(e.clientX - p.x, e.clientY - p.y);
      if (dir !== null) { this.intent({ type: 'dir', dir, turn: false }); return; }
      const v = tile(e);
      if (!v) return;
      if (this.aim && this.aim.targets.some((t) => same(t, v)) && !same(this.aim.at, v)) { this.aim = { ...this.aim, at: v }; this.refresh(); return; }
      this.lookAt = null;
      this.actOn(v);
    });
    board.addEventListener('pointercancel', cancel);
    board.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') {
        if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) clearTimeout(press.timer);
        return;
      }
      const v = tile(e);
      if (v?.x === this.hover?.x && v?.y === this.hover?.y) return;
      this.hover = v;
      this.lookAt = null;
      if (!this.walk && this.screen === 'play' && !this.pendingPhase) { this.armed = null; this.refresh(); }
    });
    board.addEventListener('pointerleave', (e) => { if (e.pointerType === 'touch') return; this.hover = null; if (this.screen === 'play' && !this.armed) this.refresh(); });
  }
  private turnTo(v: Vec): void {
    const s = this.run!.state;
    if (!same(v, s.player)) this.act({ type: 'face', dir: towards(s.player, v) });
  }
  private setTouch(on: boolean): void {
    if (this.touch === on) return;
    this.touch = on;
    this.hover = null;
    this.layout();
  }

  private key(e: KeyboardEvent): void {
    const intent = keyIntent(e);
    if (!intent) return;
    this.audio.unlock();
    // The keyboard takes over from a resting mouse until the mouse moves again.
    this.hover = null;
    const el = document.activeElement;
    const typing = el instanceof HTMLInputElement && el.type === 'text' || el instanceof HTMLTextAreaElement;
    if (this.screen === 'play') {
      // A focused HUD button keeps its own Enter and Space.
      if ((intent.type === 'confirm' || (intent.type === 'wait' && e.code === 'Space')) && el instanceof HTMLButtonElement) return;
      e.preventDefault();
      // A held key acts again only once the last turn has played out; it never fills the buffer.
      if (e.repeat && (intent.type !== 'dir' || this.queued || this.renderer?.busy())) return;
      this.intent(intent);
      return;
    }
    if (intent.type === 'back') {
      if (typing && e.code === 'Backspace') return;
      e.preventDefault();
      if (!e.repeat) this.menuIntent(intent);
      return;
    }
    if (intent.type !== 'dir' || typing && (intent.dir === 1 || intent.dir === 3 || !e.code.startsWith('Arrow'))) return;
    if (el instanceof HTMLInputElement && el.type === 'range' && (intent.dir === 1 || intent.dir === 3)) {
      if (e.code.startsWith('Arrow')) return;
    }
    if (el?.getAttribute('role') === 'tabpanel' && (intent.dir === 0 || intent.dir === 2)) {
      const down = intent.dir === 2;
      const more = down ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
      if (more) { e.preventDefault(); el.scrollBy({ top: down ? 80 : -80 }); return; }
    }
    e.preventDefault();
    this.menuIntent(intent);
  }

  private menuIntent(i: Intent): void {
    const layer = this.layers.lastElementChild;
    if (i.type === 'dir' && layer) {
      const d = [[0, -1], [1, 0], [0, 1], [-1, 0]][i.dir]!;
      moveFocus(layer, d[0]!, d[1]!);
      this.audio.ui('hover');
    } else if (i.type === 'confirm') (document.activeElement as HTMLElement | null)?.click();
    else if (i.type === 'back') {
      if (this.screen === 'confirm') this.confirmBox?.then(false);
      else if (this.stack.length > 1) this.close();
      else if (this.screen === 'lantern' || this.screen === 'summary' || this.screen === 'offer') this.go('title');
      else if (['boon', 'path', 'shrine'].includes(this.screen)) this.open('pause');
    } else if (i.type === 'menu' && ['boon', 'path', 'shrine'].includes(this.screen)) this.open('pause');
    else if (i.type === 'menu' && this.screen === 'pause') this.close();
  }

  // ------------------------------------------------------------ canvas, layout, settings, loop

  private get reduced(): boolean {
    const { motion } = this.profile.settings;
    return motion === 'reduced' || (motion === 'system' && this.motionQuery.matches);
  }

  private get quality(): 'high' | 'low' {
    const { quality } = this.profile.settings;
    return quality === 'auto' ? (this.slow ? 'low' : 'high') : quality;
  }

  /** The scene has not finished appearing, so it gets every frame. */
  private get fresh(): boolean { return this.warm < FADE_MS || this.warmFrames < FADE_FRAMES; }
  private cool(): void { this.warm = 0; this.warmFrames = 0; }

  /** Step down once if most of forty consecutive frames missed 30 per second. Pauses and hidden tabs do not count. */
  private watchPace(now: number): void {
    const p = this.pace;
    const gap = now - p.last;
    p.last = now;
    this.warm += Math.min(100, Math.max(0, gap));
    this.warmFrames++;
    if (this.slow || this.profile.settings.quality !== 'auto' || gap > 1000) return;
    p.frames++;
    if (gap > 34) p.late++;
    if (p.frames < 40) return;
    if (p.late > 28) { this.slow = true; this.applySettings(); }
    p.frames = 0;
    p.late = 0;
  }

  private openBoard(): void {
    this.title?.dispose();
    this.title = null;
    this.titleCanvas?.remove();
    this.titleCanvas = null;
    if (!this.renderer) {
      this.cool();
      this.canvas = makeCanvas();
      this.root.prepend(this.canvas);
      this.renderer = this.guard(() => createRenderer(this.canvas!, { reducedMotion: this.reduced, quality: this.quality }));
      this.applySettings();
      const s = this.run?.state;
      if (s) this.renderer?.reset(s);
    }
    this.layout();
  }

  private openTitle(): void {
    this.renderer?.dispose();
    this.renderer = null;
    this.canvas?.remove();
    this.canvas = null;
    if (!this.title) {
      this.cool();
      this.titleCanvas = makeCanvas();
      this.root.prepend(this.titleCanvas);
      this.title = this.guard(() => createTitleScene(this.titleCanvas!, { reducedMotion: this.reduced, quality: this.quality }));
    }
    this.layout();
  }

  private guard<T>(make: () => T): T | null {
    try { return make(); } catch (e) {
      this.dead = true;
      this.root.replaceChildren(views.failureView(e instanceof Error ? e.message : String(e)));
      return null;
    }
  }

  private applySettings(): void {
    const s = this.profile.settings;
    const el = document.documentElement;
    el.classList.toggle('contrast', s.contrast);
    el.classList.toggle('still', this.reduced);
    el.style.setProperty('--scale', String(s.textScale));
    this.renderer?.setOptions({ reducedMotion: this.reduced, highContrast: s.contrast, quality: this.quality });
    this.audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
    this.layout();
  }

  private layout(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const el = document.documentElement;
    const { pad, textScale } = this.profile.settings;
    el.dataset.layout = w >= 960 * Math.max(1, textScale * 0.9) && h >= 560 && w / h >= 1.2 ? 'wide' : w > h ? 'short' : 'tall';
    el.classList.toggle('touch', this.touch);
    el.classList.toggle('with-pad', pad === 'show' || (pad === 'auto' && this.touch));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.title?.resize(w, h, dpr);
    this.ticks = -1; // the resized canvas is blank: draw on the very next frame
    if (!this.renderer) return;
    const box = this.hud.board.getBoundingClientRect();
    this.renderer.resize(w, h, dpr, { left: box.left, top: box.top, right: Math.max(0, w - box.right), bottom: Math.max(0, h - box.bottom) });
  }

  private music(): void {
    const s = this.run?.state ?? null;
    let scene: MusicScene = 'title';
    if (base(this.stack) === 'summary' && this.finished) scene = this.finished.record.won ? 'won' : 'dead';
    else if (s && base(this.stack) !== 'title' && base(this.stack) !== 'lantern' && base(this.stack) !== 'offer') scene = s.floor.boss ? 'boss' : s.floor.stratum;
    let intensity = 0;
    if (s && scene !== 'title' && s.phase === 'play') {
      const free = previewAction(s, WAIT).freed;
      const near = s.enemies.filter((e) => free.includes(e.id) && distance(e, s.player) <= 6).length;
      intensity = Math.min(1, near * 0.25 + (threatenedTiles(s).length ? 0.3 : 0) + (s.player.hp <= 1 ? 0.2 : 0));
    }
    this.audio.setMusic(scene, intensity);
  }

  private frame = (now: number): void => {
    if (this.dead) return;
    requestAnimationFrame(this.frame);
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad?.connected || pad.mapping !== 'standard') continue;
      for (const i of this.pad.read(pad, now)) { this.audio.unlock(); this.intent(i); }
      break;
    }
    this.watchPace(now);
    // Behind an open dialog the scene is only a backdrop: draw it now and then.
    this.ticks++;
    const { fresh } = this;
    const covered = !fresh && this.layers.lastElementChild?.classList.contains('title') === false && !this.pendingPhase && !this.renderer?.busy();
    if (covered && this.ticks % (this.title ? 20 : 4)) return;
    // The title is a picture that moves a little. It need not cost a small device its battery.
    if (this.title && (fresh || this.ticks % (this.reduced ? 20 : this.quality === 'low' ? 2 : 1) === 0)) this.title.frame(now);
    if (!this.renderer) return;
    this.renderer.frame(now);
    if (this.renderer.busy()) return;
    if (this.pendingPhase) { if (now >= this.lookUntil) this.enterPhase(); return; }
    if (this.queued) { const a = this.queued; this.queued = null; this.perform(a); } else if (this.walk) this.stride();
  };
}

const makeCanvas = (): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.className = 'scene';
  c.setAttribute('aria-hidden', 'true');
  return c;
};

const towards = (from: Vec, to: Vec): Dir => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
};
