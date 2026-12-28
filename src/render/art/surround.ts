/** What lies beyond the board: the church above it and the undercroft below. Seen dimly, mostly on tall screens. */
import type { Stratum } from '../../core/index';
import { rng, seedOf } from '../noise';
import { PALETTES } from '../palette';
import { type Ctx, INK, circle, darker, lighter, makeCanvas } from './ink';

/** Size in tiles of each of the two halves: above on top, below underneath. */
export const SURROUND = { w: 16, h: 8, px: 48 } as const;

type Brush = (d: string, fill: string | null, ink?: number) => void;

function courses(c: Ctx, r: () => number, base: string, h: number): void {
  for (let y = 0, i = 0; y < h; y += 34, i++) for (let x = i % 2 ? -44 : 0; x < 1600; x += 88) {
    c.fillStyle = darker(base, 0.42 + r() * 0.16);
    c.fillRect(x, y, 88, 34);
    c.strokeStyle = 'rgba(10,7,12,0.7)';
    c.lineWidth = 3;
    c.strokeRect(x, y, 88, 34);
  }
}

const lancet = (x: number, y: number, w: number, h: number): string =>
  `M${x - w},${y}V${y - h + w * 1.5}Q${x - w * 0.9},${y - h + w * 0.5} ${x},${y - h}Q${x + w * 0.9},${y - h + w * 0.5} ${x + w},${y - h + w * 1.5}V${y}Z`;

/** Three windows over the board, their feet on a sill just above it. */
function above(c: Ctx, st: Stratum, put: Brush, r: () => number): void {
  const p = PALETTES[st];
  const stone = p.wallFace;
  const glass = st === 'cloister' ? ['#5f86c4', '#38548f', '#8fb0d8', '#7a4258'] : st === 'cistern' ? ['#2f7f80', '#1f5a62', '#4fa39a', '#27474f'] : ['#8c3a20', '#5a1f1c', '#c0702c', '#3d1820'];
  const bays: readonly [number, number, number][] = [[800, 92, 560], [520, 62, 420], [1080, 62, 420], [250, 62, 420], [1350, 62, 420]];
  for (const [x, w, h] of bays) {
    put(lancet(x, 690, w + 26, h + 50), darker(stone, 0.2), 9);
    const shape = lancet(x, 690, w, h);
    put(shape, '#0d0b14', 7);
    c.save();
    c.clip(new Path2D(shape));
    const cell = w / 2.5;
    for (let gy = 690 - h; gy < 690; gy += cell * 1.25) for (let gx = x - w; gx < x + w; gx += cell) {
      c.globalAlpha = 0.45 + r() * 0.55;
      c.fillStyle = glass[Math.floor(r() * glass.length)]!;
      c.fillRect(gx + 2, gy + 2, cell - 4, cell * 1.25 - 4);
    }
    c.globalAlpha = 1;
    put(`M${x - 5},${690 - h}H${x + 5}V690H${x - 5}Z`, INK);
    c.restore();
    put(shape, null, 9);
  }
  // The dead sun, set in the head of the great window.
  put(circle(800, 330, 62), darker(stone, 0.1), 8);
  put(circle(800, 330, 44), '#0c0910', 6);
  put(circle(800, 330, 50) + circle(800, 330, 41), lighter(p.accent, 0.25), 3);
  put('M0,690H1600V735H0Z', darker(stone, 0.12), 6);
  // Shafts between the bays, and what hangs from them.
  for (const x of [385, 665, 935, 1215]) {
    put(`M${x - 20},735V60H${x + 20}V735Z`, darker(stone, 0.24), 6);
    put(`M${x - 34},215H${x + 34}L${x + 20},255H${x - 20}Z`, darker(stone, 0.08), 6);
    c.strokeStyle = 'rgba(10,7,12,0.8)';
    c.lineWidth = 4;
    c.stroke(new Path2D(`M${x - 7},255V735M${x + 7},255V735`));
    if (st === 'undersun') put(`M${x - 20},560C${x - 22},530 ${x + 22},530 ${x + 20},560C${x + 20},572 ${x + 12},572 ${x + 12},588H${x - 12}C${x - 12},572 ${x - 20},572 ${x - 20},560Z`, lighter(stone, 0.1), 5);
    else for (let i = 0; i < 26; i++) put(circle(x - 24 + r() * 48, 255 + r() * r() * 300, 5 + r() * 7), darker(st === 'cloister' ? '#4a6138' : '#2f6e60', r() * 0.4));
  }
}

/** The floor's broken edge, then the arches that carry it, going down into the dark. */
function below(_c: Ctx, st: Stratum, put: Brush, r: () => number): void {
  const stone = PALETTES[st].wallFace;
  put('M0,0H1600V46H0Z', darker(stone, 0.1), 6);
  for (let x = 40; x < 1600; x += 94) put(`M${x},46H${x + 46}L${x + 38},84H${x + 8}Z`, darker(stone, 0.22), 5);
  for (let i = 0; i < 6; i++) {
    const x = i * 320;
    const arch = `M${x - 128},900V360C${x - 128},230 ${x - 70},165 ${x},150C${x + 70},165 ${x + 128},230 ${x + 128},360V900Z`;
    put(arch, darker(stone, 0.18), 16);
    put(`M${x - 104},900V364C${x - 104},250 ${x - 60},192 ${x},178C${x + 60},192 ${x + 104},250 ${x + 104},364V900Z`, '#07060b', 7);
    // Someone is asleep in every other one.
    if (i % 2 === 0 || st === 'undersun') {
      put(`M${x - 58},900C${x - 66},640 ${x - 40},520 ${x},505C${x + 40},520 ${x + 66},640 ${x + 58},900Z`, darker(stone, 0.42), 7);
      put(`M${x - 30},548C${x - 36},480 ${x - 16},440 ${x},436C${x + 16},440 ${x + 36},480 ${x + 30},548Q${x},572 ${x - 30},548Z`, darker(stone, 0.36), 6);
      put(`M${x - 17},536C${x - 20},492 ${x + 20},492 ${x + 17},536Q${x},554 ${x - 17},536Z`, '#0a080e', 4);
    }
    const q = x + 160;
    put(circle(q, 300, 26), darker(stone, 0.12), 6);
    if (r() < 0.6) put(`M${q - 9},420V386H${q + 9}V420Z`, '#cdbb92', 4);
  }
}

export function paintSurround(st: Stratum): HTMLCanvasElement {
  const { canvas, ctx: c } = makeCanvas(SURROUND.w * SURROUND.px, SURROUND.h * 2 * SURROUND.px);
  const k = SURROUND.px / 100;
  const r = rng(seedOf(st));
  const put: Brush = (d, fill, ink) => {
    const p = new Path2D(d);
    if (fill) { c.fillStyle = fill; c.fill(p, 'evenodd'); }
    if (ink) { c.strokeStyle = INK; c.lineWidth = ink; c.stroke(p); }
  };
  [above, below].forEach((paint, i) => {
    c.save();
    c.setTransform(k, 0, 0, k, 0, i * SURROUND.h * SURROUND.px);
    c.beginPath();
    c.rect(0, 0, SURROUND.w * 100, SURROUND.h * 100);
    c.clip();
    c.lineJoin = 'round';
    courses(c, r, PALETTES[st].wallFace, SURROUND.h * 100);
    paint(c, st, put, r);
    c.restore();
  });
  return canvas;
}
