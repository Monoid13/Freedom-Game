/** The conductor: owns the screen stack and wires session, board, stage, sound and devices together. */
import { createAudio, type GameAudio, type MusicScene } from '../audio/index';
import { previewAction, RELICS, step, threatenedTiles } from '../core/index';
import type { Action, GameState, LanternId, Vec } from '../core/index';
import { focusOn, moveFocus } from '../ui/dom';
import { createHud, type Hud, type HudCommand, type Saying } from '../ui/hud';
import { deathLine } from '../ui/story';
import * as views from '../ui/views';
import { plural } from './telling';
import { cleanSeed, dailyLantern, dailySeed, hash, randomSeed, utcDay } from './daily';
import { nextGoal, topVigil } from './deeds';
import { CURSED_HINT } from './hints';
import { keyIntent, PadReader, type Intent } from './input';
import { Play } from './play';
import { WAIT } from './point';
import { listenToPointer } from './pointer';
import { PROFILE_KEY, type RunKind } from './profile';
import { frames, type Frame } from './replay';
import { back, base, go, open, top, type Screen, type Stack } from './screens';
import { Session, type Outcome } from './session';
import { Stage } from './stage';
import { openStore } from './storage';
import { distance } from './telling';

const PHASE_SCREEN = { play: 'play', boon: 'boon', path: 'path', shrine: 'shrine', dead: 'summary', won: 'summary' } as const;
const IN_RUN: readonly Screen[] = ['play', 'boon', 'path', 'shrine', 'summary', 'replay'];

/** A page inside another page may be forbidden to look for gamepads. */
function gamepads(): readonly (Gamepad | null)[] { try { return navigator.getGamepads?.() ?? []; } catch { return []; } }

/** A press this soon after the last screen appeared was still meant for the board. */
const SETTLE_MS = 500;

export class App {
  private session = new Session(openStore(() => window.localStorage));
  private stack: Stack = ['title'];
  private layers = document.createElement('div');
  private hud: Hud;
  private stage: Stage;
  private play: Play;
  private audio: GameAudio = createAudio();
  private pad = new PadReader();
  private returnFocus: (HTMLElement | null)[] = [];
  private outcome: Outcome | null = null;
  /** The last turns being looked at again, and which of them is on the board. */
  private replay: { frames: Frame[]; at: number } = { frames: [], at: 0 };
  /** Fewest actions the station just solved had taken before. */
  private bestBefore: number | null = null;
  private confirmBox: { title: string; text: string; yes: string; no: string; then: (yes: boolean) => void } | null = null;
  private dead = false;
  /** When the present input was made: a busy page may hear of it much later. */
  private inputAt = 0;
  /** Something changed on the disk while the title was covered. */
  private stale = false;

  constructor(root: HTMLElement) {
    this.hud = createHud((c) => this.command(c));
    this.layers.className = 'layers';
    root.replaceChildren(this.hud.root, this.layers);
    this.stage = new Stage(root, this.hud.board, () => this.session.profile.settings, (why) => {
      this.dead = true;
      root.replaceChildren(views.failureView(why));
    });
    this.play = new Play(this.session, this.hud, this.stage, this.audio, {
      playing: () => this.screen === 'play',
      inRun: () => IN_RUN.includes(base(this.stack)),
      pause: () => this.open('pause'),
      enterPhase: () => this.enterPhase(),
      chooseAgain: () => this.show(),
      music: () => this.music(),
      pressedAt: () => this.inputAt,
      restart: () => this.beginStation(this.state!.station!),
    });
    this.applySettings();
    this.listen();
    this.show();
    requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------ test hook

  get state(): GameState | null { return this.session.run?.state ?? null; }
  get screen(): Screen { return top(this.stack); }
  get settled(): boolean { return this.play.settled; }
  /** Where a tile is on the page, in CSS pixels. */
  tile(x: number, y: number): { x: number; y: number; size: number } | null { return this.stage.whereIs({ x, y }); }
  /** The scene has finished fading in. */
  get ready(): boolean { return this.settled && !this.stage.fresh; }
  /** Put these words where the forecast stands, as the game does. */
  say(f: Saying, hint: string | null): void { this.hud.forecast(f, hint); }
  dispatch(action: Action): boolean {
    if (!this.session.run || base(this.stack) === 'title') return false;
    return this.play.commit(action);
  }

  // ------------------------------------------------------------ screens

  private go(to: Screen): void {
    this.stack = go(this.stack, to);
    this.returnFocus = [];
    this.show();
  }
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
    if (this.stale && this.stack.length === 1) { this.returnFocus = []; if (this.screen === 'title') this.show(); else this.go('title'); return; }
    const focus = this.returnFocus.pop();
    if (focus?.isConnected && focus !== document.body) focusOn(focus);
    else this.focusFirst();
  }

