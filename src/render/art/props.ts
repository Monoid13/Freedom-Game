/** Furniture, pickups and floor plates. Same frame as the creatures: feet at (0,0), 100 units a tile. */
import type { Stratum } from '../../core/index';
import { type Ink, circle, darker, ellipse, lighter } from './ink';
import { PALETTES } from '../palette';

export type PropId =
  | 'brazier' | 'brazierLit' | 'shrine' | 'glass' | 'oil' | 'heart' | 'ash' | 'tool' | 'flare' | 'candle'
  | 'grave' | 'shade' | 'stairsClosed' | 'stairsOpen' | 'moon' | 'sunDisc'
  | `pillar_${Stratum}`;

export const PROPS: readonly PropId[] = [
  'brazier', 'brazierLit', 'shrine', 'glass', 'oil', 'heart', 'ash', 'tool', 'flare', 'candle',
  'grave', 'shade', 'stairsClosed', 'stairsOpen', 'moon', 'sunDisc', 'pillar_cloister', 'pillar_cistern', 'pillar_undersun',
];

const IRON = '#5f6068';
const GOLD = '#d3a850';

function brazier(k: Ink, lit: boolean): void {
  k.limb('M-20,-1L-8,-34M20,-1L8,-34M0,2V-34', 4.5, IRON);
  k.line('M-15,-14H15', 3);
  k.fill('M-33,-50C-30,-30 -16,-26 0,-26C16,-26 30,-30 33,-50Z', IRON, { ink: 3.4, y0: -52, y1: -24, hatch: 6 });
  k.fill(ellipse(0, -50, 34, 8.5), '#74757e', { ink: 3, y0: -58, y1: -42, shade: 0.2 });
  k.hollow(ellipse(0, -50, 27, 5.6), lit ? '#5a1c08' : '#141116');
  if (lit) {
    k.glow(ellipse(0, -50, 24, 4.6), '#ff8a30', 8);
    for (const x of [-15, -4, 8, 17]) k.fill(ellipse(x, -51, 5, 2.6), '#2a1410', { ink: 0, shade: 0 });
  } else {
    // Dead coals and an empty ring overhead: visibly waiting to be lit.
    for (const [x, y] of [[-14, -51], [-3, -53], [9, -52], [17, -50], [-8, -49], [4, -49]] as const) k.fill(ellipse(x, y, 6, 4), '#3a363c', { ink: 1.8, shade: 0.2 });
  }
  k.line('M-24,-42L-20,-34M-10,-39L-9,-31M24,-42L20,-34M10,-39L9,-31', 2);
  for (const x of [-32, 32]) k.fill(`M${x - 4},-52L${x},-64L${x + 4},-52Z`, IRON, { ink: 2.4, y0: -64, y1: -50 });
}

function pillar(k: Ink, st: Stratum): void {
  const p = PALETTES[st];
  const s = p.wallFace;
  if (st === 'undersun') {
    // A stack of vertebrae.
    k.fill('M-40,-2L-34,-18H34L40,-2Q0,8 -40,-2Z', darker(s, 0.3), { y0: -18, y1: 4 });
    for (let i = 0; i < 5; i++) {
      const y = -16 - i * 21;
      k.fill(`M-18,${y}C-30,${y - 2} -44,${y - 8} -42,${y - 16}C-34,${y - 14} -26,${y - 16} -20,${y - 19}H20C26,${y - 16} 34,${y - 14} 42,${y - 16}C44,${y - 8} 30,${y - 2} 18,${y}Z`, darker(s, i % 2 ? 0.1 : 0), { y0: y - 19, y1: y });
      k.line(`M-12,${y - 8}Q0,${y - 4} 12,${y - 8}`, 1.8);
    }
    k.fill('M-34,-116C-24,-132 24,-132 34,-116Q0,-108 -34,-116Z', p.accent, { ink: 3.2, y0: -130, y1: -110 });
    return;
  }
  k.fill('M-42,-4L-42,-14L-34,-22H34L42,-14V-4Q0,6 -42,-4Z', darker(s, 0.12), { y0: -22, y1: 2 });
  k.fill('M-26,-20C-24,-50 -24,-74 -26,-100H26C24,-74 24,-50 26,-20Z', s, { y0: -104, y1: -16, hatch: 9 });
  if (st === 'cloister') k.line('M-13,-98C-12,-72 -12,-48 -14,-22M0,-98V-21M13,-98C12,-72 12,-48 14,-22', 2.6);
  else {
    k.line('M-25,-42H25M-25,-62H25M-25,-82H25M-6,-42V-22M10,-62V-42M-10,-82V-62M6,-98V-82', 2.2);
    k.fill('M-26,-22C-24,-32 -10,-26 -4,-34C4,-26 18,-34 26,-26V-20Z', '#3a7f6e', { ink: 1.8, shade: 0.2, y0: -34, y1: -20 });
  }
  k.fill('M-40,-118H40L36,-106L28,-98H-28L-36,-106Z', lighter(s, 0.08), { y0: -118, y1: -96 });
  k.fill('M-40,-118C-30,-128 30,-128 40,-118Q0,-110 -40,-118Z', darker(p.wallTop, 0), { ink: 3, y0: -126, y1: -112 });
  k.line('M-22,-106L-14,-100M-4,-106V-99M14,-106L12,-100M28,-107L24,-101', 1.8);
}

