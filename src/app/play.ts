/** The board while it is being played: asking for actions, taking turns, walking, aiming, looking, and saying what will happen. */
import type { GameAudio } from '../audio/index';
import { ENEMIES, previewAction, step, TOOLS, toolTargets } from '../core/index';
import type { Action, Dir, GameEvent, GameState, Vec } from '../core/index';
import type { Hud } from '../ui/hud';
import { BOSS_LINES, LAST_SHADE, SHADE, STRATA } from '../ui/story';
import { logTurn, tally, withTurn } from './deeds';
import { nextHint } from './hints';
import type { Intent } from './input';
import { actionFor, aroundYou, describe, ifYouWait, meaning, moveAim, toolAction, towards, WAIT, type Aim } from './point';
import { floorRule } from './rule';
import type { Session } from './session';
import type { Stage } from './stage';
import { ahead, bearing, distance, enemyAt, forecast, lastChoice, narrate, nameOf, plural, readTile, same, tileAt, woundLine } from './telling';
import { extend } from './replay';
import { interrupted, planWalk, safeStep } from './walk';

/** How long the last blow of a descent is left on the screen. Any input cuts it short. */
const LAST_LOOK = { won: 2100, dead: 700 } as const;

/** How long a hint stays: so many actions, and never less than the time to read it. Where it stands in for the forecast it leaves sooner. */
const HINT_ACTIONS = { wide: 6, small: 2 } as const;
const HINT_MS = 5000;
const UNSAVED = { id: 'unsaved', icon: 'close', text: 'The browser no longer lets the game save, perhaps because its storage is full. Closing the page loses what you do now.' } as const;
/** Some vigils lead straight from the stair to a keeper. What was carved there is not lost. */
const COPIED = { id: 'copied', icon: 'relic', text: 'You copied a carving on the stair. It is kept in your codex.' } as const;
/** A keeper's death, as the renderer plays it. */
const DEATH_MS = 2400;

/** What the board needs from the app around it. */
export interface PlayHost {
  /** The board is on top and takes input. */
  playing(): boolean;
  /** The board, or a choice that belongs to the descent, is at the bottom of the screen stack. */
  inRun(): boolean;
  pause(): void;
  /** The phase changed and has been seen: show the screen that belongs to it. */
  enterPhase(): void;
  /** Something was chosen and the choice stays open. */
  chooseAgain(): void;
  music(): void;
  /** When the key, finger or button that is being answered went down, on the clock of `performance.now()`. */
  pressedAt(): number;
  /** Begin this station again. */
  restart(): void;
}

export class Play {
  /** One press may wait for the current animation. A second one hurries the first along, so none is lost. */
  private queued: { action: Action; at: number } | null = null;
  /** An action that was shown and now needs a second press. */
  private armed: string | null = null;
  /** When the warning could first be read. A press from before that is not an answer to it, however late it arrives. */
  private warnedAt = Infinity;
  private walk: { goal: Vec } | null = null;
  private aim: Aim | null = null;
  private lookAt: Vec | null = null;
  private turning = false;
  private hover: Vec | null = null;
  private pendingPhase = false;
  /** The board stays up until then, though the phase has already changed. */
  private lookUntil = 0;
  /** Actions left before the hint on screen goes away by itself. */
  private hintLeft = 0;
  private hintUntil = 0;
  private hinting: string | null = null;
  /** The player was told that nothing is kept any more. */
  private unsaved = false;
  /** When to say that a shade follows: after the keeper's death has been seen. Acting meanwhile does not lose it. */
  private helpOffered = false;
  private shadeAt: number | null = null;
  /** Who hurt the player last turn: said until the next one. */
  private wound: string | null = null;
  private shadeWord: { title: string; text: string } = SHADE;

  constructor(private session: Session, private hud: Hud, private stage: Stage, private audio: GameAudio, private host: PlayHost) {}

  private get state(): GameState { return this.session.run!.state; }
  get waiting(): boolean { return this.pendingPhase; }
  get settled(): boolean { return !this.queued && !this.walk && !this.pendingPhase && !this.stage.busy; }

  /** Forget everything that was half done. */
  clear(): void {
    this.queued = null;
    this.armed = null;
    this.walk = null;
    this.aim = null;
    this.lookAt = null;
    this.turning = false;
    this.pendingPhase = false;
    this.shadeAt = null;
    this.hover = null;
    this.wound = null;
    this.hud.hideBanner();
    this.hud.card(null, false);
    this.dropHint();
  }

