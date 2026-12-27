/** Canvas2D ink toolkit. One tile is 100 units; feet stand at (0,0) and up is negative y. */
import { rng } from '../noise';

export type Ctx = CanvasRenderingContext2D;

export function makeCanvas(w: number, h: number, readBack = false): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d', { willReadFrequently: readBack });
  if (!ctx) throw new Error('render: 2D canvas is not available');
  return { canvas, ctx };
}

export function mix(a: string, b: string, t: number): string {
  const p = (h: string, i: number): number => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  let out = '#';
  for (let i = 0; i < 3; i++) out += Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0');
  return out;
}
export const darker = (c: string, t: number): string => mix(c, '#000000', t);
export const lighter = (c: string, t: number): string => mix(c, '#ffffff', t);

export interface FillOpts {
  /** Colour at the bottom of the form. Defaults to a darker fill. */
  to?: string;
  /** Outline width in units; 0 for none. */
  ink?: number;
  /** Strength of the shaded inner edge, 0..1. */
  shade?: number;
  /** Hatch strokes on the shadow side: spacing in units. */
  hatch?: number;
  alpha?: number;
  /** Vertical range of the gradient. */
  y0?: number;
  y1?: number;
}

export const INK = '#120e14';

export class Ink {
  /** c paints albedo, e paints light the creature gives off by itself. */
  constructor(readonly c: Ctx, readonly e: Ctx, readonly inkColor = INK) {}

  both(fn: (c: Ctx) => void): void { fn(this.c); fn(this.e); }

  save(): void { this.c.save(); this.e.save(); }
  restore(): void { this.c.restore(); this.e.restore(); }
  translate(x: number, y: number): void { this.c.translate(x, y); this.e.translate(x, y); }
  rotate(a: number): void { this.c.rotate(a); this.e.rotate(a); }
  scale(x: number, y: number): void { this.c.scale(x, y); this.e.scale(x, y); }
  /** Run fn in a moved, rotated (radians) and scaled frame. */
  at(x: number, y: number, rot: number, scale: number, fn: () => void): void {
    this.save();
    this.translate(x, y);
    this.rotate(rot);
    this.scale(scale, Math.abs(scale));
    fn();
    this.restore();
  }

  /** Filled, shaded and outlined form. */
  fill(d: string, color: string, o: FillOpts = {}): void {
    const { c } = this;
    const p = new Path2D(d);
    const g = c.createLinearGradient(0, o.y0 ?? -110, 0, o.y1 ?? 0);
    g.addColorStop(0, color);
    g.addColorStop(1, o.to ?? darker(color, 0.45));
    c.save();
    c.globalAlpha *= o.alpha ?? 1;
    c.fillStyle = g;
    c.fill(p);
    const shade = o.shade ?? 0.5;
    if (shade > 0) {
      c.save();
      c.clip(p);
      c.lineJoin = 'round';
      // Two passes offset to the lower right read as a turned form.
      c.translate(-2.5, -2);
      c.strokeStyle = `rgba(8,5,14,${shade * 0.35})`;
      c.lineWidth = 15;
      c.stroke(p);
      c.lineWidth = 8;
      c.stroke(p);
      c.translate(5.5, 5);
      c.strokeStyle = `rgba(255,240,215,${shade * 0.2})`;
      c.lineWidth = 3.2;
      c.stroke(p);
      c.translate(-3, -3);
      if (o.hatch) this.hatchLines(o.hatch);
      c.restore();
    }
    const w = o.ink ?? 3.4;
    if (w > 0) {
      c.strokeStyle = this.inkColor;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.lineWidth = w;
      c.stroke(p);
    }
    c.restore();
    // Anything solid hides glows painted behind it.
    if ((o.alpha ?? 1) > 0.9) {
      this.e.save();
      this.e.globalCompositeOperation = 'destination-out';
      this.e.fill(p);
      this.e.restore();
    }
  }

