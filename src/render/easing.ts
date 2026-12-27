export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const outCubic = (t: number): number => 1 - (1 - t) ** 3;
export const outQuint = (t: number): number => 1 - (1 - t) ** 5;
export const inOut = (t: number): number => t * t * (3 - 2 * t);
export const outBack = (t: number): number => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
/** 0 at both ends, 1 in the middle. */
export const arc = (t: number): number => 4 * t * (1 - t);
/** Lunge profile: small pull back, sharp thrust, settle. Returns roughly -0.25..1. */
export function thrust(t: number): number {
  if (t <= 0 || t >= 1) return 0;
  if (t < 0.28) return -0.25 * Math.sin((t / 0.28) * Math.PI * 0.5);
  if (t < 0.48) return lerp(-0.25, 1, inOut((t - 0.28) / 0.2));
  return 1 - inOut((t - 0.48) / 0.52);
}
/** Frame-rate independent approach factor. */
export const approach = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** Shortest signed turn from a to b in radians. */
export function turn(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
