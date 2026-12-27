/** Public API of the renderer. Other folders import only from here. */
import { buildRenderer } from './renderer';
import { buildTitle } from './title';
import type { Renderer, TitleScene } from './types';

export type { Insets, Overlay, Quality, Renderer, RendererOptions, TitleScene } from './types';
export { WebGLUnavailableError } from './types';

/** Throws WebGLUnavailableError when the browser has no WebGL2. */
export const createRenderer = (
  canvas: HTMLCanvasElement,
  opts?: { reducedMotion?: boolean; quality?: 'high' | 'low' },
): Renderer => buildRenderer(canvas, opts);

/**
 * Animated title backdrop, composed round the menu: in landscape window and figures fill the right 60% and the left
 * column stays quiet; in portrait the window sits at a third of the height and the figures' heads clear the lower 48%.
 * Give it its own canvas, or dispose it before creating a renderer on the same one.
 */
export const createTitleScene = (
  canvas: HTMLCanvasElement,
  opts?: { reducedMotion?: boolean; quality?: 'high' | 'low' },
): TitleScene => buildTitle(canvas, opts);
