import './ui/style.css';
import './ui/icons-things';
import { App } from './app/app';
import { goOffline } from './app/offline';
import type { Action } from './core/index';
import type { Saying } from './ui/hud';

const app = new App(document.querySelector<HTMLElement>('#app')!);
goOffline();

declare global {
  interface Window {
    /** A small window onto the running game, for tests and the curious. */
    __vesper: { readonly state: unknown; readonly screen: string; readonly settled: boolean; readonly ready: boolean; dispatch(action: Action): boolean; say(f: Saying, hint: string | null): void; tile(x: number, y: number): { x: number; y: number; size: number } | null };
  }
}
window.__vesper = {
  get state() { return app.state; },
  get screen() { return app.screen; },
  get settled() { return app.settled; },
  get ready() { return app.ready; },
  tile: (x, y) => app.tile(x, y),
  dispatch: (action) => app.dispatch(action),
  say: (f, hint) => app.say(f, hint),
};