function shrine(k: Ink): void {
  const stone = '#a39a88';
  k.fill('M-40,-2L-38,-22H38L40,-2Q0,6 -40,-2Z', stone, { y0: -24, y1: 4 });
  k.fill('M-31,-22L-29,-38H29L31,-22Z', darker(stone, 0.12), { y0: -40, y1: -20 });
  // A kneeling figure holding out a bowl of ash.
  k.fill('M-20,-36C-24,-62 -16,-84 0,-88C16,-84 24,-62 20,-36Z', stone, { y0: -90, y1: -36, hatch: 7 });
  k.fill('M-12,-84C-15,-104 -6,-114 0,-116C6,-114 15,-104 12,-84C6,-78 -6,-78 -12,-84Z', stone, { y0: -116, y1: -78 });
  k.hollow('M-7,-88C-8,-102 8,-102 7,-88C5,-82 -5,-82 -7,-88Z', '#1d1820');
  k.limb('M-18,-70C-26,-58 -16,-52 -8,-54', 7, stone);
  k.limb('M18,-70C26,-58 16,-52 8,-54', 7, stone);
  k.fill('M-15,-62C-13,-46 13,-46 15,-62Z', GOLD, { ink: 2.8, y0: -62, y1: -48 });
  k.glow(ellipse(0, -62, 13, 3), '#bfa6ff', 9);
  k.glow('M-3,-64C-10,-78 4,-80 0,-94C10,-82 2,-76 6,-64Z', '#d9c9ff', 10, 0.8);
  k.fill('M-33,-22V-36H-26V-22ZM26,-22V-32H33V-22Z', '#e6d8b0', { ink: 2.2, y0: -36, y1: -20 });
  k.glow(ellipse(-29.5, -41, 2.2, 4.4) + ellipse(29.5, -37, 2.2, 4.4), '#c9b4ff', 6);
}

function glass(k: Ink): void {
  k.fill('M-46,-1L-44,-12H44L46,-1Q0,4 -46,-1Z', '#6f6a66', { y0: -12, y1: 2 });
  const frame = 'M-42,-10V-78Q-38,-106 0,-116Q38,-106 42,-78V-10Z';
  const p = new Path2D(frame);
  k.c.save();
  k.c.clip(p);
  k.e.save();
  k.e.clip(p);
  const cols = ['#a5453a', '#b98a3c', '#3d6a92', '#47775f', '#654a7c', '#b3a37c'];
  const cells: [string, number][] = [
    ['M-42,-116H-14L-20,-84L-42,-80Z', 2], ['M42,-116H14L20,-84L42,-80Z', 2], ['M-14,-116H14L8,-94H-8Z', 1],
    ['M-42,-80L-20,-84L-18,-52L-42,-48Z', 4], ['M42,-80L20,-84L18,-52L42,-48Z', 4],
    ['M-42,-48L-18,-52L-14,-28L-42,-24Z', 3], ['M42,-48L18,-52L14,-28L42,-24Z', 3],
    ['M-42,-24L-14,-28L0,-8H-42Z', 2], ['M42,-24L14,-28L0,-8H42Z', 2],
    ['M-8,-94H8L20,-84L18,-52L0,-44L-18,-52L-20,-84Z', 5], ['M0,-44L18,-52L14,-28L0,-8L-14,-28L-18,-52Z', 0],
  ];
  for (const [d, i] of cells) {
    k.c.fillStyle = cols[i]!;
    k.c.fill(new Path2D(d));
    k.e.fillStyle = darker(cols[i]!, 0.72);
    k.e.fill(new Path2D(d));
    k.line(d, 3);
  }
  k.c.restore();
  k.e.restore();
  k.fill(circle(0, -72, 11), '#f0d890', { ink: 2.8, y0: -84, y1: -60, shade: 0.2 });
  k.line(frame, 8);
  k.line(frame, 3.6, '#8d867c');
}

