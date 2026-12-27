/** Public API of the renderer. Other folders import only from here. */
import { type EndingKind, buildEnding } from './ending';
import { buildRenderer } from './renderer';
import { buildTitle } from './title';
import { looksSlow } from './pace';
import type { Renderer, TitleScene } from './types';

export type { Insets, Overlay, Quality, Renderer, RendererOptions, TitleScene } from './types';
export { WebGLUnavailableError } from './types';
/** True once a title or ending has found that this device cannot draw a full screen in time: start the board in low quality. */
export { looksSlow };

/** Throws WebGLUnavailableError when the browser has no WebGL2. */
export const createRenderer = (
  canvas: HTMLCanvasElement,
  opts?: { reducedMotion?: boolean; quality?: 'high' | 'low' },
): Renderer => buildRenderer(canvas, opts);

/**
 * Animated title backdrop, composed round the menu: in landscape window and figures fill the right 60% and the left
 * column stays quiet; in portrait the window sits at a third of the height and the figures' heads clear the lower 48%.
 * With `scene` it shows one of the endings instead: tower and lamplighter stand in the right 40% in landscape, and in
 * the upper 38% in portrait, over ground that is dark enough for text.
 * `from` starts it some seconds in, for still pictures.
 * Give it its own canvas, or dispose it before creating a renderer on the same one.
 */
export const createTitleScene = (
  canvas: HTMLCanvasElement,
  opts: { reducedMotion?: boolean; quality?: 'high' | 'low'; scene?: 'title' | EndingKind; from?: number } = {},
): TitleScene => (opts.scene === 'dawn' || opts.scene === 'dusk' ? buildEnding(canvas, opts.scene, opts) : buildTitle(canvas, opts));