  // ------------------------------------------------------------ hints

  private dropHint(): void { this.hintLeft = 0; this.hud.hint(null); }
  /** After an action: let the present hint run out, then see whether there is something new to say. */
  private hint(newFloor: boolean): void {
    if (this.hintLeft) this.hintLeft = Math.max(1, this.hintLeft - 1);
    if (this.hintLeft && (newFloor || (this.hintLeft === 1 && performance.now() >= this.hintUntil))) this.dropHint();
    const { profile } = this.session;
    // Where a hint stands in for the forecast, danger and the reason for a wound matter more.
    if (this.stage.small && (this.wound || ifYouWait(this.state).preview.damage > 0)) {
      // Not read yet: it comes again when there is time for it.
      if (this.hintLeft && performance.now() < this.hintUntil) this.session.save({ hinted: this.session.profile.hinted.filter((id) => id !== this.hinting) });
      this.dropHint();
      return;
    }
    // The floor's own banner comes first.
    if (this.hintLeft || newFloor || !profile.settings.hints) return;
    const h = nextHint(this.state, profile.hinted, profile.tutorialDone);
    if (!h) return;
    this.session.save({ hinted: [...profile.hinted, h.id] });
    this.tell(h);
  }
  private tell(h: { id: string; icon: string; text: string }): void {
    this.hinting = h.id;
    this.hintLeft = 1 + HINT_ACTIONS[this.stage.small ? 'small' : 'wide'];
    this.hintUntil = performance.now() + HINT_MS;
    this.hud.hint(h);
    this.hud.announce(h.text);
  }

  // ------------------------------------------------------------ turns

  /** Ask for an action. It may need a second press, or wait for the animation in progress. */
  private act(action: Action): void {
    if (!this.session.run || !this.host.playing() || this.pendingPhase) return;
    this.hud.hideBanner();
    // What already waits goes first, even if the board has come to rest (or lost its picture) since the last frame.
    if (this.stage.busy || this.queued) {
      const waiting = this.queued;
      const now = { action, at: this.host.pressedAt() };
      this.queued = now;
      if (waiting) {
        this.queued = null;
        this.perform(waiting.action, waiting.at);
        if (!this.pendingPhase && this.host.playing()) this.queued = now;
      }
      return;
    }
    this.perform(action, this.host.pressedAt());
  }

  private perform(action: Action, at: number): void {
    const s = this.state;
    const f = forecast(s, action);
    if (!f.ok) {
      // Walking into a wall costs nothing and turns nothing: say so instead of silently ignoring the key.
      const why = step(s, action).events.find((e) => e.type === 'invalid');
      const said = why?.type === 'invalid' ? why.reason : 'Nothing to do there.';
      this.audio.ui('deny');
      this.armed = null;
      this.hud.forecast({ ...f, title: said }, null, true);
      this.hud.announce(said);
      return;
    }
    const key = JSON.stringify(action);
    const { settings } = this.session.profile;
    // Nothing is at stake where every action can be taken back.
    const ask = (settings.confirmLast && f.fatal && s.station === null) || settings.previewFirst;
    if (ask && (this.armed !== key || at < this.warnedAt)) {
      if (this.armed !== key) this.warnedAt = Infinity;
      this.armed = key;
      const hint = f.fatal ? 'This costs your last heart. Press again to do it anyway.' : 'Press again to do it.';
      this.hud.forecast(f, hint, true);
      this.hud.announce(`${f.title}. ${f.phrases.map((p) => p.text).join(' ')} ${hint}`);
      this.stage.overlay({ preview: f.preview });
      this.audio.ui(f.fatal ? 'doom' : 'hover');
      return;
    }
    this.commit(action);
  }

