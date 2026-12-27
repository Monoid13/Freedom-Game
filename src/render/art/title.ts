/** Painted layers for the title: a nave in one-point perspective with a dead sun in its rose window. */
import { noise2, rng } from '../noise';
import { type Ctx, INK, Ink, circle, crack, darker, lighter, makeCanvas, mix } from './ink';

/** Scene units: screen height is 1, x is centred, y runs down from the top. */
export const SPAN = { x: 1.25, w: 2.5, y: -0.04, h: 1.12 } as const;
export const HORIZON = 0.6;
/** Distances of the arcades, near to far. */
export const DEPTHS = [1, 1.5, 2.25, 3.3] as const;
const AISLE = 0.72;
export const WINDOW = { x: 0, y: 0.31, r: 0.155 } as const;

const STONE = '#8c8797';

function layer(px: number, paint: (c: Ctx) => void): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(px * SPAN.w, px * SPAN.h, true);
  ctx.setTransform(px, 0, 0, px, SPAN.x * px, -SPAN.y * px);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  paint(ctx);
  return canvas;
}

/** One pair of clustered piers and the pointed arch between them. */
export function paintArcade(px: number, depth: number, seed: number): HTMLCanvasElement {
  return layer(px, (c) => {
    const r = rng(seed);
    const k = 1 / depth;
    const base = HORIZON + 0.46 * k;
    const spring = HORIZON - 0.42 * k;
    // Far vaults are drawn taller than true, so that they frame the window instead of cutting it.
    const apex = HORIZON - (depth > 3 ? 1.86 : depth > 2 ? 1.34 : 1.02) * k;
    const wide = 0.15 * k;
    const x0 = AISLE * k;
    const ink = 0.0052 * k + 0.0012;
    // Wall above the arch, open below it.
    const arch = new Path2D();
    arch.rect(-1.4, -0.2, 2.8, 1.5);
    arch.moveTo(-x0, 1.4);
    arch.lineTo(-x0, spring);
    arch.quadraticCurveTo(-x0 * 0.92, apex + 0.16 * k, 0, apex);
    arch.quadraticCurveTo(x0 * 0.92, apex + 0.16 * k, x0, spring);
    arch.lineTo(x0, 1.4);
    arch.closePath();
    for (const s of [-1, 1]) {
      // Side bays, so wide screens look through into the aisles.
      const a = x0 + wide * 1.05;
      const b = a + 0.62 * k;
      arch.moveTo(s * a, 1.4);
      arch.lineTo(s * a, spring + 0.1 * k);
      arch.quadraticCurveTo(s * a, spring - 0.12 * k, s * (a + b) / 2, spring - 0.22 * k);
      arch.quadraticCurveTo(s * b, spring - 0.12 * k, s * b, spring + 0.1 * k);
      arch.lineTo(s * b, 1.4);
      arch.closePath();
    }
    const g = c.createLinearGradient(0, apex, 0, base);
    g.addColorStop(0, darker(STONE, 0.5));
    g.addColorStop(0.55, darker(STONE, 0.12));
    g.addColorStop(1, darker(STONE, 0.3));
    c.fillStyle = g;
    c.fill(arch, 'evenodd');
    c.save();
    c.clip(arch, 'evenodd');
    // Courses of masonry.
    c.strokeStyle = 'rgba(14,9,18,0.5)';
    c.lineWidth = 0.0022 * k + 0.0006;
    c.beginPath();
    const h = 0.062 * k;
    for (let y = -0.1, i = 0; y < base; y += h, i++) {
      c.moveTo(-1.3, y);
      c.lineTo(1.3, y);
      for (let x = -1.3 + (i % 2) * h; x < 1.3; x += h * 2.1) { c.moveTo(x + r() * h * 0.2, y); c.lineTo(x, y + h); }
    }
    c.stroke();
    for (let i = 0; i < 260; i++) {
      c.fillStyle = r() < 0.6 ? `rgba(12,8,18,${0.05 + r() * 0.13})` : `rgba(255,250,240,${0.02 + r() * 0.06})`;
      c.fillRect(r() * 2.6 - 1.3, r() * 1.1 - 0.05, (0.01 + r() * 0.05) * k, (0.004 + r() * 0.03) * k);
    }
    c.strokeStyle = 'rgba(14,9,18,0.75)';
    c.lineWidth = 0.004 * k;
    for (let i = 0; i < 7; i++) {
      const s = r() < 0.5 ? -1 : 1;
      c.save();
      c.translate(s * (x0 + wide * r()), spring - 0.2 * k + r() * 0.7 * k);
      c.scale(k / 700, k / 700);
      c.lineWidth = 2.6;
      c.stroke(new Path2D(crack(r, 0, 0, r() * 6, 90, 12)));
      c.restore();
    }
    c.restore();
    // Mouldings round the openings.
    c.strokeStyle = INK;
    c.lineWidth = ink * 5;
    c.stroke(arch);
    c.strokeStyle = lighter(STONE, 0.12);
    c.lineWidth = ink * 3;
    c.stroke(arch);
    c.strokeStyle = INK;
    c.lineWidth = ink * 0.9;
    c.stroke(arch);
    for (const s of [-1, 1]) {
      // Shafts bundled against each pier.
      for (let i = 0; i < 4; i++) {
        const w = wide * 0.27;
        const x = s * (x0 + wide * 0.02 + i * w * 0.98);
        const gg = c.createLinearGradient(x, 0, x + s * w, 0);
        gg.addColorStop(0, darker(STONE, 0.42));
        gg.addColorStop(0.45, lighter(STONE, 0.1));
        gg.addColorStop(1, darker(STONE, 0.5));
        c.fillStyle = gg;
        c.beginPath();
        c.rect(Math.min(x, x + s * w), spring - 0.02 * k, w, base - spring);
        c.fill();
        c.lineWidth = ink * 0.8;
        c.stroke();
      }
      const mid = s * (x0 + wide * 0.53);
      const block = (y: number, hw: number, hh: number, col: string): void => {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(mid - hw, y);
        c.lineTo(mid + hw, y);
        c.lineTo(mid + hw * 0.82, y + hh);
        c.lineTo(mid - hw * 0.82, y + hh);
        c.closePath();
        c.fill();
        c.lineWidth = ink;
        c.stroke();
      };
      block(spring - 0.055 * k, wide * 0.74, 0.03 * k, lighter(STONE, 0.12));
      block(spring - 0.025 * k, wide * 0.64, 0.036 * k, darker(STONE, 0.1));
      c.save();
      c.translate(0, base * 2);
      c.scale(1, -1);
      block(base, wide * 0.8, 0.045 * k, darker(STONE, 0.12));
      block(base + 0.045 * k, wide * 0.68, 0.03 * k, lighter(STONE, 0.04));
      c.restore();
      ivy(c, r, s * (x0 + wide * r()), spring - 0.05 * k, k);
      ivy(c, r, s * (x0 * (0.4 + r() * 0.4)), apex + 0.22 * k, k * 0.8);
      // Candles gone to stubs on the plinth.
      for (let i = 0; i < 3; i++) {
        const cx = mid + (r() - 0.5) * wide * 1.3;
        const ch = (0.018 + r() * 0.03) * k;
        c.fillStyle = '#cdbf9c';
        c.beginPath();
        c.rect(cx - 0.007 * k, base - 0.07 * k - ch, 0.014 * k, ch);
        c.fill();
        c.lineWidth = ink * 0.6;
        c.stroke();
      }
    }
    c.clearRect(-1.3, base + ink, 2.6, 1);
  });
}

