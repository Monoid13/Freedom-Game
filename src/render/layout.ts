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
/** The outer wall ring may run off a small screen by this much of a tile per side. */
const BLEED = 0.42;
const MAX_TILE = 112;
const MIN_TILE = 27;

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Fit the board inside the insets, or follow `focus` (world units) when tiles would get too small to read. */
export function computeLayout(
  cssW: number, cssH: number, dpr: number, insets: Insets, cols: number, rows: number, focus: Vec,
): Layout {
  const availW = Math.max(40, cssW - insets.left - insets.right);
  const availH = Math.max(40, cssH - insets.top - insets.bottom);
  const top = HEADROOM - 0.1;
  const fit = Math.min(availW / (cols - BLEED * 2), availH / (rows - BLEED + top), MAX_TILE);
  // Whole device pixels keep the tile grid from shimmering.
  const tile = Math.max(1, Math.floor(Math.max(fit, MIN_TILE) * dpr) / dpr);
  // lo..hi is the world span that has to be visible on this axis.
  const axis = (start: number, avail: number, lo: number, hi: number, at: number): number => {
    const size = (hi - lo) * tile;
    if (size <= avail + 0.5) return start + (avail - size) / 2 - lo * tile;
    const centred = start + avail / 2 - at * tile;
    return Math.min(start - lo * tile, Math.max(start + avail - hi * tile, centred));
  };
  const x = axis(insets.left, availW, BLEED, cols - BLEED, focus.x);
  const y = axis(insets.top, availH, -top, rows - BLEED, focus.y);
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
