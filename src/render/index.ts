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
 * Animated title backdrop. In landscape the figure stands on the right third and the left half stays quiet for a menu;
 * in portrait they stand in the middle, so keep text near the top and bottom.
 * Give it its own canvas, or dispose it before creating a renderer on the same one.
 */
export const createTitleScene = (
  canvas: HTMLCanvasElement,
  opts?: { reducedMotion?: boolean; quality?: 'high' | 'low' },
): TitleScene => buildTitle(canvas, opts);
