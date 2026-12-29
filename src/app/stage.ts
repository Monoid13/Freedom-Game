/** The canvas behind everything: which scene is drawn on it, at what size and detail, and how often. */
import { createRenderer, createTitleScene, looksSlow, type Overlay, type Renderer, type RendererOptions, type TitleScene } from '../render/index';
import { newRun, type GameEvent, type GameState, type Vec } from '../core/index';
import { due, FULL, Governor, interval, ladder, type Detail } from './pace';
import type { Settings } from './profile';

/** Scenes paint themselves over their first frames and then fade in. */
const FADE_MS = 1300;
const FADE_FRAMES = 8;

type Picture = 'title' | 'dawn' | 'dusk';

export class Stage {
  private canvas: HTMLCanvasElement | null = null;
  private lost = false;
  private board: Renderer | null = null;
  /** A full picture instead of the board: the title or one of the endings. */
  private picture: { kind: Picture; scene: TitleScene | null } | null = null;
  /** A board made ready behind the title, on a canvas that is not on the page. Null once it was used or could not be made. */
  private spare: { canvas: HTMLCanvasElement; board: Renderer } | null | undefined;
  /** Finds the detail this device can draw in time. */
  private levels = ladder(window.devicePixelRatio);
  private governor = new Governor(this.levels.length - 1);
  /** Milliseconds of animation shown since the scene last changed. A new scene gets every frame at first. */
  private warm = 0;
  private warmFrames = 0;
  /** When the last frame was offered, and when the last picture was drawn. */
  private seen = 0;
  private drawn = -Infinity;
  /** The last frame that was drawn can be measured against the next. */
  private steady = false;
  /** Milliseconds since anything was done or changed. */
  private quiet = 0;
  private touch = matchMedia('(pointer: coarse)').matches;
  private motionQuery = matchMedia('(prefers-reduced-motion: reduce)');

  /** `frame` is the element whose box the board must fit into. `failed` is told when there is no WebGL2. */
  constructor(private root: HTMLElement, private frame: HTMLElement, private settings: () => Settings, private failed: (why: string) => void) {
    window.addEventListener('resize', () => this.layout());
    this.motionQuery.addEventListener('change', () => this.applySettings());
  }

  // ------------------------------------------------------------ scenes

  showBoard(state: GameState | null): void {
    if (!this.board) {
      const { spare } = this;
      this.spare = undefined;
      this.clear();
      // A device that was too slow for the title need not find that out again on the first floor.
      if (looksSlow()) this.governor.level = Math.max(this.governor.level, this.levels.findIndex((l) => l.quality === 'low'));
      if (spare) {
        this.board = spare.board;
        this.place(spare.canvas);
      } else this.board = this.make((c) => createRenderer(c, this.boardOptions));
      this.applySettings();
      if (state) this.board?.reset(state);
    }
    this.layout();
  }

  showTitle(): void { this.show('title'); }
  showEnding(kind: 'dawn' | 'dusk'): void { this.dropSpare(); this.show(kind); }

  private show(kind: Picture): void {
    if (this.picture?.kind !== kind) {
      this.clear();
      this.picture = { kind, scene: this.make((c) => createTitleScene(c, { reducedMotion: this.reduced, quality: this.detail.quality, scene: kind })) };
    }
    this.layout();
  }

  private clear(): void {
    this.board?.dispose();
    this.picture?.scene?.dispose();
    this.board = null;
    this.picture = null;
    this.canvas?.remove();
    this.canvas = null;
    this.cool();
  }

  /**
   * The first floor takes long to paint and its programs to compile. While the title is looked at there is time for it.
   * It is only ever a gain: whatever goes wrong here, the board is made as usual when it is needed.
   */
  private prepare(): void {
    this.spare = null;
    const canvas = document.createElement('canvas');
    canvas.className = 'scene';
    canvas.setAttribute('aria-hidden', 'true');
    if (looksSlow()) this.governor.level = Math.max(this.governor.level, this.levels.findIndex((l) => l.quality === 'low'));
    try {
      const board = createRenderer(canvas, this.boardOptions);
      canvas.addEventListener('webglcontextlost', () => { if (this.spare?.canvas === canvas) this.dropSpare(); });
      board.resize(window.innerWidth, window.innerHeight, this.detail.dpr);
      board.reset(newRun({ seed: 'ahead', lantern: 'hooded' }).state);
      this.spare = { canvas, board };
    } catch { /* one context is enough to play */ }
  }
  private dropSpare(): void {
    this.spare?.board.dispose();
    this.spare = null;
  }

  private make<T>(create: (canvas: HTMLCanvasElement) => T): T | null {
    const c = document.createElement('canvas');
    c.className = 'scene';
    c.setAttribute('aria-hidden', 'true');
    this.place(c);
    try { return create(c); } catch (e) {
      this.failed(e instanceof Error ? e.message : String(e));
      return null;
    }
  }
  private place(c: HTMLCanvasElement): void {
    this.canvas = c;
    this.lost = false;
    c.addEventListener('webglcontextlost', () => { if (this.canvas === c) this.lost = true; });
    c.addEventListener('webglcontextrestored', () => { if (this.canvas === c) this.lost = false; });
    this.root.prepend(c);
  }

  // ------------------------------------------------------------ the board

