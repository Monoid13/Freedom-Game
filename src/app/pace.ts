/** How much detail this device can draw, found out by watching it, and how often a picture is worth drawing. No clock, no page. */

export interface Detail { quality: 'high' | 'low'; dpr: number }

/** From the finest to the cheapest. A screen without extra pixels has none to give up. */
export function ladder(device: number): Detail[] {
  const fine = Math.min(device || 1, 2);
  return (['high', 'low'] as const).flatMap((quality) => (fine > 1 ? [{ quality, dpr: fine }, { quality, dpr: 1 }] : [{ quality, dpr: fine }]));
}

/** A picture is late when it takes longer than this: about 42 a second. */
const LATE = 24;
/** Frames in a verdict. A very slow device is judged on fewer, after this many milliseconds. */
const WINDOW = 40;
const WINDOW_MS = 2500;
const WINDOW_MIN = 8;
/** Pictures as late as this need no second look. */
const HOPELESS = 90;
/** Longer gaps are pauses, not frames. */
const PAUSE = 1000;
/** Milliseconds of smooth play before more detail is tried again. Doubled whenever that fails, so it cannot swing to and fro. */
const PATIENCE = 20_000;
const PATIENCE_MAX = 640_000;
/** Below this gain the detail was not to blame. */
const GAIN = 0.85;

const median = (list: readonly number[]): number => [...list].sort((a, b) => a - b)[list.length >> 1]!;

/** Walks down the ladder while frames come late, and back up once they have come in time for long enough. */
export class Governor {
  /** 0 is full detail. */
  level = 0;
  private gaps: number[] = [];
  private spent = 0;
  private smooth = 0;
  private patience = PATIENCE;
  /** The present level is an attempt at more detail. */
  private trying = false;
  /** Where the present way down began, and how slow it was there. */
  private fell: { level: number; gap: number } | null = null;
  /** Some devices never draw faster than a fixed pace, whatever is drawn (a phone that saves power). That is then normal. */
  private usual = 0;

  /** The deepest level there is. */
  constructor(private last: number) {}

  /** Tell the time between two pictures drawn one right after the other, less any rest between them. True when the level has changed. */
  frame(gap: number): boolean {
    if (gap <= 0 || gap > PAUSE) return false;
    this.gaps.push(gap);
    this.spent += gap;
    const { length } = this.gaps;
    if (length < WINDOW && (length < WINDOW_MIN || (this.spent < WINDOW_MS && (this.level === this.last || !this.gaps.every((g) => g > HOPELESS))))) return false;
    const typical = median(this.gaps);
    const { spent } = this;
    this.gaps = [];
    this.spent = 0;
    return typical > Math.max(LATE, this.usual * 1.3) ? this.late(typical) : this.fine(spent);
  }

  private late(gap: number): boolean {
    this.smooth = 0;
    if (this.trying) {
      this.trying = false;
      this.patience = Math.min(PATIENCE_MAX, this.patience * 2);
    }
    if (this.level < this.last) {
      this.fell ??= { level: this.level, gap };
      this.level++;
      return true;
    }
    const from = this.fell;
    this.fell = null;
    if (!from || gap < from.gap * GAIN) return false;
    this.usual = gap;
    this.level = from.level;
    return true;
  }

  private fine(spent: number): boolean {
    this.fell = null;
    this.smooth += spent;
    if (this.trying && this.smooth >= PATIENCE / 2) this.trying = false;
    if (this.level === 0 || this.smooth < this.patience) return false;
    this.smooth = 0;
    this.trying = true;
    this.level--;
    return true;
  }
}

/** Every frame the screen offers, up to about 90 a second. */
export const FULL = 11;

export interface Moment {
  /** Something is moving, or the scene is still appearing. */
  busy: boolean;
  /** A dialog lies over the scene. */
  covered: boolean;
  /** A picture instead of the board: the title or an ending. */
  picture: boolean;
  reduced: boolean;
  /** Milliseconds since anything was done or changed. */
  quiet: number;
}

/** The least time between two pictures. Flames and breath need far fewer than a blow does, and a phone's battery notices. */
export function interval(m: Moment): number {
  if (m.busy) return FULL;
  if (m.covered) return m.picture ? 330 : 66;
  if (m.reduced && m.picture) return 330;
  if (m.quiet < 1500 && !m.picture) return FULL;
  if (m.reduced) return 100;
  return m.quiet < 20_000 ? 33 : 62;
}

/** Screens offer frames on a grid of their own: one that comes a little early is taken. */
export const due = (since: number, rest: number): boolean => since >= rest - Math.min(4, rest / 5);
