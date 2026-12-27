import type { GameEvent, GameState, Preview, Vec } from '../core/index';

export type Quality = 'high' | 'low';
export interface Insets { top: number; right: number; bottom: number; left: number }

/** Hover and aim feedback, drawn over the board until replaced. */
export interface Overlay {
  /** Exact outcome of the action being considered: predicted light, who is freed, frozen or killed. */
  preview?: Preview;
  path?: Vec[];
  targets?: Vec[];
  hover?: Vec | null;
}

export interface RendererOptions {
  reducedMotion?: boolean;
  quality?: Quality;
  /** 0 disables shake, 1 is the default. */
  screenShake?: number;
  highContrast?: boolean;
}

export interface Renderer {
  /** Hard cut to a state. */
  reset(state: GameState): void;
  /** Animate towards a state. Calling again while animating fast-forwards the earlier turn. */
  apply(state: GameState, events: GameEvent[]): void;
  setOverlay(o: Overlay | null): void;
  setOptions(o: RendererOptions): void;
  /** The app owns requestAnimationFrame. */
  frame(timeMs: number): void;
  /** The board is centred inside the insets. All values in CSS pixels. */
  resize(cssW: number, cssH: number, dpr: number, insets?: Insets): void;
  screenToTile(cssX: number, cssY: number): Vec | null;
  tileToScreen(v: Vec): { x: number; y: number; size: number };
  busy(): boolean;
  dispose(): void;
}

export interface TitleScene {
  frame(timeMs: number): void;
  resize(cssW: number, cssH: number, dpr: number): void;
  dispose(): void;
}

/** Thrown by createRenderer and createTitleScene when the browser offers no WebGL2. */
export class WebGLUnavailableError extends Error {
  constructor(message = 'WebGL2 is not available') {
    super(message);
    this.name = 'WebGLUnavailableError';
  }
}