  /** Rebuild from the bottom of the stack. */
  private show(): void {
    const screen = this.screen;
    this.stale = false;
    this.layers.replaceChildren();
    const inRun = IN_RUN.includes(screen);
    document.documentElement.dataset.screen = screen;
    this.hud.root.hidden = !inRun;
    this.hud.root.inert = screen !== 'play';
    const ending = screen === 'summary' ? this.outcome?.record.ending : null;
    if (ending) this.stage.showEnding(ending); else if (inRun) this.stage.showBoard(this.state); else this.stage.showTitle();
    document.documentElement.dataset.ending = ending ?? '';
    if (screen === 'play') this.focusFirst(); else this.mount(screen);
    this.music();
  }

  private mount(screen: Screen): void {
    const el = this.view(screen);
    if (!el) return;
    this.layers.append(el);
    this.focusFirst();
  }

  /** The board, or the most likely choice on whatever lies on top. */
  private focusFirst(): void {
    if (this.screen === 'play') { focusOn(this.hud.board); return; }
    for (const what of ['.lantern[aria-checked="true"]', '.offer-card', '.btn.primary', '.tabs button', 'button']) {
      const first = this.layers.lastElementChild?.querySelector<HTMLElement>(what);
      if (first) { focusOn(first); break; }
    }
  }

  private view(screen: Screen): HTMLElement | null {
    const today = utcDay(new Date());
    switch (screen) {
      case 'play': return null;
      case 'title': {
        const { notice, run } = this.session;
        this.session.notice = null;
        return views.titleView({
          resume: run ? { floor: run.state.floor.index, lantern: run.state.player.lantern } : null,
          daily: { day: today, best: this.session.profile.daily[today]?.score ?? null }, notice,
          next: run || !this.session.profile.totals.runs ? null : nextGoal(this.session.profile),
          go: (to) => this.fromTitle(to),
        });
      }
      case 'offer': return views.offerView(() => this.begin('tutorial', 'hooded', 0, 'lessons'), () => {
        this.session.save({ tutorialAsked: true });
        this.go('title');
        this.firstOrChoose();
      });
      case 'lantern': return views.lanternView({
        profile: this.session.profile, first: this.session.lastLantern, vigil: this.session.lastVigil,
        start: (lantern, vigil, text) => {
          const seed = cleanSeed(text);
          this.begin(seed ? 'seeded' : 'normal', lantern, vigil, seed || randomSeed(Math.random));
        },
        back: () => this.go('title'),
      });
      case 'stations': return views.stationsView({ best: this.session.profile.stations, helped: this.session.profile.helped, start: (i) => this.beginStation(i), back: () => this.go('title') });
      case 'solved': {
        const { station, stats } = this.state!;
        return views.solvedView({
          index: station!, actions: stats.turns, before: this.bestBefore, helped: this.session.helped,
          next: () => this.beginStation(station! + 1), again: () => this.beginStation(station!), all: () => this.leaveStation(),
        });
      }
      case 'fallen': return views.fallenView({ help: this.session.mayHelp ? () => { this.close(); this.play.undo(); this.play.help(); } : null, undo: () => { this.close(); this.play.undo(); }, again: () => this.beginStation(this.state!.station!), all: () => this.leaveStation() });
      case 'keys': return views.keysView({
        keys: this.session.profile.settings.keys, back: () => this.close(),
        change: (keys) => { this.session.save({ settings: { ...this.session.profile.settings, keys } }); this.applySettings(); this.audio.ui('click'); },
      });
      case 'carry': return views.carryView({
        text: this.session.carried(), back: () => this.close(), copy: (text) => this.copy(text),
        bring: base(this.stack) === 'title' ? (text) => this.bringIn(text) : null,
      });
      case 'boon': case 'path': case 'shrine': return this.choice();
      case 'summary': return this.outcome && this.summary(this.outcome);
      case 'replay': return views.replayView({ back: () => this.look(-1), on: () => this.look(1), close: () => this.go('summary') });
      case 'pause': return views.pauseView({ state: this.state!, kind: this.session.run!.kind, keys: this.session.profile.settings.keys, go: (to) => this.fromPause(to) });
      case 'settings': return views.settingsView({
        settings: this.session.profile.settings, durable: this.session.durable, back: () => this.close(), keys: () => this.open('keys'), carry: () => this.open('carry'),
        change: (patch) => {
          this.session.save({ settings: { ...this.session.profile.settings, ...patch } });
          this.applySettings();
          if (!('master' in patch || 'music' in patch || 'textScale' in patch)) this.audio.ui('click');
        },
        erase: () => this.ask({ title: 'Erase everything?', text: 'Unlocked lanterns, relics, the ledger and the descent in progress will all be gone. Settings are kept.', yes: 'Erase', no: 'Keep' }, (yes) => {
          this.close();
          if (!yes) return;
          this.session.erase();
          if (base(this.stack) !== 'title') this.go('title'); else { this.stack = ['title']; this.returnFocus = []; this.show(); }
        }),
      });
      case 'codex': return views.codexView(this.session.profile, () => this.close());
      case 'records': return views.recordsView(this.session.profile, today, () => this.close());
      case 'credits': return views.creditsView(() => this.close());
      case 'confirm': { const c = this.confirmBox!; return views.confirmView({ ...c, answer: c.then }); }
    }
  }

