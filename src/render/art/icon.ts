/** The mark of the game: a hand lantern with the dead sun for a flame. Drawn here, turned into files by tests/visual/brand.mjs. */
import { Ink, circle, makeCanvas } from './ink';

/** `bleed` fills the whole square and keeps the lantern inside the safe middle, for icons that a system cuts to shape. */
export function paintIcon(px: number, bleed: boolean): HTMLCanvasElement {
  const big = makeCanvas(px * 4, px * 4);
  const c = big.ctx;
  const u = (px * 4) / 100;
  // Below 48 pixels only the big shapes survive, so only they are drawn, and heavier.
  const small = px < 48;
  c.setTransform(u, 0, 0, u, 0, 0);
  const g = c.createRadialGradient(50, 55, 4, 50, 55, 66);
  g.addColorStop(0, '#5a3322');
  g.addColorStop(0.5, '#231a38');
  g.addColorStop(1, '#0c0a16');
  c.fillStyle = g;
  if (bleed) c.fillRect(0, 0, 100, 100);
  else {
    c.beginPath();
    c.roundRect(1, 1, 98, 98, 21);
    c.fill();
    c.strokeStyle = '#4a3d5c';
    c.lineWidth = 1.6;
    c.stroke();
  }
  const fit = bleed ? 0.74 : small ? 1.08 : 0.94;
  c.translate(50, 51);
  c.scale(fit, fit);
  c.translate(-50, -50);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  const k = new Ink(c, makeCanvas(1, 1).ctx, '#0b0810');
  const w = small ? 4 : 2.6;
  const brass = '#c99a4c';
  // Ring to carry it by.
  k.line('M34,27C34,6 66,6 66,27', small ? 9 : 7.5);
  k.line('M34,27C34,6 66,6 66,27', small ? 4.6 : 3.6, brass);
  k.fill('M50,14L72,33H28Z', brass, { to: '#7a5526', ink: w, y0: 14, y1: 34 });
  // Glass.
  c.save();
  const glass = new Path2D('M30,33H70L74,78H26Z');
  const glow = c.createRadialGradient(50, 56, 6, 50, 56, 30);
  glow.addColorStop(0, '#fff3cf');
  glow.addColorStop(0.45, '#ffb84e');
  glow.addColorStop(1, '#a8401a');
  c.fillStyle = glow;
  c.fill(glass);
  c.clip(glass);
  // The corona, then the disc that puts it out.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const at = (q: number, r: number): string => `${50 + Math.sin(q) * r},${56 - Math.cos(q) * r}`;
    c.fillStyle = '#fff0c4';
    c.fill(new Path2D(`M${at(a - 0.17, 14)}L${at(a, i % 2 ? 21 : 26)}L${at(a + 0.17, 14)}Z`));
  }
  c.restore();
  c.fillStyle = '#fff6dc';
  c.fill(new Path2D(circle(50, 56, small ? 15.5 : 14.6)));
  c.fillStyle = '#130c18';
  c.fill(new Path2D(circle(50, 56, small ? 11 : 11.6)));
  c.strokeStyle = '#0b0810';
  c.lineWidth = w * 1.5;
  c.stroke(glass);
  if (!small) k.line('M39,34L36.500,78M61,34L63.500,78', 1.9);
  k.fill('M21,77H79V87H21Z', brass, { to: '#7a5526', ink: w, y0: 77, y1: 88 });
  if (!small) k.fill('M27,87H73L70,92H30Z', '#8a6230', { ink: w * 0.8, y0: 86, y1: 93 });
  const out = makeCanvas(px, px);
  out.ctx.imageSmoothingQuality = 'high';
  out.ctx.drawImage(big.canvas, 0, 0, px, px);
  return out.canvas;
}
