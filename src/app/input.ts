/** Raw devices in, plain intents out. No game rules here. */
import type { Dir } from '../core/index';

export type Intent =
  | { type: 'dir'; dir: Dir; turn: boolean }
  | { type: 'shutter' } | { type: 'wait' } | { type: 'confirm' } | { type: 'back' } | { type: 'look' } | { type: 'turnMode' }
  | { type: 'tool'; slot: number } | { type: 'nextTool' } | { type: 'menu' } | { type: 'undo' } | { type: 'restart' } | { type: 'help' };

/** Keys that always work, so that nobody can lock themselves out. */
const FIXED: Record<string, Intent> = {
  ArrowUp: { type: 'dir', dir: 0, turn: false }, ArrowRight: { type: 'dir', dir: 1, turn: false },
  ArrowDown: { type: 'dir', dir: 2, turn: false }, ArrowLeft: { type: 'dir', dir: 3, turn: false },
  Numpad1: { type: 'tool', slot: 0 }, Numpad2: { type: 'tool', slot: 1 }, Numpad3: { type: 'tool', slot: 2 },
  Enter: { type: 'confirm' }, NumpadEnter: { type: 'confirm' }, Escape: { type: 'back' }, Backspace: { type: 'back' },
};

/** What a player may put on another key. The order is the order of the list in the settings. */
export const COMMANDS = {
  north: { name: 'Step north', code: 'KeyW', intent: { type: 'dir', dir: 0, turn: false } },
  west: { name: 'Step west', code: 'KeyA', intent: { type: 'dir', dir: 3, turn: false } },
  south: { name: 'Step south', code: 'KeyS', intent: { type: 'dir', dir: 2, turn: false } },
  east: { name: 'Step east', code: 'KeyD', intent: { type: 'dir', dir: 1, turn: false } },
  shutter: { name: 'Shutter', code: 'KeyF', intent: { type: 'shutter' } },
  wait: { name: 'Wait', code: 'Space', intent: { type: 'wait' } },
  turn: { name: 'Turn, then a direction', code: 'KeyT', intent: { type: 'turnMode' } },
  look: { name: 'Look around', code: 'KeyX', intent: { type: 'look' } },
  tool1: { name: 'First tool', code: 'Digit1', intent: { type: 'tool', slot: 0 } },
  tool2: { name: 'Second tool', code: 'Digit2', intent: { type: 'tool', slot: 1 } },
  tool3: { name: 'Third tool', code: 'Digit3', intent: { type: 'tool', slot: 2 } },
  undo: { name: 'Undo, in a station', code: 'KeyZ', intent: { type: 'undo' } },
  restart: { name: 'Start a station again', code: 'KeyR', intent: { type: 'restart' } },
  help: { name: 'Show a step, in a station', code: 'KeyH', intent: { type: 'help' } },
  menu: { name: 'Menu', code: 'KeyP', intent: { type: 'menu' } },
} as const satisfies Record<string, { name: string; code: string; intent: Intent }>;
export type CommandId = keyof typeof COMMANDS;
export const COMMAND_IDS = Object.keys(COMMANDS) as CommandId[];

/** A physical key, and what is printed on it as far as the browser could tell. */
export interface KeyCap { code: string; label: string }
export type KeyChoice = Partial<Record<CommandId, KeyCap>>;

const plain = (code: string): string => code.replace(/^(Key|Digit)/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
export const keyFor = (keys: KeyChoice, id: CommandId): KeyCap => keys[id] ?? { code: COMMANDS[id].code, label: plain(COMMANDS[id].code) };

/** Keys that keep their meaning everywhere and cannot be given to a command. */
export const canBind = (e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean =>
  !!e.code && !(e.code in FIXED) && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(Shift|Control|Alt|Meta|Tab|CapsLock|F\d+)/.test(e.code);

export function capOf(e: Pick<KeyboardEvent, 'code' | 'key'>): KeyCap {
  return { code: e.code, label: e.key.length === 1 && e.key.trim() ? e.key.toUpperCase() : plain(e.code) };
}

/** Give a command another key. Whoever had that key takes the old one, so every command always has exactly one. */
export function bind(keys: KeyChoice, id: CommandId, cap: KeyCap): KeyChoice {
  const old = keyFor(keys, id);
  const owner = COMMAND_IDS.find((c) => c !== id && keyFor(keys, c).code === cap.code);
  return { ...keys, [id]: cap, ...(owner ? { [owner]: old } : {}) };
}

/** Whatever was stored, as long as no two commands share a key. */
export function readKeys(v: unknown): KeyChoice {
  if (typeof v !== 'object' || v === null) return {};
  const out: KeyChoice = {};
  for (const id of COMMAND_IDS) {
    const k = (v as Record<string, unknown>)[id] as Partial<KeyCap> | undefined;
    if (typeof k?.code === 'string' && typeof k.label === 'string' && k.label.length <= 16 && canBind({ code: k.code, ctrlKey: false, metaKey: false, altKey: false })) out[id] = { code: k.code, label: k.label };
  }
  return new Set(COMMAND_IDS.map((id) => keyFor(out, id).code)).size === COMMAND_IDS.length ? out : {};
}

export type KeyLike = Pick<KeyboardEvent, 'code' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>;
/** Physical key positions, so the default letters work on any layout. Browser shortcuts are left alone. */
export function keyIntent(e: KeyLike, keys: KeyChoice = {}): Intent | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const id = COMMAND_IDS.find((c) => keyFor(keys, c).code === e.code);
  const intent: Intent | undefined = FIXED[e.code] ?? (id && COMMANDS[id].intent);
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
/** The most that one look can add to how long a direction was held. In a hitch nobody saw whether it was let go. */
const LOOK_MOST = 100;

/** Turns the polled state of a standard gamepad into presses, with key-like repeat for directions. */
export class PadReader {
  private held = new Set<number>();
  private dir: Dir | null = null;
  /** Milliseconds of holding until the next press. */
  private wait = 0;
  private last = 0;

  read(pad: PadLike | null, now: number): Intent[] {
    this.wait -= Math.min(LOOK_MOST, now - this.last);
    this.last = now;
    if (!pad) { this.held.clear(); this.dir = null; return []; }
    const out: Intent[] = [];
    const down = (i: number): boolean => pad.buttons[i]?.pressed ?? false;
    const [x = 0, y = 0] = pad.axes;
    let dir: Dir | null = down(12) ? 0 : down(15) ? 1 : down(13) ? 2 : down(14) ? 3 : null;
    if (dir === null && Math.max(Math.abs(x), Math.abs(y)) > 0.55) dir = Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 3) : y > 0 ? 2 : 0;
    if (dir !== null && (dir !== this.dir || this.wait <= 0)) {
      this.wait = dir !== this.dir ? REPEAT_FIRST : REPEAT_NEXT;
      out.push({ type: 'dir', dir, turn: down(4) });
    }
    this.dir = dir;
    const map: [number, Intent][] = [
      [0, { type: 'confirm' }], [1, { type: 'back' }], [2, { type: 'shutter' }], [3, { type: 'look' }], [5, { type: 'nextTool' }], [8, { type: 'undo' }], [9, { type: 'menu' }],
    ];
    for (const [i, intent] of map) {
      if (down(i) && !this.held.has(i)) out.push(intent);
      if (down(i)) this.held.add(i); else this.held.delete(i);
    }
    return out;
  }
}
