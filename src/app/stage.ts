/** The canvas behind everything: which scene is drawn on it, at what size and detail, and how often. */
import { createRenderer, createTitleScene, type Overlay, type Renderer, type TitleScene } from '../render/index';
import type { GameEvent, GameState, Vec } from '../core/index';
import type { Settings } from './profile';

/** Scenes paint themselves over their first frames and then fade in. */
const FADE_MS = 2200;
const FADE_FRAMES = 45;

type Picture = 'title' | 'dawn' | 'dusk';

export class Stage {
  private canvas: HTMLCanvasElement | null = null;
  private board: Renderer | null = null;
  /** A full picture instead of the board: the title or one of the endings. */
  private picture: { kind: Picture; scene: TitleScene | null } | null = null;
  /** Set once this device has shown it cannot draw at full detail. */
  private slow = false;
  private ticks = 0;
  /** Milliseconds of animation shown since the scene last changed. A new scene gets every frame at first. */
  private warm = 0;
  private warmFrames = 0;
  private pace = { last: 0, frames: 0, late: 0 };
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
      this.clear();
      this.board = this.make((c) => createRenderer(c, { reducedMotion: this.reduced, quality: this.quality }));
      this.applySettings();
      if (state) this.board?.reset(state);
    }
    this.layout();
  }

  showTitle(): void { this.show('title'); }
  showEnding(kind: 'dawn' | 'dusk'): void { this.show(kind); }

  private show(kind: Picture): void {
    if (this.picture?.kind !== kind) {
      this.clear();
      this.picture = { kind, scene: this.make((c) => createTitleScene(c, { reducedMotion: this.reduced, quality: this.quality, scene: kind })) };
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

  private make<T>(create: (canvas: HTMLCanvasElement) => T): T | null {
    const c = document.createElement('canvas');
    c.className = 'scene';
    c.setAttribute('aria-hidden', 'true');
    this.canvas = c;
    this.root.prepend(c);
    try { return create(c); } catch (e) {
      this.failed(e instanceof Error ? e.message : String(e));
      return null;
    }
  }

  // ------------------------------------------------------------ the board

  reset(state: GameState): void { this.board?.reset(state); }
  /** A new floor: hard cut, and time to appear. */
  enter(state: GameState): void { this.cool(); this.board?.reset(state); }
  apply(state: GameState, events: GameEvent[]): void { this.board?.apply(state, events); }
  overlay(o: Overlay | null): void { this.board?.setOverlay(o); }
  get busy(): boolean { return this.board?.busy() ?? false; }
  tileAt(x: number, y: number): Vec | null { return this.board?.screenToTile(x, y) ?? null; }
  whereIs(v: Vec): { x: number; y: number; size: number } | null { return this.board?.tileToScreen(v) ?? null; }

  // ------------------------------------------------------------ size and detail

  get reduced(): boolean {
    const { motion } = this.settings();
    return motion === 'reduced' || (motion === 'system' && this.motionQuery.matches);
  }

  private get quality(): 'high' | 'low' {
    const { quality } = this.settings();
    return quality === 'auto' ? (this.slow ? 'low' : 'high') : quality;
  }

  get touched(): boolean { return this.touch; }
  /** Returns true when the kind of pointer changed. */
  setTouch(on: boolean): boolean {
    if (this.touch === on) return false;
    this.touch = on;
    this.layout();
    return true;
  }

  applySettings(): void {
    const s = this.settings();
    const el = document.documentElement;
    el.classList.toggle('contrast', s.contrast);
    el.classList.toggle('still', this.reduced);
    el.style.setProperty('--scale', String(s.textScale));
    this.board?.setOptions({ reducedMotion: this.reduced, highContrast: s.contrast, quality: this.quality });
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.picture?.scene?.resize(w, h, dpr);
    this.ticks = -1; // the resized canvas is blank: draw on the very next frame
    if (!this.board) return;
    const box = this.frame.getBoundingClientRect();
    this.board.resize(w, h, dpr, { left: box.left, top: box.top, right: Math.max(0, w - box.right), bottom: Math.max(0, h - box.bottom) });
  }

  // ------------------------------------------------------------ time

  /** The scene has not finished appearing, so it gets every frame. */
  get fresh(): boolean { return this.warm < FADE_MS || this.warmFrames < FADE_FRAMES; }
  private cool(): void { this.warm = 0; this.warmFrames = 0; }

  /** Step down once if most of forty consecutive frames missed 30 per second. Pauses and hidden tabs do not count. */
  private watchPace(now: number): void {
    const p = this.pace;
    const gap = now - p.last;
    p.last = now;
    this.warm += Math.min(100, Math.max(0, gap));
    this.warmFrames++;
    if (this.slow || this.settings().quality !== 'auto' || gap > 1000) return;
    p.frames++;
    if (gap > 34) p.late++;
    if (p.frames < 40) return;
    if (p.late > 28) { this.slow = true; this.applySettings(); }
    p.frames = 0;
    p.late = 0;
  }

  /** Draw if it is worth drawing. `covered`: something lies over the scene and nothing in it is moving. */
  draw(now: number, covered: boolean): void {
    this.watchPace(now);
    this.ticks++;
    const { fresh } = this;
    // Behind an open dialog the scene is only a backdrop: draw it now and then.
    if (covered && !fresh && !this.busy && this.ticks % (this.picture?.kind === 'title' ? 20 : 4)) return;
    // The title is a picture that moves a little. It need not cost a small device its battery.
    if (this.picture && (fresh || this.ticks % (this.reduced ? 20 : this.quality === 'low' ? 2 : 1) === 0)) this.picture.scene?.frame(now);
    this.board?.frame(now);
  }
}
