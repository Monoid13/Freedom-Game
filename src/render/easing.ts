export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const outCubic = (t: number): number => 1 - (1 - t) ** 3;
export const outQuint = (t: number): number => 1 - (1 - t) ** 5;
export const inOut = (t: number): number => t * t * (3 - 2 * t);
export const outBack = (t: number): number => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
/** 0 at both ends, 1 in the middle. */
export const arc = (t: number): number => 4 * t * (1 - t);
/** When a lunge is at full reach, as a share of its length: the moment to land the blow. */
export const REACH = 0.34;
/** Lunge profile: small pull back, sharp thrust, a held moment at full reach, settle. Returns roughly -0.25..1. */
export function thrust(t: number): number {
  if (t <= 0 || t >= 1) return 0;
  if (t < 0.18) return -0.25 * Math.sin((t / 0.18) * Math.PI * 0.5);
  if (t < REACH) return lerp(-0.25, 1, inOut((t - 0.18) / (REACH - 0.18)));
  if (t < 0.48) return 1;
  return 1 - inOut((t - 0.48) / 0.52);
}
/** Thrown back at once, then drawn home: 1 at the blow, 0 when it is over. */
export const recoil = (t: number): number => (t < 0 || t >= 1 ? 0 : (1 - t) * (1 - t));
/** Frame-rate independent approach factor. */
export const approach = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** Shortest signed turn from a to b in radians. */
export function turn(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