  /** Take the turn. Returns false when the simulation refused it. */
  commit(action: Action): boolean {
    const { session, hud } = this;
    const run = session.run!;
    const before = run.state;
    const { ok, state, events } = step(before, action);
    if (!ok) return false;
    this.armed = null;
    this.aim = null;
    const floorLog = logTurn(run.floorLog, events, state);
    session.profile = tally(session.profile, before, events, state, withTurn(run.floorLog, events, state));
    const newFloor = events.some((e) => e.type === 'floorEnter');
    const again = newFloor && state.floor.index === before.floor.index;
    const lines = narrate(before, events, state);
    const fall = events.find((e) => e.type === 'enemyDeath' && BOSS_LINES[e.kind]?.fall);
    if (fall?.type === 'enemyDeath' && !state.enemies.length) lines.push(BOSS_LINES[fall.kind]!.fall);
    this.wound = woundLine(events);
    if (again) lines.push('The lesson begins again.');
    const log = newFloor && !again ? [] : [...run.log, ...lines].slice(-40);
    session.remember(before);
    session.run = { ...run, state, floorLog, log, trail: session.aside ? null : extend(run.trail, before, action, state) };
    session.meet(state);
    session.persist();
    session.save();
    this.audio.onEvents(events, state);
    if (newFloor) {
      this.stage.enter(state);
      this.lookAt = null;
      this.hover = null;
      this.walk = null;
    }
    this.stage.apply(state, events);
    hud.log(log);
    // Whoever sees the board sees a raised attack. Whoever listens is told.
    const harm = state.phase === 'play' ? ifYouWait(state).phrases.filter((p) => p.tone === 'bad').map((p) => p.text) : [];
    const out = harm.length && this.guided() && ifYouWait(state).preview.damage > 0 ? aroundYou(state, true) : null;
    hud.announce([...lines, ...(harm.length ? [`If you wait: ${harm.join(' ')}`] : []), out ?? ''].join(' '));
    this.host.music();
    if (state.phase !== before.phase) this.changePhase(before);
    else if (['boon', 'path', 'shrine'].includes(state.phase)) this.host.chooseAgain();
    this.refresh();
    if (session.durable) this.unsaved = false;
    if (session.run && state.phase === 'play') {
      this.hint(newFloor);
      if (!session.durable && !this.unsaved && !session.aside) { this.unsaved = true; this.tell(UNSAVED); }
    } else this.dropHint();
    if (state.player.tools.length !== before.player.tools.length || state.player.relics.length !== before.player.relics.length || newFloor) this.stage.layout();
    if (newFloor || state.phase !== 'play') this.shadeAt = null;
    if (newFloor && before.phase === 'play' && !state.tutorial && session.carving(before)) this.tell(COPIED);
    if (again) { hud.banner('The lesson begins again', this.wound ?? '', 'You fell'); this.wound = null; }
    else if (newFloor && state.phase === 'play') this.floorBanner();
    else if (state.phase === 'play' && (state.shades > before.shades || (lastChoice(state) && !lastChoice(before)))) {
      this.shadeWord = lastChoice(state) ? LAST_SHADE : SHADE;
      this.shadeAt = performance.now() + (this.stage.reduced ? 0 : DEATH_MS);
    }
    return true;
  }

  private changePhase(before: GameState): void {
    this.walk = null;
    this.queued = null;
    if (before.phase !== 'play') { this.leaveBoard(); return; }
    // Leaving the board: let the last turn be seen first. Coming from a menu: at once.
    this.pendingPhase = true;
    const { phase, tutorial, station } = this.state;
    const look = station !== null ? 450 : tutorial || (phase !== 'won' && phase !== 'dead') ? 0 : LAST_LOOK[phase];
    this.lookUntil = performance.now() + (this.stage.reduced ? look / 3 : look);
  }
  private leaveBoard(): void { this.pendingPhase = false; this.host.enterPhase(); }

  /** Called after every drawn frame: things that wait for the animation to end. */
  tick(now: number): void {
    if (this.armed && this.warnedAt === Infinity) this.warnedAt = performance.now();
    if (this.shadeAt !== null && now >= this.shadeAt && this.host.playing()) {
      this.shadeAt = null;
      this.hud.banner(this.shadeWord.title, this.shadeWord.text, plural(this.state.shades, 'shade'));
    }
    if (this.stage.busy || !this.host.playing()) return;
    if (!this.armed && !this.aim) this.offerHelp();
    if (this.pendingPhase) { if (now >= this.lookUntil) this.leaveBoard(); return; }
    if (this.queued) { const a = this.queued; this.queued = null; this.perform(a.action, a.at); } else if (this.walk) this.stride();
  }

  /** The lessons and the first floors of the first descents also say what does not hurt, not only what does. */
  private guided(): boolean {
    const { settings, totals } = this.session.profile;
    return this.state.tutorial || (settings.hints && this.state.floor.index <= 3 && totals.runs < 6);
  }

