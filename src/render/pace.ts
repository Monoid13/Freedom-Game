/** How finely a full-screen scene is drawn. It starts coarse, while it is still fading in, and is refined if that was easy. */
const FULL_BELOW = 24;
const MIDDLE_BELOW = 60;
/** Frames that are timed. The first ones also carry the uploads and the driver's compiling, so the best of them counts. */
const SAMPLES = 5;

/** What a frame can add to a fade at most, in milliseconds: a hitch must not make it jump. */
export const SLOWEST = 200;

let slow = false;
/** Has a scene of this visit shown that the device cannot fill the screen in time? */
export const looksSlow = (): boolean => slow;

export class Pace {
  /** Factor for both sides of the picture. */
  scale = 0.5;
  private left = SAMPLES;
  private best = Infinity;

  /** Takes the time since the last drawn frame. True when `scale` has changed. */
  tell(gapMs: number): boolean {
    if (this.left <= 0) return false;
    if (gapMs > 0) this.best = Math.min(this.best, gapMs);
    if (--this.left > 0) return false;
    this.scale = this.best < FULL_BELOW ? 1 : this.best < MIDDLE_BELOW ? 0.7 : 0.5;
    slow = this.scale < 1;
    return this.scale !== 0.5;
  }
}

/** Opacity of a scene `ms` after its first frame. That frame can take long and already shows something. */
export function fadeIn(ms: number, over: number): number {
  const t = Math.min(1, 0.25 + ms / over);
  return t * t * (3 - 2 * t);
}
