/** Packs every sprite into one albedo and one emissive sheet, and turns flesh into stone. */
import type { EnemyKind, LanternId, Stratum } from '../../core/index';
import { hash2, noise2, rng, seedOf } from '../noise';
import { BEARERS, type View, VIEWS } from './bearers';
import { CREATURES, isBoss, type Pose } from './creatures';
import { type Ctx, Ink, crack, makeCanvas } from './ink';
import { PROPS, type PropId, drawProp } from './props';

/** World-space frame of a cell, in tiles. The foot point sits at (w/2, foot) from the top left. */
export interface Frame { u: number; v: number; du: number; dv: number; w: number; h: number; foot: number }

const SMALL = { units: 190, foot: 158, px: 256 };
const BIG = { units: 340, foot: 268, px: 416 };
const SHEET_W = 4096;

export const creatureKey = (kind: EnemyKind, pose: Pose, stone: boolean): string => `${kind}:${pose}:${stone ? 's' : 'f'}`;
export const bearerKey = (l: LanternId, view: View, open: boolean): string => `${l}:${view}:${open ? 'o' : 'c'}`;

const KINDS = Object.keys(CREATURES) as EnemyKind[];
/** One creature on its own canvas pair, for scenes that do not need the whole sheet. harden() turns the painting to stone in place. */
export function paintCreature(kind: EnemyKind, pose: Pose, px: number): { albedo: HTMLCanvasElement; emissive: HTMLCanvasElement; w: number; foot: number; harden(): void } {
  const spec = isBoss(kind) ? BIG : SMALL;
  const a = makeCanvas(px, px, true);
  const e = makeCanvas(px, px, true);
  const k = px / spec.units;
  for (const c of [a.ctx, e.ctx]) c.setTransform(k, 0, 0, k, px / 2, spec.foot * k);
  CREATURES[kind](new Ink(a.ctx, e.ctx), pose === 'windup');
  return {
    albedo: a.canvas, emissive: e.canvas, w: spec.units / 100, foot: spec.foot / 100,
    harden: () => {
      petrify(a.ctx, px, k, spec.foot, seedOf(kind) % 997);
      // Stone gives off nothing.
      e.ctx.setTransform(1, 0, 0, 1, 0, 0);
      e.ctx.clearRect(0, 0, px, px);
    },
  };
}

const LANTERN_IDS = Object.keys(BEARERS) as LanternId[];

interface Cell { key: string; big: boolean; draw(k: Ink): void; stone: number; flat?: boolean }

function cells(): Cell[] {
  const out: Cell[] = [];
  for (const kind of KINDS) {
    for (const pose of ['idle', 'windup'] as const) {
      for (const stone of [false, true]) {
        out.push({
          key: creatureKey(kind, pose, stone), big: isBoss(kind), stone: stone ? out.length + 1 : 0,
          draw: (k) => CREATURES[kind](k, pose === 'windup'),
        });
      }
    }
  }
  for (const l of LANTERN_IDS) for (const v of VIEWS) for (const open of [true, false]) {
    out.push({ key: bearerKey(l, v, open), big: false, stone: 0, draw: (k) => BEARERS[l](k, v, open) });
  }
  for (const id of PROPS) out.push({ key: id, big: false, stone: 0, flat: id === 'grave' || id === 'shade' || id.startsWith('stairs'), draw: (k) => drawProp(k, id) });
  return out.sort((a, b) => Number(b.big) - Number(a.big));
}

export interface Slot { cell: Cell; x: number; y: number; px: number; frame: Frame }
export interface Plan { scale: number; w: number; h: number; slots: Map<string, Slot> }

/** Where every sprite goes on the sheet, without painting any of them. */
export function planSheet(scale: number): Plan {
  const list = cells();
  const W = Math.round(SHEET_W * scale);
  // Shelf packing: two cell sizes, so rows never waste more than their tail.
  let x = 0;
  let y = 0;
  let row = 0;
  const pos = list.map((c) => {
    const px = Math.round((c.big ? BIG.px : SMALL.px) * scale);
    if (x + px > W || (row && px !== row)) { x = 0; y += row; row = 0; }
    row = px;
    const at = { x, y, px };
    x += px;
    return at;
  });
  const H = y + row;
  const slots = new Map<string, Slot>();
  list.forEach((cell, i) => {
    const at = pos[i]!;
    const spec = cell.big ? BIG : SMALL;
    slots.set(cell.key, {
      cell, ...at,
      // Half a texel in, so mip levels and filtering stay inside the cell.
      frame: {
        u: (at.x + 0.5) / W, v: (at.y + 0.5) / H, du: (at.px - 1) / W, dv: (at.px - 1) / H,
        w: spec.units / 100, h: spec.units / 100, foot: footOf(cell) / 100,
      },
    });
  });
  return { scale, w: W, h: H, slots };
}