function ivy(c: Ctx, r: () => number, x: number, y: number, k: number): void {
  for (let s = 0; s < 4; s++) {
    let px = x + (r() - 0.5) * 0.08 * k;
    let py = y;
    const n = 10 + Math.floor(r() * 26);
    const pts: number[] = [];
    c.strokeStyle = '#1c2418';
    c.lineWidth = 0.002 * k;
    c.beginPath();
    c.moveTo(px, py);
    for (let i = 0; i < n; i++) { px += (r() - 0.5) * 0.012 * k; py += 0.012 * k; c.lineTo(px, py); pts.push(px, py); }
    c.stroke();
    for (let i = 0; i < pts.length; i += 2) {
      c.fillStyle = mix('#3f5236', r() < 0.4 ? '#76814a' : '#182216', r() * 0.7);
      const d = r() < 0.5 ? -1 : 1;
      c.beginPath();
      c.ellipse(pts[i]! + d * 0.006 * k, pts[i + 1]!, 0.0075 * k, 0.0045 * k, d * 0.6, 0, 7);
      c.fill();
    }
  }
}

/** Floor running to the vanishing point, and the far wall. */
export function paintNave(px: number): HTMLCanvasElement {
  return layer(px, (c) => {
    const r = rng(77);
    c.fillStyle = '#4a4658';
    c.fillRect(-1.3, -0.1, 2.6, 1.3);
    const far = 1 / 4.4;
    const yFar = HORIZON + 0.46 * far;
    // Far wall, ribs climbing to the rose.
    c.strokeStyle = 'rgba(12,8,18,0.55)';
    c.lineWidth = 0.0022;
    c.beginPath();
    for (let y = -0.05, i = 0; y < yFar; y += 0.021, i++) {
      c.moveTo(-0.4, y); c.lineTo(0.4, y);
      for (let x = -0.4 + (i % 2) * 0.02; x < 0.4; x += 0.044) { c.moveTo(x, y); c.lineTo(x, y + 0.021); }
    }
    c.stroke();
    // Three blind lancets under the rose.
    for (const x of [-0.075, 0, 0.075]) {
      const p = new Path2D(`M${x - 0.026},${yFar}V${yFar - 0.12}Q${x - 0.026},${yFar - 0.15} ${x},${yFar - 0.17}Q${x + 0.026},${yFar - 0.15} ${x + 0.026},${yFar - 0.12}V${yFar}Z`);
      c.fillStyle = '#1b1626';
      c.fill(p);
      c.strokeStyle = INK;
      c.lineWidth = 0.007;
      c.stroke(p);
      c.strokeStyle = lighter(STONE, 0.05);
      c.lineWidth = 0.0035;
      c.stroke(p);
    }
    const g = c.createLinearGradient(0, yFar, 0, 1.08);
    g.addColorStop(0, '#5d586a');
    g.addColorStop(1, '#8b8492');
    c.fillStyle = g;
    c.fillRect(-1.3, yFar, 2.6, 1.2 - yFar);
    // Slabs in perspective, each with its own tone.
    const rows: number[] = [];
    for (let d = 4.4; d > 0.72; d /= 1.17) rows.push(HORIZON + 0.46 / d);
    rows.push(1.2);
    for (let i = 0; i + 1 < rows.length; i++) {
      const y0 = rows[i]!;
      const y1 = rows[i + 1]!;
      const k0 = (y0 - HORIZON) / 0.46;
      const k1 = (y1 - HORIZON) / 0.46;
      for (let n = -12; n < 12; n++) {
        const off = i % 2 ? 0.5 : 0;
        const w = 0.21;
        const a = (n + off) * w;
        const b = a + w;
        if (Math.min(Math.abs(a), Math.abs(b)) * k0 > 1.4) continue;
        const red = Math.abs(a + w / 2) < 0.24;
        const tone = noise2(n * 3.1, i * 2.7, 4) * 0.36;
        c.fillStyle = red ? darker('#7d3a3c', tone) : darker('#8d8795', tone);
        c.beginPath();
        c.moveTo(a * k0, y0); c.lineTo(b * k0, y0); c.lineTo(b * k1, y1); c.lineTo(a * k1, y1);
        c.closePath();
        c.fill();
        c.strokeStyle = 'rgba(12,8,16,0.85)';
        c.lineWidth = 0.0035 * k1 + 0.0004;
        c.stroke();
        c.strokeStyle = 'rgba(255,248,232,0.13)';
        c.lineWidth = 0.002 * k1;
        c.beginPath();
        c.moveTo(a * k0 + 0.004 * k0, y0 + 0.003 * k0);
        c.lineTo(b * k0 - 0.004 * k0, y0 + 0.003 * k0);
        c.stroke();
      }
    }
    for (let i = 0; i < 420; i++) {
      const y = yFar + r() * (1.1 - yFar);
      const k = (y - HORIZON) / 0.46;
      c.fillStyle = `rgba(14,9,16,${0.15 + r() * 0.3})`;
      c.fillRect((r() * 2.6 - 1.3) * Math.max(1, k), y, 0.012 * k * r(), 0.003 * k);
    }
  });
}

