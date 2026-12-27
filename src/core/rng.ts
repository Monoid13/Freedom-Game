/** Deterministic random numbers. Every consumer has its own stream, so one choice never reshuffles another. */
export interface Rng { state: number }

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Independent stream for a named purpose. */
export const stream = (seed: string, ...labels: (string | number)[]): Rng => ({ state: hash(`${seed}/${labels.join('/')}`) });

export function next(r: Rng): number {
  r.state = (r.state + 0x6d2b79f5) >>> 0;
  let t = r.state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const int = (r: Rng, n: number): number => Math.floor(next(r) * n);
export const chance = (r: Rng, p: number): boolean => next(r) < p;
export const pick = <T>(r: Rng, list: readonly T[]): T => list[int(r, list.length)]!;

export function shuffle<T>(r: Rng, list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(r, i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function weighted<T>(r: Rng, items: readonly (readonly [T, number])[]): T {
  let roll = next(r) * items.reduce((sum, [, w]) => sum + w, 0);
  for (const [item, w] of items) { roll -= w; if (roll < 0) return item; }
  return items[items.length - 1]![0];
}
