import type { Sketch } from './forge.ts';

const room = (w: number, h: number, start = 'S'): string => ['#'.repeat(w + 2), ...Array.from({ length: h }, (_, y) => `#${(y === h - 1 ? start : '?') + '?'.repeat(w - 1)}#`), '#'.repeat(w + 2)].join('\n');
const sparse: [string, number][] = [['.', 8], ['o', 1.5]], pits: [string, number][] = [['.', 8], ['o', 1], ['^', 0.7]];

/** Starting points for the workshop. The finished stations are in src/core/stations.ts. */
export const SKETCHES: Record<string, Sketch> = {
  pit: { base: { goal: 'kill', dir: 1 }, art: room(5, 4), place: ['h', 'h'], fill: pits, ideas: [], par: [5, 14] },
  crash: { base: { goal: 'kill', dir: 1 }, art: room(5, 4), place: ['h', 'h', 'h'], fill: sparse, ideas: [], par: [6, 16] },
  stopper: { base: { goal: 'kill', dir: 1 }, art: room(6, 4), place: ['H', 'H', 'H', '^'], fill: sparse, ideas: [], par: [8, 30] },
  moonstones: { base: { goal: 'light', dir: 1 }, art: room(6, 4), place: ['H', 'H', 'b', 'b'], fill: [['.', 6], ['#', 3]], ideas: [], par: [8, 30] },
  shadow: { base: { goal: 'kill', dir: 1 }, art: room(5, 4), place: ['h', 'h', 'M'], fill: sparse, ideas: [], par: [7, 20] },
  song: { base: { goal: 'kill', dir: 1 }, art: room(6, 4), place: ['n', 'H', 'H'], fill: sparse, ideas: [], par: [6, 20] },
  bell: { base: { goal: 'kill', dir: 1 }, art: room(5, 4), place: ['r', 'h', 'h', '^'], fill: sparse, ideas: [], par: [8, 24] },
  toll: { base: { goal: 'kill', dir: 1 }, art: room(5, 4), place: ['r', 'h', 'h'], fill: sparse, ideas: [], par: [8, 24] },
  moth: { base: { goal: 'kill', dir: 1 }, art: room(5, 4), place: ['f', 'f', 'h'], fill: sparse, ideas: [], par: [7, 20] },
  eclipse: { base: { goal: 'kill', dir: 1 }, art: room(5, 4), place: ['e', 'H', 'H'], fill: sparse, ideas: [], par: [8, 24] },
  snuffer: { base: { goal: 'kill', dir: 1 }, art: room(6, 4), place: ['s', 'B', 'h', 'h'], fill: sparse, ideas: [], par: [8, 24] },
  relight: { base: { goal: 'light', dir: 1 }, art: room(6, 4), place: ['s', 'b', 'b', 'b', 'h'], fill: sparse, ideas: [], par: [9, 24] },
  hook: { base: { goal: 'kill', dir: 1, tools: [{ id: 'hook', charges: 1, maxCharges: 1 }] }, art: room(5, 4), place: ['h', 'H', '^'], fill: pits, ideas: [], par: [7, 20] },
  swap: { base: { goal: 'stair', dir: 1, tools: [{ id: 'swap', charges: 1, maxCharges: 1 }] }, art: room(6, 4), place: ['H', 'r', 'E'], fill: [['.', 5], ['#', 3], ['^', 2]], ideas: [], par: [7, 20] },
  flare: { base: { goal: 'stair', dir: 1, tools: [{ id: 'flare', charges: 1, maxCharges: 1 }] }, art: room(6, 4), place: ['l', 'l', 'n', 'E', 'b'], fill: [['.', 6], ['#', 2]], ideas: [], par: [8, 20] },
  blink: { base: { goal: 'light', dir: 1, tools: [{ id: 'blink', charges: 1, maxCharges: 1 }] }, art: room(6, 4), place: ['h', 'r', 'b', 'b'], fill: [['.', 5], ['#', 3]], ideas: [], par: [8, 20] },
  snuff: { base: { goal: 'kill', dir: 1, tools: [{ id: 'snuff', charges: 1, maxCharges: 1 }] }, art: room(5, 4), place: ['H', 'H', 'H'], fill: sparse, ideas: [], par: [7, 20] },
  wraith: { base: { goal: 'kill', dir: 1 }, art: room(6, 4), place: ['w', 'H', 'H'], fill: [['.', 6], ['#', 2], ['o', 0.5]], ideas: [], par: [7, 24] },
  saints: { base: { goal: 'stair', dir: 1 }, art: room(6, 4), place: ['L', 'C', 'b', 'E'], fill: sparse, ideas: [], par: [8, 24] },
  tide: { base: { goal: 'light', dir: 1 }, art: room(6, 4), place: ['D', 'h', 'h', 'b', 'b'], fill: sparse, ideas: [], par: [8, 24] },
  lurchers: { base: { goal: 'kill', dir: 1 }, art: room(6, 4), place: ['l', 'l', 'l', '^'], fill: sparse, ideas: [], par: [8, 24] },
  janus: { base: { goal: 'kill', dir: 1, lantern: 'janus' }, art: room(5, 4), place: ['h', 'h', 'n', '^'], fill: sparse, ideas: [], par: [8, 24] },
  votive: { base: { goal: 'kill', dir: 1, lantern: 'votive' }, art: room(5, 4), place: ['h', 'h', 'h', '^'], fill: sparse, ideas: [], par: [8, 24] },
  bullseye: { base: { goal: 'kill', dir: 1, lantern: 'bullseye' }, art: room(6, 4), place: ['l', 'n', 'h'], fill: sparse, ideas: [], par: [8, 24] },
  choir: { base: { goal: 'light', dir: 1 }, art: room(6, 4), place: ['n', 'n', 'H', 'b', 'b'], fill: sparse, ideas: [], par: [9, 26] },
  finale: { base: { goal: 'kill', dir: 1 }, art: room(6, 4), place: ['e', 'n', 'r', 'H', '^'], fill: sparse, ideas: [], par: [10, 30] },
  overreach: { base: { goal: 'kill', dir: 1 }, art: room(5, 4), place: ['h', 'H', 'H'], fill: [['.', 7], ['o', 1.5], ['#', 1]], ideas: ['overreach'], par: [7, 18] },
  reach: { base: { goal: 'kill', dir: 1 }, art: room(5, 4), place: ['l', 'H', 'H'], fill: [['.', 7], ['o', 1.5], ['#', 1]], ideas: ['betrayal'], par: [6, 18] },
  hurry: { base: { goal: 'stair', dir: 1 }, art: room(6, 4), place: ['l', 'l', 'E', 'b'], fill: [['.', 6], ['#', 3]], ideas: ['overreach'], par: [8, 20] },
  haloes: { base: { goal: 'kill', dir: 1, wounded: 1 }, art: room(6, 4), place: ['L', 'C'], fill: [['.', 7], ['o', 1.5], ['#', 1]], ideas: ['twin'], par: [6, 20] },
  haloes2: { base: { goal: 'kill', dir: 1, wounded: 2 }, art: room(6, 4), place: ['L', 'C'], fill: [['.', 7], ['o', 1.5], ['#', 1]], ideas: ['twin'], par: [6, 24] },
  ebb: { base: { goal: 'kill', dir: 1, wounded: 3 }, art: room(6, 5), place: ['D', 'h'], fill: [['.', 7], ['o', 1.5]], ideas: ['tide'], par: [8, 22] },
  tidelight: { base: { goal: 'light', dir: 1, wounded: 3 }, art: room(6, 5), place: ['D', 'b', 'b'], fill: [['.', 7], ['o', 1.5]], ideas: ['tide'], par: [8, 22] },
};