  reset(state: GameState): void { this.board?.reset(state); }
  /** A new floor: hard cut, and time to appear. */
  enter(state: GameState): void { this.cool(); this.board?.reset(state); }
  /** Something was done: the next moments are drawn at full pace. */
  stir(): void { this.quiet = 0; }
  apply(state: GameState, events: GameEvent[]): void { this.stir(); this.board?.apply(state, events); }
  overlay(o: Overlay | null): void { this.stir(); this.board?.setOverlay(o); }
  /** While the browser has taken the picture away nothing moves, and nothing may wait for it to finish moving. */
  get busy(): boolean { return !this.lost && (this.board?.busy() ?? false); }
  tileAt(x: number, y: number): Vec | null { return this.board?.screenToTile(x, y) ?? null; }
  whereIs(v: Vec): { x: number; y: number; size: number } | null { return this.board?.tileToScreen(v) ?? null; }

  // ------------------------------------------------------------ size and detail

  get reduced(): boolean {
    const { motion } = this.settings();
    return motion === 'reduced' || (motion === 'system' && this.motionQuery.matches);
  }

  private get detail(): Detail {
    const { quality } = this.settings();
    return quality === 'auto' ? this.levels[this.governor.level]! : { quality, dpr: this.levels[0]!.dpr };
  }

  /** A phone, either way up: the instruments share what little room there is. */
  get small(): boolean { return document.documentElement.dataset.layout !== 'wide'; }
  get touched(): boolean { return this.touch; }
  /** Returns true when the kind of pointer changed. */
  setTouch(on: boolean): boolean {
    if (this.touch === on) return false;
    this.touch = on;
    this.layout();
    return true;
  }

  private get boardOptions(): RendererOptions {
    const { contrast, flat } = this.settings();
    return { reducedMotion: this.reduced, highContrast: contrast, flat, quality: this.detail.quality };
  }

  applySettings(): void {
    const s = this.settings();
    const el = document.documentElement;
    el.classList.toggle('contrast', s.contrast);
    el.classList.toggle('still', this.reduced);
    el.style.setProperty('--scale', String(s.textScale));
    const how = this.boardOptions;
    this.board?.setOptions(how);
    this.spare?.board.setOptions(how);
    this.layout();
  }

  layout(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const el = document.documentElement;
    const { pad, textScale } = this.settings();
    el.dataset.layout = w >= 960 * Math.max(1, textScale * 0.9) && h >= 560 && w / h >= 1.2 ? 'wide' : w > h ? 'short' : 'tall';
    el.classList.toggle('touch', this.touch);
    el.classList.toggle('with-pad', pad === 'show' || (pad === 'auto' && this.touch));
    // Zooming, or a move to another screen, changes what there is to give up.
    const levels = ladder(window.devicePixelRatio);
    if (levels.length !== this.levels.length || levels[0]!.dpr !== this.levels[0]!.dpr) { this.levels = levels; this.governor = new Governor(levels.length - 1); }
    const { quality, dpr } = this.detail;
    el.dataset.detail = `${quality} ${dpr}`;
    this.picture?.scene?.resize(w, h, dpr);
    this.drawn = -Infinity; // the resized canvas is blank: draw on the very next frame
    this.steady = false;
    if (!this.board) return;
    const box = this.frame.getBoundingClientRect();
    this.board.resize(w, h, dpr, { left: box.left, top: box.top, right: Math.max(0, w - box.right), bottom: Math.max(0, h - box.bottom) });
  }

  // ------------------------------------------------------------ time

  /** The scene has not finished appearing, so it gets every frame. */
  get fresh(): boolean { return this.warm < FADE_MS || this.warmFrames < FADE_FRAMES; }
  private cool(): void { this.warm = 0; this.warmFrames = 0; }

  /** Draw if it is worth drawing. `covered`: something lies over the scene and nothing in it is moving. */
  draw(now: number, covered: boolean): void {
    const gap = Math.min(100, Math.max(0, now - this.seen));
    this.seen = now;
    // A scene keeps its canvas hidden until its first picture is finished, however long that takes, and only then fades in.
    if (this.lost || this.canvas?.style.visibility !== 'hidden') {
      this.warm += gap;
      this.warmFrames++;
    }
    this.quiet += gap;
    const { fresh, busy } = this;
    if (covered && this.picture?.kind === 'title' && !fresh && this.spare === undefined) this.prepare();
    if (this.spare && this.spare.board.progress() !== 'shown') {
      this.spare.board.frame(now);
      // The title rests while the driver compiles: both at once would hold up the page.
      if (this.spare?.board.progress() === 'waiting') return;
    }
    const since = now - this.drawn;
    const rest = interval({ busy: fresh || busy, covered, picture: !!this.picture, reduced: this.reduced, quiet: this.quiet });
    if (!due(since, rest)) return;
    // The board is judged while it is drawn without a pause; a full picture, which is drawn at a slower pace, by how much it misses that pace.
    // A scene being painted tells nothing. A picture takes a smaller size at once and a new quality the next time it is shown.
    const steady = !fresh && !covered && (rest === FULL || !!this.picture);
    if (steady && this.steady && this.settings().quality === 'auto' && this.governor.frame(since - rest + FULL)) this.applySettings();
    this.steady = steady;
    this.drawn = now;
    this.picture?.scene?.frame(now);
    this.board?.frame(now);
  }
}
