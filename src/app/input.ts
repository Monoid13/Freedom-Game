/** Raw devices in, plain intents out. No game rules here. */
import type { Dir } from '../core/index';

export type Intent =
  | { type: 'dir'; dir: Dir; turn: boolean }
  | { type: 'shutter' } | { type: 'wait' } | { type: 'confirm' } | { type: 'back' } | { type: 'look' } | { type: 'turnMode' }
  | { type: 'tool'; slot: number } | { type: 'nextTool' } | { type: 'menu' };

const KEYS: Record<string, Intent> = {
  ArrowUp: { type: 'dir', dir: 0, turn: false }, ArrowRight: { type: 'dir', dir: 1, turn: false },
  ArrowDown: { type: 'dir', dir: 2, turn: false }, ArrowLeft: { type: 'dir', dir: 3, turn: false },
  KeyW: { type: 'dir', dir: 0, turn: false }, KeyD: { type: 'dir', dir: 1, turn: false },
  KeyS: { type: 'dir', dir: 2, turn: false }, KeyA: { type: 'dir', dir: 3, turn: false },
  KeyF: { type: 'shutter' }, Space: { type: 'wait' }, Period: { type: 'wait' }, KeyX: { type: 'look' }, KeyT: { type: 'turnMode' },
  Digit1: { type: 'tool', slot: 0 }, Digit2: { type: 'tool', slot: 1 }, Digit3: { type: 'tool', slot: 2 },
  Numpad1: { type: 'tool', slot: 0 }, Numpad2: { type: 'tool', slot: 1 }, Numpad3: { type: 'tool', slot: 2 },
  Enter: { type: 'confirm' }, NumpadEnter: { type: 'confirm' }, Escape: { type: 'back' }, Backspace: { type: 'back' }, KeyP: { type: 'menu' },
};

export type KeyLike = Pick<KeyboardEvent, 'code' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>;
/** Physical key positions, so WASD works on any layout. Browser shortcuts are left alone. */
export function keyIntent(e: KeyLike): Intent | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const intent = KEYS[e.code];
  if (!intent) return null;
  return intent.type === 'dir' ? { ...intent, turn: e.shiftKey } : intent;
}

/** A finished drag, or null when it was too short to mean anything. */
export function swipe(dx: number, dy: number, min = 24): Dir | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < min) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 1 : 3;
  return dy > 0 ? 2 : 0;
}

export interface PadLike { buttons: readonly { pressed: boolean }[]; axes: readonly number[] }
const REPEAT_FIRST = 320;
const REPEAT_NEXT = 170;

/** Turns the polled state of a standard gamepad into presses, with key-like repeat for directions. */
export class PadReader {
  private held = new Set<number>();
  private dir: Dir | null = null;
  private repeatAt = 0;

  read(pad: PadLike | null, now: number): Intent[] {
    if (!pad) { this.held.clear(); this.dir = null; return []; }
    const out: Intent[] = [];
    const down = (i: number): boolean => pad.buttons[i]?.pressed ?? false;
    const [x = 0, y = 0] = pad.axes;
    let dir: Dir | null = down(12) ? 0 : down(15) ? 1 : down(13) ? 2 : down(14) ? 3 : null;
    if (dir === null && Math.max(Math.abs(x), Math.abs(y)) > 0.55) dir = Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 3) : y > 0 ? 2 : 0;
    if (dir !== null && (dir !== this.dir || now >= this.repeatAt)) {
      this.repeatAt = now + (dir !== this.dir ? REPEAT_FIRST : REPEAT_NEXT);
      out.push({ type: 'dir', dir, turn: down(4) });
    }
    this.dir = dir;
    const map: [number, Intent][] = [
      [0, { type: 'confirm' }], [1, { type: 'back' }], [2, { type: 'shutter' }], [3, { type: 'look' }], [5, { type: 'nextTool' }], [9, { type: 'menu' }],
    ];
    for (const [i, intent] of map) {
      if (down(i) && !this.held.has(i)) out.push(intent);
      if (down(i)) this.held.add(i); else this.held.delete(i);
    }
    return out;
  }
}