  /** Whoever comes back to a descent: where this is, and what is still to be done. */
  returnBanner(): void {
    const { floor, tutorial, station } = this.state;
    if (tutorial || station !== null) return;
    const cold = floor.braziers.filter((b) => !b.lit).length;
    this.hud.banner(floor.name, floor.stairsOpen ? 'The stair is open.' : floor.boss ? 'Its keeper is still alive.' : `${plural(cold, 'brazier')} still to light.`, `${STRATA[floor.stratum].name}, floor ${floor.index}`);
  }
  floorBanner(): void {
    const s = this.state;
    if (s.tutorial || s.station !== null) return;
    const boss = s.floor.boss ? s.enemies.find((e) => e.kind in BOSS_LINES) : undefined;
    const first = (s.floor.index - 1) % 4 === 0;
    const st = STRATA[s.floor.stratum];
    if (boss) this.hud.banner(boss.kind === 'saintA' || boss.kind === 'saintB' ? 'The Twin Saints' : ENEMIES[boss.kind].name, (BOSS_LINES[boss.kind] ?? BOSS_LINES.saintA!).arrive, `Floor ${s.floor.index}`);
    else if (floorRule(s)) this.hud.banner(floorRule(s)!.name, floorRule(s)!.text, `${st.name}, floor ${s.floor.index}`);
    else this.hud.banner(first ? st.name : s.floor.name, first ? st.epigraph : '', first ? `Floor ${s.floor.index}` : `${st.name}, floor ${s.floor.index}`);
  }

  // ------------------------------------------------------------ intents

