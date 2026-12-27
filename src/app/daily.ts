import type { GameState, LanternId } from '../core/index';
import { LANTERN_IDS, type RunRecord } from './profile';

/** The daily turns over at midnight UTC for everyone. */
export const utcDay = (now: Date): string => now.toISOString().slice(0, 10);
export const dailySeed = (day: string): string => `daily-${day}`;

export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Everyone carries the same lantern on the same day, unlocked or not. */
export const dailyLantern = (day: string): LanternId => LANTERN_IDS[hash(dailySeed(day)) % LANTERN_IDS.length]!;

const SYLLABLES = ['ash', 'bell', 'cor', 'dusk', 'el', 'fen', 'gall', 'hark', 'ivy', 'kel', 'lum', 'mor', 'nave', 'oss', 'pyx', 'rood', 'sext', 'tal', 'umb', 'vesp'];
/** Seeds are words, so they can be read aloud. */
export function randomSeed(random: () => number): string {
  const pick = (): string => SYLLABLES[Math.floor(random() * SYLLABLES.length)]!;
  return `${pick()}${pick()}-${pick()}${pick()}-${Math.floor(random() * 90 + 10)}`;
}

/** Custom seeds: trimmed, case-insensitive, short enough to share. */
export const cleanSeed = (text: string): string => text.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 32);

export function score(state: GameState): number {
  const { stats, floor, vigil, phase } = state;
  const won = phase === 'won';
  const raw = floor.index * 100 + stats.kills * 10 + stats.braziersLit * 5 + (won ? 1000 + Math.max(0, 800 - stats.turns) : 0);
  return Math.round(raw * (1 + vigil * 0.1));
}

/** Plain text on purpose: it must survive being pasted anywhere. */
export function shareText(r: RunRecord, day: string | null, names: { lantern: string; killer: string | null }): string {
  const depth = Array.from({ length: 12 }, (_, i) => (i < r.floor - (r.won ? 0 : 1) ? '#' : i === r.floor - 1 ? 'x' : '.')).join('');
  const fate = r.won ? (r.ending === 'dusk' ? 'let the light go' : 'raised the sun') : r.left ? `turned back on floor ${r.floor}`
    : `fell on floor ${r.floor}${names.killer ? ` to ${names.killer}` : ''}`;
  return [
    `Vesperstone ${day ? `daily ${day}` : `seed ${r.seed}`}`,
    `[${depth}] ${fate}`,
    `${names.lantern} lantern, vigil ${r.vigil}, ${r.turns} turns, ${r.kills} kills, score ${r.score}`,
  ].join('\n');
}