/** Flat plates are drawn centred on the tile: the origin is the tile centre. */
function stairs(k: Ink, open: boolean): void {
  const frame = 'M-45,-45H45V45H-45Z';
  k.fill(frame, '#8f8570', { ink: 3.4, y0: -45, y1: 45, shade: 0.3 });
  k.hollow('M-35,-35H35V35H-35Z', open ? '#3a200c' : '#0d0a10');
  if (open) {
    // Steps falling away to the south, lit from below.
    for (let i = 0; i < 6; i++) {
      const y = -35 + i * 11.7;
      const inset = i * 2.4;
      k.fill(`M${-35 + inset},${y}H${35 - inset}V${y + 11.7}H${-35 + inset}Z`, '#cbb486', { to: '#6d5230', ink: 2.4, y0: -36, y1: 36, shade: 0.2 });
      k.glowLine(`M${-31 + inset},${y + 2}H${31 - inset}`, 2, '#ffd27a', 6, 0.35 + i * 0.12);
    }
    k.glow('M-20,24H20V34H-20Z', '#ffe2a0', 12, 0.95);
    for (const [x, y] of [[-40, -40], [40, -40], [-40, 40], [40, 40]] as const) k.glow(circle(x, y, 2.6), '#ffd27a', 7);
  } else {
    for (const x of [-24, -8, 8, 24]) k.limb(`M${x},-34V34`, 5, IRON);
    for (const y of [-18, 18]) k.limb(`M-34,${y}H34`, 5, IRON);
    // Bronze seal: a shut eye.
    k.fill(circle(0, 0, 17), '#8c7a45', { ink: 3.2, y0: -17, y1: 17 });
    k.line('M-10,-2Q0,7 10,-2M-6,3L-8,7M0,4V9M6,3L8,7', 2.4);
  }
}

/** An open grave with its marker fallen askew. Flat, centred on the tile. */
function grave(k: Ink): void {
  k.fill('M-40,-24C-44,-6 -44,24 -36,38C-14,46 18,46 37,37C45,20 44,-8 39,-26C16,-33 -18,-33 -40,-24Z', '#6b5a48', { to: '#3d3128', ink: 3, y0: -34, y1: 44, hatch: 6 });
  k.hollow('M-29,-15L28,-17L30,29L-27,31Z', '#0a0608');
  k.fill('M-29,-15L28,-17L27,-7L-28,-5Z', '#4a3b30', { ink: 2.2, shade: 0.2, y0: -17, y1: -5 });
  k.glow('M-18,12Q0,2 18,12Q0,24 -18,12Z', '#5fae4a', 10, 0.32);
  for (const [x, y, r] of [[-38, 2, 5], [-34, 30, 6], [35, 25, 5], [38, 0, 4], [10, 39, 5], [-12, 40, 4]] as const) k.fill(circle(x, y, r), '#7a6854', { ink: 1.8, y0: y - r, y1: y + r });
  k.at(3, -18, 0.1, 1, () => {
    k.fill('M-17,0V-15C-17,-30 17,-30 17,-15V0Z', '#9a948a', { ink: 3, y0: -28, y1: 2 });
    k.line('M0,-22V-6M-6,-16H6', 2.6);
  });
}

/** What a dead keeper leaves: its shadow without its body, thin and long-armed, lying across the stones. Centred on the tile. */
function shade(k: Ink): void {
  const line = '#b48cff';
  const body = 'M0,-45C11,-45 15,-34 11,-24L9,-19C20,-17 30,-26 40,-38L43,-33C37,-18 26,-6 14,-4C13,10 17,28 25,42L13,37L8,46L0,38L-8,46L-13,37L-25,42C-17,28 -13,10 -14,-4C-26,-6 -37,-18 -43,-33L-40,-38C-30,-26 -20,-17 -9,-19L-11,-24C-15,-34 -11,-45 0,-45Z';
  // Aslant, as shadows fall: nothing that stands is drawn so.
  k.at(0, 0, 0.62, 1, () => {
    k.fill(body, '#1c1034', { to: '#0c0618', ink: 0, shade: 0, alpha: 0.94 });
    k.glowLine(body, 2.2, line, 8, 0.62);
    for (const x of [-5, 5]) k.glow(ellipse(x, -33, 3.4, 1.7), '#efe2ff', 7);
    k.glowLine('M0,-14C-4,0 3,14 -2,28M-6,8L-13,27M7,6L15,26', 1.6, line, 5, 0.4);
  });
}

