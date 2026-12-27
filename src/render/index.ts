/** Public API of the renderer. Other folders import only from here. */
import { buildRenderer } from './renderer';
import type { Renderer, TitleScene } from './types';

export type { Insets, Overlay, Quality, Renderer, RendererOptions, TitleScene } from './types';
export { WebGLUnavailableError } from './types';

/** Throws WebGLUnavailableError when the browser has no WebGL2. */
export const createRenderer = (
  canvas: HTMLCanvasElement,
  opts?: { reducedMotion?: boolean; quality?: 'high' | 'low' },
): Renderer => buildRenderer(canvas, opts);

export function createTitleScene(
  _canvas: HTMLCanvasElement,
  _opts?: { reducedMotion?: boolean; quality?: 'high' | 'low' },
): TitleScene {
  return { frame() {}, resize() {}, dispose() {} };
}
