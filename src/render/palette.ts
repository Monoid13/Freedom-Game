import type { Stratum } from '../core/index';

export type RGB = readonly [number, number, number];

export interface StratumPalette {
  /** Cold fill for unlit tiles, linear-ish multipliers of albedo. */
  ambient: RGB;
  /** Sky or abyss glow, used for rims in the dark and pit mist. */
  rim: RGB;
  pit: RGB;
  fog: RGB;
  lantern: RGB;
  brazier: RGB;
  /** Grade applied at the end. */
  gradeShadow: RGB;
  gradeLight: RGB;
  mote: RGB;
  floor: string[];
  grout: string;
  wallFace: string;
  wallFaceDark: string;
  wallTop: string;
  accent: string;
  water: number;
}

export const PALETTES: Record<Stratum, StratumPalette> = {
  cloister: {
    ambient: [0.2, 0.27, 0.45], rim: [0.42, 0.58, 0.95], pit: [0.05, 0.08, 0.17], fog: [0.10, 0.14, 0.26],
    lantern: [1.0, 0.66, 0.32], brazier: [1.0, 0.56, 0.22],
    gradeShadow: [0.012, 0.018, 0.045], gradeLight: [1.04, 1.0, 0.93], mote: [1, 0.86, 0.6],
    floor: ['#8d8776', '#9a937f', '#827d70', '#958a74', '#8a8a80'], grout: '#2f2c2a',
    wallFace: '#8f8878', wallFaceDark: '#4c4742', wallTop: '#2b2a31', accent: '#5f7a4a', water: 0,
  },
  cistern: {
    ambient: [0.12, 0.31, 0.36], rim: [0.25, 0.85, 0.85], pit: [0.02, 0.14, 0.17], fog: [0.05, 0.18, 0.2],
    lantern: [1.0, 0.7, 0.38], brazier: [1.0, 0.6, 0.26],
    gradeShadow: [0.004, 0.03, 0.036], gradeLight: [1.0, 1.02, 0.95], mote: [0.8, 0.95, 0.85],
    floor: ['#6f8079', '#7a8a80', '#66766f', '#80887a', '#6c7c7c'], grout: '#1b2829',
    wallFace: '#77877e', wallFaceDark: '#36484a', wallTop: '#1c2a2f', accent: '#3f9488', water: 1,
  },
  undersun: {
    ambient: [0.36, 0.16, 0.2], rim: [1.0, 0.3, 0.22], pit: [0.3, 0.045, 0.03], fog: [0.24, 0.06, 0.05],
    lantern: [1.0, 0.76, 0.46], brazier: [1.0, 0.62, 0.3],
    gradeShadow: [0.034, 0.006, 0.014], gradeLight: [1.05, 0.99, 0.9], mote: [1, 0.5, 0.25],
    floor: ['#6b5f60', '#76686a', '#5f5458', '#7c6c66', '#675c63'], grout: '#1d1518',
    wallFace: '#8c7a68', wallFaceDark: '#41302f', wallTop: '#241a20', accent: '#d9a441', water: 0,
  },
};

export const STRATA: readonly Stratum[] = ['cloister', 'cistern', 'undersun'];