const footOf = (c: Cell): number => (c.flat ? SMALL.units / 2 : c.big ? BIG.foot : SMALL.foot);

/** emissive is null for stone, which gives off nothing. */
export interface Painted { albedo: HTMLCanvasElement; emissive: HTMLCanvasElement | null }

/** Each cell is painted on its own canvas pair, so clips and composite modes cannot leak into neighbours. */
export function paintCell({ cell, px }: Slot): Painted {
  const k = px / (cell.big ? BIG : SMALL).units;
  const foot = footOf(cell);
  const a = makeCanvas(px, px);
  const e = makeCanvas(px, px);
  for (const c of [a.ctx, e.ctx]) c.setTransform(k, 0, 0, k, px / 2, foot * k);
  cell.draw(new Ink(a.ctx, e.ctx));
  if (cell.stone) petrify(a.ctx, px, k, foot, cell.stone);
  return { albedo: a.canvas, emissive: cell.stone ? null : e.canvas };
}

/** Recolour a finished drawing as weathered stone: keep its values and ink, lose its life. */
function petrify(c: Ctx, px: number, k: number, foot: number, seed: number): void {
  const img = c.getImageData(0, 0, px, px);
  const d = img.data;
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const i = (y * px + x) * 4;
      if (!d[i + 3]) continue;
      const l = (d[i]! * 0.36 + d[i + 1]! * 0.5 + d[i + 2]! * 0.14) / 255;
      // Lift the mid tones: stone is pale even where the living thing was dark. Ink stays ink.
      const v = l < 0.075 ? l * 1.6 + 0.05 : 0.34 + 0.6 * Math.pow((l - 0.075) / 0.925, 0.62);
      const u = x / k;
      const w = y / k;
      const grain = (noise2(u * 0.09, w * 0.09, seed) - 0.5) * 0.17 + (noise2(u * 0.5, w * 0.5, seed + 1) - 0.5) * 0.1
        + (hash2(x >> 1, y >> 1, seed) - 0.5) * 0.06;
      const g = Math.max(0.03, Math.min(1, v + (v > 0.2 ? grain : 0)));
      d[i] = 255 * Math.min(1, g * 0.985);
      d[i + 1] = 255 * Math.min(1, g * 0.965);
      d[i + 2] = 255 * Math.min(1, g * 0.92);
    }
  }
  c.putImageData(img, 0, 0);
  const r = rng(seed * 7919);
  c.save();
  c.globalCompositeOperation = 'source-atop';
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // Cracks: a dark cut with a lit lower lip.
  const n = foot > 200 ? 6 : 4;
  for (let i = 0; i < n; i++) {
    const reach = foot * 0.36;
    const p = new Path2D(crack(r, (r() - 0.5) * reach * 1.3, -(0.05 + r() * 0.5) * foot, r() * 6.28, 24 + r() * reach * 0.8, 7));
    c.translate(1.1, 1.3);
    c.strokeStyle = 'rgba(255,250,236,0.6)';
    c.lineWidth = 1.7;
    c.stroke(p);
    c.translate(-1.1, -1.3);
    c.strokeStyle = 'rgba(24,18,24,0.92)';
    c.lineWidth = 2.1;
    c.stroke(p);
  }
  // Dust settles on top, damp gathers at the foot.
  for (let i = 0; i < n * 5; i++) {
    c.fillStyle = `rgba(66,70,52,${0.1 + r() * 0.16})`;
    c.beginPath();
    c.ellipse((r() - 0.5) * foot * 0.6, -r() * r() * foot * 0.4, 3 + r() * 6, 2 + r() * 4, r() * 3, 0, 7);
    c.fill();
  }
  c.restore();
}

export const pillarKey = (s: Stratum): PropId => `pillar_${s}`;
