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
    ambient: [0.115, 0.16, 0.29], rim: [0.42, 0.58, 0.95], pit: [0.05, 0.08, 0.17], fog: [0.10, 0.14, 0.26],
    lantern: [1.0, 0.6, 0.25], brazier: [1.0, 0.5, 0.17],
    gradeShadow: [0.012, 0.018, 0.045], gradeLight: [1.04, 1.0, 0.93], mote: [1, 0.86, 0.6],
    floor: ['#8d8776', '#9a937f', '#827d70', '#958a74', '#8a8a80'], grout: '#2f2c2a',
    wallFace: '#8f8878', wallFaceDark: '#4c4742', wallTop: '#2b2a31', accent: '#5f7a4a', water: 0,
  },
  cistern: {
    ambient: [0.07, 0.165, 0.215], rim: [0.25, 0.85, 0.85], pit: [0.02, 0.14, 0.17], fog: [0.05, 0.18, 0.2],
    lantern: [1.0, 0.6, 0.25], brazier: [1.0, 0.52, 0.18],
    gradeShadow: [0.004, 0.03, 0.036], gradeLight: [1.0, 1.02, 0.95], mote: [0.8, 0.95, 0.85],
    floor: ['#8a8c8a', '#94948c', '#80827f', '#98948a', '#84888c'], grout: '#1b2829',
    wallFace: '#838a83', wallFaceDark: '#36484a', wallTop: '#1c2a2f', accent: '#3f9488', water: 1,
  },
  undersun: {
    ambient: [0.18, 0.115, 0.185], rim: [0.8, 0.5, 0.75], pit: [0.27, 0.06, 0.025], fog: [0.2, 0.06, 0.09],
    lantern: [1.0, 0.74, 0.4], brazier: [1.0, 0.6, 0.26],
    gradeShadow: [0.03, 0.008, 0.024], gradeLight: [1.05, 0.99, 0.9], mote: [1, 0.5, 0.25],
    floor: ['#74707c', '#7e7884', '#676370', '#857b80', '#6f6a78'], grout: '#1d1518',
    wallFace: '#8c7a68', wallFaceDark: '#41302f', wallTop: '#241a20', accent: '#d9a441', water: 0,
  },
};

export const STRATA: readonly Stratum[] = ['cloister', 'cistern', 'undersun'];
