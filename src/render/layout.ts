import type { Vec } from '../core/index';
import type { Insets } from './types';

export interface Layout {
  /** Width of a tile at the centre of the board, in CSS pixels. */
  tile: number;
  /** CSS position of the centre of the board. */
  x: number;
  y: number;
  cols: number;
  rows: number;
  /** Cosine of tilt from overhead, and sine divided by camera distance in tiles. */
  tilt: number;
  convergence: number;
  /** True when the board does not fit and follows the player. */
  scrolls: boolean;
}

/** Tall sprites need air above the first row. */
export const HEADROOM = 0.3;
/**
 * How much of the outer wall ring may run off the screen, in tiles per side: a little when tiles are big anyway, most
 * of it when they are small. Nothing ever stands there, and a wall can be told from its inner coping alone.
 */
const BLEED = { roomy: 0.42, tight: 0.8, bottom: 0.7 } as const;
/** Tiles smaller than `from` start to trade wall for size. */
const TIGHT = { from: 52, full: 44 } as const;
const MAX_TILE = 128;
const MIN_TILE = 27;

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Fit the board inside the insets, or follow `focus` (world units) when tiles would get too small to read. */
export function computeLayout(
  cssW: number, cssH: number, dpr: number, insets: Insets, cols: number, rows: number, focus: Vec, perspective = false,
): Layout {
  const availW = Math.max(40, cssW - insets.left - insets.right);
  const availH = Math.max(40, cssH - insets.top - insets.bottom);
  // A higher, more distant camera on a narrow screen keeps the back rows large enough to touch.
  const wide = Math.max(0, Math.min(1, (availW / availH - 0.8) * 1.4));
  const tilt = perspective ? 0.91 - 0.16 * wide : 1;
  const convergence = perspective ? (0.12 + 0.16 * wide) / rows : 0;
  const cx = cols / 2, cy = rows / 2;
  // Ground plane of the camera in shaders.ts. The front of the frustum is widest.
  const scale = (y: number): number => 1 / (1 - y * convergence);
  const row = (y: number): number => y * tilt * scale(y);
  const top = row(-cy - HEADROOM + 0.1);
  const fitAt = (side: number, bottom: number): number =>
    Math.min(availW / ((cols - side * 2) * scale(cy - bottom)), availH / (row(cy - bottom) - top), MAX_TILE);
  const roomy = fitAt(BLEED.roomy, BLEED.roomy);
  const k = Math.min(1, Math.max(0, (TIGHT.from - roomy) / (TIGHT.from - TIGHT.full)));
  const side = BLEED.roomy + (BLEED.tight - BLEED.roomy) * k;
  const bottom = BLEED.roomy + (BLEED.bottom - BLEED.roomy) * k;
  const fit = fitAt(side, bottom);
  // Whole device pixels keep the tile grid from shimmering.
  const tile = Math.max(1, Math.floor(Math.max(fit, MIN_TILE) * dpr) / dpr);
  const axis = (start: number, avail: number, lo: number, hi: number, at: number): number => {
    const size = (hi - lo) * tile;
    const origin = size <= avail + 0.5 ? start + (avail - size) / 2 - lo * tile
      : Math.min(start - lo * tile, Math.max(start + avail - hi * tile, start + avail / 2 - at * tile));
    return Math.round(origin * dpr) / dpr;
  };
  const edge = (cx - side) * scale(cy - bottom);
  const x = axis(insets.left, availW, -edge, edge, (focus.x - cx) * scale(focus.y - cy));
  const y = axis(insets.top, availH, top, row(cy - bottom), row(focus.y - cy));
  return { tile, x, y, cols, rows, tilt, convergence, scrolls: fit < MIN_TILE };
}

export function pickTile(l: Layout, cssX: number, cssY: number): Vec | null {
  const dy = (cssY - l.y) / l.tile;
  const denom = l.tilt + dy * l.convergence;
  if (denom <= 0) return null;
  const x = Math.floor(l.cols / 2 + (cssX - l.x) / l.tile * l.tilt / denom);
  const y = Math.floor(l.rows / 2 + dy / denom);
  return x >= 0 && y >= 0 && x < l.cols && y < l.rows ? { x, y } : null;
}

/** Largest centred square inside the projected tile, bounded by its far edge and more steeply sloped side. */
export function tileRect(l: Layout, v: Vec): { x: number; y: number; size: number } {
  const dx = v.x + 0.5 - l.cols / 2, dy = v.y + 0.5 - l.rows / 2;
  const w = 1 - dy * l.convergence;
  const scale = l.tile / w;
  const size = scale * l.tilt / Math.max(w + 0.5 * l.convergence, l.tilt + (Math.abs(dx) + 0.5) * l.convergence);
  return { x: l.x + dx * scale - size / 2, y: l.y + dy * l.tilt * scale - size / 2, size };
}