/** The rose: self-lit glass round a sun that has gone out. */
export function paintRose(px: number): HTMLCanvasElement {
  const { canvas, ctx: c } = makeCanvas(px, px, true);
  c.setTransform(px / 2.3, 0, 0, px / 2.3, px / 2, px / 2);
  c.lineJoin = 'round';
  const cols = ['#5f86c8', '#8a4a66', '#c09a58', '#3f5fa6', '#a8c0e0', '#6b3f7a'];
  const ring = (r0: number, r1: number, n: number, shift: number, seed: number): void => {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const a0 = ((i + shift) / n) * Math.PI * 2;
      const a1 = ((i + 1 + shift) / n) * Math.PI * 2;
      const mid = (a0 + a1) / 2;
      c.beginPath();
      c.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0);
      c.lineTo(Math.cos(a0) * (r0 + (r1 - r0) * 0.6), Math.sin(a0) * (r0 + (r1 - r0) * 0.6));
      c.quadraticCurveTo(Math.cos(a0) * r1, Math.sin(a0) * r1, Math.cos(mid) * r1, Math.sin(mid) * r1);
      c.quadraticCurveTo(Math.cos(a1) * r1, Math.sin(a1) * r1, Math.cos(a1) * (r0 + (r1 - r0) * 0.6), Math.sin(a1) * (r0 + (r1 - r0) * 0.6));
      c.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0);
      c.closePath();
      c.fillStyle = darker(cols[(i * (seed % 3 + 1) + Math.floor(r() * 2)) % cols.length]!, 0.15 + r() * 0.35);
      if (r() < 0.07) c.fillStyle = '#c8d8f4'; // a pane fallen out
      c.fill();
      c.strokeStyle = '#0c0913';
      c.lineWidth = 0.034;
      c.stroke();
    }
  };
  ring(0.68, 1.0, 24, 0, 5);
  ring(0.4, 0.7, 12, 0.5, 8);
  // The dead sun: a black disc with a burnt rim.
  const g = c.createRadialGradient(0, 0, 0.28, 0, 0, 0.5);
  g.addColorStop(0, '#fff0c8');
  g.addColorStop(0.35, '#f0a040');
  g.addColorStop(1, 'rgba(120,40,20,0)');
  c.fillStyle = g;
  c.fill(new Path2D(circle(0, 0, 0.5)));
  c.fillStyle = '#07050b';
  c.fill(new Path2D(circle(0, 0, 0.335)));
  c.strokeStyle = '#0c0913';
  c.lineWidth = 0.05;
  c.stroke(new Path2D(circle(0, 0, 1.02)));
  c.strokeStyle = '#6d6878';
  c.lineWidth = 0.06;
  c.stroke(new Path2D(circle(0, 0, 1.075)));
  return canvas;
}

