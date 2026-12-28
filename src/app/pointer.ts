/** Mouse and finger on the board, turned into clicks, taps, swipes and holds on tiles. */
import type { Dir, Vec } from '../core/index';
import { swipe } from './input';

const HOLD_MS = 420;

export interface PointerHost {
  tileAt(x: number, y: number): Vec | null;
  /** Mouse. `turn` for the right button. */
  click(v: Vec, turn: boolean): void;
  /** A finger came down and up again, perhaps after a swipe. */
  tap(v: Vec | null, swiped: Dir | null): void;
  /** A finger rests on a tile. */
  hold(v: Vec): void;
  /** The mouse moved to another tile, or off the board. */
  pointAt(v: Vec | null): void;
}

export function listenToPointer(board: HTMLElement, host: PointerHost): void {
  let press: { id: number; x: number; y: number; at: number; held: boolean; timer: number } | null = null;
  const tile = (e: PointerEvent): Vec | null => host.tileAt(e.clientX, e.clientY);
  const cancel = (): void => { if (press) clearTimeout(press.timer); press = null; };
  board.addEventListener('contextmenu', (e) => e.preventDefault());
  board.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary) { cancel(); return; }
    const v = tile(e);
    if (e.pointerType !== 'touch') {
      if (v && (e.button === 0 || e.button === 2)) host.click(v, e.button === 2);
      return;
    }
    cancel();
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, held: false, timer: 0 };
    p.timer = window.setTimeout(() => { p.held = true; if (v) host.hold(v); }, HOLD_MS);
    press = p;
    board.setPointerCapture(e.pointerId);
  });
  board.addEventListener('pointerup', (e) => {
    const p = press;
    if (!p || p.id !== e.pointerId) return;
    cancel();
    // On a busy page the timer may run out although the finger was lifted in time: what counts is when it was lifted.
    if (!p.held || e.timeStamp - p.at < HOLD_MS) host.tap(tile(e), swipe(e.clientX - p.x, e.clientY - p.y));
  });
  board.addEventListener('pointercancel', cancel);
  board.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') host.pointAt(tile(e));
    else if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) clearTimeout(press.timer);
  });
  board.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') host.pointAt(null); });
}