  private async copy(text: string): Promise<boolean> { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } }

  private bringIn(text: string): string {
    const { said, other, warning } = this.session.bring(text);
    // The title offers other things now. It is made again once it can be seen.
    this.stale = true;
    const mine = this.session.run;
    if (other && mine) {
      const at = (s: GameState): string => `on floor ${s.floor.index}, after ${plural(s.stats.turns, 'turn')}`;
      this.ask({ title: 'Two descents', text: `The one here stands ${at(mine.state)}. The one in the text stands ${at(other.state)}.${warning ? ` ${warning}` : ''} If you take that one, the one here is entered in the ledger as it stands.`, yes: 'Take the other', no: 'Keep mine' }, (yes) => {
        this.close();
        if (yes) this.session.take(other);
      });
    }
    return said;
  }

  private ask(text: { title: string; text: string; yes: string; no: string }, then: (yes: boolean) => void): void {
    this.confirmBox = { ...text, then };
    this.open('confirm');
  }

  private fromTitle(to: 'resume' | 'new' | 'daily' | 'tutorial' | 'stations' | 'codex' | 'records' | 'settings' | 'credits'): void {
    this.audio.ui('click');
    if (to === 'codex' || to === 'records' || to === 'settings' || to === 'credits') { this.open(to); return; }
    if (to === 'resume') { this.resume(); return; }
    if (to === 'stations') { this.go('stations'); return; }
    const start = (): void => {
      if (to === 'tutorial') this.begin('tutorial', 'hooded', 0, 'lessons');
      else if (to === 'daily') { const day = utcDay(new Date()); this.begin('daily', dailyLantern(day), 0, dailySeed(day), day); }
      else if (!this.session.profile.tutorialAsked && !this.session.profile.tutorialDone) this.go('offer');
      else this.firstOrChoose();
    };
    if (!this.state || to === 'tutorial') { start(); return; }
    this.ask({ title: 'Leave the other descent?', text: `You have a descent waiting on floor ${this.state.floor.index}. Beginning another ends it, and it goes into the ledger as it stands.`, yes: 'End it', no: 'Keep it' }, (yes) => {
      this.close();
      if (!yes) return;
      if (this.session.run) this.session.finish(true, false);
      start();
    });
  }
  /** Before the first descent there is nothing to choose between yet. */
  private firstOrChoose(): void {
    const { totals } = this.session.profile;
    if (totals.runs || topVigil(this.session.profile)) this.chooseLantern(); else this.begin('normal', 'hooded', 0, randomSeed(Math.random));
  }
  private chooseLantern(): void { this.session.lastVigil = Math.min(this.session.lastVigil, topVigil(this.session.profile)); this.go('lantern'); }

  private fromPause(to: 'back' | 'settings' | 'codex' | 'leave' | 'quit' | 'restart' | 'stations'): void {
    if (to === 'back') this.close();
    else if (to === 'settings' || to === 'codex') this.open(to);
    else if (to === 'leave') this.go('title');
    else if (to === 'restart') this.beginStation(this.state!.station!);
    else if (to === 'stations') this.leaveStation();
    else if (this.session.run?.kind === 'tutorial') this.endLessons(false);
    else this.ask({ title: 'Abandon this descent?', text: 'It will be entered in the ledger as it stands. You cannot come back to it.', yes: 'Abandon', no: 'Go on' }, (yes) => {
      this.close();
      if (!yes || !this.session.run) return;
      this.outcome = this.session.finish(true);
      this.go('summary');
    });
  }

  // ------------------------------------------------------------ descents

  private begin(kind: RunKind, lantern: LanternId, vigil: number, seed: string, day: string | null = null): void {
    const events = this.session.begin(kind, lantern, vigil, seed, day);
    const state = this.state!;
    this.outcome = null;
    this.play.clear();
    this.go('play');
    this.stage.reset(state);
    this.audio.onEvents(events, state);
    this.play.refresh();
    this.stage.layout();
    this.hud.log([]);
    this.play.floorBanner();
  }

  private resume(): void {
    const { run } = this.session;
    if (!run) return;
    this.play.clear();
    const { phase } = run.state;
    if (phase === 'dead' || phase === 'won') { this.outcome = this.session.finish(false); this.go('summary'); return; }
    this.go(PHASE_SCREEN[phase]);
    this.stage.reset(run.state);
    this.play.refresh();
    this.stage.layout();
    this.hud.log(run.log);
    if (this.screen === 'play') this.play.returnBanner();
  }

  private endLessons(done: boolean): void {
    this.session.endAside(done);
    this.go('title');
  }

  private beginStation(index: number): void {
    const events = this.session.beginStation(index);
    const state = this.state!;
    this.outcome = null;
    this.play.clear();
    this.go('play');
    this.stage.reset(state);
    this.audio.onEvents(events, state);
    this.play.refresh();
    this.stage.layout();
    this.hud.log([]);
  }
  private leaveStation(): void {
    this.session.endAside();
    this.go('stations');
  }

  private enterPhase(): void {
    const { phase, tutorial, station } = this.state!;
    const over = phase === 'won' || phase === 'dead';
    if (station !== null) {
      if (phase === 'won') { this.bestBefore = this.session.solve(); this.audio.ui('boon'); }
      this.open(phase === 'won' ? 'solved' : 'fallen');
      return;
    }
    if (tutorial && over) {
      if (phase === 'dead') { this.begin('tutorial', 'hooded', 0, 'lessons'); return; }
      this.session.notice = 'The lessons are done. The rest you learn by going down.';
      this.endLessons(true);
      return;
    }
    if (over) this.outcome = this.session.finish(false);
    this.go(PHASE_SCREEN[phase]);
  }

  private summary({ run, record, deeds, vigilOpened }: Outcome): HTMLElement {
    const shown = performance.now();
    return views.summaryView({
      record, state: run.state, deeds, toTry: nextGoal(this.session.profile), day: run.day, vigilOpened, line: deathLine(record.killedBy, hash(record.seed) + record.turns),
      met: run.met, deepest: run.deepest,
      // The same lantern and vigil, one press away. Not for a press that was still meant for the board.
      again: () => {
        if (this.inputAt < shown + SETTLE_MS) return;
        if (run.kind === 'daily') { this.go('title'); this.fromTitle('daily'); } else this.begin('normal', record.lantern, Math.min(record.vigil, topVigil(this.session.profile)), randomSeed(Math.random));
      },
      lantern: run.kind === 'daily' ? null : () => this.chooseLantern(),
      title: () => this.go('title'),
      replay: run.state.phase === 'dead' && run.trail?.actions.length ? () => this.lookBack() : null,
      share: (text) => this.copy(text),
    });
  }

  /** Begin a few turns before the end: whoever wants to know more goes back. */
  private lookBack(): void {
    const all = frames(this.outcome!.run.trail!);
    this.replay = { frames: all, at: Math.max(0, all.length - 5) };
    this.go('replay');
    this.stage.reset(all[this.replay.at]!.state);
    this.look(0);
    this.stage.layout();
  }
  /** One turn on or back. Going on is played as it happened; going back is a cut. */
  private look(by: -1 | 0 | 1): void {
    const { frames: all } = this.replay;
    const at = this.replay.at + by;
    const frame = all[at];
    if (!frame) { this.audio.ui('deny'); return; }
    this.replay.at = at;
    if (by === 1) { this.stage.apply(frame.state, frame.events); this.audio.onEvents(frame.events, frame.state); } else if (by === -1) { this.stage.reset(frame.state); this.audio.ui('hover'); }
    const left = all.length - 1 - at;
    this.hud.update(frame.state);
    this.hud.log(frame.lines);
    this.hud.forecast(frame.said ?? { title: 'Here it ended', phrases: [] }, frame.said ? 'You did this next.' : null, true);
    this.stage.overlay(frame.said && { preview: frame.said.preview });
    const told = left ? `${left} ${left === 1 ? 'turn' : 'turns'} before the end` : 'The end';
    views.tellReplay(this.layers.lastElementChild!, told, at > 0, left > 0);
  }

  private choice(): HTMLElement {
    const s = this.state!;
    const { hinted, settings } = this.session.profile;
    const warn = settings.hints && !hinted.includes(CURSED_HINT.id) && s.offers.some((o) => RELICS[o.id]?.rarity === 'cursed');
    if (warn) this.session.save({ hinted: [...hinted, CURSED_HINT.id] });
    return views.choiceView({
      state: s, hint: warn ? CURSED_HINT.text : null, inscription: s.phase === 'shrine' ? null : this.session.carving(s), decline: s.phase === 'boon' ? 'Gives 2 ash' : '',
      describe: (o) => views.offerText(o, s),
      refusal: (index) => {
        if (s.offers[index]!.cost > s.player.ash) return 'too dear';
        const no = step(s, { type: 'choose', index }).events.find((e) => e.type === 'invalid');
        return no?.type === 'invalid' ? no.reason : null;
      },
      choose: (index) => this.audio.ui(this.play.commit({ type: 'choose', index }) ? 'boon' : 'deny'),
    });
  }

  // ------------------------------------------------------------ devices

  private command(c: HudCommand): void {
    this.audio.unlock();
    this.intent(c.type === 'dir' ? { ...c, turn: false } : c);
    // A button that was clicked must not swallow the next Space or Enter.
    if (this.screen === 'play' && !this.hud.root.querySelector('.rail :focus-visible')) focusOn(this.hud.board);
  }

  private intent(i: Intent): void { if (this.screen === 'play') this.play.intent(i); else this.menuIntent(i); }

  private listen(): void {
    const { play } = this;
    for (const type of ['keydown', 'pointerdown', 'pointerup', 'click']) window.addEventListener(type, (e) => { this.inputAt = e.timeStamp; }, { capture: true });
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('pointerdown', (e) => { this.audio.unlock(); if (this.stage.setTouch(e.pointerType === 'touch')) play.forgetPointer(); }, { capture: true });
    // A finger wakes the sound when it is lifted: before that, most browsers do not count it as a wish of the player's.
    window.addEventListener('pointerup', () => this.audio.unlock(), { capture: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? this.audio.suspend() : this.audio.resume()));
    window.addEventListener('storage', (e) => this.elsewhere(e));
    listenToPointer(this.hud.board, {
      tileAt: (x, y): Vec | null => this.stage.tileAt(x, y),
      click: (v, turn) => play.click(v, turn), tap: (v, dir) => play.tap(v, dir), hold: (v) => play.hold(v), pointAt: (v) => play.pointAt(v),
    });
  }

  /** Two tabs, one descent: it belongs to the tab that played last. The other one steps back and can take it up again. */
  private elsewhere(e: StorageEvent): void {
    try { if (e.storageArea !== window.localStorage) return; } catch { return; }
    const before = this.state?.floor.index;
    const playing = !this.session.aside && ['play', 'boon', 'path', 'shrine'].includes(base(this.stack));
    const taken = this.session.elsewhere(e.key);
    if (e.key === PROFILE_KEY || e.key === null) this.applySettings();
    if (taken && playing) {
      this.play.clear();
      this.session.notice = this.session.run ? 'This descent went on in another tab. Continue takes it up where it stands now.' : 'This descent was ended in another tab.';
      this.go('title');
    } else if (this.state?.floor.index !== before && ['title', 'lantern', 'offer'].includes(base(this.stack))) {
      if (this.stack.length > 1) this.stale = true; else if (this.screen === 'title') this.show(); else this.go('title');
    }
  }

  private key(e: KeyboardEvent): void {
    const intent = keyIntent(e, this.session.profile.settings.keys);
    if (!intent) return;
    this.audio.unlock();
    this.play.forgetPointer();
    if (this.screen !== 'play' && (!document.activeElement || document.activeElement === document.body)) {
      // Nothing had the focus: the first key only shows where it is.
      this.focusFirst();
      if (intent.type === 'dir' || intent.type === 'confirm') { e.preventDefault(); return; }
    }
    const el = document.activeElement;
    const typing = el instanceof HTMLInputElement && el.type === 'text' || el instanceof HTMLTextAreaElement;
    if (this.screen === 'play') {
      // A focused HUD button keeps its own Enter and Space.
      if ((intent.type === 'confirm' || (intent.type === 'wait' && e.code === 'Space')) && el instanceof HTMLButtonElement) return;
      e.preventDefault();
      // A held key acts again only once the last turn has played out; it never fills the buffer.
      if (e.repeat && (intent.type !== 'dir' || this.play.holding)) return;
      this.intent(intent);
      return;
    }
    if (intent.type === 'back') {
      if (typing && e.code === 'Backspace') return;
      e.preventDefault();
      if (!e.repeat) this.menuIntent(intent);
      return;
    }
    if ((intent.type === 'undo' || intent.type === 'restart') && !e.repeat) { this.menuIntent(intent); return; }
    if (intent.type !== 'dir' || typing && (intent.dir === 1 || intent.dir === 3 || !e.code.startsWith('Arrow'))) return;
    if (el instanceof HTMLInputElement && el.type === 'range' && (intent.dir === 1 || intent.dir === 3)) {
      if (e.code.startsWith('Arrow')) return;
    }
    e.preventDefault();
    this.menuIntent(intent);
  }

  private menuIntent(i: Intent): void {
    const layer = this.layers.lastElementChild;
    if (this.screen === 'replay' && i.type === 'dir' && i.dir % 2) { this.look(i.dir === 1 ? 1 : -1); return; }
    if (i.type === 'undo' && this.screen === 'fallen') { this.close(); this.play.undo(); return; }
    if (i.type === 'restart' && (this.screen === 'fallen' || this.screen === 'solved')) { this.beginStation(this.state!.station!); return; }
    const el = document.activeElement;
    // The same for letters and for a gamepad, which the browser itself does not know how to use on these.
    if (i.type === 'dir' && el instanceof HTMLInputElement && el.type === 'range' && i.dir % 2) {
      if (i.dir === 1) el.stepUp(); else el.stepDown();
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (i.type === 'dir' && el?.getAttribute('role') === 'tabpanel' && !(i.dir % 2)) {
      const down = i.dir === 2;
      if (down ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) { el.scrollBy({ top: down ? 80 : -80 }); return; }
    }
    if (i.type === 'dir' && layer) {
      const d = [[0, -1], [1, 0], [0, 1], [-1, 0]][i.dir]!;
      moveFocus(layer, d[0]!, d[1]!);
      this.audio.ui('hover');
    } else if (i.type === 'confirm') (document.activeElement as HTMLElement | null)?.click();
    else if (i.type === 'back') {
      if (this.screen === 'confirm') this.confirmBox?.then(false);
      else if (this.screen === 'fallen') { this.close(); this.play.undo(); }
      else if (this.screen === 'solved') this.leaveStation();
      else if (this.screen === 'replay') this.go('summary');
      else if (this.stack.length > 1) this.close();
      else if (this.screen === 'lantern' || this.screen === 'stations' || this.screen === 'summary' || this.screen === 'offer') this.go('title');
      else if (['boon', 'path', 'shrine'].includes(this.screen)) this.open('pause');
    } else if (i.type === 'menu' && ['boon', 'path', 'shrine'].includes(this.screen)) this.open('pause');
    else if (i.type === 'menu' && this.screen === 'pause') this.close();
  }

  // ------------------------------------------------------------ settings, sound, time

  private applySettings(): void {
    const { master, music, sfx } = this.session.profile.settings;
    this.audio.setVolumes({ master, music, sfx });
    this.hud.keys(this.session.profile.settings.keys);
    this.stage.applySettings();
  }

  private music(): void {
    const s = this.state;
    let scene: MusicScene = 'title';
    if (['summary', 'replay'].includes(base(this.stack)) && this.outcome) scene = this.outcome.record.won ? (this.outcome.record.ending === 'dusk' ? 'dusk' : 'won') : 'dead';
    else if (s && IN_RUN.includes(base(this.stack))) scene = s.floor.boss ? 'boss' : s.floor.stratum;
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
    for (const pad of gamepads()) {
      if (!pad?.connected || pad.mapping !== 'standard') continue;
      for (const i of this.pad.read(pad, now)) { this.inputAt = performance.now(); this.audio.unlock(); this.intent(i); }
      break;
    }
    const covered = this.layers.lastElementChild?.classList.contains('title') === false && !this.play.waiting;
    this.stage.draw(now, covered);
    this.play.tick(now);
  };
}