  private hatchLines(gap: number): void {
    const { c } = this;
    c.save();
    c.strokeStyle = 'rgba(10,6,14,0.34)';
    c.lineWidth = 1.3;
    c.beginPath();
    for (let i = -40; i < 40; i++) {
      const x = i * gap;
      c.moveTo(x, 6);
      c.lineTo(x + 34, -46 - ((i * 37) % 17));
    }
    c.stroke();
    c.restore();
  }

  line(d: string, width = 2.4, color = this.inkColor, alpha = 1): void {
    const { c } = this;
    c.save();
    c.globalAlpha *= alpha;
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke(new Path2D(d));
    c.restore();
  }

  /** An inked limb: a dark stroke under a coloured one. */
  limb(d: string, width: number, color: string): void {
    this.line(d, width + 5);
    this.line(d, width, color);
    this.line(d, width * 0.3, lighter(color, 0.25), 0.4);
  }

  /** Self-lit shape. Painted on both layers so it stays coloured when light falls on it. */
  glow(d: string, color: string, halo = 6, alpha = 1): void {
    const p = new Path2D(d);
    for (const c of [this.c, this.e]) {
      c.save();
      c.globalAlpha *= alpha;
      c.fillStyle = color;
      if (c === this.e && halo > 0) {
        c.shadowColor = color;
        c.shadowBlur = halo * Math.abs(c.getTransform().a);
      }
      c.fill(p);
      c.restore();
    }
  }

  glowLine(d: string, width: number, color: string, halo = 5, alpha = 1): void {
    const p = new Path2D(d);
    for (const c of [this.c, this.e]) {
      c.save();
      c.globalAlpha *= alpha;
      c.strokeStyle = color;
      c.lineWidth = width;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      if (c === this.e && halo > 0) {
        c.shadowColor = color;
        c.shadowBlur = halo * Math.abs(c.getTransform().a);
      }
      c.stroke(p);
      c.restore();
    }
  }

  /** Cut a hole: a dark hollow such as a hood opening. */
  hollow(d: string, color = '#0b070d'): void {
    const p = new Path2D(d);
    this.c.fillStyle = color;
    this.c.fill(p);
    this.e.save();
    this.e.globalCompositeOperation = 'destination-out';
    this.e.fill(p);
    this.e.restore();
  }
}

export const circle = (x: number, y: number, r: number): string =>
  `M${x - r},${y}a${r},${r} 0 1 0 ${r * 2},0a${r},${r} 0 1 0 ${-r * 2},0Z`;
export const ellipse = (x: number, y: number, rx: number, ry: number): string =>
  `M${x - rx},${y}a${rx},${ry} 0 1 0 ${rx * 2},0a${rx},${ry} 0 1 0 ${-rx * 2},0Z`;

/** Ragged hem between two points: teeth hang down from the line. */
export function hem(x0: number, x1: number, y: number, teeth: number, depth: number, seed: number): string {
  const r = rng(seed);
  let d = '';
  const w = (x1 - x0) / teeth;
  for (let i = 0; i < teeth; i++) {
    const x = x0 + w * i;
    d += `L${(x + w * (0.35 + r() * 0.3)).toFixed(1)},${(y + depth * (0.4 + r() * 0.6)).toFixed(1)}`;
    d += `L${(x + w).toFixed(1)},${(y - depth * r() * 0.35).toFixed(1)}`;
  }
  return d;
}

/** Wandering crack as a polyline in the caller's units. */
export function crack(r: () => number, x: number, y: number, angle: number, length: number, step: number): string {
  let d = `M${x.toFixed(1)},${y.toFixed(1)}`;
  let a = angle;
  for (let l = 0; l < length; l += step) {
    a += (r() - 0.5) * 1.3;
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
    d += `L${x.toFixed(1)},${y.toFixed(1)}`;
    if (r() < 0.22 && length - l > step * 2) {
      d += crack(r, x, y, a + (r() < 0.5 ? 0.9 : -0.9), (length - l) * 0.5, step);
      d += `M${x.toFixed(1)},${y.toFixed(1)}`;
    }
  }
  return d;
}
