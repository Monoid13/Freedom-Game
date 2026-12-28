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
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
} as const satisfies Record<string, Mode>;

export type LayerId = 'drone' | 'pad' | 'choir' | 'bell' | 'drop' | 'pulse' | 'drum' | 'gong';

/** How an eight-bar section is dressed: a factor for each layer, 1 when not named. */
type Texture = Partial<Record<LayerId, number>>;
const FULL: Texture = {};
const THIN: Texture = { choir: 0, pad: 0.7, drum: 0.6 };
const VOICES: Texture = { choir: 1.15, bell: 0.75, drop: 0.7, pad: 0.85 };
const BARE: Texture = { pad: 0, choir: 0.35, bell: 1.1, pulse: 0.7 };

/** Two bars of melody as [step, degree]. */
type Cell = readonly (readonly [number, number])[];

/** Steps are eighths, eight to a bar. */
export const STEPS = 8;

/** Everything sung in the game grows out of the lamplighter's theme: a rise that falls back short of home. */
export const CELLS = {
  theme: [[0, 0], [2, 4], [5, 3], [8, 2], [10, 4], [13, 1]],
  /** The same theme, at last allowed to reach home. Kept for the two endings. */
  home: [[0, 0], [2, 4], [5, 3], [8, 2], [10, 1], [13, 0]],
  answer: [[0, 4], [3, 3], [6, 2], [8, 1], [11, 2]],
  climb: [[0, 2], [2, 3], [4, 4], [8, 6], [11, 5], [14, 4]],
  fall: [[0, 7], [4, 6], [6, 5], [8, 4], [12, 2]],
  far: [[0, 4], [8, 3]],
  echo: [[3, 0], [5, 4], [11, 2]],
  ripple: [[0, 0], [1, 2], [2, 4], [5, 6], [8, 4], [9, 2], [12, 1]],
  chant: [[0, 0], [4, 1], [6, 0], [8, 0], [12, -1]],
  grind: [[0, 0], [3, 1], [4, 2], [6, 1], [8, 0], [11, -1], [12, 0]],
  spiral: [[0, 4], [1, 5], [2, 4], [4, 2], [8, 3], [9, 4], [10, 3], [12, 1]],
  /** A few notes of the chord, different each time. */
  air: [],
  rest: [],
} as const satisfies Record<string, Cell>;
type CellId = keyof typeof CELLS;

export interface Section {
  /** Scale degree of each of the eight bars' chords. */
  chords: readonly number[];
  /** Four cells of two bars. A number after the name moves it by that many degrees. */
  song: readonly (CellId | readonly [CellId, number])[];
  texture: Texture;
}

export interface Score {
  root: number; // midi
  mode: Mode;
  bpm: number;
  /** The form: played in order, then again from the start. */
  form: readonly Section[];
  /** Layer -> [intensity at which it enters, level]. */
  layers: Partial<Record<LayerId, readonly [number, number]>>;
  /** Decibels that bring the piece near its neighbours, so that no change of scene makes one reach for the volume. */
  level: number;
  /** Chance that a note of an `air` cell sounds. */
  chatter: number;
  /** The octave the tune sits in, over the root. */
  register?: 1 | 2;
}

const part = (chords: readonly number[], texture: Texture, ...song: Section['song'][number][]): Section => ({ chords, song, texture });

