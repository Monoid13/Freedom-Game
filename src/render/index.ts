/** Public API of the renderer. Other folders import only from here. */
import type { Renderer, TitleScene } from './types';

export type { Insets, Overlay, Quality, Renderer, RendererOptions, TitleScene } from './types';
export { WebGLUnavailableError } from './types';

export function createRenderer(
  _canvas: HTMLCanvasElement,
  _opts?: { reducedMotion?: boolean; quality?: 'high' | 'low' },
): Renderer {
  return {
    reset() {}, apply() {}, setOverlay() {}, setOptions() {}, frame() {}, resize() {},
    screenToTile: () => null, tileToScreen: () => ({ x: 0, y: 0, size: 0 }), busy: () => false, dispose() {},
  };
}

export function createTitleScene(
  _canvas: HTMLCanvasElement,
  _opts?: { reducedMotion?: boolean; quality?: 'high' | 'low' },
): TitleScene {
  return { frame() {}, resize() {}, dispose() {} };
}
