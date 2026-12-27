import type { Vec } from '../core/index';
import type { Insets } from './types';

export interface Layout {
  /** Tile edge in CSS pixels. */
  tile: number;
  /** CSS position of world (0,0). */
  x: number;
  y: number;
  cols: number;
  rows: number;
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
  cssW: number, cssH: number, dpr: number, insets: Insets, cols: number, rows: number, focus: Vec,
): Layout {
  const availW = Math.max(40, cssW - insets.left - insets.right);
  const availH = Math.max(40, cssH - insets.top - insets.bottom);
  const top = HEADROOM - 0.1;
  const fitAt = (side: number, bottom: number): number => Math.min(availW / (cols - side * 2), availH / (rows - bottom + top), MAX_TILE);
  const roomy = fitAt(BLEED.roomy, BLEED.roomy);
  const k = Math.min(1, Math.max(0, (TIGHT.from - roomy) / (TIGHT.from - TIGHT.full)));
  const side = BLEED.roomy + (BLEED.tight - BLEED.roomy) * k;
  const bottom = BLEED.roomy + (BLEED.bottom - BLEED.roomy) * k;
  const fit = fitAt(side, bottom);
  // Whole device pixels keep the tile grid from shimmering.
  const tile = Math.max(1, Math.floor(Math.max(fit, MIN_TILE) * dpr) / dpr);
  // lo..hi is the world span that has to be visible on this axis.
  const axis = (start: number, avail: number, lo: number, hi: number, at: number): number => {
    const size = (hi - lo) * tile;
    if (size <= avail + 0.5) return start + (avail - size) / 2 - lo * tile;
    const centred = start + avail / 2 - at * tile;
    return Math.min(start - lo * tile, Math.max(start + avail - hi * tile, centred));
  };
  const x = axis(insets.left, availW, side, cols - side, focus.x);
  const y = axis(insets.top, availH, -top, rows - bottom, focus.y);
  const snap = (v: number): number => Math.round(v * dpr) / dpr;
  return { tile, x: snap(x), y: snap(y), cols, rows, scrolls: fit < MIN_TILE };
}

export function pickTile(l: Layout, cssX: number, cssY: number): Vec | null {
  const x = Math.floor((cssX - l.x) / l.tile);
  const y = Math.floor((cssY - l.y) / l.tile);
  return x >= 0 && y >= 0 && x < l.cols && y < l.rows ? { x, y } : null;
}

export function tileRect(l: Layout, v: Vec): { x: number; y: number; size: number } {
  return { x: l.x + v.x * l.tile, y: l.y + v.y * l.tile, size: l.tile };
}