  intent(i: Intent): void {
    // Before the menu: nothing may open over a board that is about to be left.
    if (this.pendingPhase) { this.lookUntil = 0; return; }
    if (i.type === 'menu') { this.pause(); return; }
    if (!this.session.run) return;
    const { player } = this.state;
    if (this.walk && i.type !== 'back') this.stopWalk();
    else if (this.walk) { this.stopWalk(); this.refresh(); return; }
    this.hud.card(null, false);
    switch (i.type) {
      case 'dir': this.direction(i.dir, i.turn || this.turning); break;
      case 'shutter': this.act({ type: 'shutter' }); break;
      case 'wait': this.act(WAIT); break;
      case 'undo': this.undo(); break;
      case 'help': this.help(); break;
      case 'restart': if (this.state.station !== null) this.host.restart(); break;
      case 'turnMode': this.turning = !this.turning; this.refresh(); break;
      case 'look': this.aim = null; this.lookAt = this.lookAt ? null : { x: player.x, y: player.y }; this.refresh(); break;
      case 'tool': this.useTool(i.slot); break;
      case 'nextTool': {
        const usable = player.tools.flatMap((t, n) => (t.charges > 0 ? [n] : []));
        const next = usable[(this.aim ? usable.indexOf(this.aim.slot) : -1) + 1];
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
        else this.pause();
        break;
    }
  }

  /** Whatever was still waiting to be done is forgotten: it must not happen behind the menu, nor long after it. */
  private pause(): void { this.queued = null; this.stopWalk(); this.host.pause(); }

  private direction(dir: Dir, turn: boolean): void {
    const s = this.state;
    if (this.aim) {
      const was = this.aim.at;
      this.aim = moveAim(s, this.aim, dir);
      this.refresh();
      if (!same(was, this.aim.at)) this.announceAim(this.aim);
      return;
    }
    if (this.lookAt) {
      const next = ahead(this.lookAt, dir);
      if (next.x >= 0 && next.y >= 0 && next.x < s.floor.width && next.y < s.floor.height) this.lookAt = next;
      this.refresh();
      const r = describe(s, this.lookAt);
      this.hud.announce(`${bearing(s.player, this.lookAt)}. ${r.title}. ${r.lines.join(' ')}`);
      return;
    }
    this.turning = false;
    this.act(turn ? { type: 'face', dir } : { type: 'move', dir });
  }

  private useTool(slot: number, aimOnly = false): void {
    const s = this.state;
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
    if (!targets.length) {
      this.audio.ui('deny');
      this.hud.forecast(null, `${info.name}: nothing here to use it on.`, true);
      this.hud.announce('Nothing here to use it on.');
      return;
    }
    const front = ahead(s.player, s.player.dir);
    this.aim = { slot, targets, at: [...targets].sort((a, b) => distance(a, front) - distance(b, front))[0]! };
    this.refresh();
    this.announceAim(this.aim, true);
  }

  private announceAim(aim: Aim, first = false): void {
    const f = forecast(this.state, toolAction(this.state, aim));
    const how = first ? ' Choose a target with the arrow keys, then press Enter.' : '';
    this.hud.announce(`${f.title}, ${bearing(this.state.player, aim.at)}. ${f.phrases.map((p) => p.text).join(' ')}${how}`);
  }

  private fire(at: Vec): void {
    const { aim } = this;
    if (!aim) return;
    if (!aim.targets.some((t) => same(t, at))) { this.aim = null; this.refresh(); return; }
    this.act(toolAction(this.state, aim, at));
  }

  private actOn(v: Vec): void {
    if (this.aim) { this.fire(v); return; }
    const a = actionFor(this.state, v, this.turning);
    if (!a) { this.audio.ui('deny'); return; }
    this.turning = false;
    if (a.type !== 'walk') { this.act(a); return; }
    if (!a.plan.safe) { this.audio.ui('deny'); return; }
    this.hud.hideBanner();
    this.walk = { goal: v };
    this.stride();
  }

  /** One step of an auto-walk, taken only when nothing is animating. */
  private stride(): void {
    const { walk } = this;
    if (!walk || !this.session.run || !this.host.playing() || this.pendingPhase || this.stage.busy) return;
    const before = this.state;
    const plan = planWalk(before, walk.goal);
    const dir = plan?.dirs[0];
    if (!plan || dir === undefined) { this.stopWalk('You stop: the way is blocked.'); this.refresh(); return; }
    if (plan.turns === 0) {
      const e = enemyAt(before, walk.goal);
      this.stopWalk(`You stop beside ${e ? nameOf(e.kind) : `the ${readTile(before, walk.goal).name.toLowerCase()}`}.`);
      this.refresh();
      return;
    }
    // Lighting, praying and going down end a walk, and are done only if they cannot go wrong.
    const action: Action = { type: 'move', dir };
    const last = plan.dirs.length === 1;
    if (!safeStep(before, dir) && !(last && plan.ends !== 'on' && previewAction(before, action).damage === 0)) {
      this.stopWalk('You stop: the next step is not safe.');
      this.refresh();
      return;
    }
    const events: readonly GameEvent[] = step(before, action).events;
    if (last) this.walk = null;
    this.commit(action);
    if (this.walk && this.session.run) {
      const why = interrupted(before, events, this.state);
      if (why) { this.stopWalk(`You stop. ${why}`); this.refresh(); }
    }
  }

  private stopWalk(why?: string): void {
    this.walk = null;
    const { run } = this.session;
    if (!why || !run) return;
    this.session.run = { ...run, log: [...run.log, why].slice(-40) };
    this.hud.log(this.session.run.log);
    this.hud.announce(why);
  }

  /** Stations only: one action back, as often as there are actions. */
  undo(): void {
    if (this.state.station === null) return;
    const state = this.session.undo();
    if (!state) { this.audio.ui('deny'); return; }
    this.clear();
    this.audio.ui('back');
    this.stage.reset(state);
    this.hud.log([]);
    this.hud.announce('One action taken back.');
    this.refresh();
  }

  /** Stations only: the next step of a way that works. The first press shows it, the second does it. */
  help(): void {
    if (this.state.station === null || this.stage.busy || this.pendingPhase) return;
    const way = this.session.help();
    if (!way) { this.audio.ui('deny'); return; }
    if (this.armed === JSON.stringify(way.action)) { if (this.host.pressedAt() >= this.warnedAt) this.commit(way.action); return; }
    if (way.back) { this.clear(); this.stage.reset(this.state); this.hud.log([]); }
    this.refresh();
    this.armed = JSON.stringify(way.action);
    this.warnedAt = Infinity;
    const s = this.state;
    const f = forecast(s, way.action);
    const at = way.action.type === 'tool' ? way.action.target : undefined;
    const title = `Next: ${f.title.charAt(0).toLowerCase()}${f.title.slice(1)}${at ? `, ${bearing(s.player, at)}` : ''}`;
    const said = `${way.back ? `${plural(way.back, 'action')} taken back. ` : ''}Press again to do it.`;
    this.audio.ui('hover');
    this.hud.forecast({ ...f, title }, said, true);
    this.hud.announce(`${title}. ${f.phrases.map((p) => p.text).join(' ')} ${said}`);
    this.stage.overlay({ preview: f.preview, ...(at ? { hover: at } : {}) });
  }
  /** Help has just come within reach: say so once, quietly. */
  private offerHelp(): void {
    if (this.helpOffered === this.session.mayHelp) return;
    this.helpOffered = this.session.mayHelp;
    this.refresh();
    if (this.helpOffered) this.hud.announce('If you like, a step can be shown to you.');
  }

  // ------------------------------------------------------------ pointer, already translated to tiles

  private get live(): boolean { return !!this.session.run && this.host.playing(); }

  /** A press that only ends an auto-walk. */
  private halted(): boolean {
    if (!this.walk) return false;
    this.stopWalk();
    this.refresh();
    return true;
  }

  click(v: Vec, turn: boolean): void {
    if (!this.live || this.halted()) return;
    this.lookAt = null;
    if (turn) { if (!same(v, this.state.player)) this.act({ type: 'face', dir: towards(this.state.player, v) }); return; }
    this.actOn(v);
    this.hover = v;
  }

  tap(v: Vec | null, swiped: Dir | null): void {
    if (!this.live || this.halted()) return;
    this.hud.card(null, false);
    if (swiped !== null) { this.intent({ type: 'dir', dir: swiped, turn: false }); return; }
    if (!v) return;
    if (this.aim && this.aim.targets.some((t) => same(t, v)) && !same(this.aim.at, v)) { this.aim = { ...this.aim, at: v }; this.refresh(); return; }
    this.lookAt = null;
    this.actOn(v);
  }

  hold(v: Vec): void {
    if (!this.live) return;
    this.hud.card(describe(this.state, v), true, this.inUpperHalf(v));
    this.stage.overlay({ hover: v });
  }

  pointAt(v: Vec | null): void {
    if (v?.x === this.hover?.x && v?.y === this.hover?.y) return;
    this.hover = v;
    if (v) this.lookAt = null;
    if (this.walk || !this.host.playing() || this.pendingPhase) return;
    if (v) this.armed = null;
    if (!this.armed) this.refresh();
  }

  /** The keyboard takes over from a resting mouse until the mouse moves again. */
  forgetPointer(): void { this.hover = null; }

  /** True while a held key should not act again. */
  get holding(): boolean { return !!this.queued || this.stage.busy; }

  // ------------------------------------------------------------ what is shown about the next action

  /** A card over the board goes to the half that the tile is not in. */
  private inUpperHalf(v: Vec): boolean { return v.y < this.state.floor.height / 2; }

  /** Bring HUD, forecast, card and board overlay in line with the state and whatever is pointed at. */
  refresh(): void {
    if (!this.session.run || !this.host.inRun()) return;
    const { hud, stage } = this;
    const s = this.state;
    const hover = stage.touched ? null : this.hover;
    hud.update(s);
    hud.mode({ turn: this.turning, look: !!this.lookAt, tool: this.aim?.slot ?? null, undo: this.session.canUndo, help: this.session.mayHelp });
    if (s.phase !== 'play') { stage.overlay(null); return; }

    if (this.aim) {
      const { targets } = this.aim;
      const at = hover && targets.some((t) => same(t, hover)) ? hover : this.aim.at;
      this.aim = { ...this.aim, at };
      const f = forecast(s, toolAction(s, this.aim));
      hud.forecast(f, 'Choose where, then press again to use it.', true);
      stage.overlay({ preview: f.preview, targets, hover: at });
      return;
    }
    const pointed = this.lookAt ?? hover;
    if (pointed) {
      const m = meaning(s, pointed, this.turning);
      const near = !!this.lookAt || !!enemyAt(s, pointed) || distance(pointed, s.player) > 1 || tileAt(s, pointed) !== 'floor' || !!s.floor.pickups.find((p) => same(p, pointed));
      hud.card(near ? describe(s, pointed) : null, !!this.lookAt, this.inUpperHalf(pointed));
      hud.forecast(m.say, m.hint, true);
      stage.overlay(m.overlay);
      return;
    }
    hud.card(null, false);
    if (this.turning) hud.forecast({ title: 'Turn which way?', phrases: [] }, 'Press a direction, or choose a tile. Turning takes a turn.', true);
    else hud.forecast(ifYouWait(s), [this.wound, aroundYou(s, this.guided())].filter(Boolean).join(' ') || null);
    stage.overlay(null);
  }
}
