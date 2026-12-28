/**
 * The screen state machine. A stack: the bottom entry is where the player "is", entries above it are
 * things opened on top (pause, settings, codex) that always return to exactly where they came from.
 */
export type Screen =
  | 'title' | 'offer' | 'lantern' | 'stations' | 'play' | 'boon' | 'path' | 'shrine' | 'summary' | 'replay'
  | 'solved' | 'fallen' | 'keys' | 'carry' | 'pause' | 'settings' | 'codex' | 'records' | 'credits' | 'confirm';

/** Which screens may replace the bottom one. */
const NEXT: Record<string, readonly Screen[]> = {
  title: ['offer', 'lantern', 'stations', 'play', 'boon', 'path', 'shrine', 'summary'],
  offer: ['title', 'play'],
  lantern: ['title', 'play'],
  stations: ['title', 'play'],
  play: ['title', 'stations', 'play', 'boon', 'path', 'shrine', 'summary'],
  boon: ['title', 'play', 'path', 'shrine', 'summary'],
  path: ['title', 'play', 'boon', 'shrine', 'summary'],
  shrine: ['title', 'play', 'boon', 'path', 'summary'],
  summary: ['title', 'lantern', 'play', 'replay'],
  replay: ['summary'],
};

/** Which screens may be opened on top of which. */
const OVER: Record<Screen, readonly Screen[]> = {
  title: ['settings', 'codex', 'records', 'credits', 'confirm'],
  offer: ['confirm'],
  lantern: ['confirm', 'records'],
  stations: [],
  play: ['pause', 'confirm', 'solved', 'fallen'],
  solved: [],
  fallen: [],
  boon: ['pause', 'confirm'],
  path: ['pause', 'confirm'],
  shrine: ['pause', 'confirm'],
  summary: ['records', 'codex'],
  replay: [],
  pause: ['settings', 'codex', 'confirm'],
  settings: ['confirm', 'keys', 'carry'],
  keys: [],
  carry: ['confirm'],
  codex: [],
  records: [],
  credits: [],
  confirm: [],
};

export type Stack = readonly Screen[];

export const top = (stack: Stack): Screen => stack[stack.length - 1] ?? 'title';
export const base = (stack: Stack): Screen => stack[0] ?? 'title';
export const canGo = (stack: Stack, to: Screen): boolean => (NEXT[base(stack)] ?? []).includes(to);
export const canOpen = (stack: Stack, to: Screen): boolean => OVER[top(stack)].includes(to);

/** Replace everything with one screen. Throws on a transition that is not in the table: it is a bug. */
export function go(stack: Stack, to: Screen): Stack {
  if (!canGo(stack, to)) throw new Error(`screens: ${base(stack)} cannot go to ${to}`);
  return [to];
}

export function open(stack: Stack, to: Screen): Stack {
  if (!canOpen(stack, to)) throw new Error(`screens: ${to} cannot open over ${top(stack)}`);
  return [...stack, to];
}

/** Close the topmost overlay. The bottom screen never closes. */
export const back = (stack: Stack): Stack => (stack.length > 1 ? stack.slice(0, -1) : stack);