function pickup(k: Ink, kind: 'oil' | 'heart' | 'ash' | 'tool'): void {
  if (kind === 'oil') {
    k.fill('M-14,-34C-22,-26 -22,-6 -14,0H14C22,-6 22,-26 14,-34L7,-38V-46H-7V-38Z', '#a86a2a', { ink: 3.2, y0: -46, y1: 0 });
    k.glow('M-15,-20C-10,-16 -4,-24 3,-20C9,-16 13,-20 16,-21C17,-12 15,-6 12,-3H-12C-15,-6 -17,-12 -15,-20Z', '#ffb23c', 6, 0.9);
    k.fill('M-7,-46H7V-53H-7Z', '#6b4a30', { ink: 2.6, y0: -53, y1: -46 });
    k.line('M-12,-30Q-16,-24 -15,-18', 2.4, '#ffe9bd');
  } else if (kind === 'heart') {
    // An ember heart in a wire cage.
    k.glow('M0,-4C-24,-18 -24,-40 -11,-42C-4,-43 0,-37 0,-34C0,-37 4,-43 11,-42C24,-40 24,-18 0,-4Z', '#e8432e', 8);
    k.glow('M-10,-34C-14,-32 -14,-26 -10,-22C-11,-28 -8,-32 -4,-33Z', '#ffd0a0', 3);
    k.line('M0,-4C-24,-18 -24,-40 -11,-42C-4,-43 0,-37 0,-34C0,-37 4,-43 11,-42C24,-40 24,-18 0,-4Z', 3.2);
    k.line('M-20,-30Q0,-22 20,-30M-15,-16Q0,-12 15,-16M0,-34V-4', 2);
    k.line('M-4,-50A4,4 0 1 0 0.1,-54', 2.6);
  } else if (kind === 'ash') {
    k.fill('M-26,-1C-20,-14 -10,-16 -4,-24C4,-16 18,-16 26,-1Q0,6 -26,-1Z', '#8f8a98', { ink: 3, y0: -24, y1: 2 });
    k.glow('M-6,-7L-2,-15L4,-9L10,-6L2,-3Z', '#c9b4ff', 6, 0.9);
    k.line('M-14,-7H-9M12,-7H16', 2);
  } else {
    k.fill('M-24,0V-26H24V0Z', '#7a5330', { ink: 3.2, y0: -26, y1: 0, hatch: 6 });
    k.fill('M-26,-26C-24,-42 24,-42 26,-26Z', '#8d6238', { ink: 3.2, y0: -40, y1: -24 });
    k.fill('M-26,-28H26V-22H-26Z', GOLD, { ink: 2.2, shade: 0 });
    k.glow(circle(0, -21, 5), '#9fe0ff', 7);
    k.line(circle(0, -21, 6), 2.2);
  }
}

export function drawProp(k: Ink, id: PropId): void {
  switch (id) {
    case 'brazier': brazier(k, false); break;
    case 'brazierLit': brazier(k, true); break;
    case 'shrine': shrine(k); break;
    case 'glass': glass(k); break;
    case 'oil': case 'heart': case 'ash': case 'tool': pickup(k, id); break;
    case 'grave': grave(k); break;
    case 'shade': shade(k); break;
    case 'stairsClosed': stairs(k, false); break;
    case 'stairsOpen': stairs(k, true); break;
    case 'flare':
      k.at(0, -3, -0.35, 1, () => {
        k.fill('M-18,-5H14V5H-18Z', '#a03c34', { ink: 2.8, y0: -5, y1: 5 });
        k.line('M-8,-5V5M4,-5V5', 2);
        k.glow(ellipse(17, 0, 5, 4), '#fff0c0', 10);
      });
      break;
    case 'candle':
      k.fill('M-14,0C-14,-5 14,-5 14,0Q0,5 -14,0Z', GOLD, { ink: 2.4, y0: -5, y1: 3 });
      k.fill('M-6,-2V-27C-4,-31 4,-31 6,-27V-2Z', '#efe0b8', { ink: 2.6, y0: -30, y1: 0 });
      k.fill('M-6,-26Q-9,-18 -6,-14Z', '#efe0b8', { ink: 1.6, shade: 0 });
      break;
    case 'moon':
      k.glowLine('M-30,0A30,12 0 1 0 30,0A30,12 0 1 0 -30,0', 2, '#a9c8ff', 8, 0.6);
      break;
    case 'sunDisc':
      k.fill(ellipse(0, -6, 26, 11), GOLD, { ink: 3, y0: -17, y1: 5 });
      k.glow(ellipse(0, -7, 16, 6), '#ff7a30', 10);
      break;
    default: pillar(k, id.slice(7) as Stratum);
  }
}
