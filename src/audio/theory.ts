/** Pure music planning: which notes, when. Everything here is deterministic and testable. */
import type { MusicScene } from './types';

/** Semitones of a seven-note mode. */
export type Mode = readonly number[];

export const MODES = {
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
  ionian: [0, 2, 4, 5, 7, 9, 11],
} as const satisfies Record<string, Mode>;

export type LayerId = 'drone' | 'pad' | 'choir' | 'bell' | 'drop' | 'pulse' | 'drum' | 'gong';

export interface Score {
  root: number; // midi
  mode: Mode;
  bpm: number;
  /** Scale degrees (0 = tonic) of each bar's chord; the list loops. */
  progression: readonly number[];
  /** Layer -> [intensity at which it enters, level]. */
  layers: Partial<Record<LayerId, readonly [number, number]>>;
  /** Chance that a bar without the motif still gets a few notes. */
  chatter: number;
}

/** Steps are eighths, eight to a bar. */
export const STEPS = 8;

/** The lamplighter's theme, in scale degrees: a rise that falls back short of home. [step, degree] over two bars. */
export const MOTIF: readonly (readonly [number, number])[] = [[0, 0], [2, 4], [5, 3], [8, 2], [10, 4], [13, 1]];

export const SCORES: Record<MusicScene, Score> = {
  title: {
    root: 50, mode: MODES.dorian, bpm: 54, progression: [0, 3, 6, 0, 5, 3, 4, 4], chatter: 0.35,
    layers: { drone: [0, 0.8], pad: [0, 1], choir: [0.2, 0.75], bell: [0, 0.9] },
  },
  cloister: {
    root: 50, mode: MODES.aeolian, bpm: 60, progression: [0, 5, 3, 0, 5, 2, 6, 4], chatter: 0.4,
    layers: { drone: [0, 0.9], pad: [0, 0.9], bell: [0.05, 0.85], choir: [0.35, 0.9], pulse: [0.55, 0.7], drum: [0.75, 0.7] },
  },
  cistern: {
    root: 54, mode: MODES.dorian, bpm: 56, progression: [0, 6, 3, 0, 2, 6, 3, 4], chatter: 0.65,
    layers: { drone: [0, 0.8], pad: [0, 0.85], drop: [0, 0.9], bell: [0.25, 0.5], choir: [0.4, 0.8], pulse: [0.55, 0.65], drum: [0.8, 0.6] },
  },
  undersun: {
    root: 48, mode: MODES.phrygian, bpm: 64, progression: [0, 1, 0, 6, 0, 5, 1, 0], chatter: 0.3,
    layers: { drone: [0, 1.1], choir: [0, 0.85], gong: [0, 0.7], bell: [0.2, 0.55], pad: [0.3, 0.6], pulse: [0.45, 0.8], drum: [0.65, 0.9] },
  },
  boss: {
    root: 50, mode: MODES.harmonic, bpm: 92, progression: [0, 0, 5, 4, 0, 3, 5, 4], chatter: 0.5,
    layers: { drone: [0, 0.9], choir: [0, 1], pulse: [0, 0.95], drum: [0, 1], gong: [0.3, 0.8], bell: [0.45, 0.75], pad: [0.2, 0.55] },
  },
  dead: {
    root: 45, mode: MODES.aeolian, bpm: 44, progression: [0, 5, 3, 0], chatter: 0.12,
    layers: { drone: [0, 0.9], pad: [0, 0.6], bell: [0, 0.8] },
  },
  won: {
    root: 50, mode: MODES.ionian, bpm: 60, progression: [0, 3, 5, 4, 0, 3, 1, 4], chatter: 0.6,
    layers: { drone: [0, 0.6], pad: [0, 1], choir: [0, 1], bell: [0, 1] },
  },
};

export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Midi note of a scale degree; degrees run on past the octave in both directions. */
export function degree(score: Score, d: number, octave = 0): number {
  const n = score.mode.length;
  const o = Math.floor(d / n);
  return score.root + score.mode[d - o * n]! + 12 * (o + octave);
}

/** The triad on a degree, as scale degrees. */
export const triad = (d: number): [number, number, number] => [d, d + 2, d + 4];

const LOW = 50;
const HIGH = 74;

/** Voice a triad close to where the last chord was, so that pads move by step and not by leap. */
export function voiceLead(score: Score, d: number, previous: readonly number[] | null): number[] {
  const pcs = triad(d).map((x) => degree(score, x) % 12);
  let best: number[] = [];
  let bestCost = Infinity;
  for (let inv = 0; inv < 3; inv++) {
    for (let base = LOW; base < LOW + 14; base++) {
      if (base % 12 !== pcs[inv]) continue;
      const v = [base];
      for (let k = 1; k < 3; k++) {
        let n = v[k - 1]! + 1;
        while (n % 12 !== pcs[(inv + k) % 3]) n++;
        v.push(n);
      }
      if (v[2]! > HIGH) continue;
      const cost = previous ? v.reduce((s, n, i) => s + Math.abs(n - previous[i]!), 0) : Math.abs(v[0]! - 55);
      if (cost < bestCost) { bestCost = cost; best = v; }
    }
  }
  return best;
}

export interface Note { step: number; midi: number; velocity: number }
export interface Bar { chord: number[]; bass: number; melody: Note[] }

/** Plan one bar. `random` returns 0..1 and is only used for ornaments, never for harmony. */
export function planBar(score: Score, index: number, previous: readonly number[] | null, random: () => number): Bar {
  const d = score.progression[index % score.progression.length]!;
  const chord = voiceLead(score, d, previous);
  const phrase = index % 4;
  const melody: Note[] = [];
  const second = Math.floor(index / 4) % 2 === 1;
  if (phrase < 2) {
    // The theme, a third higher every other time round, but always landing on the bar's own harmony.
    for (const [step, deg] of MOTIF) {
      if (Math.floor(step / STEPS) !== phrase) continue;
      const local = step % STEPS;
      const raw = deg + (second ? 2 : 0);
      const target = local === 0 ? nearestChordDegree(raw, d) : raw;
      melody.push({ step: local, midi: degree(score, target, 1), velocity: local === 0 ? 0.9 : 0.62 });
    }
  } else {
    const tones = triad(d);
    for (const step of [0, 3, 4, 6]) {
      if (random() > score.chatter * (step === 0 ? 1.2 : 0.7)) continue;
      const pick = tones[Math.floor(random() * 3)]!;
      melody.push({ step, midi: degree(score, pick % 7, random() < 0.3 ? 2 : 1), velocity: 0.35 + random() * 0.25 });
    }
  }
  return { chord, bass: lowBass(score, d), melody };
}

function nearestChordDegree(raw: number, d: number): number {
  let best = raw;
  let cost = 99;
  for (const t of triad(d)) {
    for (const o of [-7, 0, 7]) {
      const c = Math.abs(t + o - raw);
      if (c < cost) { cost = c; best = t + o; }
    }
  }
  return best;
}

function lowBass(score: Score, d: number): number {
  let n = degree(score, d, -1);
  while (n > 45) n -= 12;
  while (n < 33) n += 12;
  return n;
}

/** Level of a layer for an intensity: fades in over 0.15 above its entry point. */
export function layerLevel(score: Score, id: LayerId, intensity: number): number {
  const l = score.layers[id];
  if (!l) return 0;
  const [enter, level] = l;
  if (enter <= 0) return level;
  return level * Math.min(1, Math.max(0, (intensity - enter) / 0.15));
}