export const SCORES: Record<MusicScene, Score> = {
  title: {
    root: 50, mode: MODES.dorian, bpm: 54, level: 0, chatter: 0.45,
    form: [
      part([0, 3, 6, 0, 5, 3, 4, 4], FULL, 'theme', 'air', 'answer', 'rest'),
      part([0, 6, 3, 4, 0, 2, 3, 0], VOICES, 'climb', 'far', ['theme', 2], 'air'),
      part([5, 3, 0, 0, 5, 6, 0, 4], THIN, 'echo', 'rest', 'fall', 'air'),
    ],
    layers: { drone: [0, 0.8], pad: [0, 1], choir: [0, 0.6], bell: [0, 0.9] },
  },
  cloister: {
    root: 50, mode: MODES.aeolian, bpm: 60, level: 0.7, chatter: 0.5,
    form: [
      part([0, 5, 3, 0, 5, 2, 6, 4], FULL, 'theme', 'air', 'echo', 'rest'),
      part([0, 3, 5, 6, 0, 3, 4, 4], THIN, 'answer', 'rest', 'climb', 'air'),
      part([5, 6, 0, 0, 3, 5, 6, 0], VOICES, 'far', 'air', ['theme', 2], 'rest'),
      part([0, 0, 5, 5, 3, 3, 4, 0], BARE, 'rest', 'fall', 'air', 'answer'),
    ],
    layers: { drone: [0, 0.9], pad: [0, 0.8], bell: [0, 0.8], choir: [0.35, 0.9], pulse: [0.55, 0.7], drum: [0.75, 0.7] },
  },
  cistern: {
    root: 54, mode: MODES.dorian, bpm: 56, level: 1.3, chatter: 0.7,
    form: [
      part([0, 6, 3, 0, 2, 6, 3, 4], FULL, 'ripple', 'air', ['ripple', 2], 'rest'),
      part([3, 3, 0, 0, 6, 6, 3, 0], VOICES, 'far', 'air', 'theme', 'air'),
      part([0, 2, 3, 6, 0, 2, 4, 4], THIN, 'air', 'spiral', 'rest', 'echo'),
      part([0, 0, 3, 3, 6, 6, 0, 0], BARE, 'ripple', 'rest', 'fall', 'air'),
    ],
    layers: { drone: [0, 0.8], pad: [0, 0.85], drop: [0, 1.1], bell: [0.25, 0.5], choir: [0.4, 0.8], pulse: [0.55, 0.65], drum: [0.8, 0.6] },
  },
  undersun: {
    root: 48, mode: MODES.phrygian, bpm: 64, level: -0.5, chatter: 0.4, register: 2,
    form: [
      part([0, 1, 0, 6, 0, 5, 1, 0], VOICES, 'chant', 'rest', ['chant', 2], 'air'),
      part([0, 0, 1, 1, 5, 6, 0, 0], FULL, 'theme', 'air', 'rest', 'echo'),
      part([5, 5, 0, 0, 1, 1, 0, 0], BARE, 'far', 'chant', 'air', 'rest'),
      part([0, 6, 5, 1, 0, 6, 5, 0], THIN, 'fall', 'air', ['chant', 4], 'far'),
    ],
    layers: { drone: [0, 1.1], choir: [0, 0.7], gong: [0, 0.7], bell: [0, 0.75], pad: [0.3, 0.6], pulse: [0.45, 0.8], drum: [0.65, 0.9] },
  },
  boss: {
    root: 50, mode: MODES.harmonic, bpm: 92, level: -2, chatter: 0.55,
    form: [
      part([0, 0, 5, 4, 0, 3, 5, 4], FULL, 'grind', 'air', 'grind', ['echo', 2]),
      part([0, 5, 3, 4, 0, 5, 3, 4], VOICES, ['theme', 0], 'climb', ['theme', 2], 'air'),
      part([3, 3, 0, 0, 5, 5, 4, 4], THIN, 'spiral', 'rest', ['spiral', 2], 'air'),
      part([0, 0, 0, 0, 3, 0, 4, 4], { ...FULL, pad: 0, choir: 0.7 }, 'rest', ['grind', 2], 'fall', 'answer'),
      part([5, 5, 3, 3, 0, 4, 5, 4], FULL, ['climb', -2], 'far', 'air', 'grind'),
    ],
    layers: { drone: [0, 0.9], choir: [0, 1], pulse: [0, 0.95], drum: [0, 1], gong: [0.3, 0.8], bell: [0.45, 0.75], pad: [0.2, 0.55] },
  },
  dead: {
    root: 45, mode: MODES.aeolian, bpm: 44, level: 1.5, chatter: 0.25,
    form: [
      part([0, 5, 3, 0, 5, 6, 0, 0], FULL, ['theme', 0], 'rest', 'echo', 'air'),
      part([3, 3, 0, 0, 5, 4, 0, 0], BARE, 'far', 'air', 'answer', 'rest'),
      part([5, 5, 3, 3, 0, 6, 0, 0], THIN, 'air', 'fall', 'rest', 'echo'),
    ],
    layers: { drone: [0, 0.9], pad: [0, 0.6], bell: [0, 0.8] },
  },
  /** Dawn: everything is saved and nothing moves. Bright, full, and it goes round and round. */
  won: {
    root: 50, mode: MODES.ionian, bpm: 60, level: 0, chatter: 0.65,
    form: [
      part([0, 3, 5, 4, 0, 3, 4, 0], FULL, 'theme', 'climb', 'answer', 'home'),
      part([3, 4, 5, 5, 3, 4, 0, 0], VOICES, 'fall', 'air', ['theme', 2], 'home'),
      part([0, 4, 3, 0, 5, 3, 1, 4], THIN, 'air', 'echo', ['ripple', 2], 'far'),
      part([5, 4, 3, 0, 3, 4, 0, 0], FULL, ['answer', 2], 'air', 'spiral', 'home'),
    ],
    layers: { drone: [0, 0.6], pad: [0, 1], choir: [0, 1], bell: [0, 1] },
  },
  /** Dusk: slower and lower, with long rests. Night is allowed to be quiet. */
  dusk: {
    root: 50, mode: MODES.mixolydian, bpm: 50, level: 1.7, chatter: 0.4,
    form: [
      part([0, 0, 6, 3, 0, 0, 3, 0], THIN, 'home', 'rest', 'far', 'air'),
      part([3, 3, 0, 0, 6, 3, 0, 0], VOICES, 'answer', 'air', 'rest', 'home'),
      part([0, 4, 3, 3, 5, 3, 0, 0], BARE, 'echo', 'rest', 'fall', 'air'),
    ],
    layers: { drone: [0, 0.8], pad: [0, 0.95], choir: [0, 0.7], bell: [0, 0.85] },
  },
};