/** The lamplighter from behind, cloak in the draught, lantern held high. Units as for the creatures. */
export const HERO = { units: 200, foot: 172, flameX: 0.45, flameY: -1.06 } as const;

export function paintHero(px: number): { albedo: HTMLCanvasElement; emissive: HTMLCanvasElement } {
  const a = makeCanvas(px, px, true);
  const e = makeCanvas(px, px, true);
  const s = px / HERO.units;
  for (const c of [a.ctx, e.ctx]) c.setTransform(s, 0, 0, s, px / 2, HERO.foot * s);
  const k = new Ink(a.ctx, e.ctx);
  const cloak = '#b5602c';
  const deep = '#6a2f1a';
  k.fill('M-13,-16L-16,-1H-3L-1,-16ZM4,-16L5,-1H18L14,-16Z', '#33251f', { ink: 2.4, y0: -16 });
  // Pole arm and lantern.
  k.limb('M12,-72C24,-82 34,-100 43,-124', 8.5, cloak);
  k.fill('M39,-133C46,-134 50,-128 47,-122C43,-118 37,-121 37,-126Z', '#d8ac84', { ink: 2, y0: -133, y1: -118 });
  k.line('M36,-131L58,-134', 5);
  k.line('M36,-131L58,-134', 2.4, '#8a6236');
  k.line('M45,-130V-122', 2);
  k.fill('M34,-116L45,-125L56,-116Z', '#b08a48', { ink: 2.2, y0: -125, y1: -115 });
  k.fill('M35,-115H55L53,-94H37Z', '#6a4218', { ink: 2.2, y0: -115, y1: -94, shade: 0.2 });
  k.glow('M37.5,-113H52.5L51,-96H39Z', '#ffc05a', 9);
  k.line('M45,-115V-94M41,-115L41.5,-94M49,-115L48.5,-94', 1.2);
  k.fill('M33,-94H57V-89H33Z', '#b08a48', { ink: 2, y0: -95, y1: -88 });
  // The cloak streams to the left, away from whatever breathes in the dark.
  k.fill('M-15,-80C-26,-58 -36,-38 -58,-22C-52,-20 -50,-18 -46,-19C-54,-10 -62,-8 -70,-6C-56,-1 -48,-3 -40,-7C-40,-3 -44,0 -46,3C-32,3 -26,-2 -20,-5L-14,3L-6,-5L2,3L9,-5L17,2L24,-6C26,-30 24,-58 16,-80Z', cloak, { to: deep, hatch: 6, y0: -88 });
  k.line('M-10,-66C-18,-44 -30,-26 -46,-14M-5,-66C-9,-44 -16,-24 -26,-9M2,-68C1,-44 -1,-24 -5,-8M9,-66C12,-44 13,-24 11,-8', 1.8);
  k.line('M-20,-52C-28,-40 -38,-30 -50,-22', 1.2, lighter(cloak, 0.3), 0.6);
  k.fill('M-19,-76C-25,-98 -16,-119 0,-121C-6,-131 -20,-133 -31,-128C-24,-140 0,-141 10,-122C22,-114 26,-94 19,-76C9,-67 -9,-67 -19,-76Z', cloak, { to: deep, y0: -138, y1: -66 });
  k.line('M1,-118C-3,-104 -2,-88 0,-74M-11,-110C-15,-98 -15,-88 -12,-77M12,-110C16,-98 15,-88 12,-77', 1.7);
  k.line('M-18,-74C-6,-65 6,-65 18,-74', 6.4);
  k.line('M-18,-74C-6,-65 6,-65 18,-74', 3.2, '#e0c27a');
  k.line('M-14,-64L16,-34', 5);
  k.line('M-14,-64L16,-34', 2.6, '#7a5330');
  k.fill('M10,-42C20,-44 26,-34 22,-24C16,-20 8,-22 6,-30Z', '#8a6236', { ink: 2.4, y0: -44, y1: -20 });
  return { albedo: a.canvas, emissive: e.canvas };
}