/** The section a bar belongs to. */
export const sectionOf = (score: Score, bar: number): Section => score.form[Math.floor(bar / 8) % score.form.length]!;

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
  const section = sectionOf(score, index);
  const local = index % 8;
  const d = section.chords[local]!;
  const chord = voiceLead(score, d, previous);
  const melody: Note[] = [];
  const line = section.song[local >> 1]!;
  const [id, shift] = typeof line === 'string' ? [line, 0] as const : line;
  if (id === 'air') {
    const tones = triad(d);
    for (const step of [0, 3, 4, 6]) {
      if (random() > score.chatter * (step === 0 ? 1.2 : 0.7)) continue;
      const pick = tones[Math.floor(random() * 3)]!;
      melody.push({ step, midi: degree(score, pick % 7, random() < 0.3 ? 2 : score.register ?? 1), velocity: 0.35 + random() * 0.25 });
    }
  } else {
    // Where the harmony thins out the tune climbs an octave: small bells, far off.
    const octave = section.texture === THIN ? 2 : score.register ?? 1;
    const notes: Cell = CELLS[id];
    for (const [i, [at, deg]] of notes.entries()) {
      if (at >> 3 !== (local & 1)) continue;
      const step = at & 7;
      const held = (notes[i + 1]?.[0] ?? 24) - at >= 3;
      // A note that is held, or falls on the bar, belongs to the harmony. Quick ones may pass through.
      const raw = deg + shift;
      const target = step === 0 || (held && grates(score, raw, d)) ? nearestChordDegree(raw, d) : raw;
      melody.push({ step, midi: degree(score, target, octave), velocity: step === 0 ? 0.9 : 0.62 });
    }
  }
  return { chord, bass: lowBass(score, d), melody };
}

/** A semitone away from a note of the chord: a clash if it rings on. */
function grates(score: Score, deg: number, chord: number): boolean {
  return triad(chord).some((c) => { const gap = Math.abs(degree(score, deg) - degree(score, c)) % 12; return gap === 1 || gap === 11; });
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
